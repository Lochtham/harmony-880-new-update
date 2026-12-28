// SPDX-License-Identifier: GPL-3.0-or-later
// Builds from real backups. None come with this project, because a backup is its owner's. Put yours in a folder and run
//   HARMONY_BACKUPS=/path/to/folder npm test
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { build } from '../src/build.js';
import { check } from '../src/check.js';
import { Config } from '../src/config.js';
import { resolveLayout, starterLayout } from '../src/layout.js';
import { newScreens } from '../src/screens.js';
import { readRemote } from '../src/read.js';

const folder = process.env.HARMONY_BACKUPS;
const files = folder ? fs.readdirSync(folder).filter((f) => /\.ezhex$/i.test(f)) : [];
const newDevice = {
  name: 'New lamp',
  icon: 'lamp',
  codes: {
    on: { protocol: 'NEC', address: '04', command: '08' },
    off: { frequency: 36000, timings: [900, 450, 900, 70000], repeat: true },
    dim: { protocol: 'RC6', address: '04', command: '0C' }, // two forms, sent in turns
  },
  keys: { OK: { code: 'on' } },
  pages: [
    [
      { label: 'On', icon: 'power', send: { code: 'on' } },
      null,
      { label: 'Off', icon: 'standby', send: { code: 'off' } },
      { label: 'Dim', icon: 'dot', send: { code: 'dim' } },
    ],
  ],
};

test('backups', { skip: !files.length && 'set HARMONY_BACKUPS to a folder of .EZHex files' }, async (t) => {
  for (const file of files) {
    const data = fs.readFileSync(path.join(folder, file));
    const config = new Config(data);
    if (![15, 17, 39].includes(config.skin)) continue;
    const remote = readRemote(config);
    const starter = starterLayout(remote);
    const layouts = {
      'as started': starter,
      'with a new device, black on white': { ...starter, look: 'paper', devices: [...starter.devices, newDevice] },
      'devices only': { ...starter, activities: [] },
      'devices only, no start screen': { ...starter, activities: [], splash: false },
      'no start screen': { ...starter, splash: false },
      'one new device alone': { splash: { text: 'Hi', seconds: 1 }, devices: [newDevice] },
    };
    for (const [name, layout] of Object.entries(layouts))
      await t.test(`${file}: ${name}`, () => {
        const { project } = resolveLayout(layout, remote);
        const { file: built } = build(data, project);
        assert.throws(() => build(built, project), /already has the new screens/);
        const failed = check(data, built, project).filter((r) => !r.ok);
        assert.deepEqual(failed, []);
        assert.ok(newScreens(built, data).length > layout.devices.length);
      });
  }
});
