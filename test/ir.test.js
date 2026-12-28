// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import test from 'node:test';
import { encode, parseFlipper } from '../src/ir.js';

const bits = (once, lead) => {
  assert.deepEqual(once.slice(0, 2), lead);
  const bytes = [0, 0, 0, 0];
  for (let i = 0; i < 32; i++) if (-once[3 + 2 * i] > 1000) bytes[i >> 3] |= 1 << (i & 7);
  return bytes;
};
const length = (seq) => seq.reduce((n, d) => n + Math.abs(d), 0);

test('NEC sends address, inverse, command, inverse, lowest bit first', () => {
  const code = encode({ protocol: 'NEC', address: '04', command: '08' });
  assert.deepEqual(bits(code.once, [9000, -4500]), [0x04, 0xfb, 0x08, 0xf7]);
  assert.equal(length(code.once), 108000);
  assert.equal(length(code.held), 108000);
  assert.equal(code.period, 26315);
});
test('NECext sends its four bytes as given', () => {
  const code = encode({ protocol: 'NECext', address: 'EE 87', command: '5D A0' });
  assert.deepEqual(bits(code.once, [9000, -4500]), [0xee, 0x87, 0x5d, 0xa0]);
});
test('Samsung32 repeats its address', () => {
  const code = encode({ protocol: 'Samsung32', address: '07', command: '02' });
  assert.deepEqual(bits(code.once, [4500, -4500]), [0x07, 0x07, 0x02, 0xfd]);
});
test('raw timings take turns and end in a rest', () => {
  const code = encode({ frequency: 36000, timings: [900, 450, 900] });
  assert.deepEqual(code, { period: 27777, once: [900, -450, 900, -40000], held: undefined });
});
test('bad codes are refused', () => {
  for (const bad of [
    {},
    { protocol: 'RC5' },
    { protocol: 'NEC', address: 'zz', command: '01' },
    { timings: [1, 2] },
    { frequency: 10, timings: [900, 900] },
  ])
    assert.throws(() => encode(bad));
});
test('a Flipper Zero file is read, and codes in other protocols are left out by name', () => {
  const file = [
    'Filetype: IR signals file',
    'Version: 1',
    '#',
    'name: Power',
    'type: parsed',
    'protocol: NEC',
    'address: 04 00 00 00',
    'command: 08 00 00 00',
    '# ',
    'name: Raw one',
    'type: raw',
    'frequency: 38000',
    'duty_cycle: 0.330000',
    'data: 9000 4500 562 562',
    '#',
    'name: Other',
    'type: parsed',
    'protocol: RC6',
    'address: 04 00 00 00',
    'command: 0C 00 00 00',
  ].join('\n');
  const { codes, skipped } = parseFlipper(file);
  assert.deepEqual(Object.keys(codes), ['Power', 'Raw one']);
  assert.deepEqual(skipped, ['Other']);
  assert.deepEqual(codes['Raw one'].timings, [9000, 4500, 562, 562]);
});
