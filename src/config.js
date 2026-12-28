// SPDX-License-Identifier: GPL-3.0-or-later
// Reads a Harmony 880 configuration. Written from the public reference of harmony-explorations (MIT, Danny Bloemendaal),
// which also measured the key numbers below: https://github.com/dannybloe/harmony-explorations
export const BASE = 0x20000; // where a configuration starts in the remote's memory
export const W = 128;
export const H = 160;
export const KEY_NAMES = {
  5: 'L1',
  6: 'L2',
  7: 'L3',
  8: 'L4',
  45: 'R1',
  46: 'R2',
  48: 'R3',
  44: 'R4',
  12: 'Prev',
  43: 'Next',
  1: 'Activities',
  2: 'Off',
  3: 'Help',
  10: 'Devices',
  11: 'Mute',
  13: 'Vol +',
  15: 'Vol -',
  14: 'Left',
  16: 'Up',
  34: 'Down',
  35: 'Right',
  33: 'OK',
  17: 'Menu',
  18: 'Exit',
  20: 'Chevron up',
  52: 'Chevron down',
  21: 'Stop',
  22: 'Record',
  23: 'Rewind',
  24: 'Replay',
  25: '1',
  57: '2',
  58: '3',
  26: '4',
  61: '5',
  59: '6',
  29: '7',
  27: '8',
  62: '9',
  32: '0',
  31: 'Clear',
  63: 'Enter',
  36: 'Ch -',
  37: 'Ch +',
  38: 'Media',
  40: 'Prev ch',
  41: 'Glow',
  50: 'Guide',
  51: 'Info',
  53: 'Skip',
  54: 'Forward',
  55: 'Pause',
  56: 'Play',
};
const dec = new TextDecoder('latin1');

