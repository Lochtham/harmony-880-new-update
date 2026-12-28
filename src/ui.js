// SPDX-License-Identifier: GPL-3.0-or-later
// The new look: drawn into 128 x 160 pixels of RGB565, the 880's own screen format.
import { FONTS } from './fonts.js';
export const THEMES = {
  paper: { name: 'Black on white', bg: 0xffffff, ink: 0x000000, soft: 0x6b6b6b, rule: 0xc4c4c4 },
  night: { name: 'White on black', bg: 0x000000, ink: 0xffffff, soft: 0xa0a0a0, rule: 0x4a4a4a },
};
export const to565 = (r, g, b) =>
  (Math.round((r * 31) / 255) << 11) | (Math.round((g * 63) / 255) << 5) | Math.round((b * 31) / 255);
export const hex565 = (h) => to565(h >> 16, (h >> 8) & 255, h & 255);
const cov = {};
function glyph(set, ch) {
  const k = set + ch;
  if (!cov[k]) {
    const F = FONTS[set];
    if (ch === ' ') {
      const w = Math.max(3, F.g[' '][0]); // a narrower space runs words together
      return (cov[k] = { w, h: F.h, a: new Uint8Array(w * F.h) });
    }
    const g = F.g[ch] || F.g['?'];
    const s = atob(g[1]);
    cov[k] = { w: g[0], h: F.h, a: Uint8Array.from(s, (c) => c.charCodeAt(0)) };
  }
  return cov[k];
}
export const hasGlyph = (set, ch) => !!FONTS[set].g[ch];
export const textWidth = (set, t) => [...t].reduce((n, c) => n + glyph(set, c).w, 0);

