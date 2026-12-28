// SPDX-License-Identifier: GPL-3.0-or-later
// Draws the pictures in docs/images from made up devices, so no one's remote is in them. node tools/readme-pictures.js
import fs from 'node:fs';
import { iconSheet, sheet } from '../src/pictures.js';
import { drawButtons, drawDevices, drawSplash } from '../src/ui.js';

const buttons = (text) => text.split('|').map((b) => ({ icon: b.split(':')[0], label: b.split(':')[1] }));
const devices = [
  { icon: 'tv', name: 'Television', room: 'Living room' },
  { icon: 'receiver', name: 'Amplifier', room: 'Living room' },
  { icon: 'cd-player', name: 'CD player', room: 'Bedroom' },
  { icon: 'lamp', name: 'Lamp', room: 'Bedroom' },
];
const activities = [
  { icon: 'tv', name: 'Watch TV' },
  { icon: 'music', name: 'Music' },
  { icon: 'settings', name: 'Settings' },
];
const tv = buttons('power:On|standby:Standby|input:Input|menu:Menu|home:Home|back:Back|picture:Picture|sleep:Sleep');
const cd = buttons('power:Power|eject:Open|play:Play|pause:Pause|prev:Back|next:Skip|stop:Stop|sound:Mute');
const screens = (look) => [
  drawSplash(look, 'Hello').px,
  drawDevices(look, activities, { title: 'Activities' }).px,
  drawDevices(look, devices).px,
  drawButtons(look, 'Television', tv).px,
  drawButtons(look, 'CD player', cd).px,
];
const images = new URL('../docs/images/', import.meta.url);
fs.writeFileSync(new URL('screens.png', images), sheet([...screens('night'), ...screens('paper')], { columns: 5 }));
fs.writeFileSync(new URL('icons.png', images), iconSheet());
