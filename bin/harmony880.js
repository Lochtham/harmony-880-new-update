#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// The command line. It reads and writes files only, and never talks to a remote.
import fs from 'node:fs';
import path from 'node:path';
import { build } from '../src/build.js';
import { check } from '../src/check.js';
import { Config, KEY_NAMES } from '../src/config.js';
import { resolveLayout, starterLayout } from '../src/layout.js';
import { iconSheet, screenSheet } from '../src/pictures.js';
import { isBuild, readRemote } from '../src/read.js';

const HELP = `Harmony 880 new look. Works on files only: Concordance does the talking to the remote.

  node bin/harmony880.js info   backup.EZHex                       what is on the remote
  node bin/harmony880.js start  backup.EZHex layout.json           write a first layout to edit
  node bin/harmony880.js build  backup.EZHex layout.json new.EZHex build it, check it and draw it
  node bin/harmony880.js check  backup.EZHex new.EZHex             compare a build with its backup
  node bin/harmony880.js icons  icons.png                          draw every icon with its name
`;
const MODELS = { 15: 'Harmony 880', 17: 'Harmony 885', 39: 'Harmony 880 Pro' };

const save = (file, data) => {
  try {
    fs.writeFileSync(file, data, { flag: 'wx' });
  } catch (e) {
    if (e.code === 'EEXIST')
      throw new Error(`${file} is already there. Pick another name, because this never writes over a file.`);
    throw e;
  }
};
const open = (file, allowBuild = false) => {
  const data = fs.readFileSync(file);
  const config = new Config(data);
  if (config.arch !== 8 || !MODELS[config.skin])
    throw new Error(
      `This backup is from another model (skin ${config.skin}). Only the 880, 885 and 880 Pro have this screen.`,
    );
  if (isBuild(config) && !allowBuild)
    throw new Error(`${file} already has the new screens. Use the backup you made before them.`);
  return { data, config, remote: readRemote(config) };
};
const report = (results) => {
  for (const r of results) console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.name}${r.detail ? ` (${r.detail})` : ''}`);
  return results.every((r) => r.ok);
};

const commands = {
  info(backup) {
    const { config, remote } = open(backup);
    console.log(`${MODELS[config.skin]}, ${remote.devices.length} devices, ${remote.activities.length} activities`);
    remote.devices.forEach((d, i) => {
      console.log(`\n${i + 1}. ${d.name || '(name not readable)'}`);
      console.log(
        `   keys:    ${
          Object.keys(d.keys)
            .map((k) => KEY_NAMES[k] ?? k)
            .join(', ') || 'none'
        }`,
      );
      console.log(`   buttons: ${d.buttons.map((b) => `${b.label || '?'} [${b.list}]`).join(', ') || 'none'}`);
    });
    if (remote.activities.length)
      console.log(`\nActivities: ${remote.activities.map((a, i) => `${i + 1}. ${a.name}`).join(', ')}`);
    console.log('\nThe number in brackets works as {"command": number}. A □ is a letter that could not be read.');
  },
  start(backup, layout) {
    save(layout, JSON.stringify(starterLayout(open(backup).remote), null, 2) + '\n');
    console.log(`Wrote ${layout}. Edit it, then run build.`);
  },
  build(backup, layoutFile, out) {
    const { data, config, remote } = open(backup);
    const readFile = (name) => fs.readFileSync(path.resolve(path.dirname(layoutFile), name), 'utf8');
    let layout;
    try {
      layout = JSON.parse(fs.readFileSync(layoutFile, 'utf8'));
    } catch (e) {
      throw new Error(`${layoutFile} could not be read as JSON: ${e.message}`);
    }
    const { project, notes } = resolveLayout(layout, remote, readFile);
    notes.forEach((n) => console.log(`note ${n}`));
    const result = build(data, project);
    if (!report(check(data, result.file, project)))
      throw new Error('A check failed, so nothing was written. Please open an issue.');
    const picture = out.replace(/\.ezhex$/i, '') + '.png';
    if (fs.existsSync(picture)) throw new Error(`${picture} is already there. Pick another name for the build.`);
    save(out, result.file);
    save(picture, screenSheet(result.file, data));
    console.log(`\nWrote ${out} and ${picture}. Look at the picture before you put the build on a remote.`);
    if (config.skin !== 15) console.log(`This is a ${MODELS[config.skin]}, and the new look was made for the 880.`);
  },
  check(backup, build) {
    if (!report(check(open(backup).data, open(build, true).data))) process.exitCode = 1;
  },
  icons(out) {
    save(out, iconSheet());
    console.log(`Wrote ${out}.`);
  },
};

const [name, ...args] = process.argv.slice(2);
const command = Object.hasOwn(commands, name ?? '') ? commands[name] : undefined;
if (!command || args.length !== command.length) {
  console.log(HELP);
  process.exitCode = name ? 1 : 0;
} else
  try {
    command(...args);
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
