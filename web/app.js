// SPDX-License-Identifier: GPL-3.0-or-later
// The page. It works on files the person picks and keeps everything in the browser: the only requests it makes are the
// device search in library.js.
import { SIDE } from '../src/actions.js';
import { build } from '../src/build.js';
import { check } from '../src/check.js';
import { Config, KEY_NAMES, toRGBA } from '../src/config.js';
import { parseCodes } from '../src/ir.js';
import { fit, resolveLayout, starterLayout } from '../src/layout.js';
import { isBuild, readRemote } from '../src/read.js';
import { newScreens } from '../src/screens.js';
import { suggestButton, suggestDevice, tidy } from '../src/suggest.js';
import { coverage, drawButtons, drawDevices, drawSplash, GLYPHS, ICONS, Screen, THEMES } from '../src/ui.js';
import { demoRemote } from './demo.js';
import { LIBRARY_PAGE, loadFile, loadIndex, searchIndex } from './library.js';
import { fromLayout, keySend, newId, removeDevice, setKey, toLayout } from './state.js';
import { COMMANDS } from './steps.js';

const MODELS = { 15: 'Harmony 880', 17: 'Harmony 885', 39: 'Harmony 880 Pro' };
const KEY_GROUPS = {
  'Sound and channels': [13, 15, 11, 37, 36, 40],
  'Arrows and menus': [16, 34, 14, 35, 33, 17, 18, 50, 51, 38, 20, 52],
  Playing: [56, 55, 21, 53, 24, 54, 23, 22],
  Numbers: [25, 57, 58, 26, 61, 59, 29, 27, 62, 32, 31, 63],
};
const KEY_WORDS = {
  ...KEY_NAMES,
  13: 'Volume +',
  15: 'Volume -',
  37: 'Channel +',
  36: 'Channel -',
  40: 'Previous channel',
};
const S = {
  step: 1,
  file: null, // the backup, as bytes
  remote: null,
  data: null, // what is being edited, see state.js
  model: '',
  demo: false,
  view: 'devices', // what the drawing shows: devices, activities, splash or device
  id: null,
  page: 0,
  cell: null,
  adding: null, // the panel for a new device
  query: '',
  note: '',
  system: /Win/.test(navigator.platform) ? 'windows' : /Linux/.test(navigator.platform) ? 'linux' : 'mac',
};

// ---- small helpers
const $ = (id) => document.getElementById(id);
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false || v === null) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'value') e.value = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...kids.flat().filter((x) => x !== undefined && x !== null && x !== false));
  return e;
}
const button = (text, onclick, props = {}) => el('button', { type: 'button', onclick, ...props }, text);
const field = (label, input, hint) =>
  el('label', { class: 'field' }, el('span', {}, label), input, hint && el('small', {}, hint));
const device = (id) => S.data.devices.find((d) => d.id === id);
const shown = (name) => name.replaceAll('□', '?') || 'No name';
const paint = (canvas, px, w = 128, h = 160) => {
  const rgba = px instanceof Uint8ClampedArray ? px : toRGBA(px, 1);
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(rgba), w, h), 0, 0);
};
function picture(shape, w, h) {
  // an icon in the colours of the page
  const canvas = el('canvas', { width: w * 2, height: h * 2, class: 'pic' });
  const ink = matchMedia('(prefers-color-scheme: dark)').matches ? 255 : 0;
  const rgba = new Uint8ClampedArray(w * h * 16);
  coverage(shape, w * 2, h * 2, 2.3, 2).forEach((v, i) => rgba.set([ink, ink, ink, v * 255], 4 * i));
  paint(canvas, rgba, w * 2, h * 2);
  return canvas;
}

/** A text box that keeps what fits on the remote, and says so when something had to go. */
function words(label, value, place, change, id) {
  const hint = el('small', { 'aria-live': 'polite' });
  const input = el('input', {
    type: 'text',
    id,
    value,
    maxlength: 40,
    autocomplete: 'off',
    oninput: () => {
      const kept = fit(input.value.trim(), place);
      hint.textContent =
        kept === input.value.trim() ? '' : `The remote shows “${kept}”, because there isn’t room for more.`;
      change(kept);
      touched();
    },
    onchange: () => (input.value = fit(input.value.trim(), place)),
  });
  return el('label', { class: 'field' }, el('span', {}, label), input, hint);
}
function iconPicker(set, w, h, now, choose) {
  const names = Object.keys(set).filter((k) => k !== 'settings');
  return el(
    'div',
    { class: 'field' },
    el('span', {}, 'Picture'),
    el(
      'div',
      { class: 'icons', role: 'group', 'aria-label': 'Picture' },
      names.map((k) =>
        button(
          k === 'none' ? 'None' : picture(set[k].d ?? set[k], w, h),
          () => {
            choose(k);
            touched();
            render();
          },
          {
            'aria-label': set[k].label ?? k,
            title: set[k].label ?? k,
            'aria-pressed': String(k === now),
            id: `icon-${k}`,
          },
        ),
      ),
    ),
  );
}

