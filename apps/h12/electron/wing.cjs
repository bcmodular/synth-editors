// The Wing Rack, for the deck's Playback keys (src/core/wingPlayback.ts): finds the desk on the network and moves OSC
// packets between it and the page. What the packets mean is the page's business; the only ones it builds read channel
// names and alternate inputs and switch channels between their main and alternate inputs.
//
// Found as apps/wing finds it (packages/wing-net): the text "WING?" broadcast, which every Wing answers
// "WING,<address>,…". OSC is on the port after the one it answers on. H12_WING_HOST ("address:port", the OSC port itself) names one instead:
// the end-to-end tests point it at a fake desk; without it they reach nothing.
const dgram = require("node:dgram");
const { OSC_PORT, discover } = require("@synth-editors/wing-net");

function namedDesk(text) {
  const m = /^(.+):(\d+)$/.exec(text ?? "");
  return m ? { address: m[1], port: Number(m[2]) } : null;
}

const isWing = (reply) => Buffer.from(reply.bytes).toString("latin1").startsWith("WING,");

// The first Wing to answer, or null if none does in time.
async function findDesk() {
  const wing = (await discover({ enough: isWing })).find(isWing);
  return wing ? { address: wing.address, port: OSC_PORT } : null;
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
      desk = named ?? (await findDesk());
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
