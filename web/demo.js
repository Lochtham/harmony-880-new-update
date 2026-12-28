// SPDX-License-Identifier: GPL-3.0-or-later
// A made up remote, for looking around without a backup.
import { KEY_NAMES } from '../src/config.js';
import { SIDE } from '../src/actions.js';

export function demoRemote() {
  let count = 0;
  const command = () => ({ list: ++count, group: 0, index: count });
  const device = (name, labels, scans) => ({
    name,
    keys: Object.fromEntries(scans.map((scan) => [scan, command()])),
    buttons: labels.map((label) => ({ label, ...command() })),
  });
  const arrows = [16, 34, 14, 35, 33, 17, 18];
  const sound = [13, 15, 11];
  const play = [56, 55, 21, 53, 24];
  const digits = [25, 57, 58, 26, 61, 59, 29, 27, 62, 32];
  const devices = [
    device('Television', ['Power', 'Input', 'Home', 'Settings', 'Picture', 'Sleep'], [...arrows, ...sound, ...digits]),
    device('Amplifier', ['Power', 'CD', 'Radio', 'Aux', 'Phono', 'Surround'], sound),
    device('CD player', ['Power', 'Eject', 'Play', 'Stop'], play),
  ];
  const activities = [
    { name: 'Watch TV', list: ++count },
    { name: 'Listen to CDs', list: ++count },
  ];
  const keyScans = Object.keys(KEY_NAMES)
    .map(Number)
    .filter((scan) => !SIDE.includes(scan) && ![1, 2, 3, 10, 12, 41, 43].includes(scan));
  return {
    devices,
    activities,
    keyScans,
    settings: 1,
    activityMenu: 1,
    menus: [0],
    commandOf: (n) => (n > 0 && n <= count ? { list: n } : null),
  };
}