// ---- keeping the work
const store = {
  key: () =>
    `harmony-880:${/<CHECKSUM>([^<]*)/i.exec(new TextDecoder('latin1').decode(new Config(S.file).header))?.[1]}:${S.file.length}`,
  save() {
    if (S.demo) return;
    try {
      localStorage.setItem(S.key, JSON.stringify(toLayout(S.data)));
    } catch {
      // no room or not allowed: the page still works, it just forgets
    }
  },
  load() {
    try {
      return JSON.parse(localStorage.getItem(S.key));
    } catch {
      return null;
    }
  },
};
let saving;
function touched() {
  clearTimeout(saving);
  saving = setTimeout(store.save, 300);
  draw();
}

// ---- step 1: the backup
const project = (state) => resolveLayout(toLayout(state), S.remote).project;
async function openBackup(file) {
  say('Reading your backup…');
  await new Promise((r) => setTimeout(r, 30));
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const config = new Config(bytes);
    if (config.arch !== 8 || !MODELS[config.skin])
      throw new Error('This backup is from another model. Only the Harmony 880, 885 and 880 Pro have this screen.');
    if (isBuild(config))
      throw new Error('This file already has the new screens. Choose the backup you made before them.');
    const remote = readRemote(config);
    Object.assign(S, { file: bytes, remote, model: MODELS[config.skin], demo: false });
    S.key = store.key();
    S.data = firstTry(remote);
    const kept = store.load();
    S.note = '';
    if (kept)
      try {
        S.data = fromLayout(kept, remote);
        S.note = 'Welcome back. Your changes from last time are still here.';
      } catch {
        // made by another version of this page: start afresh
      }
    if (S.model !== 'Harmony 880')
      S.note = `This is a ${S.model}. The new screens were made for the 880, so it’s less certain. ${S.note}`;
    look(S.data.activities.length ? 'activities' : 'devices');
    go(2);
  } catch (e) {
    say(`That file didn’t work. ${e.message}`, true);
  }
}
/** A whole build with nothing changed, so that a backup that can't be used is found now and not after the work. */
function firstTry(remote) {
  const starter = fromLayout(starterLayout(remote), remote);
  const tries = [starter, { ...starter, splash: false }, { ...starter, activities: [] }];
  let first;
  for (const data of tries)
    try {
      build(S.file, project(data));
      return data;
    } catch (e) {
      first ??= e;
    }
  throw first;
}
function startDemo() {
  Object.assign(S, { file: null, remote: demoRemote(), model: 'Harmony 880', demo: true });
  S.data = fromLayout(starterLayout(S.remote), S.remote);
  S.note = 'This is a made up remote, to look around. Choose your own backup when you’re ready.';
  look('devices');
  go(2);
}
function commandBox(kind) {
  const box = el('div', { class: 'command' });
  const show = () => {
    const c = COMMANDS[S.system];
    const copy = button('Copy', async () => {
      try {
        await navigator.clipboard.writeText(c[kind]);
      } catch {
        getSelection().selectAllChildren(line);
        document.execCommand('copy');
      }
      copy.textContent = 'Copied';
      setTimeout(() => (copy.textContent = 'Copy'), 1500);
    });
    const line = el('code', {}, c[kind]);
    box.replaceChildren(
      el(
        'div',
        { class: 'tabs', role: 'group', 'aria-label': 'Your computer' },
        Object.entries(COMMANDS).map(([k, v]) =>
          button(
            v.name,
            () => {
              S.system = k;
              show();
            },
            { 'aria-pressed': String(k === S.system) },
          ),
        ),
      ),
      el('p', {}, `Open ${c.where}, paste this line and press Enter.`),
      el('div', { class: 'line' }, line, copy),
      S.system !== 'windows' &&
        el('p', {}, 'It asks for your computer’s password. Nothing shows while you type it, and that’s normal.'),
    );
  };
  show();
  return box;
}
function openPanel() {
  const input = el('input', {
    type: 'file',
    id: 'backup',
    class: 'hidden',
    onchange: () => input.files[0] && openBackup(input.files[0]),
  });
  return el(
    'div',
    { class: 'narrow' },
    el('h2', {}, 'Choose your backup'),
    el('p', {}, 'It’s the file called harmony-backup.EZHex, in your Downloads folder.'),
    el(
      'div',
      { class: 'drop', id: 'drop' },
      input,
      el('label', { for: 'backup', class: 'main' }, 'Choose file'),
      el('p', {}, 'or drop it here'),
    ),
    el(
      'details',
      {},
      el('summary', {}, 'I don’t have a backup yet'),
      el('p', {}, 'Plug the remote into your computer. This needs Concordance, and the guide shows how to get it.'),
      commandBox('backup'),
      el('p', {}, 'You should see “Success!” at the end.'),
    ),
    el('p', {}, button('Just look around with a made up remote', startDemo, { class: 'link', id: 'demo' })),
  );
}

