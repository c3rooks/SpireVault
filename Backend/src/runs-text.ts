/**
 * A player's stored copy (runs.ts) as text: one JSON document with one run on
 * each line, newest first.
 *
 * An upload brings a run or two and used to parse and write all the others
 * again, which for a library of 800 runs took the whole 10 ms a request may
 * use. On lines, only the runs an upload brings are ever parsed; the others
 * are carried over as the text they are. JSON.stringify never writes a raw
 * line break, so a line break is always the end of a run.
 */

const OPEN = '{"runs":[\n';
const BETWEEN = ",\n";
const CLOSE = "\n]";
const ID = '{"id":"';
const ENDED_AT = '"endedAt":"';
/** `history` is written without quotes or backslashes inside (runs.ts). */
const HISTORY = /,"history":"[^"\\]*"/;

/** The runs of a stored copy, each as its own JSON text; null when the copy is not written on lines. */
export function runLines(stored: string | null): string[] | null {
  if (!stored?.startsWith(OPEN)) return null;
  const end = stored.lastIndexOf(CLOSE);
  if (end <= OPEN.length) return end < 0 ? null : [];
  const lines = stored.slice(OPEN.length, end).split(BETWEEN);
  return lines.every((line) => line.startsWith(ID) && line.endsWith("}")) ? lines : null;
}

/** The whole document. `about` is what it says besides the runs. */
export function copyText(lines: string[], about: Record<string, unknown>): string {
  return `${OPEN}${lines.join(BETWEEN)}${CLOSE},${JSON.stringify(about).slice(1)}`;
}

/** The text between `start` and the next quote; "" when it is not there. A quote inside a JSON string is escaped, so `start` only matches a real field. */
function textAfter(line: string, start: string): string {
  const at = line.indexOf(start);
  return at < 0 ? "" : line.slice(at + start.length, line.indexOf('"', at + start.length));
}

export function idOfLine(line: string): string {
  const id = textAfter(line, ID);
  return id.includes("\\") ? (JSON.parse(line) as { id: string }).id : id;
}

/** When the run ended, in milliseconds; 0 when the line does not say. */
export const endOfLine = (line: string): number => Date.parse(textAfter(line, ENDED_AT)) || 0;

/** As many runs as fit in `max` characters: the oldest give up their history first, and only then their place. */
export function linesThatFit(lines: string[], max: number): string[] {
  let size = lines.reduce((sum, line) => sum + line.length + BETWEEN.length, 0);
  if (size <= max) return lines;
  const kept = [...lines];
  for (let i = kept.length - 1; i >= 0 && size > max; i--) {
    const thin = kept[i]!.replace(HISTORY, "");
    size -= kept[i]!.length - thin.length;
    kept[i] = thin;
  }
  while (size > max && kept.length > 1) size -= kept.pop()!.length + BETWEEN.length;
  return kept;
}
