// For the main processes that reach the Wing Rack (apps/wing, and apps/h12 for its Playback keys): the desk's ports
// and finding it on the network. The text "WING?" goes to UDP port 2222 of every broadcast address, and every Wing
// answers "WING,<address>,<name>,<model>,<serial>,<firmware>". What an answer says is the caller's business.
const dgram = require("node:dgram");
const os = require("node:os");

const NATIVE_PORT = 2222; // the native protocol (TCP) and discovery (UDP)
const OSC_PORT = 2223; // OSC (UDP)
const QUERY = "WING?";
const DISCOVER_MS = 1200;

// The broadcast address of every network this computer is on, and the general one.
function broadcastAddresses() {
  const subnets = Object.values(os.networkInterfaces()).flat()
    .filter((l) => l && l.family === "IPv4" && !l.internal)
    .map((l) => {
      const mask = l.netmask.split(".").map(Number);
      return l.address.split(".").map((o, i) => o | (~mask[i] & 255)).join(".");
    });
  return [...new Set(["255.255.255.255", ...subnets])];
}

const everyNetwork = () => broadcastAddresses().map((address) => ({ address, port: NATIVE_PORT }));

// Sends `query` to `targets` ({ address, port }; default: every network's discovery port) and gives what answers
// within `ms`, each as { address, port, bytes }. `enough(reply)`, if given, ends the wait at the first reply it accepts.
function discover({ query = QUERY, targets = everyNetwork(), ms = DISCOVER_MS, enough } = {}) {
  return new Promise((resolve) => {
    const replies = [];
    const s = dgram.createSocket("udp4");
    let timer;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      s.close();
      resolve(replies);
    };
    s.on("message", (msg, rinfo) => {
      const reply = { address: rinfo.address, port: rinfo.port, bytes: new Uint8Array(msg) };
      replies.push(reply);
      if (enough?.(reply)) finish();
    });
    s.on("error", finish);
    s.bind(0, () => {
      s.setBroadcast(true);
      for (const t of targets) s.send(Buffer.from(query), t.port, t.address, () => undefined);
      timer = setTimeout(finish, ms);
    });
  });
}

module.exports = { NATIVE_PORT, OSC_PORT, QUERY, broadcastAddresses, discover };