// ---- step 2: the drawing
const rows = () => {
  const list = S.view === 'activities' ? S.data.activities : S.data.devices;
  const settings = (S.view === 'activities') === !!S.data.activities.length && S.remote.settings !== undefined;
  return settings ? [...list, { name: 'Settings', icon: 'settings' }] : list;
};
const pageCount = () =>
  S.view === 'device' ? device(S.id).pages.length : S.view === 'splash' ? 1 : Math.max(1, Math.ceil(rows().length / 4));
function screen() {
  if (S.view === 'splash') return drawSplash(S.data.look, S.data.splash ? S.data.splash.text : '');
  const count = pageCount();
  if (S.view === 'device') {
    const d = device(S.id);
    const s = drawButtons(
      S.data.look,
      fit(d.title || d.name, count > 1 ? 'titleWithPages' : 'title'),
      d.pages[S.page],
      S.page + 1,
      count,
    );
    if (S.cell !== null) s.invert((S.cell & 1) * 64, 24 + 32 * (S.cell >> 1), 64, S.cell > 5 ? 32 : 31);
    return s;
  }
  const title = S.view === 'activities' ? 'Activities' : 'Devices';
  return drawDevices(S.data.look, rows().slice(4 * S.page, 4 * S.page + 4), {
    title: title + (count > 1 ? ` ${S.page + 1}/${count}` : ''),
  });
}
function draw() {
  if (S.step !== 2) return;
  const count = pageCount();
  S.page = Math.min(S.page, count - 1);
  paint($('screen'), screen().px);
  $('page').parentElement.classList.toggle('single', count < 2);
  $('page').textContent = count > 1 ? `Page ${S.page + 1} of ${count}` : '';
}
function look(view, id = null) {
  Object.assign(S, { view, id, page: 0, cell: null, adding: null });
}
function press(cell) {
  S.note = '';
  if (S.view === 'splash') look('devices');
  else if (S.view === 'device') S.cell = S.cell === cell ? null : cell;
  else {
    const row = rows()[4 * S.page + (cell >> 1)];
    if (row?.id) look('device', row.id);
    else if (row?.icon === 'settings') S.note = 'Settings opens the remote’s own settings, such as the clock.';
    else if (row) S.note = `On the remote, this starts “${row.name}”, as it does now.`;
  }
  render();
}
function turn(by) {
  const count = pageCount();
  Object.assign(S, { page: (S.page + by + count) % count, cell: null });
  render();
}
function stage() {
  const side = (right) =>
    el(
      'div',
      { class: 'side' },
      [0, 1, 2, 3].map((r) =>
        button(el('i'), () => press(2 * r + right), {
          class: 'key',
          'aria-label': `${right ? 'Right' : 'Left'} button ${r + 1}`,
        }),
      ),
    );
  const canvas = el('canvas', {
    id: 'screen',
    width: 128,
    height: 160,
    role: 'img',
    'aria-label': 'The screen of the remote',
    onclick: (e) => {
      const box = canvas.getBoundingClientRect();
      const y = ((e.clientY - box.top) / box.height) * 160;
      if (y > 24 || S.view === 'splash')
        press(2 * Math.min(3, Math.floor((y - 24) / 32)) + (e.clientX > box.left + box.width / 2 ? 1 : 0));
    },
  });
  const tab = (view, text) =>
    button(
      text,
      () => {
        look(view);
        render();
      },
      { 'aria-pressed': String(S.view === view), id: `view-${view}` },
    );
  return el(
    'div',
    { class: 'remote' },
    el('div', { class: 'face' }, side(0), canvas, side(1)),
    el(
      'div',
      { class: 'pager' },
      button('←', () => turn(-1), { id: 'prev', 'aria-label': 'Previous page' }),
      el('span', { id: 'page' }),
      button('→', () => turn(1), { id: 'next', 'aria-label': 'Next page' }),
    ),
    el('div', { class: 'views' }, tab('activities', 'Activities'), tab('devices', 'Devices'), tab('splash', 'Start')),
  );
}

