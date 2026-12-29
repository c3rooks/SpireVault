/**
 * Reads files out of the installed Slay the Spire 1 jar (a plain zip) without
 * unpacking it. Only what build-sts1-cards.mjs needs: stored and deflated
 * entries, no encryption, no zip64.
 */

import { closeSync, existsSync, openSync, readSync, fstatSync } from "node:fs";
import { inflateRawSync } from "node:zlib";
import { homedir } from "node:os";
import { join } from "node:path";

const END_OF_DIRECTORY = 0x06054b50;
const DIRECTORY_ENTRY = 0x02014b50;
const MAX_COMMENT = 0xffff;
const END_RECORD_SIZE = 22;
const LOCAL_HEADER_SIZE = 30;
const DEFLATED = 8;

/** Where Steam puts the game on a Mac; STS1_JAR points anywhere else. */
export function defaultJarPath() {
  return process.env.STS1_JAR || join(
    homedir(),
    "Library/Application Support/Steam/steamapps/common/SlayTheSpire",
    "SlayTheSpire.app/Contents/Resources/desktop-1.0.jar",
  );
}

function readAt(fd, position, length) {
  const buffer = Buffer.alloc(length);
  readSync(fd, buffer, 0, length, position);
  return buffer;
}

function readDirectory(fd) {
  const { size } = fstatSync(fd);
  const tailLength = Math.min(size, END_RECORD_SIZE + MAX_COMMENT);
  const tail = readAt(fd, size - tailLength, tailLength);
  let end = tail.length - END_RECORD_SIZE;
  while (end >= 0 && tail.readUInt32LE(end) !== END_OF_DIRECTORY) end -= 1;
  if (end < 0) throw new Error("not a zip file (no end-of-directory record)");
  const directory = readAt(fd, tail.readUInt32LE(end + 16), tail.readUInt32LE(end + 12));
  const entries = new Map();
  let at = 0;
  while (at + 46 <= directory.length && directory.readUInt32LE(at) === DIRECTORY_ENTRY) {
    const nameLength = directory.readUInt16LE(at + 28);
    const name = directory.toString("utf8", at + 46, at + 46 + nameLength);
    entries.set(name, {
      method: directory.readUInt16LE(at + 10),
      packedSize: directory.readUInt32LE(at + 20),
      offset: directory.readUInt32LE(at + 42),
    });
    at += 46 + nameLength + directory.readUInt16LE(at + 30) + directory.readUInt16LE(at + 32);
  }
  return entries;
}

/** Opens the jar: `names()`, `has(name)`, `read(name)` (Buffer), `json(name)`, `close()`. */
export function openJar(path = defaultJarPath()) {
  if (!existsSync(path)) throw new Error(`game jar not found at ${path} (set STS1_JAR)`);
  const fd = openSync(path, "r");
  const entries = readDirectory(fd);
  const read = (name) => {
    const entry = entries.get(name);
    if (!entry) throw new Error(`${name} is not in the jar`);
    const header = readAt(fd, entry.offset, LOCAL_HEADER_SIZE);
    const start = entry.offset + LOCAL_HEADER_SIZE + header.readUInt16LE(26) + header.readUInt16LE(28);
    const packed = readAt(fd, start, entry.packedSize);
    return entry.method === DEFLATED ? inflateRawSync(packed) : packed;
  };
  return {
    names: () => [...entries.keys()],
    has: (name) => entries.has(name),
    read,
    json: (name) => JSON.parse(read(name).toString("utf8").replace(/^\uFEFF/, "")),
    close: () => closeSync(fd),
  };
}
