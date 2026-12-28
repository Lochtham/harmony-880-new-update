// SPDX-License-Identifier: GPL-3.0-or-later
// Draws the new screens from a finished configuration, the way the remote draws them.
import { Config } from './config.js';
import { readRemote } from './read.js';

const MOMENT = { 0: 5, 1: 41, 2: 21, 4: 0, 9: 4 }; // Sunday 9:41 PM, battery nearly full

/** Every new screen of a build: the start screen, the menus, then each device's pages. */
export function newScreens(newFile, oldFile) {
  const c = new Config(newFile);
  const old = new Config(oldFile);
  const { menus, activityMenu } = readRemote(old);
  const count = c.modesAddr().length;
  const added = Array.from({ length: count - old.modesAddr().length }, (_, i) => old.modesAddr().length + i);
  const isSplash = (m) => c.mode(m).pages.length === 1 && !c.tagged(c.mode(m).pages[0].list).entries.length;
  const splash =
    added.length && isSplash(added.at(-1)) && c.mode(added.at(-1)).own.some((e) => e.tag === 0x81) ? [added.pop()] : [];
  const programs = new Set();
  const screens = [];
  for (const m of [...splash, ...(activityMenu === undefined ? [] : [activityMenu]), menus[0], ...added])
    for (const p of c.mode(m).pages) {
      const { px } = c.renderPage(p.program, MOMENT);
      if (programs.has(px.join())) continue; // the activity menu can be the device menu
      programs.add(px.join());
      screens.push(px);
    }
  return screens;
}
