// SPDX-License-Identifier: GPL-3.0-or-later
// The layout file: what the owner writes to say which devices, buttons and words go on the remote.
import { KEY_NAMES } from './config.js';
import { encode, parseFlipper } from './ir.js';
import { GLYPHS, hasGlyph, ICONS, textWidth, THEMES } from './ui.js';

const SCAN = Object.fromEntries(Object.entries(KEY_NAMES).map(([scan, name]) => [name.toLowerCase(), +scan]));
export const ROOM = { title: 118, titleWithPages: 98, name: 88, room: 76, label: 58, splash: 122 }; // pixels
const FONT = { title: 'title', titleWithPages: 'title', name: 'name', room: 'room', label: 'label', splash: 'splash' };
const same = (a, b) => String(a).toLowerCase() === String(b).toLowerCase();

/** Shortens a text until it fits its place on the screen, and puts ? where there is no letter to draw. */
export function fit(text, place) {
  let t = [...text].map((ch) => (hasGlyph(FONT[place], ch) ? ch : '?')).join('');
  while (textWidth(FONT[place], t) > ROOM[place]) t = t.slice(0, -1).trimEnd();
  return t;
}

const BUTTON_ICONS = [
  [/pwr ?off|power off|standby/i, 'standby'],
  [/pwr|power/i, 'power'],
  [/eject|open/i, 'eject'],
  [/pause/i, 'pause'],
  [/play/i, 'play'],
  [/stop/i, 'stop'],
  [/rec(ord)?\b/i, 'record'],
  [/next|>>|skip/i, 'next'],
  [/prev|<<|replay/i, 'prev'],
  [/return|\bback\b|exit/i, 'back'],
  [/home/i, 'home'],
  [/setup|settings|option|tools/i, 'gear'],
  [/menu|list/i, 'menu'],
  [/info|status|display/i, 'info'],
  [/dvd|blu-?ray|\bbd|\bcd\b|disc/i, 'disc'],
  [/radio|fm|am\b|tuner/i, 'radio'],
  [/music|ipod|phono/i, 'music'],
  [/\bpc\b|computer/i, 'computer'],
  [/sat\b|satellite/i, 'satellite'],
  [/aux/i, 'aux'],
  [/hdmi|input|video\b|\bav\b|source/i, 'input'],
  [/sleep|timer/i, 'sleep'],
  [/aspect|picture|zoom/i, 'picture'],
  [/audio|sound|surround|mute|vol/i, 'sound'],
];
const DEVICE_ICONS = [
  [/receiver|amplifier|\bnr\d/i, 'receiver'],
  [/game|xbox|playstation|nintendo/i, 'console'],
  [/dvd|blu-?ray|\bbd|\bcd\b|dvl/i, 'cd-player'],
  [/box|stick|satellite|cable|dtr/i, 'box'],
  [/speaker|soundbar/i, 'speaker'],
  [/lamp|light/i, 'lamp'],
  [/fan/i, 'fan'],
  [/stereo|music|radio|fm/i, 'music'],
];
const guess = (table, text, other) => table.find(([re]) => re.test(text))?.[1] ?? other;

/** A first layout for a remote: every device with all its commands and every activity, ready to edit. */
export function starterLayout(remote) {
  const unread = (name) => !name || name.includes('□');
  const from = (list, i) =>
    unread(list[i].name) || list.some((x, k) => k !== i && same(x.name, list[i].name)) ? i + 1 : list[i].name;
  const device = (d, i) => {
    const buttons = d.buttons.map((b) => {
      const unique = !unread(b.label) && d.buttons.filter((x) => same(x.label, b.label)).length === 1;
      return {
        label: fit(b.label || '?', 'label'),
        icon: guess(BUTTON_ICONS, b.label, 'dot'),
        send: unique ? { button: b.label } : { command: b.list },
      };
    });
    const pages = [];
    for (let k = 0; k < buttons.length; k += 8) pages.push(buttons.slice(k, k + 8));
    return {
      name: fit(d.name || `Device ${i + 1}`, 'name'),
      room: '',
      icon: guess(DEVICE_ICONS, d.name, 'tv'),
      from: from(remote.devices, i),
      pages: pages.length ? pages : [[]],
    };
  };
  return {
    look: 'night',
    splash: { text: 'Hello', seconds: 2 },
    activities: remote.activities.map((a, i) => ({
      name: fit(a.name || `Activity ${i + 1}`, 'name'),
      room: '',
      icon: guess(DEVICE_ICONS, a.name, 'tv'),
      from: from(remote.activities, i),
    })),
    devices: remote.devices.map(device),
  };
}