// ---- step 2: the panels
const heading = (text, back) =>
  el('div', { class: 'heading' }, el('h2', {}, text), back && button('Done', back, { class: 'link', id: 'done' }));
const move = (list, i, by) => {
  list.splice(i + by, 0, ...list.splice(i, 1));
  touched();
  render();
};
const rowOf = (list, i, small, open, more) => {
  const x = list[i];
  return el(
    'li',
    {},
    button([picture(ICONS[x.icon].d, 30, 24), el('span', {}, el('b', {}, x.name), el('small', {}, small))], open, {
      class: 'row',
    }),
    button('↑', () => move(list, i, -1), { class: 'square', disabled: i === 0, 'aria-label': `Move ${x.name} up` }),
    button('↓', () => move(list, i, 1), {
      class: 'square',
      disabled: i === list.length - 1,
      'aria-label': `Move ${x.name} down`,
    }),
    more,
  );
};
function putBack(text, missing, add) {
  if (!missing.length) return null;
  return el(
    'div',
    {},
    el('p', {}, text),
    el(
      'div',
      { class: 'buttons' },
      missing.map((x) => button(`Put back ${shown(x.name)}`, () => add(x))),
    ),
  );
}
function devicesPanel() {
  const { devices } = S.data;
  const starter = () => fromLayout(starterLayout(S.remote), S.remote).devices;
  const missing = S.remote.devices
    .map((d, i) => ({ name: d.name, i }))
    .filter(({ i }) => !devices.some((d) => d.from === i + 1));
  return [
    heading('Your devices'),
    el('p', {}, 'Press a device to change its name, picture and buttons.'),
    el(
      'ul',
      { class: 'list' },
      devices.map((d, i) =>
        rowOf(devices, i, d.room || (d.from ? 'From your remote' : 'New'), () => {
          look('device', d.id);
          render();
        }),
      ),
    ),
    el(
      'div',
      { class: 'buttons' },
      button(
        'Add a device',
        () => {
          S.adding = 'search';
          render();
        },
        { class: 'main', id: 'add', disabled: devices.length >= 15 },
      ),
    ),
    putBack('Taken off:', missing, ({ i }) => {
      devices.push(starter()[i]);
      touched();
      render();
    }),
    lookPanel(),
  ];
}
function lookPanel() {
  return el(
    'div',
    { class: 'field' },
    el('span', {}, 'Colors'),
    el(
      'div',
      { class: 'tabs' },
      Object.entries(THEMES).map(([k, v]) =>
        button(
          v.name,
          () => {
            S.data.look = k;
            touched();
            render();
          },
          { 'aria-pressed': String(S.data.look === k), id: `look-${k}` },
        ),
      ),
    ),
  );
}
function activitiesPanel() {
  const { activities } = S.data;
  if (!S.remote.activities.length || S.remote.activityMenu === undefined)
    return [
      heading('Activities'),
      el('p', {}, 'I found no activities in this backup, so the remote opens with your devices.'),
    ];
  const missing = S.remote.activities
    .map((a, i) => ({ name: a.name, i }))
    .filter(({ i }) => !activities.some((a) => a.from === i + 1));
  const open = S.id !== null && activities[S.id];
  return [
    heading('Your activities'),
    el('p', {}, 'They do what they do now. Press one to rename it, or × to take it off.'),
    el(
      'ul',
      { class: 'list' },
      activities.map((a, i) =>
        rowOf(
          activities,
          i,
          a.room || 'Activity',
          () => {
            S.id = S.id === i ? null : i;
            render();
          },
          button(
            '×',
            () => {
              activities.splice(i, 1);
              S.id = null;
              touched();
              render();
            },
            { class: 'square', 'aria-label': `Take off ${a.name}` },
          ),
        ),
      ),
    ),
    open &&
      el(
        'div',
        { class: 'card' },
        el('h3', {}, open.name),
        words('Name', open.name, 'name', (v) => (open.name = v || 'Activity'), 'name'),
        words('Room, or leave it empty', open.room, 'room', (v) => (open.room = v), 'room'),
        iconPicker(ICONS, 30, 24, open.icon, (k) => (open.icon = k)),
      ),
    !activities.length && el('p', {}, 'None left, so the remote opens with your devices.'),
    putBack('Taken off:', missing, ({ i }) => {
      activities.push(fromLayout(starterLayout(S.remote), S.remote).activities[i]);
      touched();
      render();
    }),
  ];
}
function splashPanel() {
  const { splash } = S.data;
  return [
    heading('Start'),
    el('p', {}, 'This shows for a moment when the remote starts.'),
    el(
      'label',
      { class: 'tick' },
      el('input', {
        type: 'checkbox',
        id: 'splash-on',
        checked: !!splash,
        onchange: (e) => {
          S.data.splash = e.target.checked && { text: 'Hello', seconds: 2 };
          touched();
          render();
        },
      }),
      'Show a start screen',
    ),
    splash && words('Words', splash.text, 'splash', (v) => (splash.text = v), 'splash'),
    lookPanel(),
  ];
}

