// SPDX-License-Identifier: GPL-3.0-or-later
// Looks devices up in Flipper-IRDB, a public collection of infrared codes on GitHub. Nothing of it comes with this
// project. A search asks GitHub for the list of files once, and picking a device asks for that one file.
const REPO = 'Lucaslhm/Flipper-IRDB';
let index;

const ICONS = [
  [/^(tvs|monitors|projectors|universal|digital|touchscreen|tv_)/i, 'tv'],
  [/^(cd|dvd|blu|laserdisc|minidisc|vcr)/i, 'cd-player'],
  [/^audio/i, 'receiver'],
  [/^(soundbars|speakers)/i, 'speaker'],
  [/^(consoles)/i, 'console'],
  [/^(cable|streaming|dvb|converters|kvm|computers)/i, 'box'],
  [/^(multimedia|car_|head_)/i, 'music'],
  [/^(led|fireplaces)/i, 'lamp'],
  [/^(fans|acs|heaters|air|humid)/i, 'fan'],
];
const words = (s) => s.replace(/\.ir$/i, '').replace(/[_-]+/g, ' ').trim();

/** One entry per file: { path, kind, name, icon }. "TVs/LG/LG_43LK5900.ir" gives the kind "TVs" and the name "LG 43LK5900". */
export function readIndex(tree) {
  return tree
    .map((x) => x.path)
    .filter((path) => /\.ir$/i.test(path) && !path.startsWith('_') && path.includes('/'))
    .map((path) => {
      const parts = path.split('/');
      const file = words(parts.at(-1));
      const brand = parts.length > 2 ? words(parts[1]) : '';
      const name = file.toLowerCase().startsWith(brand.toLowerCase()) ? file : `${brand} ${file}`;
      return { path, kind: words(parts[0]), name, icon: ICONS.find(([re]) => re.test(parts[0]))?.[1] ?? 'box' };
    });
}

/** Every word has to be in the kind, the brand or the model, with or without spaces: "tv lg" and "sapm03" both work. */
export function searchIndex(list, query) {
  const wanted = query
    .toLowerCase()
    .split(/[\s_-]+/)
    .filter(Boolean);
  if (!wanted.length) return [];
  return list.filter(({ path }) => {
    const text = words(path).toLowerCase();
    const tight = text.replace(/\s/g, '');
    return wanted.every((w) => text.includes(w) || tight.includes(w));
  });
}

const get = async (url) => {
  const answer = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!answer.ok) throw new Error(`GitHub answered ${answer.status}`);
  return answer;
};
export async function loadIndex() {
  index ??= readIndex(
    (await (await get(`https://api.github.com/repos/${REPO}/git/trees/main?recursive=1`)).json()).tree,
  );
  return index;
}
export const loadFile = async (path) =>
  (
    await get(`https://raw.githubusercontent.com/${REPO}/main/${path.split('/').map(encodeURIComponent).join('/')}`)
  ).text();
export const LIBRARY_PAGE = `https://github.com/${REPO}`;
