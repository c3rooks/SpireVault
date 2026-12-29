/**
 * Runs the small part of Java bytecode that Slay the Spire 1's card classes
 * use to describe themselves. A card's cost, type, rarity and numbers exist
 * only in its constructor and its upgrade() method, so build-sts1-cards.mjs
 * runs those two methods here instead of guessing at them with patterns.
 *
 * Classes the host supplies ("natives") answer with plain JavaScript; a call
 * to anything else gives back an opaque value. Opaque values may be passed
 * around and dropped, but doing arithmetic on one or branching on one throws,
 * so an unsupported card fails the build rather than getting a wrong number.
 */

const CONSTANT = Object.freeze({
  UTF8: 1, INTEGER: 3, FLOAT: 4, LONG: 5, DOUBLE: 6, CLASS: 7, STRING: 8,
  FIELD: 9, METHOD: 10, INTERFACE_METHOD: 11, NAME_AND_TYPE: 12, METHOD_HANDLE: 15, METHOD_TYPE: 16, INVOKE_DYNAMIC: 18,
});
const ACC_STATIC = 0x0008;
const MAX_STEPS = 20000;

/** A value from code this interpreter does not run. */
export class Opaque {
  constructor(label) { this.label = label; }
}

/** An enum constant, e.g. AbstractCard$CardType.ATTACK. */
export class EnumValue {
  constructor(type, name) { this.type = type; this.name = name; }
}

function readConstants(buffer, start) {
  const count = buffer.readUInt16BE(start);
  const pool = new Array(count);
  let at = start + 2;
  for (let i = 1; i < count; i += 1) {
    const tag = buffer[at];
    switch (tag) {
      case CONSTANT.UTF8: {
        const length = buffer.readUInt16BE(at + 1);
        pool[i] = buffer.toString("utf8", at + 3, at + 3 + length);
        at += 3 + length;
        break;
      }
      case CONSTANT.INTEGER: pool[i] = buffer.readInt32BE(at + 1); at += 5; break;
      case CONSTANT.FLOAT: pool[i] = buffer.readFloatBE(at + 1); at += 5; break;
      case CONSTANT.LONG: pool[i] = Number(buffer.readBigInt64BE(at + 1)); at += 9; i += 1; break;
      case CONSTANT.DOUBLE: pool[i] = buffer.readDoubleBE(at + 1); at += 9; i += 1; break;
      case CONSTANT.CLASS: case CONSTANT.STRING: case CONSTANT.METHOD_TYPE:
        pool[i] = { tag, ref: buffer.readUInt16BE(at + 1) }; at += 3; break;
      case CONSTANT.METHOD_HANDLE: at += 4; break;
      case CONSTANT.FIELD: case CONSTANT.METHOD: case CONSTANT.INTERFACE_METHOD: case CONSTANT.NAME_AND_TYPE: case CONSTANT.INVOKE_DYNAMIC:
        pool[i] = { tag, a: buffer.readUInt16BE(at + 1), b: buffer.readUInt16BE(at + 3) }; at += 5; break;
      default: throw new Error(`unknown constant tag ${tag}`);
    }
  }
  return { pool, end: at };
}

/** Name, superclass and method bodies of one .class file. */
export function parseClass(buffer) {
  if (buffer.readUInt32BE(0) !== 0xcafebabe) throw new Error("not a class file");
  const { pool, end } = readConstants(buffer, 8);
  const className = (index) => pool[pool[index].ref];
  let at = end + 2;
  const name = className(buffer.readUInt16BE(at));
  const superIndex = buffer.readUInt16BE(at + 2);
  at += 4;
  at += 2 + buffer.readUInt16BE(at) * 2;
  const skipAttributes = (visit) => {
    const count = buffer.readUInt16BE(at);
    at += 2;
    for (let i = 0; i < count; i += 1) {
      const attribute = pool[buffer.readUInt16BE(at)];
      const length = buffer.readUInt32BE(at + 2);
      visit?.(attribute, at + 6);
      at += 6 + length;
    }
  };
  const fieldCount = buffer.readUInt16BE(at);
  at += 2;
  for (let i = 0; i < fieldCount; i += 1) { at += 6; skipAttributes(); }
  const methods = new Map();
  const methodCount = buffer.readUInt16BE(at);
  at += 2;
  for (let i = 0; i < methodCount; i += 1) {
    const access = buffer.readUInt16BE(at);
    const key = pool[buffer.readUInt16BE(at + 2)] + pool[buffer.readUInt16BE(at + 4)];
    at += 6;
    skipAttributes((attribute, start) => {
      if (attribute !== "Code") return;
      const length = buffer.readUInt32BE(start + 4);
      methods.set(key, { isStatic: (access & ACC_STATIC) !== 0, code: buffer.subarray(start + 8, start + 8 + length) });
    });
  }
  const member = (index) => {
    const { a, b } = pool[index];
    return { owner: className(a), name: pool[pool[b].a], type: pool[pool[b].b] };
  };
  const constant = (index) => {
    const value = pool[index];
    if (typeof value === "number") return value;
    return value.tag === CONSTANT.STRING ? pool[value.ref] : new Opaque(`class ${pool[value.ref]}`);
  };
  return { name, superName: superIndex ? className(superIndex) : null, methods, member, constant, className };
}

