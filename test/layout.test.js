// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { resolveLayout, starterLayout } from '../src/layout.js';

// a made up remote, in the shape readRemote() returns
const command = (list) => ({ list, group: 0, index: list });
const remote = {
  devices: [
    {
      name: 'TV',
      keys: { 13: command(1), 15: command(2), 33: command(3) },
      buttons: [
        { label: 'Input', ...command(4) },
        { label: 'Menu', ...command(5) },
      ],
    },
    {
      name: 'Amp',
      keys: { 13: command(6) },
      buttons: [
        { label: 'CD', ...command(7) },
        { label: 'CD', ...command(8) },
      ],
    },
  ],
  activities: [{ name: 'Watch TV', list: 20 }],
  commandOf: (n) => (n >= 1 && n <= 8 ? command(n) : null),
};
const noFiles = () => {
  throw new Error('no such file');
};
const device = (more) => ({ name: 'TV', icon: 'tv', from: 'TV', pages: [[]], ...more });
const problem = (layout, expected) => assert.throws(() => resolveLayout(layout, remote, noFiles), expected);

test('the starter layout is one that works as it is', () => {
  const { project } = resolveLayout(starterLayout(remote), remote, noFiles);
  assert.equal(project.devices.length, 2);
  assert.deepEqual(project.devices[0].keys, { 13: { list: 1 }, 15: { list: 2 }, 33: { list: 3 } });
  assert.deepEqual(
    project.devices[1].pages[0].map((b) => b.ref),
    [{ list: 7 }, { list: 8 }],
  );
  assert.deepEqual(
    project.activities.map((a) => a.list),
    [20],
  );
});
test('a key can take its command from another device, or none', () => {
  const keys = { 'Vol +': { device: 'Amp', key: 'Vol +' }, OK: null };
  const { project } = resolveLayout({ devices: [device({ keys })] }, remote, noFiles);
  assert.deepEqual(project.devices[0].keys, { 13: { list: 6 }, 15: { list: 2 } });
});
test('a new device brings its own codes, and only the ones it uses', () => {
  const nec = (c) => ({ protocol: 'NEC', address: '04', command: c });
  const lamp = {
    name: 'Lamp',
    icon: 'lamp',
    codes: { on: nec('01'), off: nec('02') },
    pages: [[{ label: 'Off', send: { code: 'off' } }]],
  };
  const { project } = resolveLayout({ devices: [lamp] }, remote, noFiles);
  assert.equal(project.devices[0].codes.length, 1);
  assert.deepEqual(project.devices[0].pages[0][0].ref, { dev: 0, code: 0 });
});
test('every problem is named', () => {
  problem({ devices: [] }, /at least one/);
  problem({ devices: [device({ from: 'Fridge' })] }, /no device on the remote is called "Fridge"/);
  problem({ devices: [device({ name: 'A television with a long name' })] }, /too wide/);
  problem({ devices: [device({ name: '電視' })] }, /no letter/);
  problem({ devices: [device({ icon: 'fridge' })] }, /no device icon/);
  problem({ devices: [device({ keys: { Bleep: { key: 'OK' } } })] }, /no key called "Bleep"/);
  problem(
    { devices: [device({ pages: [[{ label: 'CD', send: { device: 'Amp', button: 'CD' } }]] })] },
    /2 buttons called "CD"/,
  );
  problem({ devices: [device({ pages: [[{ label: 'X', send: { command: 99 } }]] })] }, /99 is not a command/);
  problem({ devices: [device({ codesFile: 'x.ir' })] }, /no such file/);
  problem({ colour: 'red', devices: [device()] }, /"colour" means nothing/);
  problem({ devices: [device({ icon: 'x', from: 'y' })] }, /needs 2 fix/);
});
test('the example layout has no fault but the names of its devices', () => {
  const example = JSON.parse(fs.readFileSync(new URL('../examples/layout.json', import.meta.url), 'utf8'));
  try {
    resolveLayout(example, remote, noFiles);
  } catch (e) {
    const other = e.message
      .split('\n')
      .slice(1)
      .filter((l) => !/is called|does nothing for|has no button/.test(l));
    assert.deepEqual(other, []);
  }
});
