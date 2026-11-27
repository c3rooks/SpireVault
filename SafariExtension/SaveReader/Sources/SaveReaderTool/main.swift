// savereader: the native side of SpireVault Sync for Safari, on the command line.
//
// Reads one JSON request per line on stdin and writes one JSON answer per line
// on stdout, through the same NativeEndpoint the Safari extension uses. The
// tests in ../../tests drive it to run lib/sync.js against a real folder
// through the exact rules the extension applies.
//
//   savereader [--root <game folder>]     default: ~/Library/Application Support/SlayTheSpire2

import Foundation
import SaveReader

let arguments = CommandLine.arguments
var policy = SaveFolderPolicy.standard()
if let index = arguments.firstIndex(of: "--root"), index + 1 < arguments.count {
    policy = SaveFolderPolicy(root: arguments[index + 1])
}
let endpoint = NativeEndpoint(reader: SaveFolderReader(policy: policy))

while let line = readLine(strippingNewline: true) {
    let message = try? JSONSerialization.jsonObject(with: Data(line.utf8))
    let reply = endpoint.handle(message)
    var data = (try? JSONSerialization.data(withJSONObject: reply)) ?? Data(#"{"ok":false,"reason":"failed"}"#.utf8)
    data.append(0x0A)
    FileHandle.standardOutput.write(data)
}
