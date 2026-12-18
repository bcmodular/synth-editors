// The Wing Rack, for the deck's Playback keys (src/core/wingPlayback.ts): finds the desk on the network and moves OSC
// packets between it and the page. What the packets mean is the page's business; the only ones it builds read channel
// names and alternate inputs and switch channels between their main and alternate inputs.
//
// Found as apps/wing finds it: the text "WING?" broadcast to UDP port 2222, which every Wing answers
// "WING,<address>,…". OSC is on the next port. H12_WING_HOST ("address:port", the OSC port itself) names one instead:
// the end-to-end tests point it at a fake desk; without it they reach nothing.
const dgram = require("node:dgram");
const os = require("node:os");

const DISCOVERY_PORT = 2222;
const OSC_PORT = 2223;
const DISCOVER_MS = 1200;

function namedDesk(text) {
  const m = /^(.+):(\d+)$/.exec(text ?? "");
  return m ? { address: m[1], port: Number(m[2]) } : null;
}

function broadcastAddresses() {
  const subnets = Object.values(os.networkInterfaces()).flat()
    .filter((l) => l && l.family === "IPv4" && !l.internal)
    .map((l) => {
      const mask = l.netmask.split(".").map(Number);
      return l.address.split(".").map((o, i) => o | (~mask[i] & 255)).join(".");
    });
  return [...new Set(["255.255.255.255", ...subnets])];
}

// The first Wing to answer, or null after DISCOVER_MS.
function discover() {
  return new Promise((resolve) => {
    const s = dgram.createSocket("udp4");
    let timer;
    const finish = (desk) => {
      clearTimeout(timer);
      s.close();
      resolve(desk);
    };
    s.on("message", (msg, rinfo) => {
      if (msg.toString("latin1").startsWith("WING,")) finish({ address: rinfo.address, port: OSC_PORT });
    });
    s.on("error", () => finish(null));
    s.bind(0, () => {
      s.setBroadcast(true);
      for (const address of broadcastAddresses()) s.send("WING?", DISCOVERY_PORT, address, () => undefined);
      timer = setTimeout(() => finish(null), DISCOVER_MS);
    });
  });
}

// `offline`: under test with no desk named, nothing goes onto the network. `toPage(bytes)`: a packet from the desk.
function wingRelay({ offline, toPage }) {
  const named = namedDesk(process.env.H12_WING_HOST);
  let desk = null;
  let socket = null;

  function open() {
    socket = dgram.createSocket("udp4");
    socket.on("message", (msg, rinfo) => {
      if (desk && rinfo.address === desk.address && rinfo.port === desk.port) toPage(new Uint8Array(msg));
    });
    socket.on("error", (e) => console.warn("Wing socket:", e.code ?? e.message));
    socket.bind(0);
  }

  return {
    async find() {
      if (!named && offline) return null;
      desk = named ?? (await discover());
      if (desk && !socket) open();
      return desk ? desk.address : null;
    },
    send(packets) {
      if (!desk || !socket) return;
      for (const p of packets) socket.send(Buffer.from(p), desk.port, desk.address, () => undefined);
    },
    close() {
      socket?.close();
      socket = null;
    },
  };
}

module.exports = { wingRelay };
