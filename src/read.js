// SPDX-License-Identifier: GPL-3.0-or-later
// Finds out what is on a remote: its letters, its devices and their commands, its activities and its menus.
// Reads only.
import { CALL, MAP, RUN, SEND, SHOW, SIDE } from './actions.js';

// The status screens every 880 carries, in order. The wording is Logitech's. The list follows the reference and the
// `english.ts` of harmony-explorations (MIT, Danny Bloemendaal).
const STATUS = [
  'Go to Website|to update settings',
  'USB|Initialization',
  'Bootloader|Locked',
  'Real Time Clock',
  'IR LEDs|and|Photodiode',
  'FLASH Memory|ID',
  'FLASH Memory|Erase',
  'FLASH Memory|Write',
  'FLASH Memory|Clear',
  'LCD Module|Failed',
  'PLL Failure',
  'BootRAM|Truncated',
  'Safe Mode',
  'Safe Mode|Requested',
  'Battery Low',
  'Battery Fast|Charge',
  'Battery Trickle\\Charge',
  'Battery Charge|Complete',
  'IR Sending',
  'Invalid|Configuration',
  'Bootloader|Bad Image',
  'Bootloader|Upgrade Failed',
  'Battery ADC|Not Calibrated',
  'LightSense ADC|Not Calibrated',
  'Revision ADC|Not Calibrated',
  'Application|Terminated',
  'Configuration|Corrupted',
  'Missing|License',
];
// Words often found on the other screens. They fill in the letters that the status screens don't use.
const WORDS = [
  'Starting Activity...',
  'Did that fix the',
  'problem?',
  'Yes',
  'No',
  'System Options:',
  'Set Time: Year',
  'Set Time: Hour',
  'January',
  'June',
  'Choose an Activity',
  "I'm Done",
  '12:00',
  'VOL',
  'Vol +',
  'Volume +',
  'Volume -',
  '<< Chp',
  'Chp >>',
  'CD/DVD',
  'On/Off',
  'Off',
  'Pwr Off',
  'Effect',
  'Eject',
  'OK',
  'TV',
  'AV',
  'AV 1',
  'AV 2',
  'Video',
  'Video 1',
  'Videos',
  'Live TV',
  'DVD',
  'DVR',
  'VCR',
  'Zoom',
  'EQ',
  'Quit',
  'Back/Rtn',
  'SD/USB',
  'Fav',
  'Adjust',
  'Watch TV',
  'YouView',
  'Xbox',
  'Next',
  'Jump',
  'Keyboard',
  'Kids',
];

/** Works out which letter each glyph number draws. A remote stores numbers, and every remote numbers its letters anew. */
export function readText(c) {
  const map = {};
  const owner = {};
  const learn = (codes, letters, strict) => {
    if (codes.length !== letters.length) return false;
    if (codes.some((q, i) => map[q] && map[q] !== letters[i])) return false;
    if (strict && codes.some((q, i) => !map[q] && owner[letters[i]] !== undefined)) return false;
    codes.forEach((q, i) => {
      map[q] = letters[i];
      owner[letters[i]] ??= q;
    });
    return true;
  };
  const first = c.u24(c.slot(4)); // where the status screens start
  STATUS.forEach((s, i) => {
    const lines = c
      .render(c.mode(first + i).pages[0].program)
      .texts.filter((t) => t.codes.length && t.y > 20)
      .sort((a, b) => a.y - b.y);
    s.split('|').forEach((l, k) => lines[k] && learn(lines[k].codes, [...l]));
  });
  const parts = findParts(c);
  if (parts.clock)
    for (let m = 0; m < 60; m++)
      for (const t of c.render(parts.clock, { 1: m, 2: 10 }).texts)
        if (t.codes.length === 2 && t.x > 35 && t.x < 60) learn(t.codes, [...String(m).padStart(2, '0')]);

  const seen = [];
  for (let m = 0; m < c.modesAddr().length; m++)
    for (const p of c.mode(m).pages)
      for (const t of c.render(p.program).texts) if (t.codes.length > 1) seen.push(t.codes);
  const words = WORDS.map((w) => [...w]);
  for (let round = 0; round < 3; round++)
    for (const w of words)
      for (const t of seen) {
        const known = t.filter((q, i) => map[q] === w[i]).length;
        if (t.length === w.length && known >= Math.max(1, Math.ceil(w.length / 2))) learn(t, w, true);
      }
  return { map, learn, read: (codes) => codes.map((q) => map[q] ?? '□').join('') };
}

