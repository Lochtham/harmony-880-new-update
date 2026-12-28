// SPDX-License-Identifier: GPL-3.0-or-later
// Guesses what the codes of a new device are for, from their names: the word and icon a button gets, and which real key
// each one belongs on.
import { fit } from './layout.js';

// what the name looks like, the label, the icon, the real key, and the place on the first page (0 is for keys only)
const KNOWN = [
  [/^(power|pwr|on ?\/?off|(power|pwr) toggle|standby|power on ?\/?off)$/, 'Power', 'power', null, 1],
  [/^((power|pwr) )?on$/, 'On', 'power', null, 2],
  [/^((power|pwr) )?off$/, 'Off', 'standby', null, 3],
  [/^(source|inputs?|input (next|select)|tv ?\/?video|src)$/, 'Input', 'input', null, 4],
  [/^(open ?\/?close|eject|open|tray)$/, 'Open', 'eject', null, 5],
  [/^(home|home menu|smart hub|smart)$/, 'Home', 'home', 'Media', 6],
  [/^(cd|disc|cd play)$/, 'CD', 'disc', null, 7],
  [/^(settings|setup|options?|tools)$/, 'Settings', 'gear', null, 9],
  [/^(aux( in| 1)?|line ?in)$/, 'Aux', 'aux', null, 10],
  [/^(tuner|radio|fm|fm am|am fm)$/, 'Radio', 'radio', null, 11],
  [/^(bluetooth|bt)$/, 'Bluetooth', 'music', null, 12],
  [/^usb$/, 'USB', 'input', null, 13],
  [/^(sleep|timer)$/, 'Sleep', 'sleep', null, 14],
  [/^(picture|aspect|picture mode|p mode|zoom|wide)$/, 'Picture', 'picture', null, 15],
  [/^(sound|sound mode|audio|surround|eq)$/, 'Sound', 'sound', null, 16],
  [/^(pc|computer)$/, 'PC', 'computer', null, 17],
  [/^(menu|main menu)$/, 'Menu', 'menu', 'Menu', 25],
  [/^(back|return|ret)$/, 'Back', 'back', 'Prev ch', 26],
  [/^(info|display|disp)$/, 'Info', 'info', 'Info', 27],
  [/^(guide|epg)$/, 'Guide', 'menu', 'Guide', 28],
  [/^(mute|muting)$/, 'Mute', 'sound', 'Mute', 30],
  [/^(play|play ?\/?pause|play pa)$/, 'Play', 'play', 'Play', 40],
  [/^pause$/, 'Pause', 'pause', 'Pause', 41],
  [/^stop$/, 'Stop', 'stop', 'Stop', 42],
  [/^(next|skip|skip (next|fwd|forward|\+)|next track)$/, 'Skip', 'next', 'Skip', 43],
  [/^(prev|previous|skip (back|prev|-)|prev track|replay)$/, 'Previous', 'prev', 'Replay', 44],
  [/^(rec|record)$/, 'Record', 'record', 'Record', 45],
  [/^(exit|close)$/, 'Exit', 'back', 'Exit', 60],
  [/^(ff|fwd|fast ?(fwd|forward)|forward)$/, 'Forward', 'next', 'Forward', 61],
  [/^(rew|rewind|rwd|fast ?back(ward)?|rw)$/, 'Rewind', 'prev', 'Rewind', 62],
  [/^(vol(ume)? ?(up|\+)|v?\+)$/, 'Vol +', 'sound', 'Vol +', 0],
  [/^(vol(ume)? ?(dn|down|-)|v?-)$/, 'Vol -', 'sound', 'Vol -', 0],
  [/^(ch(annel)? ?(next|up|\+)|p\+|prog ?(up|\+))$/, 'Ch +', 'none', 'Ch +', 0],
  [/^(ch(annel)? ?(prev|dn|down|-)|p-|prog ?(dn|down|-))$/, 'Ch -', 'none', 'Ch -', 0],
  [/^((arrow|cursor) )?up$/, 'Up', 'none', 'Up', 0],
  [/^((arrow|cursor) )?(down|dn)$/, 'Down', 'none', 'Down', 0],
  [/^((arrow|cursor) )?left$/, 'Left', 'none', 'Left', 0],
  [/^((arrow|cursor) )?right$/, 'Right', 'none', 'Right', 0],
  [/^(ok|enter|select|center|sel)$/, 'OK', 'none', 'OK', 0],
  ...Array.from({ length: 10 }, (_, n) => [new RegExp(`^((num|digit) ?)?${n}$`), String(n), 'none', String(n), 0]),
].map(([re, label, icon, key, rank]) => ({ re, label, icon, key, rank }));

/** A name out of a code file the way a person would write it: "KEY_POWER" becomes "Power". */
export function tidy(name) {
  const t = String(name)
    .replace(/^key[ _]/i, '')
    .replace(/_/g, ' ')
    .trim();
  return t === t.toUpperCase() && t.length > 4 ? t[0] + t.slice(1).toLowerCase() : t;
}
const known = (name) => KNOWN.find((k) => k.re.test(tidy(name).toLowerCase()));

export function suggestButton(name) {
  const k = known(name);
  return { label: fit(k?.label ?? tidy(name), 'label'), icon: k?.icon ?? 'dot' };
}

/** Real keys and pages of buttons for a new device. codes is what a layout file holds: { name: code }. */
export function suggestDevice(codes) {
  const found = Object.keys(codes).map((name) => ({ name, k: known(name) }));
  const keys = {};
  for (const { name, k } of found) if (k?.key) keys[k.key] ??= { code: name };
  if (keys.Play) keys.Pause ??= keys.Play;
  const onKeys = new Set(Object.values(keys).map((send) => send.code));
  const first = found.filter(({ k }) => k?.rank).sort((a, b) => a.k.rank - b.k.rank);
  const rest = found.filter(({ name, k }) => !k?.rank && !onKeys.has(name));
  const buttons = [...first, ...rest]
    .slice(0, 48)
    .map(({ name }) => ({ ...suggestButton(name), send: { code: name } }));
  const pages = [];
  for (let i = 0; i < buttons.length; i += 8) pages.push(buttons.slice(i, i + 8));
  return { keys, pages: pages.length ? pages : [[]] };
}