/** Everything a key or button can send, by device. The value of an option is JSON of the send. */
function sendPicker(d, now, choose, id) {
  const value = (send) =>
    send ? JSON.stringify(send.id === undefined ? { command: send.command } : { code: send.code, id: send.id }) : '';
  const select = el('select', {
    id,
    onchange: () => choose(select.value ? JSON.parse(select.value) : null, select.selectedOptions[0].textContent),
  });
  select.append(el('option', { value: '' }, 'Nothing'));
  const group = (label, options) =>
    options.length &&
    select.append(
      el(
        'optgroup',
        { label },
        options.map(([text, send]) => el('option', { value: value(send) }, text)),
      ),
    );
  const news = S.data.devices.filter((x) => x.codes);
  const old = S.remote.devices.map((x, i) => {
    const here = S.data.devices.find((y) => y.from === i + 1);
    const seen = new Set();
    const options = [];
    x.buttons.forEach((b, k) => {
      if (seen.has(b.list)) return;
      seen.add(b.list);
      options.push([b.label && !b.label.includes('□') ? b.label : `Button ${k + 1}`, { command: b.list }]);
    });
    for (const [scan, k] of Object.entries(x.keys)) {
      if (seen.has(k.list)) continue;
      seen.add(k.list);
      options.push([KEY_WORDS[scan] ?? `Key ${scan}`, { command: k.list }]);
    }
    return { label: here?.name ?? shown(x.name), options, mine: d.from === i + 1 };
  });
  const groups = [
    ...news.map((x) => ({
      label: x.name,
      options: Object.keys(x.codes).map((name) => [tidy(name), { code: name, id: x.id }]),
      mine: x === d,
    })),
    ...old,
  ];
  for (const g of groups.sort((a, b) => b.mine - a.mine)) group(g.label, g.options);
  select.value = value(now);
  if (now && select.selectedIndex < 0) {
    select.append(el('option', { value: value(now) }, 'What it sends now'));
    select.value = value(now);
  }
  return select;
}
function buttonCard(d) {
  const page = d.pages[S.page];
  const b = page[S.cell];
  const choose = (send, text) => {
    if (!send) page[S.cell] = null;
    else if (b) b.send = send;
    else page[S.cell] = { ...suggestButton(send.code ?? text), send };
    touched();
    render();
  };
  return el(
    'div',
    { class: 'card', id: 'card' },
    el('h3', {}, b ? `Button “${b.label}”` : 'Empty button'),
    field('What it does', sendPicker(d, b?.send, choose, 'send')),
    b && words('Name', b.label, 'label', (v) => (b.label = v || '?'), 'label'),
    b && iconPicker(GLYPHS, 16, 16, b.icon, (k) => (b.icon = k)),
    b &&
      el(
        'div',
        { class: 'buttons' },
        button('Take this button off', () => choose(null), { id: 'clear' }),
      ),
  );
}
function keysBox(d) {
  const box = el('details', { id: 'keys' }, el('summary', {}, 'The real keys below the screen'));
  box.addEventListener('toggle', () => {
    if (!box.open || box.children.length > 1) return;
    const usable = S.remote.keyScans.filter((scan) => KEY_NAMES[scan] && !SIDE.includes(scan));
    for (const [title, scans] of Object.entries(KEY_GROUPS))
      box.append(
        el(
          'fieldset',
          {},
          el('legend', {}, title),
          scans
            .filter((scan) => usable.includes(scan))
            .map((scan) =>
              field(
                KEY_WORDS[scan],
                sendPicker(
                  d,
                  keySend(d, scan, S.remote),
                  (send) => {
                    setKey(d, scan, send, S.remote);
                    touched();
                  },
                  `key-${scan}`,
                ),
              ),
            ),
        ),
      );
  });
  return box;
}
function devicePanel() {
  const d = device(S.id);
  const home = () => {
    look('devices');
    render();
  };
  const users = S.data.devices.filter(
    (x) =>
      x !== d && [...Object.values(x.keys), ...x.pages.flat().map((b) => b?.send)].some((send) => send?.id === d.id),
  );
  return [
    heading(d.name, home),
    S.cell === null ? el('p', { class: 'tip' }, 'Press a button on the remote to change it.') : buttonCard(d),
    el(
      'div',
      { class: 'two' },
      words(
        'Name',
        d.name,
        'name',
        (v) => {
          d.name = v || 'Device';
          delete d.title;
        },
        'name',
      ),
      words('Room, or leave it empty', d.room, 'room', (v) => (d.room = v), 'room'),
    ),
    iconPicker(ICONS, 30, 24, d.icon, (k) => (d.icon = k)),
    keysBox(d),
    el(
      'div',
      { class: 'buttons' },
      button(
        'Add a page of buttons',
        () => {
          d.pages.push(Array(8).fill(null));
          Object.assign(S, { page: d.pages.length - 1, cell: 0 });
          touched();
          render();
        },
        { id: 'add-page', disabled: d.pages.length >= 9 },
      ),
      d.pages.length > 1 &&
        button(
          'Take this page off',
          () => {
            d.pages.splice(S.page, 1);
            Object.assign(S, { page: 0, cell: null });
            touched();
            render();
          },
          { id: 'remove-page' },
        ),
      S.data.devices.length > 1 &&
        button(
          'Take this device off',
          () => {
            const also = users.length
              ? ` Buttons on ${users.map((x) => x.name).join(' and ')} use it too, and they will be emptied.`
              : '';
            const again = d.from ? 'You can put it back later.' : 'Its codes go too.';
            if (!confirm(`Take ${d.name} off? ${again}${also}`)) return;
            removeDevice(S.data, d.id);
            touched();
            home();
          },
          { id: 'remove-device' },
        ),
    ),
  ];
}

