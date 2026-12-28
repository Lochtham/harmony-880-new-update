// SPDX-License-Identifier: GPL-3.0-or-later
// Puts the new look into a Harmony 880 configuration. The old data stays where it is: new screens, lists and codes go at
// the end, and only table entries are pointed at them. Works on bytes in memory only.
import { CALL, RUN, SEND, SHOW, SIDE, TIMER, WAIT } from './actions.js';
import { BASE, Config, H, KEY_NAMES, W } from './config.js';
import { findHome, findParts, findStart, isBuild, markBytes, readRemote } from './read.js';
import { coverage, drawButtons, drawDevices, drawSplash, hex565, Screen, textWidth, THEMES } from './ui.js';

const STAGING = 0x1d0000; // the remote keeps a spare copy of its firmware from here on
const lum = (c) => ((c >> 11) * 8.2258 * 0.299 + ((c >> 5) & 63) * 4.0476 * 0.587 + (c & 31) * 8.2258 * 0.114) / 255;

// ---- encoding
export function encodePicture(w, h, px) {
  const o = [1, w & 255, w >> 8, h & 255, h >> 8];
  for (let y = 0; y < h; y++) {
    if (y) o.push(0x80);
    let x = 0;
    while (x < w) {
      const on = px[y * w + x] >= 0;
      let n = 1;
      while (x + n < w && n < 127 && px[y * w + x + n] >= 0 === on) n++;
      if (!on) o.push(0x80 | n);
      else {
        o.push(n);
        for (let i = 0; i < n; i++) o.push(px[y * w + x + i] >> 8, px[y * w + x + i] & 255);
      }
      x += n;
    }
  }
  o.push(0);
  return Uint8Array.from(o);
}
const u16 = (n) => [n & 255, (n >> 8) & 255],
  u24 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];
const crop = (px, x, y, w, h, bg) => {
  const o = new Int32Array(w * h);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const v = px[(y + j) * W + x + i];
      o[j * w + i] = v === bg ? -1 : v;
    }
  return o;
};

