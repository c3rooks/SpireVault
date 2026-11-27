// swift-tools-version:6.0
//
// The read-only save-folder reader behind SpireVault Sync for Safari.
//
// SaveReader holds every rule about what may be listed or read; the Safari
// extension's native handler and the `savereader` command-line tool (used by
// the tests in ../tests) both answer through it, so the rules are tested once.

import PackageDescription

let package = Package(
    name: "SaveReader",
    platforms: [.macOS(.v13)],
    products: [
        .library(name: "SaveReader", targets: ["SaveReader"]),
        .executable(name: "savereader", targets: ["SaveReaderTool"]),
    ],
    targets: [
        .target(name: "SaveReader"),
        .executableTarget(name: "SaveReaderTool", dependencies: ["SaveReader"]),
        .testTarget(name: "SaveReaderTests", dependencies: ["SaveReader"]),
    ]
)
