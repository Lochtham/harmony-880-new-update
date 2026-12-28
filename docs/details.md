# The details

The short guide is in [the README](../README.md). This page is for everyone who wants to know more.

- [The page](#the-page)
- [Linux](#linux)
- [What has been tested](#what-has-been-tested)
- [What it can't do](#what-it-cant-do)
- [The command line](#the-command-line)
- [The layout file](#the-layout-file)
- [How it works](#how-it-works)
- [Credits](#credits)
- [License](#license)

![Ten screens of the new look: a start screen, activities, devices and buttons, in white on black and black on white](images/screens.png)

## The page

`index.html` is one file that works without an internet connection and without installing anything. It changes the names,
rooms, icons, order and pages of your devices, what each button and key sends, your activities, the start screen and the
colors. It remembers your changes in that browser, and **Keep my setup for another computer** saves them to a file.

**What goes online:** only the device search, and only when you use it. It asks GitHub for the list of files in
[Flipper-IRDB](https://github.com/Lucaslhm/Flipper-IRDB), and for the one you pick. Your backup is never sent anywhere,
and the page's own security policy stops it from reaching any other address.

**Opening it as a website:** it also works from any web address, such as GitHub Pages, set to serve the main branch.

**Changing it:** edit `web/` or `src/`, then run `npm run page` to make `index.html` again.

## Linux

On Debian and Ubuntu, `sudo apt install concordance` replaces step 1. The lines for the Mac work from step 2 on. If your
Downloads folder has another name, change it in them.

## What has been tested

| | |
| --- | --- |
| On a real Harmony 880 | **One**, by its owner, written with Concordance 1.5 on a Mac. It ran an earlier build of this same code, with the activities hidden. Not every key was confirmed |
| Showing activities, black on white, new devices and their codes | Checked in files only, never on a real remote |
| A file made by the page | Never on a real remote. It's the same, byte for byte, as what the command line makes from the same setup |
| Files | 13 public backups of an 880 or 885, most of them copies of the same few setups, with six layouts each. Every build passed every check |
| The page | In Chromium 158 on Linux, opened from a folder, with six public backups. Not in Safari, Firefox or Edge, nor on Windows or a Mac |
| The device search | With a stand-in for GitHub's answer, not against GitHub itself |
| Step 1 and the lines to paste | The Mac steps follow Concordance's own build, and haven't been run on a clean Mac. The Windows and Linux ones haven't been run at all |

The checks confirm that every old code and key map is unchanged, that every key and button sends what the layout says,
that every page of buttons looks as drawn, and that every action leads somewhere. They use this project's own reader, so
a mistake in how it understands the format could slip past.

```sh
npm test                                     # without backups
HARMONY_BACKUPS=/path/to/backups npm test    # and with yours
```

**Tried it?** Please open an issue and say how it went. Don't attach your backup, because it holds your setup.

## What it can't do

- **Other remotes:** only the 880 is meant to work. The 885 and 880 Pro share its screen, so builds are allowed but less
  certain. Every other model is refused.
- **Other languages:** it learns your remote's letters from its English screens. On a remote in another language, use
  numbers in place of names. This hasn't been tried.
- **Activities:** it can rename and hide them, but not make or change them. The screens inside an activity, the help and
  the settings keep their old shape in the new colours.
- **Background pictures:** they're gone from the menus and dimmed or blacked out elsewhere.
- **The clock:** always 12 hours, in English.
- **Learning codes:** it can't record from another remote.
- **The start screen:** it goes away by a timer, and an 880 runs only two at once. If it ever stays up, press any key.

## The command line

It does what the page does, from a layout file that you write. It needs [Node.js](https://nodejs.org) 22.2 or newer and
nothing else.

```sh
node bin/harmony880.js info  backup.EZHex                        # what is on your remote
node bin/harmony880.js start backup.EZHex my-layout.json         # a first layout to edit
node bin/harmony880.js build backup.EZHex my-layout.json new.EZHex
```

`build` checks the result against your backup and draws every new screen in `new.png`. If a check fails, it writes
nothing. Always build from the first backup, the one from before the new screens.
[examples/layout.json](../examples/layout.json) shows every feature.

## The layout file

| Setting | What it is |
| --- | --- |
| `look` | `"night"` (white on black) or `"paper"` (black on white) |
| `splash` | The start screen: `{ "text": "Hello", "seconds": 2 }`, or `false` for none |
| `activities` | The activities to show. Leave it empty, `[]`, to go straight to your devices |
| `devices` | One entry per device, in the order of the menu |

A device has:

| Setting | What it is |
| --- | --- |
| `name`, `room` | The two lines in the menu. `room` is optional |
| `title` | The heading on its pages, if it should differ from `name` |
| `icon` | One of the device icons below |
| `from` | The device on your remote it takes its keys from: its name, or its number in `info` |
| `keys` | Keys that should do something else, such as `"Play": { "button": "Play" }`. `null` switches a key off |
| `otherKeys` | `"same"` keeps the rest as they were, `"off"` switches them off |
| `pages` | Up to eight buttons a page, left then right, top to bottom. `null` leaves a place empty |
| `codes`, `codesFile` | Infrared codes for a new device, below |

A button has a `label`, an `icon` and a `send`. What a key or button can send:

| `send` | What it sends |
| --- | --- |
| `{ "key": "Vol +" }` | What that key sends now |
| `{ "button": "Input" }` | What that button on the old screen sends now |
| `{ "command": 326 }` | The command with that number in `info` |
| `{ "code": "power" }` | One of the new codes |

Add `"device": "Amplifier"` to take a key or button from another device on the remote, or a code from another new device in
the layout.

![All icons with their names](images/icons.png)

### New devices

Leave out `from`, and give the codes one of these ways:

```json
"codes": {
  "power": { "protocol": "NEC", "address": "04", "command": "08" },
  "mute": { "frequency": 38000, "timings": [9000, 4500, 562, 562], "repeat": false }
}
```

- **Protocols:** NEC, NECext, NEC42, NEC42ext, Samsung32, RC5, RC5X, RC6, SIRC, SIRC15, SIRC20, Kaseikyo, RCA and
  Pioneer. Addresses and commands are written as in a Flipper Zero file, lowest byte first.
- **Pronto:** `{ "pronto": "0000 006D ..." }`, for learned codes.
- **Anything else:** `timings`, in microseconds, on and off taking turns.
- **Flipper Zero files:** `"codesFile": "lamp.ir"`, next to your layout.
  [Flipper-IRDB](https://github.com/Lucaslhm/Flipper-IRDB) has thousands.

## How it works

A Harmony configuration is a small program: screens, lists of actions, key maps and infrared codes, joined by addresses.
This project adds its own screens and codes at the end and points the menus at them. Old data stays where it was, except
that the remaining old screens get new colours in place.

## Credits

- [harmony-explorations](https://github.com/dannybloe/harmony-explorations) by Danny Bloemendaal worked out and wrote
  down the format. This project's reader is written from that reference.
- [harmony-decompiler](https://github.com/trelowney/harmony-decompiler) and its contributors shared the backups this was
  tested on. No code or backup from it is included.
- [flipperzero-firmware](https://github.com/flipperdevices/flipperzero-firmware) (GPL-3.0) is the source of the names of
  the infrared protocols and of how their numbers are written.
- [Flipper-IRDB](https://github.com/Lucaslhm/Flipper-IRDB) and its contributors collected the codes that the search finds.
  None of them are included here.
- [Concordance](https://github.com/jaymzh/concordance) does the reading and writing.
- [Inter](https://github.com/rsms/inter) by The Inter Project Authors is the typeface.

Written with the help of an AI, Claude.

## License

Copyright (C) 2026 the Harmony 880 new look contributors. [GPL-3.0-or-later](../LICENSE), except:

- `src/fonts.js` is under the [SIL Open Font License 1.1](../LICENSES/Inter-OFL-1.1.txt).
- The key numbers in `src/config.js` and the status texts in `src/read.js` come from harmony-explorations, under the
  [MIT license](../LICENSES/harmony-explorations-MIT.txt).

This project isn't affiliated with, or endorsed by, Logitech. Logitech and Harmony are trademarks of Logitech, used here
only to say which remote this is for.