// ---- step 2: a new device
function addDevice(name, icon, codes, skipped = []) {
  const d = { id: newId(), name: fit(name, 'name') || 'New device', room: '', icon, codes, ...suggestDevice(codes) };
  d.keys = Object.fromEntries(Object.entries(d.keys).map(([k, send]) => [k, { ...send, id: d.id }]));
  d.pages = d.pages.map((page) => {
    const row = page.map((b) => ({ ...b, send: { ...b.send, id: d.id } }));
    while (row.length < 8) row.push(null);
    return row;
  });
  S.data.devices.push(d);
  touched();
  look('device', d.id);
  S.note = `${d.name} is added. Press its buttons to change them.${skipped.length ? ` I left out ${skipped.length} code${skipped.length > 1 ? 's' : ''} of a kind I don’t know.` : ''}`;
  render();
}
function addCodes(name, icon, text) {
  const { codes, skipped } = parseCodes(text);
  if (!Object.keys(codes).length) throw new Error('I found no codes in there that I know.');
  addDevice(name, icon, codes, skipped);
}
let list = null; // the search index once it is here, or the error that kept it away
function results() {
  const box = $('results');
  if (!box) return;
  if (list === null) return box.replaceChildren(el('p', {}, S.query ? 'Getting the list of devices…' : ''));
  if (list instanceof Error)
    return box.replaceChildren(
      el(
        'p',
        {},
        'The search can’t be reached right now. Try again later, or find your device on ',
        el('a', { href: LIBRARY_PAGE, target: '_blank', rel: 'noopener noreferrer' }, 'the collection’s own page'),
        ', download its .ir file and choose it below.',
      ),
    );
  const hits = searchIndex(list, S.query);
  if (!S.query.trim()) return box.replaceChildren();
  if (!hits.length) return box.replaceChildren(el('p', {}, 'Nothing found. Try only the brand.'));
  box.replaceChildren(
    el(
      'ul',
      { class: 'list' },
      hits.slice(0, 30).map((x) =>
        el(
          'li',
          {},
          button(
            [picture(ICONS[x.icon].d, 30, 24), el('span', {}, el('b', {}, x.name), el('small', {}, x.kind))],
            async () => {
              say('Getting the codes…');
              try {
                addCodes(x.name, x.icon, await loadFile(x.path));
              } catch (e) {
                say(`That one didn’t work. ${e.message}`, true);
              }
            },
            { class: 'row' },
          ),
        ),
      ),
    ),
    hits.length > 30 ? el('p', {}, `${hits.length - 30} more. Add a part of the model number.`) : '',
  );
}
async function find(query) {
  S.query = query;
  results();
  if (!query.trim() || (list && !(list instanceof Error))) return;
  try {
    list = await loadIndex();
  } catch (e) {
    list = e;
  }
  results();
}
function addPanel() {
  const cancel = () => {
    S.adding = null;
    render();
  };
  const file = el('input', {
    type: 'file',
    id: 'ir-file',
    class: 'hidden',
    onchange: async () => {
      const f = file.files[0];
      if (f) attempt(f.name.replace(/\.[^.]*$/, '').replace(/[_-]+/g, ' '), await f.text());
    },
  });
  const paste = el('textarea', { id: 'paste', rows: 5, spellcheck: 'false' });
  const attempt = (name, text) => {
    try {
      addCodes(name, 'box', text);
    } catch (e) {
      say(`That didn’t work. ${e.message}`, true);
    }
  };
  let wait;
  setTimeout(results);
  return [
    heading('Add a device', cancel),
    field(
      'Brand or model',
      el('input', {
        type: 'search',
        id: 'search',
        value: S.query,
        autocomplete: 'off',
        placeholder: 'For example: LG TV',
        oninput: (e) => {
          clearTimeout(wait);
          wait = setTimeout(() => find(e.target.value), 350);
        },
      }),
      'This search goes online, to a public collection of codes on GitHub. Your backup stays here.',
    ),
    el('div', { id: 'results', 'aria-live': 'polite' }),
    el(
      'details',
      {},
      el('summary', {}, 'I have the codes myself'),
      el(
        'p',
        {},
        'Choose a Flipper Zero .ir file, or paste one. Pronto codes work too, one on each line with its name in front.',
      ),
      file,
      el('div', { class: 'buttons' }, el('label', { for: 'ir-file', class: 'like-button' }, 'Choose an .ir file')),
      paste,
      el(
        'div',
        { class: 'buttons' },
        button('Use these codes', () => attempt('New device', paste.value), { id: 'use-codes' }),
      ),
    ),
    el(
      'details',
      {},
      el('summary', {}, 'Just an empty page'),
      el('p', {}, 'For a page of your own, with buttons from devices you already have.'),
      el(
        'div',
        { class: 'buttons' },
        button('Make an empty page', () => addDevice('My page', 'box', {}), { id: 'empty' }),
      ),
    ),
  ];
}

