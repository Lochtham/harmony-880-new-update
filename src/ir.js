// SPDX-License-Identifier: GPL-3.0-or-later
// Turns infrared codes into what an 880 stores: a carrier period in nanoseconds and pulse lengths in microseconds, marks
// positive and spaces negative. `once` is what a tap sends, `held` repeats for as long as the key stays down. Protocols
// that flip a bit on every press also have a `second` form, and the remote takes the two in turns.
// Protocol names, the bit order and the way numbers are written follow flipperzero-firmware (GPL-3.0).
const total = (seq) => seq.reduce((n, d) => n + Math.abs(d), 0);
const low = (n, count) => Array.from({ length: count }, (_, i) => Math.floor(n / 2 ** i) % 2); // lowest bit first
const high = (n, count) => low(n, count).reverse();
const not = (n, count) => 2 ** count - 1 - (n % 2 ** count);

/** Fills a frame up with silence until `length`, so that the next one starts on time. */
const frame = (seq, length) => {
  const rest = Math.max(length - total(seq), 15000);
  return seq.at(-1) < 0 ? [...seq.slice(0, -1), seq.at(-1) - rest] : [...seq, -rest];
};
/** One mark per bit, and the space after it says which bit it is. */
const pulseDistance = (lead, bits, mark, zero, one) => [
  ...lead,
  ...bits.flatMap((bit) => [mark, -(bit ? one : zero)]),
  mark,
];
/** Joins neighbours of the same kind and drops a space at the start. */
const merge = (halves) => {
  const out = [];
  for (const d of halves) {
    if (out.length && Math.sign(out.at(-1)) === Math.sign(d)) out[out.length - 1] += d;
    else if (out.length || d > 0) out.push(d);
  }
  return out;
};

const nec = (bits) => ({
  hertz: 38000,
  once: frame(pulseDistance([9000, -4500], bits, 562, 562, 3 * 562), 108000),
  held: frame([9000, -2250, 562], 108000),
});
const sony = (addressBits) => (a, c) => {
  const bits = [...low(c, 7), ...low(a, addressBits)];
  const one = frame([2400, ...bits.flatMap((bit) => [-600, bit ? 1200 : 600])], 45000);
  return { hertz: 40000, once: [...one, ...one, ...one], held: one }; // Sony devices want a code three times
};
const rc5 = (second) => (a, c) => {
  const make = (flip) =>
    frame(
      merge([1, second, flip, ...high(a, 5), ...high(c, 6)].flatMap((b) => (b ? [-889, 889] : [889, -889]))),
      113778,
    );
  return { hertz: 36000, once: make(0), held: make(0), second: make(1) };
};
const rc6 = (a, c) => {
  const make = (flip) => {
    const bits = [1, 0, 0, 0, flip, ...high(a, 8), ...high(c, 8)];
    const half = (i) => (i === 4 ? 889 : 444);
    const halves = bits.flatMap((b, i) => (b ? [half(i), -half(i)] : [-half(i), half(i)]));
    return frame(merge([2666, -889, ...halves]), 107000);
  };
  return { hertz: 36000, once: make(0), held: make(0), second: make(1) };
};
const samsung = (a, c) => {
  const bits = [...low(a, 8), ...low(a, 8), ...low(c, 8), ...low(not(c, 8), 8)];
  const once = frame(pulseDistance([4500, -4500], bits, 562, 562, 3 * 562), 108000);
  return { hertz: 38000, once, held: once };
};
const kaseikyo = (a, c) => {
  const vendor = Math.floor(a / 256) % 65536;
  const [v0, v1] = [vendor & 255, vendor >> 8];
  const parity = ((v0 ^ v1) & 15) ^ ((v0 ^ v1) >> 4);
  const d2 = parity | (((a >> 4) & 15) << 4);
  const d3 = (a & 15) | ((c & 15) << 4);
  const d4 = ((Math.floor(a / 2 ** 24) & 3) << 6) | ((c >> 4) & 63);
  const bits = [v0, v1, d2, d3, d4, d2 ^ d3 ^ d4].flatMap((n) => low(n, 8));
  const once = frame(pulseDistance([3456, -1728], bits, 432, 432, 1296), 130000);
  return { hertz: 36700, once, held: once };
};
const rca = (a, c) => {
  const bits = [...low(a, 4), ...low(c, 8), ...low(not(a, 4), 4), ...low(not(c, 8), 8)];
  const one = frame(pulseDistance([4000, -4000], bits, 500, 1000, 2000), 64000);
  return { hertz: 56000, once: [...one, ...one], held: one };
};
const pioneer = (a, c) => {
  const bits = [...low(a, 8), ...low(not(a, 8), 8), ...low(c, 8), ...low(not(c, 8), 8), 0];
  const one = frame(pulseDistance([8500, -4225], bits, 500, 500, 1500), 90000);
  return { hertz: 40000, once: [...one, ...one], held: one };
};