function parameterCount(type) {
  const list = type.slice(1, type.indexOf(")"));
  return list.match(/\[*(?:L[^;]+;|[A-Z])/g)?.length ?? 0;
}

const defaultFor = (type) => (/^[BCDFIJSZ]$/.test(type) ? 0 : null);

/**
 * @param {{ load: (name: string) => Buffer | null, natives: {
 *   ownsClass: (name: string) => boolean,
 *   getStatic: (member: object) => unknown,
 *   call: (member: object, self: unknown, args: unknown[]) => { value: unknown } | null } }} host
 */
export function createMachine({ load, natives }) {
  const classes = new Map();
  const statics = new Map();
  let steps = 0;

  const classFor = (name) => {
    if (!classes.has(name)) {
      const bytes = natives.ownsClass(name) ? null : load(name);
      const parsed = bytes ? parseClass(bytes) : null;
      classes.set(name, parsed);
      if (parsed) {
        statics.set(name, new Map());
        const init = parsed.methods.get("<clinit>()V");
        if (init) run(parsed, init, []);
      }
    }
    return classes.get(name);
  };

  /** The class (or superclass) that has code for a method, or null when only the host does. */
  const resolve = (startName, key) => {
    for (let name = startName; name; ) {
      const parsed = classFor(name);
      if (!parsed) return null;
      const method = parsed.methods.get(key);
      if (method) return { parsed, method };
      name = parsed.superName;
    }
    return null;
  };

  const invoke = (member, self, args, isVirtual) => {
    const start = isVirtual && self?.className ? self.className : member.owner;
    const found = resolve(start, member.name + member.type);
    if (found) return run(found.parsed, found.method, self === undefined ? args : [self, ...args]);
    const answer = natives.call(member, self, args);
    return answer ? answer.value : new Opaque(`${member.owner}.${member.name}`);
  };

  const number = (value, where) => {
    if (typeof value === "number") return value;
    throw new Error(`${where}: needs a number, got ${value instanceof Opaque ? value.label : String(value)}`);
  };

  function run(parsed, method, args) {
    const { code } = method;
    const locals = [...args];
    const stack = [];
    let pc = 0;
    const where = () => `${parsed.name}@${pc}`;
    const pop = () => stack.pop();
    const popNumber = () => number(stack.pop(), where());
    const binary = (fn) => { const b = popNumber(); const a = popNumber(); stack.push(fn(a, b)); };
    const branch = (taken) => { pc += taken ? code.readInt16BE(pc + 1) : 3; };
    const known = (value) => {
      if (value instanceof Opaque) throw new Error(`${where()}: branches on ${value.label}`);
      return value ?? null;
    };
    for (;;) {
      steps += 1;
      if (steps > MAX_STEPS) throw new Error(`${where()}: too many steps`);
      const op = code[pc];
      if (op === 0) { pc += 1; continue; }
      if (op === 1) { stack.push(null); pc += 1; continue; }
      if (op >= 2 && op <= 8) { stack.push(op - 3); pc += 1; continue; }
      if (op >= 9 && op <= 10) { stack.push(op - 9); pc += 1; continue; }
      if (op >= 11 && op <= 13) { stack.push(op - 11); pc += 1; continue; }
      if (op >= 14 && op <= 15) { stack.push(op - 14); pc += 1; continue; }
      if (op >= 26 && op <= 45) { stack.push(locals[(op - 26) % 4]); pc += 1; continue; }
      if (op >= 59 && op <= 78) { locals[(op - 59) % 4] = pop(); pc += 1; continue; }
      switch (op) {
        case 16: stack.push(code.readInt8(pc + 1)); pc += 2; break;
        case 17: stack.push(code.readInt16BE(pc + 1)); pc += 3; break;
        case 18: stack.push(parsed.constant(code[pc + 1])); pc += 2; break;
        case 19: case 20: stack.push(parsed.constant(code.readUInt16BE(pc + 1))); pc += 3; break;
        case 21: case 22: case 23: case 24: case 25: stack.push(locals[code[pc + 1]]); pc += 2; break;
        case 50: { const i = popNumber(); const list = pop(); stack.push(Array.isArray(list) ? list[i] : new Opaque("array item")); pc += 1; break; }
        case 54: case 55: case 56: case 57: case 58: locals[code[pc + 1]] = pop(); pc += 2; break;
        case 83: { const value = pop(); const i = popNumber(); const list = pop(); if (Array.isArray(list)) list[i] = value; pc += 1; break; }
        case 87: pop(); pc += 1; break;
        case 89: stack.push(stack.at(-1)); pc += 1; break;
        case 90: { const a = pop(); const b = pop(); stack.push(a, b, a); pc += 1; break; }
        case 92: stack.push(stack.at(-2), stack.at(-1)); pc += 1; break;
        case 96: binary((a, b) => (a + b) | 0); pc += 1; break;
        case 98: binary((a, b) => Math.fround(a + b)); pc += 1; break;
        case 100: binary((a, b) => (a - b) | 0); pc += 1; break;
        case 104: binary(Math.imul); pc += 1; break;
        case 106: binary((a, b) => Math.fround(a * b)); pc += 1; break;
        case 108: binary((a, b) => Math.trunc(a / b)); pc += 1; break;
        case 110: binary((a, b) => Math.fround(a / b)); pc += 1; break;
        case 116: stack.push(-popNumber() | 0); pc += 1; break;
        case 132: locals[code[pc + 1]] = (number(locals[code[pc + 1]], where()) + code.readInt8(pc + 2)) | 0; pc += 3; break;
        case 134: pc += 1; break; // i2f
        case 139: stack.push(Math.trunc(popNumber())); pc += 1; break; // f2i
        case 153: branch(popNumber() === 0); break;
        case 154: branch(popNumber() !== 0); break;
        case 155: branch(popNumber() < 0); break;
        case 156: branch(popNumber() >= 0); break;
        case 157: branch(popNumber() > 0); break;
        case 158: branch(popNumber() <= 0); break;
        case 159: { const b = popNumber(); branch(popNumber() === b); break; }
        case 160: { const b = popNumber(); branch(popNumber() !== b); break; }
        case 161: { const b = popNumber(); branch(popNumber() < b); break; }
        case 162: { const b = popNumber(); branch(popNumber() >= b); break; }
        case 163: { const b = popNumber(); branch(popNumber() > b); break; }
        case 164: { const b = popNumber(); branch(popNumber() <= b); break; }
        case 165: case 166: {
          const [b, a] = [known(pop()), known(pop())];
          const same = a === b || (a instanceof EnumValue && b instanceof EnumValue && a.type === b.type && a.name === b.name);
          branch(op === 165 ? same : !same);
          break;
        }
        case 167: branch(true); break;
        case 172: case 174: case 176: return pop();
        case 177: return undefined;
        case 178: {
          const field = parsed.member(code.readUInt16BE(pc + 1));
          const owner = classFor(field.owner);
          stack.push(owner ? statics.get(field.owner).get(field.name) ?? defaultFor(field.type) : natives.getStatic(field));
          pc += 3;
          break;
        }
        case 179: {
          const field = parsed.member(code.readUInt16BE(pc + 1));
          statics.get(field.owner)?.set(field.name, pop());
          pc += 3;
          break;
        }
        case 180: {
          const field = parsed.member(code.readUInt16BE(pc + 1));
          const self = pop();
          const fields = self?.fields;
          stack.push(fields ? fields[field.name] ?? defaultFor(field.type) : new Opaque(`${field.owner}.${field.name}`));
          pc += 3;
          break;
        }
        case 181: {
          const field = parsed.member(code.readUInt16BE(pc + 1));
          const value = pop();
          const self = pop();
          if (self?.fields) self.fields[field.name] = value;
          pc += 3;
          break;
        }
        case 182: case 183: case 184: case 185: {
          const member = parsed.member(code.readUInt16BE(pc + 1));
          const count = parameterCount(member.type);
          const args2 = count ? stack.splice(-count) : [];
          const self = op === 184 ? undefined : pop();
          const value = invoke(member, self, args2, op === 182 || op === 185);
          if (!member.type.endsWith(")V")) stack.push(value);
          pc += op === 185 ? 5 : 3;
          break;
        }
        case 187: stack.push({ className: parsed.className(code.readUInt16BE(pc + 1)), fields: {} }); pc += 3; break;
        case 188: case 189: stack.push(new Array(popNumber()).fill(null)); pc += op === 188 ? 2 : 3; break;
        case 190: { const list = pop(); stack.push(Array.isArray(list) ? list.length : new Opaque("array length")); pc += 1; break; }
        case 192: pc += 3; break; // checkcast
        case 198: branch(known(pop()) === null); break;
        case 199: branch(known(pop()) !== null); break;
        default: throw new Error(`${where()}: bytecode ${op} is not supported`);
      }
    }
  }

  return {
    classFor,
    /** `new Name()`: the object after its no-argument constructor ran. */
    create(name) {
      steps = 0;
      const self = { className: name, fields: {} };
      invoke({ owner: name, name: "<init>", type: "()V" }, self, [], false);
      return self;
    },
    /** Calls a no-argument method on an object made by create(). */
    call(self, name, type) {
      steps = 0;
      return invoke({ owner: self.className, name, type }, self, [], true);
    },
  };
}