// ---- step 3: the new file
let made; // { file, name, url }
function makeFile() {
  const p = project(S.data);
  const { file } = build(S.file, p);
  const failed = check(S.file, file, p).filter((r) => !r.ok);
  if (failed.length) throw new Error(`The new file didn’t pass a check (${failed[0].name}), so I threw it away.`);
  return file;
}
function savePanel() {
  if (S.demo)
    return el(
      'div',
      { class: 'narrow' },
      el('h2', {}, 'This needs your own backup'),
      el('p', {}, 'You’ve been looking at a made up remote. Go back to step 1 and choose your backup.'),
      el(
        'div',
        { class: 'buttons' },
        button('Go to step 1', () => go(1), { class: 'main' }),
      ),
    );
  const out = el('div', { class: 'narrow', id: 'made' }, el('h2', {}, 'Making your file…'));
  setTimeout(() => {
    try {
      const file = makeFile();
      if (made) URL.revokeObjectURL(made.url);
      made = { file, url: URL.createObjectURL(new Blob([file], { type: 'application/octet-stream' })) };
      out.replaceChildren(...madePanel(file));
    } catch (e) {
      out.replaceChildren(
        el('h2', {}, 'I couldn’t make the file'),
        el('p', { class: 'bad' }, e.message),
        el('p', {}, 'Your remote and your backup are unchanged.'),
      );
    }
  }, 40);
  return out;
}
const step = (n, title, ...kids) =>
  el('section', { class: 'step' }, el('h3', {}, el('i', {}, String(n)), title), ...kids);
