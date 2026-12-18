// Reaper's web remote, for the deck's Playback keys (src/core/reaperLanes.ts builds the request and reads the
// answer): one GET to the host the page names (src/reaper.json), a web-remote command path only. H12_REAPER_HOST
// ("address:port") names another: the end-to-end tests point it at a fake Reaper; without it they reach nothing.
const http = require("node:http");

const TIMEOUT_MS = 1500;
const COMMANDS = /^\/_\/[\w/%;.-]+$/; // "/_/command;command…"
const HOST = /^[\w.-]+:\d+$/;

// The answer's text, or null if Reaper didn't answer.
function get(host, path) {
  return new Promise((resolve) => {
    const req = http.get(`http://${host}${path}`, { timeout: TIMEOUT_MS }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => (body += chunk));
      res.on("end", () => resolve(res.statusCode === 200 ? body : null));
    });
    req.on("timeout", () => req.destroy());
    req.on("error", () => resolve(null));
  });
}

// `offline`: under test with no Reaper named, nothing goes onto the network.
function reaperRemote({ offline }) {
  const named = process.env.H12_REAPER_HOST;
  return {
    async ask(host, path) {
      const to = named ?? (offline ? undefined : host);
      if (!to || !HOST.test(to) || typeof path !== "string" || !COMMANDS.test(path)) return null;
      return get(to, path);
    },
  };
}

module.exports = { reaperRemote };
