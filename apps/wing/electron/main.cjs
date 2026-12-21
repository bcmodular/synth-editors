// Electron main process for Wing chat control: one window (its position remembered) and the relays to the desk: a TCP
// connection for its native protocol (the default) and a UDP socket for OSC and for finding desks.
// The relays only move bytes: the protocols, the cache and everything else are in the renderer (src/core/), reached
// through preload.cjs as window.wing. (The Claude relay comes with the chat: docs/wing-spec.md, build order.)
const { app, BrowserWindow, ipcMain, session } = require("electron");
const { execFile } = require("node:child_process");
const dgram = require("node:dgram");
const net = require("node:net");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { keepWindowState, loadWindowState } = require("@synth-editors/window-state");

// The desk takes its native protocol (TCP) and the discovery datagram (UDP) on 2222, and OSC (UDP) on 2223. An
// address is "host" or "host:port", the port being the first of those. Anything on another port (the tests' fake
// desk) takes all three on that one number.
const NATIVE_PORT = 2222;
const OSC_PORT = 2223;
const PROTOCOLS = ["native", "osc"];
// End-to-end tests set this so the app can never reach the real desk: only a host on this machine (their fake,
// e2e/fakeWing.ts) is accepted.
const NO_REAL_DESK = process.env.WING_NO_REAL_DESK === "1";
// They also set this to keep the window off screen and out of the Dock, painting as if it were shown.
const HIDDEN = process.env.E2E_HIDDEN === "1";
// WING_CAPTURE=1 writes everything sent and received to captures/ in the data folder, to check the fake against the desk.
// A path instead of 1 writes them there (the hardware tests use a throwaway profile).
const CAPTURE = process.env.WING_CAPTURE && process.env.WING_CAPTURE !== "0" ? process.env.WING_CAPTURE : null;

let win = null;
let socket = null;
let desk = null; // { address, port }
let tcp = null; // the native connection, while there is one
let tcpOpen = false;
let tcpRetry = null;
let capture = null;

const configFile = () => path.join(app.getPath("userData"), "config.json");

function readConfig() {
  try {
    return JSON.parse(fs.readFileSync(configFile(), "utf8"));
  } catch {
    return {};
  }
}

function writeConfig(config) {
  fs.mkdirSync(path.dirname(configFile()), { recursive: true });
  fs.writeFileSync(configFile(), JSON.stringify(config, null, 2));
}

// "192.168.1.50" or "127.0.0.1:50123" → { address, port }, or null if it isn't a host we may talk to.
function parseHost(text) {
  const m = /^\s*([\w.-]+)(?::(\d{1,5}))?\s*$/.exec(text ?? "");
  if (!m) return null;
  const host = { address: m[1], port: m[2] ? Number(m[2]) : NATIVE_PORT };
  if (NO_REAL_DESK && host.address !== "127.0.0.1" && host.address !== "localhost") return null;
  return host;
}

const oscPort = (host) => (host.port === NATIVE_PORT ? OSC_PORT : host.port);

// Which protocol carries the app's reads and writes: WING_PROTOCOL wins, then the saved setting, then native.
function currentProtocol() {
  const asked = process.env.WING_PROTOCOL ?? readConfig().protocol;
  return PROTOCOLS.includes(asked) ? asked : "native";
}

// The desk's address: WING_HOST wins (tests, the fake), then the saved setting.
const currentHost = () => process.env.WING_HOST ?? readConfig().host ?? "";

function record(dir, bytes) {
  if (!CAPTURE) return;
  if (!capture) {
    const dir_ = CAPTURE === "1" ? path.join(app.getPath("userData"), "captures") : CAPTURE;
    fs.mkdirSync(dir_, { recursive: true });
    capture = fs.createWriteStream(path.join(dir_, `${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`));
  }
  capture.write(JSON.stringify({ t: Date.now(), dir, b64: Buffer.from(bytes).toString("base64") }) + "\n");
}

// Send failures (macOS refusing local network access, no route to the desk) go to the page as well as the console, so
// "Desk not reachable" can say why.
function reportSocketError(e) {
  console.warn("Wing socket:", e);
  toPage("wing:error", e.code ?? e.message);
}

function openSocket() {
  socket = dgram.createSocket("udp4");
  socket.on("message", (msg, rinfo) => {
    if (!desk || rinfo.port !== oscPort(desk)) return; // only the desk's OSC packets
    record("in", msg);
    // Packets can still arrive while the window closes; there's nowhere to deliver them then.
    toPage("wing:message", new Uint8Array(msg));
  });
  socket.on("error", reportSocketError);
  socket.bind(0);
}

const toPage = (channel, payload) => {
  if (win && !win.isDestroyed() && !win.webContents.isDestroyed()) win.webContents.send(channel, payload);
};

function setTcpOpen(open) {
  tcpOpen = open;
  toPage("wing:tcpOpen", open);
}

