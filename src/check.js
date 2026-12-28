// SPDX-License-Identifier: GPL-3.0-or-later
// Compares a new configuration with the one it came from. Uses the reader alone and shares nothing with the builder, so a
// mistake in the builder has to get past different code.
import { CALL, RUN, SEND, SHOW, TIMER } from './actions.js';
import { BASE, Config } from './config.js';
import { findStart, readRemote } from './read.js';
import { drawButtons } from './ui.js';

const FIRMWARE_COPY = 0x1d0000;
const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** One infrared code as stored: its carrier, and the pulses of its once, held and tail parts. */
export function readCode(c, group, index) {
  const record = c.u24(c.ptrArray(5, 1)[group] + 3 + 3 * index);
  const start = c.u24(record + 1);
  const pulses = (a) => {
    const out = [];
    for (; a && c.u16(a); a += 2) if (c.u16(a) !== 1) out.push(c.u16(a) & 0x8000 ? c.u16(a) & 0x7fff : -c.u16(a));
    return out;
  };
  const groups = Array.from({ length: c.u8(record + 4) }, (_, g) =>
    [0, 1, 2].map((k) => pulses(c.u24(record + 5 + 9 * g + 3 * k))),
  );
  return { period: c.u24(start + 1), kind: c.u8(record), groups };
}

