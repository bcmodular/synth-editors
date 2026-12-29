// Puts another app's windows on a named screen: maximised, or centred if the app's window has a fixed size. The H12
// app runs it for the makers' apps (electron/makersApps.cjs), which can't be told where to open as our editors can.
//
//   open -n -g -a "Synth Window Placer.app" --args <bundle id> <part of the screen's name>
//
// Moving another app's windows needs the Accessibility permission. macOS ties that to this program's exact build (it
// has no signing certificate), so it's an app of its own, rebuilt only when this file changes (scripts/windowPlacer.cjs):
// the H12 app's own permission would go at every rebuild. Without it, macOS asks, and this waits a while for the answer.
import AppKit
import ApplicationServices

let tick = 0.25
let permissionWait = 120.0
let windowWait = 30.0 // for the app to start and show a window
let settle = 4.0 // how long the windows must stay put: an app may show a splash first, or move its own window
let passes = 2 // every window twice: just after changing screens, macOS can still cut its size to the old one
let triesPerWindow = 5
let smallest = CGFloat(300) // anything smaller is a tool window or a message

func fail(_ message: String) -> Never {
  FileHandle.standardError.write(Data("\(message)\n".utf8))
  exit(1)
}

// The screen's area without the menu bar and the Dock, in Accessibility's coordinates (from the top left of the main screen).
func area(ofScreenNamed name: String) -> CGRect? {
  guard let main = NSScreen.screens.first,
    let screen = NSScreen.screens.first(where: { $0.localizedName.localizedCaseInsensitiveContains(name) })
  else { return nil }
  let v = screen.visibleFrame
  return CGRect(x: v.minX, y: main.frame.maxY - v.maxY, width: v.width, height: v.height)
}

func attribute(_ element: AXUIElement, _ name: String) -> CFTypeRef? {
  var value: CFTypeRef?
  return AXUIElementCopyAttributeValue(element, name as CFString, &value) == .success ? value : nil
}

func frame(of window: AXUIElement) -> CGRect? {
  guard let p = attribute(window, kAXPositionAttribute), let s = attribute(window, kAXSizeAttribute) else { return nil }
  var frame = CGRect.zero
  AXValueGetValue(p as! AXValue, .cgPoint, &frame.origin)
  AXValueGetValue(s as! AXValue, .cgSize, &frame.size)
  return frame
}

func move(_ window: AXUIElement, to origin: CGPoint) {
  var origin = origin
  AXUIElementSetAttributeValue(window, kAXPositionAttribute as CFString, AXValueCreate(.cgPoint, &origin)!)
}

func resize(_ window: AXUIElement, to size: CGSize) {
  var size = size
  AXUIElementSetAttributeValue(window, kAXSizeAttribute as CFString, AXValueCreate(.cgSize, &size)!)
}

func canResize(_ window: AXUIElement) -> Bool {
  var settable = DarwinBoolean(false)
  return AXUIElementIsAttributeSettable(window, kAXSizeAttribute as CFString, &settable) == .success && settable.boolValue
}

func centred(_ size: CGSize, in area: CGRect) -> CGPoint {
  CGPoint(x: (area.minX + max(0, (area.width - size.width) / 2)).rounded(),
    y: (area.minY + max(0, (area.height - size.height) / 2)).rounded())
}

// The app's own windows: no messages, nothing small, and none in full screen (macOS keeps those in place).
func isPlaceable(_ window: AXUIElement) -> Bool {
  let subrole = attribute(window, kAXSubroleAttribute) as? String
  guard subrole != kAXDialogSubrole, subrole != kAXSystemDialogSubrole, let f = frame(of: window) else { return false }
  return f.width >= smallest && f.height >= smallest && attribute(window, "AXFullScreen") as? Bool != true
}

func windows(of bundle: String) -> [AXUIElement] {
  NSRunningApplication.runningApplications(withBundleIdentifier: bundle).flatMap { app in
    attribute(AXUIElementCreateApplication(app.processIdentifier), kAXWindowsAttribute) as? [AXUIElement] ?? []
  }
}

func place(_ window: AXUIElement, in area: CGRect) {
  AXUIElementSetAttributeValue(window, kAXMinimizedAttribute as CFString, kCFBooleanFalse)
  guard canResize(window) else { return move(window, to: centred(frame(of: window)?.size ?? .zero, in: area)) }
  move(window, to: area.origin) // first, as macOS keeps a window's size to the screen it's on
  resize(window, to: area.size)
  move(window, to: area.origin)
}

func waitForPermission() -> Bool {
  let prompt = [kAXTrustedCheckOptionPrompt.takeUnretainedValue(): true] as CFDictionary
  if AXIsProcessTrustedWithOptions(prompt) { return true }
  let end = Date() + permissionWait
  while Date() < end {
    Thread.sleep(forTimeInterval: 1)
    if AXIsProcessTrusted() { return true }
  }
  return false
}

// Places each window as it appears, and again if the app moves it, until they have all stayed put for a while.
func placeAll(of bundle: String, in area: CGRect) -> Bool {
  var placed: [(window: AXUIElement, at: CGRect?, tries: Int)] = []
  let end = Date() + windowWait
  var lastMove: Date?
  while Date() < end {
    for window in windows(of: bundle) where isPlaceable(window) {
      let i = placed.firstIndex { CFEqual($0.window, window) }
      let tries = i.map { placed[$0].tries } ?? 0
      let done = tries >= passes && i.map { placed[$0].at } == frame(of: window)
      if done || tries >= triesPerWindow { continue }
      place(window, in: area)
      let now = (window: window, at: frame(of: window), tries: tries + 1)
      if let i { placed[i] = now } else { placed.append(now) }
      lastMove = Date()
    }
    if let lastMove, Date().timeIntervalSince(lastMove) > settle { return true }
    Thread.sleep(forTimeInterval: tick)
  }
  return lastMove != nil
}

let args = CommandLine.arguments
guard args.count == 3 else { fail("Usage: <bundle id> <part of the screen's name>") }
guard let target = area(ofScreenNamed: args[2]) else { fail("No screen called \(args[2])") }
guard waitForPermission() else { fail("No Accessibility permission") }
guard placeAll(of: args[1], in: target) else { fail("\(args[1]) showed no window") }