// address bytes, command bytes, and what makes the frame out of the two numbers
const PROTOCOLS = {
  NEC: [1, 1, (a, c) => nec([...low(a, 8), ...low(not(a, 8), 8), ...low(c, 8), ...low(not(c, 8), 8)])],
  NECext: [2, 2, (a, c) => nec([...low(a, 16), ...low(c, 16)])],
  NEC42: [2, 1, (a, c) => nec([...low(a, 13), ...low(not(a, 13), 13), ...low(c, 8), ...low(not(c, 8), 8)])],
  NEC42ext: [4, 2, (a, c) => nec([...low(a, 26), ...low(c, 16)])],
  Samsung32: [1, 1, samsung],
  RC5: [1, 1, rc5(1)],
  RC5X: [1, 1, rc5(0)],
  RC6: [1, 1, rc6],
  SIRC: [1, 1, sony(5)],
  SIRC15: [1, 1, sony(8)],
  SIRC20: [2, 1, sony(13)],
  Kaseikyo: [4, 2, kaseikyo],
  RCA: [1, 1, rca],
  Pioneer: [1, 1, pioneer],
};
export const protocols = Object.keys(PROTOCOLS);

/** The number in hex bytes, lowest byte first. */
const readHex = (text, atLeast, what) => {
  const parts = String(text ?? '')
    .trim()
    .split(/\s+/);
  if (parts.length > 4 || !parts.every((p) => /^[0-9a-f]{2}$/i.test(p)))
    throw new Error(`${what} must be hex bytes, such as "04" or "04 FB"`);
  if (parts.length < atLeast) throw new Error(`${what} needs ${atLeast} bytes`);
  return parts.reduce((n, p, i) => n + parseInt(p, 16) * 256 ** i, 0);
};
const period = (hertz) => Math.floor(1e9 / hertz);

/** A learned Pronto code, "0000 006D 0022 0002 ...". */
function readPronto(text) {
  const words = String(text).trim().split(/\s+/);
  const w = words.map((x) => (/^[0-9a-f]{4}$/i.test(x) ? parseInt(x, 16) : NaN));
  if (w[0] !== 0 || !w[1] || w.some(Number.isNaN) || w.length < 6 || w.length !== 4 + 2 * (w[2] + w[3]))
    throw new Error('this is not a learned Pronto code');
  const cycle = w[1] * 0.241246; // microseconds
  const pulses = (from, pairs) =>
    w.slice(from, from + 2 * pairs).map((n, i) => (i % 2 ? -1 : 1) * Math.max(1, Math.round(n * cycle)));
  const once = pulses(4, w[2]);
  const held = pulses(4 + 2 * w[2], w[3]);
  return { period: Math.round(cycle * 1000), once: once.length ? once : held, held: held.length ? held : undefined };
}

/**
 * A code from a layout file, in one of these forms:
 * { "protocol": "NEC", "address": "04", "command": "08" }, with the lowest byte first,
 * { "pronto": "0000 006D ..." }, or
 * { "frequency": 38000, "timings": [9000, 4500, ...], "repeat": true }, on and off times taking turns, starting with on.
 */
export function encode(code) {
  if (code.pronto !== undefined) return readPronto(code.pronto);
  if (code.protocol !== undefined) {
    if (!Object.hasOwn(PROTOCOLS, code.protocol))
      throw new Error(`the protocol ${code.protocol} is not known here (known: ${protocols.join(', ')})`);
    const [addressBytes, commandBytes, make] = PROTOCOLS[code.protocol];
    const { hertz, ...forms } = make(
      readHex(code.address, addressBytes, 'the address'),
      readHex(code.command, commandBytes, 'the command'),
    );
    return { period: period(hertz), ...forms };
  }
  const { frequency = 38000, timings, repeat = false } = code;
  if (!Array.isArray(timings) || timings.length < 2)
    throw new Error('a code needs a "protocol", a "pronto" text or a list of "timings"');
  if (!(frequency >= 20000 && frequency <= 500000))
    throw new Error('the frequency must be between 20000 and 500000 Hz');
  if (timings.length > 1000) throw new Error('at most 1000 timings');
  if (timings.some((t) => !Number.isFinite(t) || Math.abs(t) < 30))
    throw new Error('every timing must be 30 microseconds or more');
  const seq = timings.map((t, i) => (i % 2 ? -Math.abs(t) : Math.abs(t)));
  if (seq.length % 2) seq.push(-40000);
  return { period: period(frequency), once: seq, held: repeat ? seq : undefined };
}

/** Reads the codes out of a Flipper Zero .ir file: { codes: { name: code }, skipped: [name] }. */
export function parseFlipper(text) {
  const codes = {};
  const skipped = [];
  for (const block of text.split(/^#.*$/m)) {
    const field = (name) => new RegExp(`^${name}:[ \\t]*(.*?)[ \\t\\r]*$`, 'm').exec(block)?.[1];
    const name = field('name');
    if (!name) continue;
    const isRaw = field('type') === 'raw';
    const code = isRaw
      ? { frequency: Number(field('frequency')), timings: (field('data') ?? '').split(/\s+/).map(Number) }
      : { protocol: field('protocol'), address: field('address'), command: field('command') };
    try {
      encode(code);
      codes[name] = code;
    } catch {
      skipped.push(name);
    }
  }
  return { codes, skipped };
}

/** Reads codes out of a pasted text or a file: a Flipper Zero file, or lines with a name and a learned Pronto code. */
export function parseCodes(text) {
  const found = parseFlipper(text);
  if (Object.keys(found.codes).length || found.skipped.length) return found;
  const codes = {};
  for (const line of text.split('\n')) {
    const m = /^\s*(.*?)[:=,;\t ]*\b(0000(?:\s+[0-9a-f]{4}){5,})\s*$/i.exec(line);
    if (!m) continue;
    const name = m[1].trim() || `Button ${Object.keys(codes).length + 1}`;
    encode({ pronto: m[2] });
    codes[name] = { pronto: m[2] };
  }
  return { codes, skipped: [] };
}
