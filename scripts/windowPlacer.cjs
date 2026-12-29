// The window placer (apps/h12/native/WindowPlacer.swift): a small background app that puts the makers' apps' windows
// on the editor screen. Built on this computer with Xcode's Swift compiler, and only when its source changes: macOS
// forgets its Accessibility permission with each new build. The H12 app asks for it when it opens a maker's app.
const { execFile } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { promisify } = require("node:util");

const run = promisify(execFile);
const NAME = "Synth Window Placer";
const ID = "com.bcmodular.synthwindowplacer";
const SOURCE = path.resolve(__dirname, "..", "apps", "h12", "native", "WindowPlacer.swift");
const DIR = path.join(os.homedir(), "Library", "Application Support", "synth-editors");
const APP = path.join(DIR, `${NAME}.app`);
const BUILT_FROM = path.join(DIR, "window-placer.sha256"); // the source it was built from

const PLIST = `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>${ID}</string>
<key>CFBundleName</key><string>${NAME}</string>
<key>CFBundleExecutable</key><string>${NAME}</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>LSUIElement</key><true/>
</dict></plist>
`;

const sourceHash = () => crypto.createHash("sha256").update(fs.readFileSync(SOURCE)).digest("hex");

function isCurrent(hash) {
  try {
    return fs.existsSync(APP) && fs.readFileSync(BUILT_FROM, "utf8") === hash;
  } catch {
    return false;
  }
}

async function build(hash) {
  const incoming = fs.mkdtempSync(path.join(DIR, "build-"));
  try {
    const app = path.join(incoming, `${NAME}.app`);
    const bin = path.join(app, "Contents", "MacOS");
    fs.mkdirSync(bin, { recursive: true });
    fs.writeFileSync(path.join(app, "Contents", "Info.plist"), PLIST);
    await run("swiftc", ["-O", SOURCE, "-o", path.join(bin, NAME)]);
    await run("codesign", ["--force", "--sign", "-", app]);
    fs.rmSync(APP, { recursive: true, force: true });
    fs.renameSync(app, APP);
    fs.writeFileSync(BUILT_FROM, hash);
  } finally {
    fs.rmSync(incoming, { recursive: true, force: true });
  }
}

// The placer's path, built first if it's missing or its source has changed.
async function readyPlacer() {
  const hash = sourceHash();
  fs.mkdirSync(DIR, { recursive: true });
  if (!isCurrent(hash)) await build(hash);
  return APP;
}

module.exports = { readyPlacer };