export function check(oldFile, newFile, project) {
  const results = [];
  const add = (name, ok, detail = '') => results.push({ name, ok: !!ok, detail: String(detail) });
  const a = new Config(oldFile);
  const b = new Config(newFile); // throws when a marker or the inner checksum is wrong
  const remote = readRemote(a);

  // ---- the container
  const text = (c) => new TextDecoder('latin1').decode(c.header);
  const field = (c, tag) => new RegExp(`<${tag}>([^<]*)`, 'i').exec(text(c))?.[1];
  const sum = (c) => c.b.reduce((x, v) => x ^ v, 0x69);
  const strip = (c) => text(c).replace(/<(CHECKSUM|BINARYDATASIZE)>[^<]*/gi, '');
  add('the backup is whole', +field(a, 'CHECKSUM') === sum(a));
  add('size and checksum are right', +field(b, 'CHECKSUM') === sum(b) && +field(b, 'BINARYDATASIZE') === b.b.length);
  add('the rest of the header is untouched', strip(a) === strip(b));
  add(
    'it fits',
    BASE + b.b.length <= FIRMWARE_COPY,
    `${Math.round((100 * b.b.length) / (FIRMWARE_COPY - BASE))}% of the space`,
  );

  // ---- everything that was there and should still be
  const groupsA = a.ptrArray(5, 1);
  const groupsB = b.ptrArray(5, 1);
  let codes = 0;
  let changed = 0;
  groupsA.forEach((g, i) => {
    for (let k = 0; k < a.u16(g + 1); k++, codes++) if (!equal(readCode(a, i, k), readCode(b, i, k))) changed++;
  });
  add('every infrared code is as it was', !changed && groupsA.every((g, i) => g === groupsB[i]), `${codes} codes`);
  const start = findStart(a);
  const listCount = a.lists().length;
  const lists = Array.from({ length: listCount }, (_, i) => i).filter((i) => !equal(a.list(i), b.list(i)));
  const newStart = b.list(start.list);
  add(
    'every action list is as it was, but for the start',
    lists.every((i) => i === start.list),
    `${listCount} lists`,
  );
  add(
    'the start only gained a last step',
    equal(newStart.slice(0, start.steps.length), start.steps) && newStart.length <= start.steps.length + 1,
  );
  const modeCount = a.modesAddr().length;
  const mayChange = [...remote.menus, remote.activityMenu];
  const modes = Array.from({ length: modeCount }, (_, i) => i).filter((i) => !equal(a.mode(i), b.mode(i)));
  add(
    'only the menus are replaced',
    modes.every((m) => mayChange.includes(m)),
    `${modes.length} of ${modeCount} screens`,
  );
  const mapsA = a.ptrArray(10, 1);
  add(
    'the key maps are as they were',
    equal(mapsA, b.ptrArray(10, 1)) && mapsA.every((p) => equal(a.tagged(p), b.tagged(p))),
  );
  const timers = a.ptrArray(13, 1);
  add('the timers are as they were', equal(timers, b.ptrArray(13, 1).slice(0, timers.length)));

  // ---- everything in the new file leads somewhere
  const count = {
    lists: b.lists().length,
    modes: b.modesAddr().length,
    programs: b.screenPrograms().length,
    timers: b.ptrArray(13, 1).length,
  };
  const lost = [];
  const follow = (o, p, where) => {
    const low = o & 255;
    const ok =
      p === CALL
        ? o < count.lists
        : p === SHOW
          ? o < count.modes
          : p === RUN
            ? low < count.programs
            : p === SEND
              ? groupsB[o >> 8] !== undefined && low < b.u16(groupsB[o >> 8] + 1)
              : p === TIMER && o >> 8 === 0xeb
                ? low < count.timers
                : true;
    if (!ok) lost.push(where);
  };
  for (let i = 0; i < count.lists; i++) for (const [o, p] of b.list(i)) follow(o, p, `list ${i}`);
  let pages = 0;
  let warnings = 0;
  const moments = [{}, { 1: 59, 2: 23, 4: 6, 9: 7, 15: 1, 16: 1, 17: 1 }]; // clock, battery, cable and sending mark
  for (let m = 0; m < count.modes; m++) {
    const mode = b.mode(m);
    for (const e of mode.own) follow(e.operand, e.op, `screen ${m}`);
    for (const p of mode.pages) {
      pages++;
      for (const e of b.tagged(p.list).entries) follow(e.operand, e.op, `screen ${m}`);
      for (const vars of moments) warnings += b.renderPage(p.program, vars).warn.length;
    }
  }
  add('every action leads somewhere', !lost.length, lost.slice(0, 5).join(', '));
  add('every screen draws', !warnings, `${pages} pages`);

  // ---- the new screens send what the layout says
  if (project) {
    const wrong = [];
    const ugly = [];
    const sends = (c, i, depth = 0) =>
      c
        .list(i)
        .flatMap(([o, p]) =>
          p === SEND ? [[o >> 8, o & 255]] : p === CALL && depth < 8 ? sends(c, o, depth + 1) : [],
        );
    const scans = [5, 45, 6, 46, 7, 48, 8, 44];
    project.devices.forEach((d, i) => {
      const mode = b.mode(modeCount + i);
      const compare = (where, entries, scan, ref) => {
        const e = entries.find((x) => x.tag === (0x80 | scan) && x.op === CALL);
        if (!e || !ref) return !!e === !!ref || wrong.push(where);
        const got = sends(b, e.operand);
        if (ref.list !== undefined) return equal(got, sends(a, ref.list)) || wrong.push(where);
        const code = project.devices[ref.dev].codes[ref.code];
        const stored = got.length === 1 && got[0][0] >= groupsA.length && readCode(b, ...got[0]);
        const near = (x, y = []) => equal(join(x), join(y));
        return (
          (stored &&
            stored.period === code.period &&
            stored.groups.length === (code.second ? 2 : 1) &&
            near(stored.groups[0][0], [-50000, ...code.once]) &&
            near(stored.groups[0][1], code.held) &&
            (!code.second ||
              (near(stored.groups[1][0], [-50000, ...code.second]) &&
                near(stored.groups[1][1], code.held && code.second)))) ||
          wrong.push(where)
        );
      };
      for (const e of mode.own)
        if (e.tag >= 0x80) compare(`${d.name} key ${e.tag & 63}`, mode.own, e.tag & 63, d.keys[e.tag & 63]);
      d.pages.forEach((page, p) => {
        const entries = b.tagged(mode.pages[p].list).entries;
        // below the clock, the remote has to show the very pixels that were drawn
        const shows = b.renderPage(mode.pages[p].program, moments[1]).px;
        const drawn = drawButtons(project.look, d.title || d.name, page, p + 1, d.pages.length).px;
        if (!drawn.every((v, at) => at < 128 * 11 || v === shows[at])) ugly.push(`${d.name} page ${p + 1}`);
        scans.forEach((scan, k) => compare(`${d.name} page ${p + 1} button ${k + 1}`, entries, scan, page[k]?.ref));
      });
    });
    add('every page of buttons looks as drawn', !ugly.length, ugly.slice(0, 5).join(', '));
    add('every key and button sends what the layout says', !wrong.length, wrong.slice(0, 5).join(', '));
  }
  return results;
}

/** Adds up neighbours of the same kind, because one long space is stored as several words. */
function join(pulses) {
  const out = [];
  for (const d of pulses) {
    if (out.length && Math.sign(out.at(-1)) === Math.sign(d)) out[out.length - 1] += d;
    else out.push(d);
  }
  return out;
}