// The native connection: kept open to the desk while that protocol is chosen, and tried again every 2 s when it
// fails or the desk hangs up (it does after 10 s without hearing from the app; the renderer's keep-alive prevents it).
const TCP_RETRY_MS = 2000;

function closeTcp() {
  clearTimeout(tcpRetry);
  const was = tcp;
  tcp = null;
  was?.destroy();
  if (tcpOpen) setTcpOpen(false);
}

function connectTcp() {
  closeTcp();
  if (!desk || currentProtocol() !== "native") return;
  const s = net.createConnection({ host: desk.address, port: desk.port });
  tcp = s;
  s.setNoDelay(true);
  s.on("connect", () => s === tcp && setTcpOpen(true));
  s.on("data", (data) => {
    if (s !== tcp) return;
    record("tcp-in", data);
    toPage("wing:tcpData", new Uint8Array(data));
  });
  s.on("error", (e) => s === tcp && reportSocketError(e));
  s.on("close", () => {
    if (s !== tcp) return;
    tcp = null;
    if (tcpOpen) setTcpOpen(false);
    tcpRetry = setTimeout(connectTcp, TCP_RETRY_MS);
  });
}

// What the desk says it is: the discovery datagram sent to it alone. The first answer, or null after a second.
const IDENTIFY_MS = 1000;

function identify(query) {
  return new Promise((resolve) => {
    if (!desk) return resolve(null);
    const s = dgram.createSocket("udp4");
    const finish = (answer) => {
      clearTimeout(timer);
      s.close();
      resolve(answer);
    };
    const timer = setTimeout(() => finish(null), IDENTIFY_MS);
    s.on("message", (msg) => finish(new Uint8Array(msg)));
    s.on("error", () => finish(null));
    s.send(Buffer.from(query), desk.port, desk.address);
  });
}

// Finding desks: send the renderer's query (the text "WING?") to the discovery port of every broadcast address and
// hand back whatever answers in time.
// In tests only WING_DISCOVER_TO (the fake desk, on this machine) is asked, so nothing goes onto the network.
const DISCOVER_MS = 1200;

function broadcastTargets() {
  if (NO_REAL_DESK) return process.env.WING_DISCOVER_TO ? [parseHost(process.env.WING_DISCOVER_TO)].filter(Boolean) : [];
  const subnets = Object.values(os.networkInterfaces()).flat()
    .filter((l) => l && l.family === "IPv4" && !l.internal)
    .map((l) => {
      const mask = l.netmask.split(".").map(Number);
      return l.address.split(".").map((o, i) => o | (~mask[i] & 255)).join(".");
    });
  return [...new Set(["255.255.255.255", ...subnets])].map((address) => ({ address, port: NATIVE_PORT }));
}

function discover(query) {
  return new Promise((resolve) => {
    const replies = [];
    const s = dgram.createSocket("udp4");
    s.on("message", (msg, rinfo) => replies.push({ from: `${rinfo.address}:${rinfo.port}`, bytes: new Uint8Array(msg) }));
    s.on("error", () => resolve(replies));
    s.bind(0, () => {
      s.setBroadcast(true);
      for (const t of broadcastTargets()) s.send(Buffer.from(query), t.port, t.address);
      setTimeout(() => {
        s.close();
        resolve(replies);
      }, DISCOVER_MS);
    });
  });
}

// The Claude relay (docs/wing-spec.md, "Chat"). The API key comes from the macOS Keychain and stays in this process:
// never in the renderer, the config file, the chat log or the repo. It is looked for under this app's name, then
// under the X32 app's, so the key already added for that app works here. WING_FAKE_CLAUDE=1 (the end-to-end tests)
// answers from global.fakeClaude.replies instead, and keeps every request in global.fakeClaude.requests.
const KEYCHAIN = { service: "Wing Chat Control", account: "anthropic-api-key" };
const KEYCHAIN_SERVICES = [KEYCHAIN.service, "X32 Chat Control"];
const DEFAULT_MODEL = "claude-haiku-5-5";
const FAKE_CLAUDE = process.env.WING_FAKE_CLAUDE === "1";
let claude = null; // { client } or { problem }

const keyFrom = (service) =>
  new Promise((resolve) => {
    execFile("security", ["find-generic-password", "-s", service, "-a", KEYCHAIN.account, "-w"], (e, out) => resolve(e ? null : out.trim() || null));
  });

async function readKey() {
  for (const service of KEYCHAIN_SERVICES) {
    const key = await keyFrom(service);
    if (key) return key;
  }
  return null;
}

async function claudeClient() {
  if (claude) return claude;
  if (FAKE_CLAUDE) {
    global.fakeClaude = { replies: [], requests: [] };
    return (claude = { fake: true });
  }
  const apiKey = await readKey();
  if (!apiKey) return { problem: "no-key" }; // not kept, so adding a key works without a restart
  const Anthropic = require("@anthropic-ai/sdk").default;
  return (claude = { client: new Anthropic({ apiKey }) });
}