export function findParts(c) {
  // the programs every page queues: sending mark, clock, battery, USB
  const progs = c.screenPrograms(),
    out = {};
  const lists = c.lists().length;
  for (let m = 0; m < c.modesAddr().length; m++) {
    const r = c.mode(m),
      e = r.own.find((x) => x.tag === 45 && x.op === RUN);
    if (!e || !r.pages.length) continue;
    const q = c.render(r.pages[0].program).queued || [];
    const call = q.find(([, o]) => o === CALL),
      run = q.find(([, o]) => o === RUN);
    if (call && run && call[0] < lists) {
      const found = {};
      const walk = (i, d) => {
        if (d > 4) return;
        for (const [o, p] of c.list(i)) {
          if (p === RUN) {
            const a = progs[o & 255];
            let k = c.ins(a);
            if (k.op === 1 || k.op === 3) k = c.ins(a + k.len);
            if (k.cases) found[k.v === 15 ? 'battery' : k.v === 16 ? 'usb' : k.v <= 6 ? 'clock' : 'v' + k.v] = o & 255;
          } else if (p === CALL) walk(o, d + 1);
        }
      };
      walk(call[0], 0);
      if (found.clock !== undefined && found.battery !== undefined)
        return {
          template: m,
          status: call[0],
          sending: run[0],
          sendingProgram: progs[run[0]],
          clockIndex: found.clock,
          clock: progs[found.clock],
          batteryIndex: found.battery,
          battery: progs[found.battery],
          usbIndex: found.usb,
          usb: progs[found.usb],
          event: e,
        };
    }
  }
  return out;
}

/** The names of the devices in the remote's own bookkeeping, such as "TX-NR626" out of "TX-NR626_Power_2". */
function deviceNames(c) {
  const names = c
    .strings()
    .filter((s) => s.level === 1)
    .map((s) => /^(.+)_[A-Za-z]+_\d+$/.exec(s.name)?.[1])
    .filter(Boolean);
  return [...new Set(names)];
}

/**
 * The devices, activities and menus on the remote.
 * devices: [{ mode, name, keys: { scan: command }, buttons: [{ label, ...command }] }], a command being
 * { list, group, index }: the list a key runs, and the infrared code that list sends first.
 */
export function readRemote(c) {
  const text = readText(c);
  const lists = c.lists().length;
  const first = new Map(); // device screen -> the first menu row that opens it
  const menus = [];
  const rowOf = (i) => {
    const l = i < lists ? c.list(i) : [];
    const opens = l.length === 2 && l[0][1] === SHOW && l[1][1] >= 0x80 && l[1][0] === 1;
    return opens ? { mode: l[0][0], mark: l[1] } : null;
  };
  // a device menu is a screen on which every key opens a device
  for (let m = 0; m < c.modesAddr().length; m++) {
    let others = 0;
    const rows = [];
    for (const p of c.mode(m).pages) {
      const screen = c.render(p.program);
      for (const e of c.tagged(p.list).entries) {
        const row = e.op === CALL && rowOf(e.operand);
        if (row) rows.push({ ...row, scan: e.tag & 63, screen });
        else others++;
      }
    }
    if (!rows.length || others) continue;
    menus.push(m);
    for (const r of rows) if (!first.has(r.mode)) first.set(r.mode, r);
  }
  const cellTexts = (screen, scan) => {
    const k = SIDE.indexOf(scan);
    const right = k & 1;
    const y = 24 + 32 * (k >> 1);
    return screen.texts
      .filter((t) => t.y >= y - 4 && t.y < y + 28 && (right ? t.end > 100 : t.x < 40))
      .sort((a, b) => a.y - b.y);
  };
  const label = (screen, scan) =>
    cellTexts(screen, scan)
      .map((t) => text.read(t.codes))
      .join(' ')
      .replace(/- /g, '-')
      .trim();
  // a device's own name gives away letters that no other screen uses
  const names = deviceNames(c).map((n) => [...n.replace(/[_ ]/g, '')]);
  for (const r of first.values()) {
    const codes = cellTexts(r.screen, r.scan)
      .flatMap((t) => t.codes)
      .filter((q) => text.map[q] !== ' ');
    const fits = names.filter(
      (n) => n.length === codes.length && codes.every((q, i) => !text.map[q] || text.map[q] === n[i]),
    );
    if (fits.length === 1) text.learn(codes, fits[0], true);
  }

  const commandOf = (i) => {
    const l = i < lists ? c.list(i) : [];
    return l.length && l[0][1] === SEND ? { list: i, group: l[0][0] >> 8, index: l[0][0] & 255 } : null;
  };
  const devices = [...first.values()].map((r) => {
    const mode = c.mode(r.mode);
    const keys = {};
    for (const e of mode.own) {
      const command = e.tag >= 0x80 && e.op === CALL && commandOf(e.operand);
      if (command) keys[e.tag & 63] = command;
    }
    const buttons = [];
    for (const p of mode.pages) {
      const screen = c.render(p.program);
      const entries = c.tagged(p.list).entries.filter((e) => e.op === CALL);
      entries.sort((a, b) => SIDE.indexOf(a.tag & 63) - SIDE.indexOf(b.tag & 63));
      for (const e of entries) {
        const command = commandOf(e.operand);
        if (command) buttons.push({ ...command, label: label(screen, e.tag & 63) });
      }
    }
    return { mode: r.mode, name: label(r.screen, r.scan), keys, buttons };
  });

  const { mode, settings } = findActivityMenu(c, menus);
  const activities = [];
  if (mode !== undefined)
    for (const p of c.mode(mode).pages) {
      const screen = c.render(p.program);
      const entries = c.tagged(p.list).entries.filter((e) => e.op === CALL);
      entries.sort((a, b) => SIDE.indexOf(a.tag & 63) - SIDE.indexOf(b.tag & 63));
      for (const e of entries) activities.push({ name: label(screen, e.tag & 63), list: e.operand });
    }
  const mark = [...first.values()][0]?.mark;
  // the real keys a device screen may use; the others belong to the remote itself
  const own = devices.length ? c.mode(devices[0].mode).own : [];
  const keyScans = own.filter((e) => e.tag >= 0x80).map((e) => e.tag & 63);
  return { devices, activities, menus, activityMenu: mode, settings, mark, text, commandOf, keyScans };
}

