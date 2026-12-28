// SPDX-License-Identifier: GPL-3.0-or-later
// Turns infrared codes into what an 880 stores: a carrier period in nanoseconds and pulse lengths in microseconds, marks
// positive and spaces negative. `once` is what a tap sends, `held` repeats for as long as the key stays down.
const UNIT = 562;
const FRAME = 108000; // a frame starts every 108 ms while a key is held
const PERIOD_38K = 26315;

const total = (seq) => seq.reduce((n, d) => n + Math.abs(d), 0);
const rest = (seq) => -Math.max(20000, FRAME - total(seq));

function pulseDistance(lead, bytes) {
  const seq = [...lead];
  for (const byte of bytes) for (let bit = 0; bit < 8; bit++) seq.push(UNIT, (byte >> bit) & 1 ? -3 * UNIT : -UNIT);
  seq.push(UNIT);
  return seq;
}
const nec = (bytes) => {
  const frame = pulseDistance([9000, -4500], bytes);
  const repeat = [9000, -2250, UNIT];
  return { period: PERIOD_38K, once: [...frame, rest(frame)], held: [...repeat, rest(repeat)] };
};

const PROTOCOLS = {
  NEC: (a, c) => nec([a[0], ~a[0] & 255, c[0], ~c[0] & 255]),
  NECext: (a, c) => nec([a[0], a[1], c[0], c[1]]),
  Samsung32: (a, c) => {
    const frame = pulseDistance([4500, -4500], [a[0], a[0], c[0], ~c[0] & 255]);
    const once = [...frame, rest(frame)];
    return { period: PERIOD_38K, once, held: once };
  },
};
const NEEDED = { NEC: 1, NECext: 2, Samsung32: 1 };
export const protocols = Object.keys(PROTOCOLS);

const hexBytes = (text, what) => {
  const parts = String(text ?? '')
    .trim()
    .split(/\s+/);
  if (!parts.every((p) => /^[0-9a-f]{2}$/i.test(p)))
    throw new Error(`${what} must be hex bytes, such as "04" or "04 FB"`);
  return parts.map((p) => parseInt(p, 16));
};

/**
 * A code from a layout file:
 * { "protocol": "NEC", "address": "04", "command": "08" }, or
 * { "frequency": 38000, "timings": [9000, 4500, ...], "repeat": true }, on and off times taking turns, starting with on.
 */
export function encode(code) {
  if (code.protocol !== undefined) {
    const make = PROTOCOLS[code.protocol];
    if (!make) throw new Error(`the protocol ${code.protocol} is not known here (known: ${protocols.join(', ')})`);
    const address = hexBytes(code.address, 'the address');
    const command = hexBytes(code.command, 'the command');
    if (address.length < NEEDED[code.protocol] || command.length < NEEDED[code.protocol])
      throw new Error(`${code.protocol} needs ${NEEDED[code.protocol]} byte(s) of address and of command`);
    return make(address, command);
  }
  const { frequency = 38000, timings, repeat = false } = code;
  if (!Array.isArray(timings) || timings.length < 2)
    throw new Error('a code needs a "protocol" or a list of "timings"');
  if (!(frequency >= 20000 && frequency <= 500000))
    throw new Error('the frequency must be between 20000 and 500000 Hz');
  if (timings.length > 1000) throw new Error('at most 1000 timings');
  if (timings.some((t) => !Number.isFinite(t) || Math.abs(t) < 30))
    throw new Error('every timing must be 30 microseconds or more');
  const seq = timings.map((t, i) => (i % 2 ? -Math.abs(t) : Math.abs(t)));
  if (seq.length % 2) seq.push(-40000);
  return { period: Math.floor(1e9 / frequency), once: seq, held: repeat ? seq : undefined };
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