export class Builder {
  constructor(config, theme = 'night') {
    this.c = config;
    this.t = THEMES[theme];
    this.themeName = theme;
    this.bg = hex565(this.t.bg);
    this.top = config.endAddr - 2;
    this.cache = new Map();
    this.log = [];
    this.c.b = config.b.slice(0, config.b.length - 6);
    this.parts = null;
  }
  alloc(bytes, what) {
    const key = bytes.length < 60000 ? what + ':' + Array.from(bytes).join() : null;
    if (key && this.cache.has(key)) return this.cache.get(key);
    const a = this.fresh(bytes, what);
    if (key) this.cache.set(key, a);
    return a;
  }
  fresh(bytes, what) {
    const a = this.top;
    const n = new Uint8Array(this.c.b.length + bytes.length);
    n.set(this.c.b);
    n.set(bytes, this.c.b.length);
    this.c.b = n;
    this.top += bytes.length;
    this.log.push([what, a, bytes.length]);
    return a;
  }
  poke(a, bytes) {
    this.c.b.set(bytes, a - BASE);
  }
  // ---- growing tables: a longer copy at the end, then the section pointer moves to it
  startTables() {
    this.lists = this.c.lists();
    this.modes = this.c.modesAddr();
    this.timers = this.c.ptrArray(13, 1);
    this.groups = this.c.ptrArray(5, 1);
  }
  list(ins) {
    const k = ins.map((x) => x.join()).join('|');
    this.listCache ??= new Map();
    if (this.listCache.has(k)) return this.listCache.get(k);
    const a = this.alloc(Uint8Array.from([ins.length, ...ins.flatMap(([o, p]) => [...u16(o), p])]), 'list');
    this.lists.push(a);
    this.listCache.set(k, this.lists.length - 1);
    return this.lists.length - 1;
  }
  tagged(e) {
    return Uint8Array.from(e.length ? [e.length, ...e.flatMap(([tag, o, p]) => [tag, ...u16(o), p])] : [0, 0]);
  }
  mode(own, pages, at) {
    // own: [tag, operand, opcode]; pages: [{ list, program: bytes }]
    const lists = pages.map((p) => this.alloc(this.tagged(p.list), 'keys'));
    const progs = pages.slice(1).map((p) => this.alloc(p.program, 'program'));
    const start = this.top;
    const head = [...this.tagged(own), ...pages[0].program];
    const first = start + this.tagged(own).length;
    const recs = pages.map((_, i) => start + head.length + 6 * i);
    const body = [...head, ...pages.flatMap((_, i) => [...u24(lists[i]), ...u24(i ? progs[i - 1] : first)])];
    const entry = start + body.length;
    body.push(0, ...u24(start), ...u16(pages.length), ...recs.flatMap(u24));
    this.fresh(Uint8Array.from(body), 'screen');
    if (at === undefined) {
      this.modes.push(entry);
      return this.modes.length - 1;
    }
    this.modes[at] = entry;
    return at;
  }
  finishTables() {
    const put = (raw, cw, arr, what) => {
      const a = this.fresh(
        Uint8Array.from([
          ...(cw === 1 ? [arr.length] : cw === 2 ? u16(arr.length) : u24(arr.length)),
          ...arr.flatMap(u24),
        ]),
        what,
      );
      this.poke(this.c.slotField(raw), u24(a));
    };
    put(11, 2, this.lists, 'list table');
    put(6, 3, this.modes, 'screen table');
    put(13, 1, this.timers, 'timer table');
    put(5, 1, this.groups, 'code table');
  }
  // ---- drawing
  pagePicture(px, y0 = 0, y1 = H) {
    let a = W,
      b = -1,
      t = H,
      u = -1;
    for (let y = y0; y < y1; y++)
      for (let x = 0; x < W; x++)
        if (px[y * W + x] !== this.bg) {
          a = Math.min(a, x);
          b = Math.max(b, x);
          t = Math.min(t, y);
          u = Math.max(u, y);
        }
    if (b < 0) return [];
    return [
      2,
      a,
      t,
      ...u24(this.alloc(encodePicture(b - a + 1, u - t + 1, crop(px, a, t, b - a + 1, u - t + 1, this.bg)), 'picture')),
    ];
  }
  page(screen, status = true) {
    const fill = (y, h) => [1, 0, y, 128, h, this.bg >> 8, this.bg & 255];
    const T = this.parts;
    const px = screen.px.slice();
    if (status) px.fill(this.bg, 0, 128 * 11);
    return Uint8Array.from([
      ...fill(0, 160),
      ...this.pagePicture(px),
      ...(status ? [17, ...u16(T.sending), RUN, 17, ...u16(T.status), CALL] : []),
      0,
    ]);
  }
  statusBar() {
    // clock, battery, USB and sending mark in the new look
    const T = this.parts,
      S = () => new Screen(this.themeName),
      pic = (s, x, y, w, h) => this.alloc(encodePicture(w, h, crop(s.px, x, y, w, h, -2)), 'status picture');
    const small = (text) => {
      const w = textWidth('clock', text),
        s = S();
      s.text('clock', text, 0, 0, this.t.soft);
      return { w, a: pic(s, 0, 0, w, 11) };
    };
    // the pictures come first, then the program as one block, because its jumps hold absolute addresses
    const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map(small),
      hours = Array.from({ length: 12 }, (_, i) => small((i || 12) + ':')),
      mins = Array.from({ length: 60 }, (_, i) => small(String(i).padStart(2, '0'))),
      ap = ['AM', 'PM'].map(small);
    const base = this.top;
    const X = 4;
    const emit = () => {
      const bytes = [];
      const at = () => base + bytes.length;
      bytes.push(1, 0, 0, 73, 11, this.bg >> 8, this.bg & 255);
      const step = (v, cases) => {
        const ranged = cases[0].length === 3;
        bytes.push(18, v);
        const n = cases.length,
          head = ranged ? [0, n] : [n];
        bytes.push(...head);
        const slots = [];
        for (const k of cases) {
          bytes.push(...k.slice(0, -1));
          slots.push(bytes.length);
          bytes.push(0, 0, 0);
        }
        if (!ranged) bytes.push(0);
        const skip = bytes.length;
        bytes.push(20, 0, 0, 0);
        const jumps = [skip + 1];
        cases.forEach((k, i) => {
          bytes.splice(slots[i], 3, ...u24(at()));
          const { a, x } = k.at(-1);
          bytes.push(2, x, 0, ...u24(a), 20);
          jumps.push(bytes.length);
          bytes.push(0, 0, 0);
        });
        for (const j of jumps) bytes.splice(j, 3, ...u24(at()));
      };
      const dw = Math.max(...days.map((d) => d.w)),
        hx = X + dw + 3,
        hw = Math.max(...hours.map((d) => d.w)),
        mx = hx + hw,
        mw = Math.max(...mins.map((d) => d.w));
      step(
        4,
        days.map((d, i) => [i, { a: d.a, x: X }]),
      );
      step(
        2,
        Array.from({ length: 24 }, (_, i) => [i, { a: hours[i % 12].a, x: mx - hours[i % 12].w }]),
      );
      step(
        1,
        mins.map((d, i) => [i, { a: d.a, x: mx }]),
      );
      step(2, [
        [0, 11, { a: ap[0].a, x: mx + mw + 3 }],
        [12, 23, { a: ap[1].a, x: mx + mw + 3 }],
      ]);
      bytes.push(0);
      return bytes;
    };
    const a = this.fresh(Uint8Array.from(emit()), 'clock');
    this.setProgram(T.clockIndex, a);
    // battery and marks: same sizes as the old pictures, so only the addresses change
    const batt = (n) => (s) => s.battery(1, 1, n);
    const all = this.programPictures(T.battery);
    const level = new Map();
    for (const ch of [0, 1, 2, 3])
      for (let v = 0; v < 8; v++)
        for (const sec of ch === 1 || ch === 2 ? [0, 1, 2] : [0]) {
          const p = this.c.render(T.battery, { 15: ch, 9: v, 0: sec }).pics[0];
          if (p) {
            const n = ch === 3 ? 1 : ch ? 0.45 : [0, 0.15, 0.25, 0.4, 0.65, 1, 1, 1][v];
            if (!level.has(p.a) || !ch) level.set(p.a, n);
          }
        }
    for (const f of all) {
      const a0 = this.c.u24(f);
      const q = this.c.picture(a0);
      const s = S();
      batt(level.get(a0) ?? 1)(s);
      this.poke(f, u24(pic(s, 0, 0, q.w, q.h)));
    }
    if (T.usb)
      for (const f of this.programPictures(T.usb)) {
        const q = this.c.picture(this.c.u24(f));
        const on = this.c.render(T.usb, { 16: 1 }).pics[0]?.a === this.c.u24(f);
        const s = S();
        if (on)
          s.blot(
            coverage(
              [
                ['L', 2, 5, 13, 5],
                ['D', 3, 5, 1.6],
                ['P', 6, 5, 8, 2.5, 11, 2.5],
                ['P', 8, 5, 10, 7.5, 12, 7.5],
              ],
              18,
              10,
              1,
            ),
            18,
            10,
            0,
            0,
            this.t.soft,
          );
        this.poke(f, u24(pic(s, 0, 0, q.w, q.h)));
      }
    const idle = this.c.render(T.sendingProgram, { 17: 0 }).pics[0]?.a;
    for (const f of this.programPictures(T.sendingProgram)) {
      const a0 = this.c.u24(f),
        q = this.c.picture(a0);
      const s = S();
      if (a0 !== idle)
        s.blot(
          coverage(
            [
              ['D', 3.5, 5, 1.5],
              ['A', 3.5, 5, 4, -50, 50],
              ['A', 3.5, 5, 7, -45, 45],
            ],
            16,
            10,
            1.1,
          ),
          16,
          10,
          0,
          0,
          this.t.ink,
        );
      this.poke(f, u24(pic(s, 0, 0, q.w, q.h)));
    }
  }
  programPictures(program) {
    const seen = new Set(),
      out = [];
    const go = (a) => {
      for (let n = 0; n < 3000; n++) {
        if (seen.has(a)) return;
        seen.add(a);
        const i = this.c.ins(a);
        if (i.op === 2) out.push(a + 3);
        if (i.op === 3) out.push(a + 7);
        if (i.cases) i.cases.forEach((k) => go(k.to));
        if (i.op === 20) {
          a = this.c.u24(a + 1);
          continue;
        }
        if (i.op === 0) return;
        a += i.len;
      }
    };
    go(program);
    return out;
  }
  setProgram(i, a) {
    this.poke(this.c.slot(12) + 2 + 3 * i, u24(a));
  }
  recolour() {
    // the screens that aren't rebuilt (settings, help, messages) take the new colours in place, byte for byte the same length
    const c = this.c;
    const g = (t) => {
      t = Math.max(0, Math.min(1, t));
      const m = [16, 8, 0].map((s) => {
        const b = (this.t.bg >> s) & 255,
          i = (this.t.ink >> s) & 255;
        return b + (i - b) * t;
      });
      return (
        (Math.round((m[0] * 31) / 255) << 11) | (Math.round((m[1] * 63) / 255) << 5) | Math.round((m[2] * 31) / 255)
      );
    };
    const pics = new Map(),
      fills = new Set(),
      done = new Set();
    for (let m = 0; m < c.modesAddr().length; m++)
      for (const p of c.mode(m).pages) {
        const s = c.render(p.program);
        s.pics.forEach((q) => {
          const o = pics.get(q.a) || { text: false, x: q.x };
          o.text ||= s.texts.some((t) => t.codes.length > 0 && t.y > 24);
          pics.set(q.a, o);
        });
        let a = p.program;
        for (let n = 0; n < 200; n++) {
          const i = c.ins(a);
          if (i.op === 1) fills.add(a);
          if (i.op === 0 || i.op === 20) break;
          a += i.len;
        }
      }
    const each = (a, fn) => {
      for (;;) {
        const k = c.u8(a++);
        if (k === 0) break;
        if (k & 0x80) continue;
        for (let i = 0; i < k; i++, a += 2) fn(a);
      }
    };
    const answer = (no) => {
      const s = new Screen(this.themeName),
        cx = no ? 52 : 11;
      const shape = no
        ? [
            ['A', cx, 16, 8.5, 0, 360],
            ['L', cx - 3, 13, cx + 3, 19],
            ['L', cx + 3, 13, cx - 3, 19],
          ]
        : [
            ['A', cx, 16, 8.5, 0, 360],
            ['P', cx - 3.5, 16.5, cx - 1, 19, cx + 4, 13],
          ];
      s.blot(coverage(shape, 64, 32, 1.4), 64, 32, 0, 0, this.t.ink);
      return s;
    };
    for (const [a, o] of pics) {
      const q = c.picture(a);
      if (q.w === 64 && q.h === 32 && q.kind === 0) {
        const s = answer(o.x > 0);
        for (let y = 0; y < 32; y++)
          for (let x = 0; x < 64; x++) {
            const v = y === 0 && x > 2 && x < 61 ? g(0.3) : s.px[y * W + x];
            this.poke(a + 5 + 2 * (y * 64 + x), [v >> 8, v & 255]);
          }
        continue;
      }
      const vals = [...q.px].filter((v) => v >= 0).map(lum);
      const mean = vals.reduce((x, y) => x + y, 0) / vals.length;
      const big = q.w * q.h > 8000;
      const f = big
        ? o.text
          ? () => 0
          : lum
        : q.w === 64 && q.kind === 0
          ? null
          : (v) => (Math.abs(lum(v) - mean) < 0.12 && q.kind === 0 ? 0 : 0.3);
      const set = (p, v) => {
        let t;
        if (f) t = f(v);
        else {
          const r = v >> 11,
            gr = (v >> 6) & 31,
            b = v & 31;
          t = r > 24 && gr > 24 && b > 18 ? 1 : r > 20 && gr > 18 ? 0 : 0.45;
        }
        let out = g(t);
        if (big && !o.text) {
          const L = Math.round(lum(v) * 31);
          out = (L << 11) | ((L * 2) << 5) | L;
        }
        this.poke(p, [out >> 8, out & 255]);
      };
      if (q.kind === 0) for (let i = 0; i < q.w * q.h; i++) set(a + 5 + 2 * i, q.px[i]);
      else each(a + 5, (p) => set(p, (c.u8(p) << 8) | c.u8(p + 1)));
    }
    for (const a of fills) this.poke(a + 5, [this.bg >> 8, this.bg & 255]);
    c.fontsAddr().forEach((_, i) => {
      const F = c.font(i);
      let light = false;
      const L = [];
      F.glyphs.filter(Boolean).forEach((a) =>
        each(a + 1, (p) => {
          const v = lum((c.u8(p) << 8) | c.u8(p + 1));
          L.push(v);
        }),
      );
      light = L.filter((v) => v > 0.93).length > L.length * 0.15;
      const mid = light ? 0.27 : 0.72;
      F.glyphs.filter(Boolean).forEach((a) => {
        if (done.has(a)) return;
        done.add(a);
        each(a + 1, (p) => {
          const v = lum((c.u8(p) << 8) | c.u8(p + 1));
          const o = g(light ? (v - mid) / (1 - mid) : (mid - v) / mid);
          this.poke(p, [o >> 8, o & 255]);
        });
      });
    });
  }
  // ---- infrared
  addGroup(commands) {
    // [{ period, once: [±µs], held?: [±µs], second?: [±µs] }]
    const words = (seq) =>
      Uint8Array.from(
        [
          ...seq.flatMap((d) => {
            let n = Math.max(6, Math.round(Math.abs(d)));
            const o = [];
            const m = d > 0 ? 0x8000 : 0;
            if (m && n > 32767) n = 32767;
            while (n > 32767) {
              const k = n - 32767 < 6 ? 32700 : 32767;
              o.push(k);
              n -= k;
            }
            o.push(m | n);
            return o;
          }),
          1,
          0,
        ].flatMap(u16),
      );
    const group = this.groups.length;
    if (group >= 16) throw new Error('The remote holds at most 16 devices with their own codes.');
    if (commands.length > 255) throw new Error('Too many commands for one device.');
    const recs = commands.map((k) => {
      const lead = [-32767, -17233];
      const form = (once, held) => [
        ...u24(this.alloc(words([...lead, ...once]), 'code')),
        ...u24(held?.length ? this.alloc(words(held), 'code') : 0),
        ...u24(0),
      ];
      // a second form is for codes that flip a bit on every press, and the remote takes the two in turns
      const forms = [form(k.once, k.held), ...(k.second ? [form(k.second, k.held && k.second)] : [])];
      const at = this.top;
      this.fresh(
        Uint8Array.from([
          0,
          ...u24(k.period),
          ...u24(Math.floor(k.period / 2)),
          1,
          ...u24(at),
          forms.length,
          ...forms.flat(),
        ]),
        'code header',
      );
      return at + 7;
    });
    this.groups.push(this.fresh(Uint8Array.from([0, ...u16(recs.length), ...recs.flatMap(u24)]), 'device codes'));
    return commands.map((_, i) =>
      this.list([
        [(group << 8) | i, SEND],
        [(group << 8) | 1, WAIT],
      ]),
    );
  }
  save() {
    const c = this.c;
    const body = c.b;
    const end = BASE + body.length + 2;
    const out = new Uint8Array(body.length + 6);
    out.set(body);
    out.set([...u24(end), 0], 4);
    c.b = out;
    out.set([68, 75, 68, 75], out.length - 4);
    const s = c.checksum();
    out.set(u16(s), out.length - 6);
    c.endAddr = end;
    if (BASE + out.length > STAGING) throw new Error('Too big for the remote.');
    return withHeader(c.header, out);
  }
}
export function withHeader(header, blob) {
  let x = 0x69;
  for (const b of blob) x ^= b;
  let h = new TextDecoder('latin1').decode(header);
  h = h.replace(/(<BINARYDATASIZE>)[^<]*/i, `$1${blob.length}`).replace(/(<CHECKSUM>)[^<]*/i, `$1${x}`);
  const o = new Uint8Array(h.length + blob.length);
  for (let i = 0; i < h.length; i++) o[i] = h.charCodeAt(i);
  o.set(blob, h.length);
  return o;
}

