// SPDX-License-Identifier: GPL-3.0-or-later
// What the page edits: a layout file with two differences. Every device has an id, so that a button can point at a code of
// another new device while names and order change, and everything on the remote is sent by its command number.
import { KEY_NAMES } from '../src/config.js';
import { fit, resolveLayout } from '../src/layout.js';

const SCAN = Object.fromEntries(Object.entries(KEY_NAMES).map(([scan, name]) => [name, +scan]));
let last = 0;
export const newId = () => `d${++last}`;
const clone = (x) => JSON.parse(JSON.stringify(x));

export function fromLayout(layout, remote) {
  const { project } = resolveLayout(layout, remote, () => {
    throw new Error('this setup keeps its codes in a separate file, which the page cannot open');
  });
  const out = clone(layout);
  out.look ??= 'night';
  out.splash ??= false;
  out.activities ??= [];
  const ids = out.devices.map(newId);
  const convert = (send, ref) =>
    ref.list !== undefined ? { command: ref.list } : { code: send.code, id: ids[ref.dev] };
  out.devices.forEach((d, i) => {
    const made = project.devices[i];
    d.id = ids[i];
    d.room ??= '';
    // the device on the remote goes by number, because a saved name may stand twice in the list
    if (d.from !== undefined && !Number.isInteger(d.from))
      d.from = remote.devices.findIndex((x) => x.name.toLowerCase() === d.from.toLowerCase()) + 1;
    d.keys ??= {};
    for (const [name, send] of Object.entries(d.keys)) {
      const exact = Object.keys(SCAN).find((k) => k.toLowerCase() === name.toLowerCase());
      delete d.keys[name];
      d.keys[exact] = send && convert(send, made.keys[SCAN[exact]]);
    }
    d.pages = d.pages.map((page, p) => {
      const full = page.map(
        (b, k) => b && { ...b, icon: b.icon ?? 'none', send: convert(b.send, made.pages[p][k].ref) },
      );
      while (full.length < 8) full.push(null);
      return full;
    });
  });
  out.activities.forEach((a) => {
    a.room ??= '';
    if (!Number.isInteger(a.from))
      a.from = remote.activities.findIndex((x) => x.name.toLowerCase() === (a.from ?? a.name).toLowerCase()) + 1;
  });
  return out;
}

export function toLayout(state) {
  const place = (id) => state.devices.findIndex((d) => d.id === id) + 1;
  const back = (send) => send && (send.id === undefined ? send : { code: send.code, device: place(send.id) });
  return {
    look: state.look,
    splash: state.splash && state.splash.text ? { ...state.splash } : false,
    activities: clone(state.activities),
    devices: state.devices.map(({ id: _, ...d }) => {
      const heading = d.title || d.name;
      const title = fit(heading, d.pages.length > 1 ? 'titleWithPages' : 'title');
      const out = clone({ ...d, title });
      if (title === d.name) delete out.title;
      out.keys = Object.fromEntries(Object.entries(d.keys).map(([k, send]) => [k, back(send)]));
      out.pages = d.pages.map((page) => {
        const row = page.map((b) => b && { label: b.label, icon: b.icon, send: back(b.send) });
        while (row.length && !row.at(-1)) row.pop();
        return row;
      });
      return out;
    }),
  };
}

/** What a real key sends for a device: { command }, { code, id } or null. */
export function keySend(device, scan, remote) {
  const own = device.keys[KEY_NAMES[scan]];
  if (own !== undefined) return own;
  const list = device.otherKeys !== 'off' && device.from && remote.devices[device.from - 1].keys[scan]?.list;
  return list ? { command: list } : null;
}
export function setKey(device, scan, send, remote) {
  delete device.keys[KEY_NAMES[scan]];
  if (JSON.stringify(keySend(device, scan, remote)) !== JSON.stringify(send)) device.keys[KEY_NAMES[scan]] = send;
}

/** Takes a device out, and every key and button that used one of its new codes. */
export function removeDevice(state, id) {
  state.devices = state.devices.filter((d) => d.id !== id);
  for (const d of state.devices) {
    for (const [k, send] of Object.entries(d.keys)) if (send?.id === id) delete d.keys[k];
    d.pages = d.pages.map((page) => page.map((b) => (b?.send.id === id ? null : b)));
  }
}