function madePanel(file) {
  const setup = () => {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify(toLayout(S.data), null, 2)], { type: 'application/json' }),
    );
    el('a', { href: url, download: 'my-harmony-setup.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };
  const open = el('input', {
    type: 'file',
    id: 'setup-file',
    class: 'hidden',
    onchange: async () => {
      try {
        S.data = fromLayout(JSON.parse(await open.files[0].text()), S.remote);
        look('devices');
        S.note = 'Your saved setup is open.';
        store.save();
        go(2);
      } catch (e) {
        say(`That setup didn’t work. ${e.message}`, true);
      }
    },
  });
  return [
    el('h2', {}, 'Your new file is ready'),
    el('p', {}, 'I compared it with your backup, and all your old codes are still in it.'),
    el(
      'details',
      {},
      el('summary', {}, 'See every screen first'),
      el(
        'div',
        { class: 'sheet' },
        newScreens(file, S.file).map((px) => {
          const canvas = el('canvas', { width: 128, height: 160 });
          paint(canvas, px);
          return canvas;
        }),
      ),
    ),
    step(
      1,
      'Save it',
      el(
        'a',
        { href: made.url, download: 'harmony-new.EZHex', class: 'main', id: 'download' },
        'Download the new file',
      ),
    ),
    step(2, 'Plug in your remote', el('p', {}, 'Use its USB cable.')),
    step(3, 'Put it on the remote', commandBox('write'), el('p', {}, 'Leave the cable in until you see “Success!”.')),
    step(4, 'Try your buttons', el('p', {}, 'Unplug it and have a look.')),
    el(
      'details',
      { id: 'restore' },
      el('summary', {}, 'I want my old screens back'),
      el('p', {}, 'Plug the remote in. This line puts your backup back.'),
      commandBox('restore'),
    ),
    el(
      'details',
      {},
      el('summary', {}, 'Keep my setup for another computer'),
      el('p', {}, 'This page remembers your changes in this browser. To take them along, save them to a file.'),
      open,
      el(
        'div',
        { class: 'buttons' },
        button('Save my setup', setup, { id: 'save-setup' }),
        el('label', { for: 'setup-file', class: 'like-button' }, 'Open a saved setup'),
      ),
    ),
  ];
}

// ---- putting it together
function say(text, bad = false) {
  S.note = text;
  $('note').textContent = text;
  $('note').className = bad ? 'bad' : '';
}
function go(n) {
  S.step = n;
  if (n !== 2) S.note = '';
  render();
  scrollTo(0, 0);
}
function render() {
  const focused = document.activeElement?.id;
  const keysOpen = $('keys')?.open && S.view === 'device';
  [1, 2, 3].forEach((n) => {
    const b = $(`step-${n}`);
    b.disabled = n > 1 && !S.data;
    if (n === S.step) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
  say(S.note);
  if (S.step === 1) $('main').replaceChildren(openPanel());
  else if (S.step === 3) $('main').replaceChildren(savePanel());
  else {
    const panels = { devices: devicesPanel, activities: activitiesPanel, splash: splashPanel, device: devicePanel };
    const panel = S.adding ? addPanel() : panels[S.view]();
    const next = el(
      'div',
      { class: 'next' },
      button('Next: get my file', () => go(3), { class: 'main', id: 'to-3' }),
    );
    $('main').replaceChildren(
      el('div', { class: 'stage' }, stage(), el('div', { class: 'panel' }, panel.filter(Boolean), next)),
    );
    if (keysOpen && $('keys')) $('keys').open = true;
    draw();
  }
  if (focused) $(focused)?.focus({ preventScroll: true });
}
[1, 2, 3].forEach((n) => $(`step-${n}`).addEventListener('click', () => go(n)));
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  if (S.step === 1 && e.dataTransfer.files[0]) openBackup(e.dataTransfer.files[0]);
});
render();
