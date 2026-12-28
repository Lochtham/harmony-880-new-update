// SPDX-License-Identifier: GPL-3.0-or-later
// The parts of the page that work without a browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { resolveLayout, starterLayout } from '../src/layout.js';
import { suggestDevice } from '../src/suggest.js';
import { buildPage } from '../tools/build-page.js';
import { demoRemote } from '../web/demo.js';
import { readIndex, searchIndex } from '../web/library.js';
import { fromLayout, keySend, removeDevice, setKey, toLayout } from '../web/state.js';
import { COMMANDS } from '../web/steps.js';

const read = (file) => fs.readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const nec = (command) => ({ protocol: 'NEC', address: '04', command });

test('index.html is made from the code as it is now (npm run page)', () => {
  assert.ok(read('index.html') === buildPage());
});
test('the guide shows the same lines as the page', () => {
  for (const system of ['mac', 'windows'])
    for (const kind of ['backup', 'write', 'restore'])
      assert.ok(read('README.md').includes(COMMANDS[system][kind]), kind);
});
test('a setup is the same after it was open in the page', () => {
  const remote = demoRemote();
  const starter = starterLayout(remote);
  const before = resolveLayout(starter, remote).project;
  const after = resolveLayout(toLayout(fromLayout(starter, remote)), remote).project;
  assert.deepEqual(after, before);
});
test('a button keeps the code of another new device when that one is moved and renamed', () => {
  const remote = demoRemote();
  const layout = starterLayout(remote);
  layout.devices.push({ name: 'Lamp', icon: 'lamp', codes: { on: nec('01'), off: nec('02') }, pages: [[]] });
  layout.devices[0].pages = [[{ label: 'Lamp', icon: 'power', send: { code: 'off', device: 'Lamp' } }]];
  const state = fromLayout(layout, remote);
  state.devices.unshift(state.devices.pop());
  state.devices[0].name = 'Light';
  const { project } = resolveLayout(toLayout(state), remote);
  assert.deepEqual(project.devices[1].pages[0][0].ref, { dev: 0, code: 0 });
  assert.equal(project.devices[0].codes.length, 1);

  removeDevice(state, state.devices[0].id);
  assert.equal(state.devices[0].pages[0][0], null);
  assert.ok(resolveLayout(toLayout(state), remote));
});
test('a key goes back to what it did when it is set back', () => {
  const remote = demoRemote();
  const state = fromLayout(starterLayout(remote), remote);
  const tv = state.devices[0];
  const first = keySend(tv, 13, remote);
  setKey(tv, 13, null, remote);
  assert.equal(keySend(tv, 13, remote), null);
  assert.deepEqual(tv.keys, { 'Vol +': null });
  setKey(tv, 13, first, remote);
  assert.deepEqual(tv.keys, {});
});
test('a new device gets its keys and buttons from the names of its codes', () => {
  const codes = Object.fromEntries(['KEY_POWER', 'VOL_UP', 'Num 1', 'Eject', 'Karaoke'].map((k) => [k, nec('01')]));
  const { keys, pages } = suggestDevice(codes);
  assert.deepEqual(keys, { 1: { code: 'Num 1' }, 'Vol +': { code: 'VOL_UP' } });
  assert.deepEqual(
    pages[0].map((b) => [b.label, b.icon]),
    [
      ['Power', 'power'],
      ['Open', 'eject'],
      ['Karaoke', 'dot'],
    ],
  );
});
test('the device search finds a brand and a model, and skips converted files', () => {
  const paths = ['TVs/LG/LG_43LK5900.ir', 'CD_Players/Sony/CDP-101.ir', '_Converted_/TVs/LG/x.ir', 'README.md'];
  const list = readIndex(paths.map((path) => ({ path })));
  assert.deepEqual(
    list.map((x) => [x.name, x.kind, x.icon]),
    [
      ['LG 43LK5900', 'TVs', 'tv'],
      ['Sony CDP 101', 'CD Players', 'cd-player'],
    ],
  );
  assert.equal(searchIndex(list, 'lg tv').length, 1);
  assert.equal(searchIndex(list, 'cdp101').length, 1);
  assert.equal(searchIndex(list, ' ').length, 0);
});
