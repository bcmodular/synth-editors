// swift-tools-version: 6.0
// The parts of Kit Audition without a window: kits, flags, patterns and sound. They build and are tested on the Mac too.
import PackageDescription

let package = Package(
    name: "KitCore",
    platforms: [.iOS(.v18), .macOS(.v15)],
    products: [.library(name: "KitCore", targets: ["KitCore"])],
    targets: [
        .target(name: "KitCore", resources: [.process("Resources")]),
        .testTarget(name: "KitCoreTests", dependencies: ["KitCore"], resources: [.process("Resources")]),
    ]
)
