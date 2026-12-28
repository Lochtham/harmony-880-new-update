// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import test from 'node:test';
import { encode, parseCodes, parseFlipper, protocols } from '../src/ir.js';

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
    { protocol: 'RC7', address: '01', command: '01' },
    { protocol: 'toString', address: '01', command: '01' },
    { protocol: 'NECext', address: '01', command: '01' },
    { pronto: '0000 006D 0022' },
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
    'protocol: Unheard',
    'address: 04 00 00 00',
    'command: 0C 00 00 00',
  ].join('\n');
  const { codes, skipped } = parseFlipper(file);
  assert.deepEqual(Object.keys(codes), ['Power', 'Raw one']);
  assert.deepEqual(skipped, ['Other']);
  assert.deepEqual(codes['Raw one'].timings, [9000, 4500, 562, 562]);
});
test('every protocol makes frames that start with a mark, take turns and end in a rest', () => {
  for (const protocol of protocols) {
    const code = encode({ protocol, address: '05 00 00 00', command: '0C 00 00 00' });
    for (const seq of [code.once, code.held, ...(code.second ? [code.second] : [])]) {
      assert.ok(seq[0] > 0 && seq.at(-1) <= -15000, protocol);
      assert.ok(
        seq.every((d, i) => d > 0 === (i % 2 === 0)),
        protocol,
      );
    }
    assert.equal(!!code.second, /^RC[56]/.test(protocol), protocol);
  }
});
test('RC5 sends start, field, toggle, address and command as half bits of 889 microseconds', () => {
  const { once, second } = encode({ protocol: 'RC5', address: '05', command: '35' });
  const levels = (seq) => [
    0,
    ...seq.slice(0, -1).flatMap((d) => Array(Math.round(Math.abs(d) / 889)).fill(d > 0 ? 1 : 0)),
  ];
  const read = (seq) => {
    const all = levels(seq);
    while (all.length < 28) all.push(0);
    return Array.from({ length: 14 }, (_, i) => all[2 * i + 1]).join('');
  };
  assert.equal(read(once), '11000101110101');
  assert.equal(read(second), '11100101110101');
});
test('Sony sends a code three times, command first', () => {
  const { once, held, period } = encode({ protocol: 'SIRC', address: '01', command: '15' });
  assert.equal(period, 25000);
  assert.equal(length(once), 3 * 45000);
  const bits = Array.from({ length: 12 }, (_, i) => (held[2 + 2 * i] > 900 ? 1 : 0)).join('');
  assert.equal(bits, '101010010000');
});
test('Pronto codes are read, one on a line', () => {
  const pronto = '0000 006D 0002 0002 0156 00AB 0015 0015 0156 0055 0015 0E40';
  const { codes } = parseCodes(`Power: ${pronto}\nsomething else\n${pronto}`);
  assert.deepEqual(Object.keys(codes), ['Power', 'Button 2']);
  assert.deepEqual(encode(codes.Power).once, [8993, -4497, 552, -552]);
});
