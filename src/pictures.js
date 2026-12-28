// SPDX-License-Identifier: GPL-3.0-or-later
// PNG pictures of the screens, drawn from a finished configuration the way the remote draws them.
import zlib from 'node:zlib';
import { Config, H, toRGBA, W } from './config.js';
import { readRemote } from './read.js';
import { GLYPHS, ICONS, Screen, textWidth } from './ui.js';

const MOMENT = { 0: 5, 1: 41, 2: 21, 4: 0, 9: 4 }; // Sunday 9:41 PM, battery nearly full

/** An RGBA picture as PNG bytes. */
export function png(rgba, w, h) {
  const rows = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) rows.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * (w * 4 + 1) + 1);
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0);
    body.copy(out, 4);
    out.writeUInt32BE(zlib.crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(w, 0);
  head.writeUInt32BE(h, 4);
  head.set([8, 6], 8);
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    signature,
    chunk('IHDR', head),
    chunk('IDAT', zlib.deflateSync(rows)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Puts screens side by side on a grey sheet. */
export function sheet(screens, { columns = 4, scale = 2, gap = 16 } = {}) {
  const cols = Math.min(columns, screens.length);
  const w = cols * (W * scale + gap) + gap;
  const h = Math.ceil(screens.length / cols) * (H * scale + gap) + gap;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) out.set([58, 58, 58, 255], 4 * i);
  screens.forEach((px, k) => {
    const rgba = toRGBA(px, scale);
    const x = gap + (k % cols) * (W * scale + gap);
    const y = gap + Math.floor(k / cols) * (H * scale + gap);
    for (let j = 0; j < H * scale; j++)
      out.set(rgba.subarray(j * W * scale * 4, (j + 1) * W * scale * 4), ((y + j) * w + x) * 4);
  });
  return png(out, w, h);
}

/** Every new screen of a build: the start screen, the menus, then each device's pages. */
export function newScreens(newFile, oldFile) {
  const c = new Config(newFile);
  const old = new Config(oldFile);
  const { menus, activityMenu } = readRemote(old);
  const count = c.modesAddr().length;
  const added = Array.from({ length: count - old.modesAddr().length }, (_, i) => old.modesAddr().length + i);
  const isSplash = (m) => c.mode(m).pages.length === 1 && !c.tagged(c.mode(m).pages[0].list).entries.length;
  const splash =
    added.length && isSplash(added.at(-1)) && c.mode(added.at(-1)).own.some((e) => e.tag === 0x81) ? [added.pop()] : [];
  const programs = new Set();
  const screens = [];
  for (const m of [...splash, ...(activityMenu === undefined ? [] : [activityMenu]), menus[0], ...added])
    for (const p of c.mode(m).pages) {
      const { px } = c.renderPage(p.program, MOMENT);
      if (programs.has(px.join())) continue; // the activity menu can be the device menu
      programs.add(px.join());
      screens.push(px);
    }
  return screens;
}
export const screenSheet = (newFile, oldFile) => sheet(newScreens(newFile, oldFile));

/** All device icons and button icons with the names a layout file uses. */
export function iconSheet() {
  const screens = [];
  const add = (names, perScreen, title, draw) => {
    for (let i = 0; i < names.length; i += perScreen) {
      const s = new Screen('night');
      s.text('title', title, 4, 4);
      s.rule(0, 23, 128, s.t.ink);
      names.slice(i, i + perScreen).forEach((name, k) => draw(s, name, k));
      screens.push(s.px);
    }
  };
  add(Object.keys(ICONS), 4, 'Device icons', (s, name, k) => {
    s.device(name, 3, 28 + 32 * k);
    s.text('label', name, 40, 33 + 32 * k);
  });
  add(
    Object.keys(GLYPHS).filter((n) => n !== 'none'),
    8,
    'Button icons',
    (s, name, k) => {
      const middle = 32 + 64 * (k & 1);
      const y = 26 + 33 * (k >> 1);
      s.icon(name, middle - 8, y);
      s.text('label', name, Math.round(middle - textWidth('label', name) / 2), y + 16);
    },
  );
  return sheet(screens);
}