/**
 * Checks a layout against the remote and turns it into what build() takes. Collects every problem before it gives up, so
 * they can all be fixed in one go. readFile is called with the name in "codesFile".
 */
export function resolveLayout(layout, remote, readFile) {
  const problems = [];
  const notes = [];
  const bad = (where, text) => problems.push(`${where}: ${text}`);
  const words = (where, text, place, needed = true) => {
    if (text === undefined || text === '') return needed && bad(where, 'is missing');
    if (typeof text !== 'string') return bad(where, 'must be text');
    const odd = [...new Set([...text].filter((ch) => !hasGlyph(FONT[place], ch)))];
    if (odd.length) bad(where, `there is no letter for ${odd.map((ch) => JSON.stringify(ch)).join(' ')}`);
    const over = textWidth(FONT[place], text) - ROOM[place];
    if (over > 0) bad(where, `"${text}" is ${over} pixels too wide, so make it shorter`);
  };
  const oneOf = (where, value, table, what) =>
    Object.hasOwn(table, value ?? '') || bad(where, `there is no ${what} called "${value}"`);
  const unknown = (where, object, known) => {
    for (const k of Object.keys(object)) if (!known.includes(k)) bad(where, `"${k}" means nothing here`);
  };
  const find = (where, list, from, what) => {
    if (Number.isInteger(from)) return list[from - 1] ?? void bad(where, `there is no ${what} number ${from}`);
    const hits = list.filter((x) => same(x.name, from));
    if (hits.length === 1) return hits[0];
    const why = hits.length
      ? `${hits.length} are called "${from}", so use the number that info shows`
      : `no ${what} is called "${from}"`;
    return void bad(where, why);
  };

  if (typeof layout !== 'object' || layout === null || Array.isArray(layout))
    throw new Error('The layout must be a JSON object.');
  unknown('layout', layout, ['look', 'splash', 'activities', 'devices']);
  const look = layout.look ?? 'night';
  oneOf('look', look, THEMES, 'look');
  let splash;
  if (layout.splash) {
    splash = { text: layout.splash.text, seconds: layout.splash.seconds ?? 2 };
    words('splash.text', splash.text, 'splash');
    if (!Number.isInteger(splash.seconds) || splash.seconds < 1 || splash.seconds > 10)
      bad('splash.seconds', 'must be 1 to 10');
  }

  const list = Array.isArray(layout.devices) ? layout.devices : [];
  if (!list.length) bad('devices', 'at least one is needed');
  if (list.length > 15) bad('devices', 'an 880 takes at most 15');
  const names = list.map((d, i) => {
    let named = { ...d.codes };
    if (d.codesFile) {
      try {
        const { codes, skipped } = parseFlipper(readFile(d.codesFile));
        named = { ...codes, ...named };
        if (skipped.length) notes.push(`${d.codesFile}: left out ${skipped.join(', ')}, in a protocol not known here`);
      } catch (e) {
        bad(`devices[${i}] codesFile`, e.message);
      }
    }
    return named;
  });
  const used = list.map(() => []); // only the codes that a key or button uses go on the remote
  const devices = list.map((d, i) => {
    const at = `devices[${i}]${d.name ? ` (${d.name})` : ''}`;
    unknown(at, d, ['name', 'title', 'room', 'icon', 'from', 'otherKeys', 'keys', 'codes', 'codesFile', 'pages']);
    words(`${at} name`, d.name, 'name');
    words(`${at} room`, d.room, 'room', false);
    oneOf(`${at} icon`, d.icon, ICONS, 'device icon');
    const pageCount = d.pages?.length ?? 0;
    if (!Array.isArray(d.pages) || !pageCount) bad(`${at} pages`, 'at least one is needed, and it may be empty: [[]]');
    words(`${at} title`, d.title || d.name, pageCount > 1 ? 'titleWithPages' : 'title');

    const source =
      d.from === undefined ? undefined : find(`${at} from`, remote.devices, d.from, 'device on the remote');
    const resolve = (where, send) => {
      if (typeof send !== 'object' || send === null)
        return void bad(where, 'must be {"key"}, {"button"}, {"command"} or {"code"}');
      unknown(where, send, ['key', 'button', 'command', 'code', 'device']);
      if (send.code !== undefined) {
        const dev =
          send.device === undefined
            ? i
            : Number.isInteger(send.device)
              ? send.device - 1
              : list.findIndex((x) => same(x.name, send.device));
        if (!list[dev]) return void bad(where, `no device in this layout is called "${send.device}"`);
        if (!Object.hasOwn(names[dev], send.code)) return void bad(where, `there is no code called "${send.code}"`);
        if (!used[dev].includes(send.code)) used[dev].push(send.code);
        return { dev, code: used[dev].indexOf(send.code) };
      }
      if (send.command !== undefined) {
        if (!Number.isInteger(send.command) || !remote.commandOf(send.command))
          return void bad(where, `${send.command} is not a command on this remote`);
        return { list: send.command };
      }
      const device =
        send.device === undefined ? source : find(where, remote.devices, send.device, 'device on the remote');
      if (!device)
        return send.device === undefined && d.from === undefined
          ? void bad(where, 'say which "device" on the remote')
          : undefined;
      if (send.key !== undefined) {
        const command = device.keys[SCAN[String(send.key).toLowerCase()]];
        return command
          ? { list: command.list }
          : void bad(where, `the ${send.key} key does nothing for ${device.name}`);
      }
      const hits = device.buttons.filter((b) => same(b.label, send.button));
      if (hits.length === 1) return { list: hits[0].list };
      const why = hits.length
        ? `has ${hits.length} buttons called "${send.button}", so use {"command": number}`
        : `has no button called "${send.button}"`;
      return void bad(where, `${device.name} ${why}`);
    };

    const otherKeys = d.otherKeys ?? 'same';
    if (!['same', 'off'].includes(otherKeys)) bad(`${at} otherKeys`, 'must be "same" or "off"');
    const keys = {};
    if (source && otherKeys === 'same')
      for (const [scan, command] of Object.entries(source.keys)) keys[scan] = { list: command.list };
    for (const [name, send] of Object.entries(d.keys ?? {})) {
      const scan = SCAN[name.toLowerCase()];
      if (scan === undefined) bad(`${at} keys`, `there is no key called "${name}"`);
      else if (send === null) delete keys[scan];
      else keys[scan] = resolve(`${at} key ${name}`, send);
    }
    const pages = (d.pages ?? []).map((page, p) => {
      if (page.length > 8) bad(`${at} page ${p + 1}`, 'holds more than 8 buttons');
      return page.map((b, k) => {
        if (!b) return null;
        const where = `${at} page ${p + 1} button ${k + 1}`;
        unknown(where, b, ['label', 'icon', 'send']);
        words(`${where} label`, b.label, 'label');
        if (b.icon !== undefined) oneOf(`${where} icon`, b.icon, GLYPHS, 'button icon');
        return { label: b.label, icon: b.icon, ref: resolve(where, b.send) };
      });
    });
    return { name: d.name, title: d.title, room: d.room, icon: d.icon, keys, pages };
  });
  devices.forEach((d, i) => {
    d.codes = used[i].map((name) => {
      try {
        return encode(names[i][name]);
      } catch (e) {
        return void bad(`devices[${i}] (${d.name}) code ${name}`, e.message);
      }
    });
  });

  const activities = (layout.activities ?? []).map((a, i) => {
    const at = `activities[${i}]${a.name ? ` (${a.name})` : ''}`;
    unknown(at, a, ['name', 'room', 'icon', 'from']);
    words(`${at} name`, a.name, 'name');
    words(`${at} room`, a.room, 'room', false);
    oneOf(`${at} icon`, a.icon, ICONS, 'device icon');
    const source = find(`${at} from`, remote.activities, a.from ?? a.name, 'activity on the remote');
    return { name: a.name, room: a.room, icon: a.icon, list: source?.list };
  });

  if (problems.length) throw new Error(`The layout needs ${problems.length} fix(es):\n  - ${problems.join('\n  - ')}`);
  return { project: { look, splash, devices, activities }, notes };
}