/**
 * Builds a new configuration.
 * project: { look, splash?: { text, seconds }, devices, activities }, as layout.js makes it from a layout file.
 *   device:   { name, title, room, icon, codes?: [{ period, once, held, second }], keys: { scan: ref }, pages: [[button]] }
 *   button:   { label, icon, ref }, or null for an empty place
 *   ref:      { list } a command already on the remote, or { dev, code } a new code of the device with that number
 *   activity: { name, room, icon, list }, empty when the activity menu should show the devices instead
 */
export function build(file, project) {
  const c = new Config(file);
  if (isBuild(c)) throw new Error('This file already has the new screens. Use the backup you made before them.');
  const before = readRemote(c);
  const parts = findParts(c);
  if (!parts.clock || !before.devices.length)
    throw new Error("This backup's screens aren't laid out the way I know, so I will not change it.");
  const start = findStart(c);
  const home = findHome(c, before.menus);
  const showActivities = !!project.activities?.length;
  if (showActivities && before.activityMenu === undefined)
    throw new Error('I could not find the activity menu, so leave "activities" empty.');
  if (showActivities && !start.resume && project.splash)
    throw new Error('I could not find what this remote opens first, so set "splash" to false.');

  const b = new Builder(c, project.look);
  b.parts = parts;
  const template = c.mode(before.devices[0].mode).own; // every device screen shares its handlers and its set of keys
  const handlers = template.filter((e) => e.tag < 0x40).map((e) => [e.tag, e.operand, e.op]);
  const keyTags = template.filter((e) => e.tag >= 0x80).map((e) => e.tag);
  b.recolour();
  b.startTables();
  b.statusBar();
  b.fresh(markBytes(), 'mark');

  // ---- one screen per device
  const codes = project.devices.map((d) => (d.codes?.length ? b.addGroup(d.codes) : []));
  const target = (ref) => ref && (ref.list !== undefined ? ref.list : codes[ref.dev][ref.code]);
  const rows = project.devices.map((d) => {
    for (const k of Object.keys(d.keys || {}))
      if (!keyTags.includes(0x80 | +k)) throw new Error(`The ${KEY_NAMES[k]} key is used by the remote itself.`);
    const keys = keyTags.map((tag) => {
      const list = target(d.keys?.[tag & 63]);
      return list === undefined ? [tag, 0, 0] : [tag, list, CALL];
    });
    const pages = d.pages.map((page, i) => ({
      list: page.flatMap((button, k) => {
        const list = button && target(button.ref);
        return list === undefined || list === null ? [] : [[0x80 | SIDE[k], list, CALL]];
      }),
      program: b.page(drawButtons(project.look, d.title || d.name, page, i + 1, d.pages.length)),
    }));
    const mode = b.mode([...handlers, ...keys], pages);
    return { ...d, entry: [b.list([[mode, SHOW], before.mark]), CALL] };
  });

  // ---- the menus
  const settings =
    before.settings === undefined ? [] : [{ name: 'Settings', icon: 'settings', entry: [before.settings, SHOW] }];
  const menu = (title, items) => {
    const pages = [];
    const count = Math.max(1, Math.ceil(items.length / 4));
    for (let i = 0; i < count; i++) {
      const part = items.slice(4 * i, 4 * i + 4);
      pages.push({
        list: part.flatMap(({ entry }, k) => [
          [0x80 | SIDE[2 * k], ...entry],
          [0x80 | SIDE[2 * k + 1], ...entry],
        ]),
        program: b.page(drawDevices(project.look, part, { title: title + (count > 1 ? ` ${i + 1}/${count}` : '') })),
      });
    }
    return pages;
  };
  const replace = (mode, pages) =>
    b.mode(
      c.mode(mode).own.map((e) => [e.tag, e.operand, e.op]),
      pages,
      mode,
    );
  const devicePages = menu('Devices', showActivities ? rows : [...rows, ...settings]);
  for (const m of before.menus) replace(m, devicePages);
  if (showActivities) {
    const activities = project.activities.map((a) => ({ ...a, entry: [a.list, CALL] }));
    replace(before.activityMenu, menu('Activities', [...activities, ...settings]));
  } else if (before.activityMenu !== undefined) replace(before.activityMenu, devicePages);

  // ---- the start: the splash shows until its timer ends or a key is pressed
  const open = showActivities ? start.resume : [home, CALL];
  const steps = start.steps.map(([o, p]) => [o, p]);
  if (project.splash) {
    const next = open[1] === CALL ? open[0] : b.list([open]);
    b.timers.push(b.fresh(Uint8Array.from([1, project.splash.seconds, 0, 0, ...u16(next), CALL]), 'timer'));
    const timer = b.timers.length - 1;
    const always = [1, 2, 3, 10, 12, 41, 43].map((s) => 0x80 | s);
    const own = [
      [6, 0xeb00 | timer, TIMER],
      [7, 0xea00 | timer, TIMER],
      handlers.find(([tag]) => tag === 45),
      ...[...new Set([...keyTags, ...always])].map((tag) => [tag, next, CALL]),
    ];
    const screen = b.page(drawSplash(project.look, project.splash.text), false);
    steps.push([b.mode(own, [{ list: [], program: screen }]), SHOW]);
  } else if (!showActivities) steps.push(open);
  if (steps.length > start.steps.length)
    b.lists[start.list] = b.fresh(
      Uint8Array.from([steps.length, ...steps.flatMap(([o, p]) => [...u16(o), p])]),
      'start list',
    );
  b.finishTables();
  const out = b.save();
  return { file: out, log: b.log, before, added: out.length - file.length };
}