// Icons: outlines on a 30 x 24 grid, one stroke weight. L line x1 y1 x2 y2, R rounded box x y w h r, E ellipse cx cy rx ry, D dot cx cy r, P polyline, F filled polygon, A arc cx cy r from to (degrees)
export const ICONS = {
  'tv-soundbar': {
    label: 'TV with a speaker',
    d: [
      ['R', 4.5, 1.5, 21, 14, 1],
      ['R', 4.5, 17.5, 21, 4, 1],
    ],
  },
  'cd-player': {
    label: 'CD player',
    d: [
      ['R', 1.5, 5.5, 27, 13, 1],
      ['L', 9.5, 5.5, 9.5, 18.5],
      ['L', 20.5, 5.5, 20.5, 18.5],
      ['E', 15, 12, 3.4, 3.4],
      ['D', 15, 12, 1],
    ],
  },
  music: {
    label: 'Music player',
    d: [
      ['R', 4.5, 1.5, 21, 21, 3],
      ['L', 12.5, 15.5, 12.5, 7.5],
      ['L', 12.5, 7.5, 19.5, 6],
      ['L', 19.5, 6, 19.5, 13.8],
      ['E', 10.8, 15.6, 1.9, 1.6],
      ['E', 17.8, 14, 1.9, 1.6],
    ],
  },
  tv: {
    label: 'TV on a foot',
    d: [
      ['R', 1.5, 1.5, 27, 15, 1],
      ['L', 14.5, 17, 14.5, 19],
      ['E', 15, 20.8, 6.5, 1.5],
    ],
  },
  settings: {
    label: 'Settings',
    d: [
      ['L', 4, 5, 26, 5],
      ['L', 4, 12, 26, 12],
      ['L', 4, 19, 26, 19],
      ['D', 10, 5, 2.6],
      ['D', 20, 12, 2.6],
      ['D', 13, 19, 2.6],
    ],
  },
  // more devices
  receiver: {
    label: 'Receiver',
    d: [
      ['R', 1.5, 5.5, 27, 13, 1],
      ['E', 22, 12, 3.4, 3.4],
      ['L', 22, 9, 22, 11],
      ['L', 5.5, 9.5, 14, 9.5],
      ['D', 6.5, 14, 0.9],
      ['D', 9.8, 14, 0.9],
      ['D', 13, 14, 0.9],
    ],
  },
  speaker: {
    label: 'Speaker',
    d: [
      ['R', 7.5, 1.5, 15, 21, 1.5],
      ['E', 15, 14.5, 4, 4],
      ['E', 15, 6.5, 1.7, 1.7],
    ],
  },
  console: {
    label: 'Game console',
    d: [
      ['P', 9, 6, 21, 6, 24.5, 9, 26.5, 17, 24, 19, 19.5, 15, 10.5, 15, 6, 19, 3.5, 17, 5.5, 9, 9, 6],
      ['L', 9, 8.3, 9, 12.3],
      ['L', 7, 10.3, 11, 10.3],
      ['D', 20, 9, 0.9],
      ['D', 22, 11.5, 0.9],
    ],
  },
  box: {
    label: 'Streaming box',
    d: [
      ['R', 3.5, 7.5, 23, 9, 2],
      ['D', 22, 12, 1],
      ['L', 7.5, 12, 14, 12],
    ],
  },
  turntable: {
    label: 'Turntable',
    d: [
      ['R', 1.5, 3.5, 27, 17, 1],
      ['E', 12, 12, 6, 6],
      ['D', 12, 12, 1],
      ['P', 24, 7, 24, 13, 20.5, 16.5],
    ],
  },
  lamp: {
    label: 'Lamp',
    d: [
      ['P', 10.5, 11, 13, 3, 17, 3, 19.5, 11, 10.5, 11],
      ['L', 15, 11, 15, 20],
      ['L', 9.5, 20.5, 20.5, 20.5],
    ],
  },
  fan: {
    label: 'Fan',
    d: [
      ['E', 15, 10, 7.5, 7.5],
      ['D', 15, 10, 1.4],
      ['L', 15, 17.5, 15, 21],
      ['L', 10.5, 21, 19.5, 21],
      ['L', 15, 10, 15, 4.5],
      ['L', 15, 10, 19.8, 12.8],
      ['L', 15, 10, 10.2, 12.8],
    ],
  },
};
// Button icons: 16 x 16 grid
export const GLYPHS = {
  power: [
    ['A', 8, 8.6, 5, -55, 235],
    ['L', 8, 2, 8, 8],
  ],
  standby: [
    ['A', 7, 8, 5.2, 50, 310],
    ['A', 10.6, 8, 4.2, 118, 242],
  ],
  input: [
    ['R', 5.5, 2.5, 8, 11, 1],
    ['L', 1.5, 8, 9, 8],
    ['P', 6.6, 5.6, 9, 8, 6.6, 10.4],
  ],
  menu: [
    ['L', 3, 4.5, 13, 4.5],
    ['L', 3, 8.5, 13, 8.5],
    ['L', 3, 12.5, 13, 12.5],
  ],
  disc: [
    ['E', 8, 8, 5.7, 5.7],
    ['E', 8, 8, 1.6, 1.6],
  ],
  eject: [
    ['P', 3.4, 8.5, 8, 3, 12.6, 8.5, 3.4, 8.5],
    ['L', 3.5, 12.5, 12.5, 12.5],
  ],
  play: [['P', 4.5, 3, 12.5, 8, 4.5, 13, 4.5, 3]],
  pause: [
    ['L', 5.5, 3.5, 5.5, 12.5],
    ['L', 10.5, 3.5, 10.5, 12.5],
  ],
  stop: [['R', 3.5, 3.5, 9, 9, 0.8]],
  next: [
    ['P', 3.5, 3.5, 9.5, 8, 3.5, 12.5, 3.5, 3.5],
    ['L', 12, 3.5, 12, 12.5],
  ],
  prev: [
    ['P', 12.5, 3.5, 6.5, 8, 12.5, 12.5, 12.5, 3.5],
    ['L', 4, 3.5, 4, 12.5],
  ],
  music: [
    ['L', 6.3, 12, 6.3, 3.6],
    ['L', 6.3, 3.6, 12.4, 2.6],
    ['L', 12.4, 2.6, 12.4, 10.6],
    ['E', 4.6, 12, 1.8, 1.5],
    ['E', 10.7, 10.8, 1.8, 1.5],
  ],
  aux: [
    ['L', 8, 1.5, 8, 5],
    ['R', 5.6, 5, 4.8, 6, 1],
    ['L', 8, 11, 8, 14.5],
  ],
  radio: [
    ['R', 1.5, 5.5, 13, 8, 1],
    ['L', 4, 6, 11.5, 2],
    ['E', 5.8, 9.8, 1.7, 1.7],
    ['L', 9.5, 8.6, 12, 8.6],
    ['L', 9.5, 11, 12, 11],
  ],
  computer: [
    ['R', 2.5, 2.5, 11, 8, 0.8],
    ['L', 1, 13.5, 15, 13.5],
  ],
  satellite: [
    ['P', 2.5, 3.5, 12.5, 13.5],
    ['A', 9.4, 6.6, 6.6, 45, 225],
    ['L', 9.4, 6.6, 12.6, 3.4],
    ['D', 12.8, 3.2, 1.1],
  ],
  record: [
    ['E', 8, 8, 5.7, 5.7],
    ['D', 8, 8, 2.2],
  ],
  info: [
    ['E', 8, 8, 5.7, 5.7],
    ['L', 8, 7.4, 8, 11],
    ['D', 8, 5, 0.8],
  ],
  home: [
    ['P', 2.4, 8, 8, 2.8, 13.6, 8],
    ['P', 4, 7, 4, 13, 12, 13, 12, 7],
  ],
  gear: [
    ['E', 8, 8, 2.2, 2.2],
    ['E', 8, 8, 4.8, 4.8],
    ['L', 8, 1.4, 8, 3],
    ['L', 8, 13, 8, 14.6],
    ['L', 1.4, 8, 3, 8],
    ['L', 13, 8, 14.6, 8],
  ],
  back: [
    ['P', 6, 3.6, 2.4, 7, 6, 10.4],
    ['P', 2.4, 7, 10, 7, 13.2, 9, 13.2, 12.5],
  ],
  sleep: [
    ['E', 8, 8, 5.7, 5.7],
    ['P', 8, 4.6, 8, 8, 10.6, 9.6],
  ],
  picture: [
    ['R', 1.5, 3.5, 13, 9, 1],
    ['P', 2.6, 11.4, 6, 7.8, 8.6, 10.4, 10.4, 8.8, 13.4, 11.4],
  ],
  sound: [
    ['P', 2.4, 6.2, 4.8, 6.2, 8, 3.2, 8, 12.8, 4.8, 9.8, 2.4, 9.8, 2.4, 6.2],
    ['A', 8.4, 8, 3.2, -45, 45],
    ['A', 8.4, 8, 5.6, -45, 45],
  ],
  dot: [['D', 8, 8, 2]],
  none: [],
};
export function coverage(shape, w, h, weight = 1.15, sx = 1) {
  // signed distance to each stroke, antialiased
  const a = new Float32Array(w * h),
    seg = (px, py, x1, y1, x2, y2) => {
      const dx = x2 - x1,
        dy = y2 - y1,
        l = dx * dx + dy * dy;
      const t = l ? Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / l)) : 0;
      return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
    };
  for (const [k, ...v0] of shape) {
    const v = v0.map((n, i) => (k === 'A' && i > 2 ? n : n * sx));
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const px = x + 0.5,
          py = y + 0.5;
        let d = 99,
          solid = false;
        if (k === 'L') d = seg(px, py, ...v);
        else if (k === 'P') {
          for (let i = 0; i + 3 < v.length; i += 2) d = Math.min(d, seg(px, py, v[i], v[i + 1], v[i + 2], v[i + 3]));
        } else if (k === 'R') {
          const [X, Y, Wd, Ht, r] = v;
          const qx = Math.abs(px - X - Wd / 2) - Wd / 2 + r,
            qy = Math.abs(py - Y - Ht / 2) - Ht / 2 + r;
          d = Math.abs(Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r);
        } else if (k === 'E') {
          const [cx, cy, rx, ry] = v;
          if (rx === ry) d = Math.abs(Math.hypot(px - cx, py - cy) - rx);
          else {
            for (let t = 0; t < 48; t++) {
              const q = (t / 48) * 2 * Math.PI,
                q2 = ((t + 1) / 48) * 2 * Math.PI;
              d = Math.min(
                d,
                seg(
                  px,
                  py,
                  cx + rx * Math.cos(q),
                  cy + ry * Math.sin(q),
                  cx + rx * Math.cos(q2),
                  cy + ry * Math.sin(q2),
                ),
              );
            }
          }
        } else if (k === 'D') {
          d = Math.hypot(px - v[0], py - v[1]) - v[2];
          solid = true;
        } else if (k === 'A') {
          const [cx, cy, r, f, t] = v;
          for (let i = 0; i < 24; i++) {
            const q = ((f + ((t - f) * i) / 24) * Math.PI) / 180,
              q2 = ((f + ((t - f) * (i + 1)) / 24) * Math.PI) / 180;
            d = Math.min(
              d,
              seg(px, py, cx + r * Math.cos(q), cy + r * Math.sin(q), cx + r * Math.cos(q2), cy + r * Math.sin(q2)),
            );
          }
        }
        a[y * w + x] = Math.max(a[y * w + x], Math.max(0, Math.min(1, (solid ? 0 : weight / 2) - d + 0.5)));
      }
  }
  return a;
}
const mix = (bg, ink, t) =>
  to565(
    ...[16, 8, 0].map((s) => {
      const b = (bg >> s) & 255,
        i = (ink >> s) & 255;
      return b + (i - b) * t;
    }),
  );