export class Config {
  constructor(file) {
    file = new Uint8Array(file);
    let start = 0;
    const head = dec.decode(file.subarray(0, Math.min(file.length, 20000)));
    const i = head.indexOf('</INFORMATION>');
    if (i >= 0) {
      start = i + 14;
      if (file[start] === 13) start++;
      if (file[start] === 10) start++;
    }
    this.header = file.slice(0, start);
    this.b = file.slice(start);
    if (dec.decode(this.b.subarray(0, 4)) !== 'TPTP')
      throw new Error('This is not a Harmony 880 family configuration.');
    if (this.b[9] !== 21 || dec.decode(this.b.subarray(0x5f, 0x63)) !== 'WLWL')
      throw new Error('The section table is not the one an 880 uses.');
    const end = this.u32(BASE + 4);
    this.endAddr = end;
    if (dec.decode(this.b.subarray(end - BASE, end - BASE + 4)) !== 'DKDK')
      throw new Error('The end marker is missing, so the backup is cut short or damaged.');
    this.trailing = this.b.slice(end - BASE + 4);
    this.b = this.b.slice(0, end - BASE + 4);
    if (this.checksum() !== this.u16(end - 2))
      throw new Error('The checksum does not match, so the backup is damaged.');
  }
  at(a) {
    const o = a - BASE;
    if (o < 0 || o >= this.b.length) throw new Error('address outside the file: 0x' + a.toString(16));
    return o;
  }
  u8(a) {
    return this.b[this.at(a)];
  }
  u16(a) {
    const o = this.at(a);
    return this.b[o] | (this.b[o + 1] << 8);
  }
  u24(a) {
    const o = this.at(a);
    return this.b[o] | (this.b[o + 1] << 8) | (this.b[o + 2] << 16);
  }
  u32(a) {
    const o = this.at(a);
    return (this.b[o] | (this.b[o + 1] << 8) | (this.b[o + 2] << 16) | (this.b[o + 3] << 24)) >>> 0;
  }
  slotField(n) {
    return BASE + 0x0c + 4 * n;
  } // raw slot n's address field
  slot(n) {
    return this.u24(this.slotField(n));
  }
  get arch() {
    return this.u8(this.slot(1));
  }
  get skin() {
    return this.u8(this.slot(1) + 2);
  }
  checksum() {
    let a = 0x21,
      z = 0x43;
    const n = (this.b.length - 6) >> 1;
    for (let i = 0; i < n; i++) {
      a ^= this.b[2 * i];
      z ^= this.b[2 * i + 1];
    }
    return a | (z << 8);
  }
  // ---- tables
  ptrArray(raw, cw) {
    const s = this.slot(raw);
    const n = cw === 1 ? this.u8(s) : cw === 2 ? this.u16(s) : this.u24(s);
    return Array.from({ length: n }, (_, i) => this.u24(s + cw + 3 * i));
  }
  fontsAddr() {
    return this.ptrArray(7, 2);
  }
  lists() {
    return this.ptrArray(11, 2);
  }
  list(i) {
    const a = this.u24(this.slot(11) + 2 + 3 * i);
    const n = this.u8(a);
    return Array.from({ length: n }, (_, k) => [this.u16(a + 1 + 3 * k), this.u8(a + 3 + 3 * k)]);
  }
  screenPrograms() {
    return this.ptrArray(12, 2);
  }
  modesAddr() {
    return this.ptrArray(6, 3);
  }
  tagged(a) {
    let n = this.u8(a),
      p = a + 1,
      wide = false;
    if (n === 0) {
      wide = true;
      n = this.u8(a + 1);
      p = a + 2;
    }
    const e = [];
    for (let i = 0; i < n; i++) {
      let flags;
      if (wide) flags = this.u8(p++);
      e.push({ tag: this.u8(p), operand: this.u16(p + 1), op: this.u8(p + 3), flags, at: p });
      p += 4;
    }
    return { entries: e, end: p, wide };
  }
  mode(i) {
    const p = this.u24(this.slot(6) + 3 + 3 * i);
    const start = this.u24(p + 1);
    const n = this.u16(p + 4);
    const own = this.tagged(start);
    const pages = [];
    for (let k = 0; k < n; k++) {
      const pg = this.u24(p + 6 + 3 * k);
      pages.push({ at: pg, list: this.u24(pg), program: this.u24(pg + 3) });
    }
    return { index: i, ptr: p, kind: this.u8(p), start, own: own.entries, program: own.end, pages };
  }
  // ---- screen programs
  ins(a) {
    const op = this.u8(a);
    const len = { 0: 1, 1: 7, 2: 6, 3: 10, 4: 6, 16: 2, 17: 4, 20: 4, 21: 5 }[op];
    if (len) return { op, a, len };
    if (op === 5) {
      let e = a + 3;
      while (this.u8(e)) e++;
      return { op, a, len: e - a + 1 };
    }
    if (op === 18 || op === 19) {
      const w = op - 17;
      let p = a + 2;
      const rd = (q) => (w === 1 ? this.u8(q) : this.u16(q));
      const cases = [];
      let n = rd(p);
      p += w;
      for (let i = 0; i < n; i++) {
        cases.push({ lo: rd(p), hi: rd(p), to: this.u24(p + w), field: p + w });
        p += w + 3;
      }
      n = rd(p);
      p += w;
      for (let i = 0; i < n; i++) {
        cases.push({ lo: rd(p), hi: rd(p + w), to: this.u24(p + 2 * w), field: p + 2 * w });
        p += 2 * w + 3;
      }
      return { op, a, len: p - a, v: this.u8(a + 1), cases };
    }
    return { op: 0, a, len: 1, bad: op };
  }
  picture(a) {
    const kind = this.u8(a),
      w = this.u16(a + 1),
      h = this.u16(a + 3);
    let p = a + 5;
    const px = new Int32Array(w * h).fill(-1);
    if (kind === 0) {
      for (let i = 0; i < w * h; i++, p += 2) px[i] = (this.u8(p) << 8) | this.u8(p + 1);
    } else if (kind === 1) p = this.runs(p, px, w, h, true);
    else throw new Error('picture kind ' + kind);
    return { a, kind, w, h, px, len: p - a };
  }
  runs(p, px, w, h) {
    // skip/literal stream; 0x80 breaks a row in a picture, 0x00 ends it
    let x = 0,
      y = 0;
    for (;;) {
      const c = this.u8(p++);
      if (c === 0) break;
      if (c === 0x80) {
        x = 0;
        y++;
        continue;
      }
      if (c & 0x80) x += c & 0x7f;
      else
        for (let i = 0; i < c; i++, p += 2, x++) if (x < w && y < h) px[y * w + x] = (this.u8(p) << 8) | this.u8(p + 1);
    }
    return p;
  }
  font(i) {
    const s = this.fontsAddr()[i];
    const n = this.u8(s + 2);
    return {
      i,
      a: s,
      h: this.u8(s),
      first: this.u8(s + 1),
      n,
      glyphs: Array.from({ length: n }, (_, k) => this.u24(s + 3 + 3 * k)),
    };
  }
  glyph(f, code) {
    const a = f.glyphs[code - f.first];
    if (!a) return undefined;
    const w = this.u8(a);
    const px = new Int32Array(w * f.h).fill(-1);
    let p = a + 1,
      i = 0;
    for (;;) {
      const c = this.u8(p++);
      if (c === 0) break;
      if (c & 0x80) i += c & 0x7f;
      else for (let k = 0; k < c; k++, p += 2) px[i++] = (this.u8(p) << 8) | this.u8(p + 1);
    }
    return { a, w, h: f.h, px, len: p - a, filled: i };
  }
  codes(a) {
    const r = [];
    while (this.u8(a)) r.push(this.u8(a++));
    return r;
  }
  // Draw a program the way the remote does. vars: state variable values for switches.
  render(program, vars = {}, scr) {
    scr = scr || { px: new Int32Array(W * H).fill(-1), texts: [], pics: [], warn: [] };
    let a = program,
      font = null,
      steps = 0;
    const put = (x, y, c) => {
      if (c >= 0 && x >= 0 && y >= 0 && x < W && y < H) scr.px[y * W + x] = c;
    };
    while (steps++ < 4000) {
      const q = this.ins(a),
        r = (k) => this.u8(a + 1 + k);
      if (q.bad) {
        scr.warn.push('opcode ' + q.bad);
        break;
      }
      if (q.op === 0) break;
      if (q.op === 1) {
        const c = (r(4) << 8) | r(5);
        if (r(1) + r(3) < 256)
          for (let y = r(1); y < r(1) + r(3); y++) for (let x = r(0); x < r(0) + r(2); x++) put(x, y, c);
      } else if (q.op === 2) {
        const p = this.picture(this.u24(a + 3));
        scr.pics.push({ x: r(0), y: r(1), a: p.a, w: p.w, h: p.h, field: a + 3 });
        for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) put(r(0) + x, r(1) + y, p.px[y * p.w + x]);
      } else if (q.op === 3) {
        const p = this.picture(this.u24(a + 7));
        scr.pics.push({ x: r(0), y: r(1), a: p.a, w: r(4), h: r(5), sx: r(2), sy: r(3), field: a + 7 });
        for (let y = 0; y < r(5); y++)
          for (let x = 0; x < r(4); x++) put(r(0) + x, r(1) + y, p.px[(r(3) + y) * p.w + r(2) + x] ?? -1);
      } else if (q.op === 4 || q.op === 5) {
        const s = q.op === 4 ? this.u24(a + 3) : a + 3;
        const codes = this.codes(s);
        let x = r(0);
        for (const c of codes) {
          const g = font && this.glyph(font, c);
          if (!g) {
            scr.warn.push('no glyph ' + c);
            continue;
          }
          for (let gy = 0; gy < g.h; gy++) for (let gx = 0; gx < g.w; gx++) put(x + gx, r(1) + gy, g.px[gy * g.w + gx]);
          x += g.w;
        }
        scr.texts.push({ x: r(0), y: r(1), end: x, font: font?.i, codes, at: s, ins: a });
      } else if (q.op === 16) font = this.font(r(0));
      else if (q.op === 17) {
        const operand = this.u16(a + 1),
          op = r(2);
        scr.queued = scr.queued || [];
        scr.queued.push([operand, op]);
      } else if (q.op === 21) {
        for (let y = r(1); y < r(1) + r(3); y++)
          for (let x = r(0); x < r(0) + r(2); x++) {
            const c = scr.px[y * W + x];
            if (c >= 0) scr.px[y * W + x] = c ^ 0xffff;
          }
      } else if (q.op === 20) {
        a = this.u24(a + 1);
        continue;
      } else if (q.cases) {
        const v = vars[q.v] ?? 0;
        const c = q.cases.find((k) => v >= k.lo && v <= k.hi);
        if (c) {
          a = c.to;
          continue;
        }
      }
      a += q.len;
    }
    return scr;
  }
  // The whole page: its program, then the screen programs it queues (0x73) directly or through lists (0x7F).
  renderPage(program, vars = {}) {
    const scr = this.render(program, vars);
    const q = (scr.queued || []).slice();
    let guard = 0;
    const lists = this.lists(),
      progs = this.screenPrograms();
    while (q.length && guard++ < 200) {
      const [operand, op] = q.shift();
      scr.queued = [];
      if (op === 0x73) this.render(progs[operand & 0xff], vars, scr);
      else if (op === 0x7f && lists[operand])
        q.unshift(...this.list(operand).filter(([, o]) => o === 0x73 || o === 0x7f));
      q.unshift(...scr.queued);
    }
    return scr;
  }
  strings() {
    // named nodes of slot 0
    const s = this.slot(0),
      n = this.u24(s + 2),
      out = [];
    let p = s + 5;
    while (p < s + n) {
      const l = this.u16(p + 1);
      out.push({
        level: this.u16(p + 3),
        index: this.u16(p + 5),
        name: dec.decode(this.b.subarray(this.at(p + 7), this.at(p + 3 + l))),
      });
      p += 3 + l;
    }
    return out;
  }
}
export function toRGBA(px, scale = 1, w = W, h = H, undrawn = [0, 0, 0]) {
  const o = new Uint8ClampedArray(w * h * scale * scale * 4);
  const W2 = w * scale;
  for (let y = 0; y < h * scale; y++)
    for (let x = 0; x < W2; x++) {
      const c = px[((y / scale) | 0) * w + ((x / scale) | 0)],
        i = (y * W2 + x) * 4;
      const r = c < 0 ? undrawn : [((c >> 11) * 255) / 31, (((c >> 5) & 63) * 255) / 63, ((c & 31) * 255) / 31];
      o[i] = r[0];
      o[i + 1] = r[1];
      o[i + 2] = r[2];
      o[i + 3] = 255;
    }
  return o;
}
