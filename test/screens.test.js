// SPDX-License-Identifier: GPL-3.0-or-later
import assert from 'node:assert/strict';
import test from 'node:test';
import { encodePicture } from '../src/build.js';
import { Config } from '../src/config.js';
import { png } from '../src/pictures.js';
import { drawButtons, drawDevices, GLYPHS, ICONS, THEMES } from '../src/ui.js';

test('a picture reads back as it was drawn', () => {
  const { px } = drawDevices('night', [{ name: 'TV', room: 'Den', icon: 'tv' }]);
  px[5] = -1; // a see-through pixel
  const bytes = encodePicture(128, 160, px);
  const reader = Object.create(Config.prototype);
  reader.b = bytes;
  const picture = reader.picture(0x20000);
  assert.equal(picture.len, bytes.length);
  assert.deepEqual([...picture.px], [...px]);
});
test('every icon draws in every look', () => {
  for (const look of Object.keys(THEMES)) {
    const empty = drawButtons(look, '', []).px.join();
    for (const icon of Object.keys(GLYPHS))
      if (icon !== 'none') assert.notEqual(drawButtons(look, '', [{ label: '', icon }]).px.join(), empty, icon);
    for (const icon of Object.keys(ICONS)) drawDevices(look, [{ name: 'x', icon }]);
  }
});
test('a file that is no 880 backup is refused', () => {
  assert.throws(() => new Config(Buffer.from('<INFORMATION></INFORMATION>nothing')), /not a Harmony 880/);
});
test('a PNG has its signature', () => {
  assert.equal(png(new Uint8ClampedArray(4), 1, 1).subarray(1, 4).toString(), 'PNG');
});