export class Screen {
  constructor(theme) {
    this.t = THEMES[theme] || theme;
    this.px = new Int32Array(128 * 160).fill(hex565(this.t.bg));
  }
  blot(a, w, h, X, Y, ink = this.t.ink) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = a[y * w + x];
        if (c > 0.02 && X + x >= 0 && X + x < 128 && Y + y >= 0 && Y + y < 160)
          this.px[(Y + y) * 128 + X + x] = mix(this.t.bg, ink, c);
      }
  }
  text(set, t, x, y, ink) {
    for (const ch of t) {
      const g = glyph(set, ch);
      this.blot(
        Float32Array.from(g.a, (v) => v / 255),
        g.w,
        g.h,
        x,
        y,
        ink,
      );
      x += g.w;
    }
    return x;
  }
  textRight(set, t, x, y, ink) {
    this.text(set, t, x - textWidth(set, t), y, ink);
  }
  textMid(set, t, y, ink) {
    this.text(set, t, Math.round(64 - textWidth(set, t) / 2), y, ink);
  }
  rule(x, y, w, c = this.t.rule) {
    for (let i = 0; i < w; i++) this.px[y * 128 + x + i] = hex565(c);
  }
  vrule(x, y, h, c = this.t.rule) {
    for (let i = 0; i < h; i++) this.px[(y + i) * 128 + x] = hex565(c);
  }
  device(icon, x, y, ink) {
    this.blot(coverage(ICONS[icon].d, 30, 24), 30, 24, x, y, ink);
  }
  icon(name, x, y, ink) {
    this.blot(coverage(GLYPHS[name] || [], 16, 16, 1.15), 16, 16, x, y, ink);
  }
  hook(x, y, ink) {
    this.blot(
      coverage(
        [
          ['P', 1, 0, 1, 4.5, 7, 4.5],
          ['P', 4.8, 2.3, 7, 4.5, 4.8, 6.7],
        ],
        9,
        8,
        1,
      ),
      9,
      8,
      x,
      y,
      ink,
    );
  }
  header(title, clock = 'Sun 9:41 PM') {
    this.text('clock', clock, 4, 0, this.t.soft);
    this.battery(109, 2);
    if (title) this.text('title', title, 4, 9);
    this.rule(0, 23, 128, this.t.ink);
  }
  battery(x, y, level = 0.8) {
    this.blot(coverage([['R', 0.6, 0.6, 13, 6, 1]], 17, 8, 1), 17, 8, x, y, this.t.soft);
    for (let j = 0; j < 3; j++) this.rule(x + 3, y + 2 + j, Math.round(9 * level), this.t.soft);
    this.vrule(x + 15, y + 2, 3, this.t.soft);
  }
  invert(x, y, w, h) {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) this.px[j * 128 + i] ^= 0xffff;
  }
}
export function drawSplash(theme, text) {
  const s = new Screen(theme);
  s.textMid('splash', text, 70);
  return s;
}
export function drawDevices(theme, devices, o = {}) {
  const s = new Screen(theme);
  s.header(o.title || 'Devices', o.clock);
  const top = 24;
  devices.slice(0, 4).forEach((d, i) => {
    const y = top + 32 * i;
    s.device(d.icon, 3, y + 4);
    const both = !!d.room;
    s.text('name', d.name, 38, y + (both ? 3 : 9));
    if (both) {
      s.hook(39, y + 18, s.t.soft);
      s.text('room', d.room, 50, y + 16, s.t.soft);
    }
    if (i < 3) s.rule(3, y + 31, 122);
  });
  return s;
}
export function drawButtons(theme, title, buttons, page = 1, pages = 1, o = {}) {
  const s = new Screen(theme);
  s.header(title, o.clock);
  for (let i = 0; i < 8; i++) {
    const b = buttons[i],
      col = i & 1,
      y = 24 + 32 * (i >> 1);
    if (i < 6 && col === 0) s.rule(3, y + 31, 122);
    if (!b) continue;
    if (b.icon && b.icon !== 'none') s.icon(b.icon, col ? 106 : 5, y + 2);
    const ty = y + (b.icon && b.icon !== 'none' ? 18 : 10);
    if (col) s.textRight('label', b.label, 123, ty);
    else s.text('label', b.label, 5, ty);
  }
  if (pages > 1) {
    const t = `${page}/${pages}`;
    s.textRight('clock', t, 124, 12, s.t.soft);
  }
  return s;
}
