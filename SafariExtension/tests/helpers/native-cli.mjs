// Runs the native side of the Safari extension as a child process: the
// `savereader` tool from SaveReader/, which answers through the same
// NativeEndpoint as SafariWebExtensionHandler. One JSON line out, one back.

import { spawn, execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createInterface } from "node:readline";

const PACKAGE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "SaveReader");
/** Outside the repo: it sits in iCloud Desktop, where build folders get offloaded. */
const SCRATCH = process.env.SAVEREADER_SCRATCH || join(homedir(), "Library", "Caches", "spirevault-safari", "savereader-build");

/** Builds the tool once (a few seconds when nothing changed) and returns its path. */
export function buildSaveReader() {
  if (process.env.SAVEREADER_BIN) return process.env.SAVEREADER_BIN;
  execFileSync("swift", ["build", "--package-path", PACKAGE, "--scratch-path", SCRATCH, "--product", "savereader"], { stdio: "ignore" });
  const bin = join(SCRATCH, "debug", "savereader");
  if (!existsSync(bin)) throw new Error(`savereader was not built at ${bin}`);
  return bin;
}

/**
 * @param {{ root?: string }} [options] the game folder; the real one when left out
 * @returns {{ send: (message: object) => Promise<any>, sent: object[], close: () => void }}
 */
export function startNative({ root } = {}) {
  const child = spawn(buildSaveReader(), root ? ["--root", root] : [], { stdio: ["pipe", "pipe", "inherit"] });
  /** @type {Array<(reply: any) => void>} */
  const waiting = [];
  const sent = [];
  createInterface({ input: child.stdout }).on("line", (line) => {
    const resolve = waiting.shift();
    if (resolve) resolve(JSON.parse(line));
  });
  return {
    sent,
    send(message) {
      sent.push(message);
      return new Promise((resolve) => {
        waiting.push(resolve);
        child.stdin.write(`${JSON.stringify(message)}\n`);
      });
    },
    close() {
      child.stdin.end();
    },
  };
}