async function claudeStatus() {
  const c = await claudeClient();
  return { ready: !c.problem, problem: c.problem ?? null, model: readConfig().model ?? DEFAULT_MODEL, keychain: KEYCHAIN };
}

async function claudeCreate(request) {
  const c = await claudeClient();
  if (c.problem) return { error: "There's no API key in the Keychain." };
  if (c.fake) {
    global.fakeClaude.requests.push(request);
    const reply = global.fakeClaude.replies.shift();
    return reply ?? { error: "The fake Claude has no reply left." };
  }
  try {
    return { message: await c.client.messages.create(request) };
  } catch (e) {
    return { error: e.message ?? String(e) };
  }
}

// The chat log: one JSON Lines file per day in the data folder (never in the repo, which is public).
function appendChatLog(entry) {
  const dir = path.join(app.getPath("userData"), "logs");
  fs.mkdirSync(dir, { recursive: true });
  fs.appendFileSync(path.join(dir, `${new Date().toISOString().slice(0, 10)}.jsonl`), JSON.stringify(entry) + "\n");
}

function setDesk(text) {
  desk = parseHost(text);
  connectTcp();
  return desk ? `${desk.address}:${desk.port}` : null;
}

function createWindow() {
  const remember = !NO_REAL_DESK; // the tests leave the user's window position alone
  const { maximized, ...bounds } = loadWindowState(remember);
  win = new BrowserWindow({
    ...bounds,
    title: "Wing Chat Control",
    backgroundColor: "#121214",
    autoHideMenuBar: process.platform !== "darwin",
    show: !HIDDEN,
    webPreferences: { preload: path.join(__dirname, "preload.cjs"), backgroundThrottling: !HIDDEN },
  });
  if (maximized) win.maximize();
  win.on("closed", () => {
    win = null;
  });
  keepWindowState(win, remember);
  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) win.loadURL(devUrl);
  else win.loadFile(path.join(__dirname, "..", "dist", "index.html"));
}

// Web MIDI, for the tempo bridge's clock input (it only listens). Electron asks for "midiSysex" even for plain MIDI
// access, as in the H12 app, so both are allowed. The tests get none: they feed a test clock instead
// (window.wingTestClock, src/tempo/useTempoBridge.ts).
const MIDI_PERMISSIONS = new Set(["midi", "midiSysex"]);
const allowedPermission = (permission) => !NO_REAL_DESK && MIDI_PERMISSIONS.has(permission);

app.whenReady().then(() => {
  if (HIDDEN) app.dock?.hide();
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => callback(allowedPermission(permission)));
  session.defaultSession.setPermissionCheckHandler((_wc, permission) => allowedPermission(permission));
  openSocket();
  setDesk(currentHost());
  ipcMain.handle("wing:host", () => (desk ? `${desk.address}:${desk.port}` : currentHost()));
  ipcMain.handle("wing:setHost", (_e, text) => {
    const set = setDesk(text);
    if (set && !process.env.WING_HOST) writeConfig({ ...readConfig(), host: text.trim() });
    return set;
  });
  ipcMain.handle("wing:discover", (_e, query) => discover(query));
  ipcMain.handle("wing:testMode", () => NO_REAL_DESK);
  ipcMain.handle("claude:status", () => claudeStatus());
  ipcMain.handle("claude:create", (_e, request) => claudeCreate(request));
  ipcMain.handle("chat:log", (_e, entry) => appendChatLog(entry));
  ipcMain.handle("wing:identify", (_e, query) => identify(query));
  ipcMain.handle("wing:protocol", () => currentProtocol());
  ipcMain.handle("wing:setProtocol", (_e, protocol) => {
    if (PROTOCOLS.includes(protocol) && !process.env.WING_PROTOCOL) writeConfig({ ...readConfig(), protocol });
    connectTcp();
    return currentProtocol();
  });
  // A page starting the native protocol (the app opening, a reload, Vite's in development) gets a connection of its
  // own: one that has already been used is partway through a conversation the new page hasn't heard, and the desk
  // says some things (which channel its answers are on) only once. The page is told when the new one opens.
  ipcMain.handle("wing:tcpIsOpen", () => {
    if (!tcpOpen) return false;
    connectTcp();
    return false;
  });
  ipcMain.on("wing:tcpSend", (_e, bytes) => {
    if (!tcp || !tcpOpen) return;
    record("tcp-out", bytes);
    tcp.write(Buffer.from(bytes));
  });
  ipcMain.on("wing:send", (_e, bytes) => {
    if (!desk || !socket) return;
    record("out", bytes);
    socket.send(Buffer.from(bytes), oscPort(desk), desk.address, (e) => e && reportSocketError(e));
  });
  createWindow();
});

app.on("window-all-closed", () => {
  closeTcp();
  socket?.close();
  socket = null;
  capture?.end();
  app.quit();
});