/** The list the Devices key runs while no activity is on. */
export function findHome(c, menus) {
  const maps = c.ptrArray(10, 1);
  for (let i = maps.length - 1; i >= 0; i--) {
    const e = c.tagged(maps[i]).entries;
    if (e.some((x) => x.tag === 2)) continue;
    const d = e.find((x) => x.tag === 0x8a && x.op === CALL);
    if (d && c.list(d.operand).some(([o, p]) => p === SHOW && menus.includes(o))) return d.operand;
  }
  throw new Error('I could not find what the Devices key opens, so I will not change this backup.');
}

/** The menu the Activities key opens, and the settings screen it leads to. Empty when there isn't exactly one. */
export function findActivityMenu(c, menus) {
  if (!menus.length) return {};
  const key = c.mode(menus[0]).own.find((e) => e.tag === 0x8a);
  if (!key) return {};
  const hits = [];
  for (let m = 0; m < c.modesAddr().length; m++) {
    const r = c.mode(m);
    if (r.pages.length && r.own.some((e) => e.tag === 0x81 && e.op === key.op && e.operand === key.operand))
      hits.push(r);
  }
  if (hits.length !== 1) return {};
  const shows = hits[0].pages.flatMap((p) => c.tagged(p.list).entries).filter((e) => e.op === SHOW);
  return { mode: hits[0].index, settings: shows.length === 1 ? shows[0].operand : undefined };
}

const MARK = 'H880 new screens 1'; // written into every build, so that a build isn't mistaken for a backup
export const markBytes = () => new TextEncoder().encode(MARK);
export const isBuild = (c) => new TextDecoder('latin1').decode(c.b).includes(MARK);

/**
 * What the remote runs when it starts: { list, steps, resume }. resume is the step that opens the first screen, which is
 * the menu, or the activity that was on. It is left out when running it a second time could send something.
 */
export function findStart(c) {
  const at = c.slot(9);
  if (c.u8(at) !== 1 || c.u8(at + 3) !== CALL) throw new Error('The start list is not the kind I know.');
  const list = c.u16(at + 1);
  const steps = c.list(list);
  const all = ([o, p], depth = 0) =>
    p === CALL && depth < 8 ? c.list(o).flatMap((step) => all(step, depth + 1)) : [p];
  const resume = steps.find((step) => all(step).some((p) => p === SHOW || p === MAP));
  return { list, steps, resume: resume && !all(resume).includes(SEND) ? resume : undefined };
}
