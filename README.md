# Harmony 880 new look

New screens, icons and buttons for the Logitech Harmony 880, made from your own backup. Logitech no longer runs the
software for this remote, so this works without it.

![Ten screens of the new look: a start screen, activities, devices and buttons, in white on black and black on white](docs/images/screens.png)

> [!WARNING]
> **This is experimental, and it's at your own risk.** So far it has run on one real Harmony 880. Writing to a remote can
> go wrong, so make a backup first and keep it.

## What it does

- Draws a new start screen, activity menu, device menu and button pages.
- Lets you choose the names, rooms, icons and pages.
- Lets you decide what each key sends, even to another device.
- Adds a new device if you have its infrared codes.
- Leaves your old codes, activities and firmware alone.

## What you need

- A Harmony 880 and its USB cable.
- [Node.js](https://nodejs.org) 22.2 or newer. There is nothing else to install.
- [Concordance](https://github.com/jaymzh/concordance), which reads and writes the remote. This project only makes files.

## 1. Back up your remote

Plug it in, then run this. On a Mac or on Linux it may need `sudo` in front.

```sh
concordance --dump-config=backup.EZHex
node bin/harmony880.js info backup.EZHex
```

`info` lists your devices and refuses a damaged backup. **Stop here if it shows an error.** Keep a copy of
`backup.EZHex` somewhere safe, because it's your way back, and always build from this first backup.

## 2. Make your layout

```sh
node bin/harmony880.js start backup.EZHex my-layout.json
```

You get a layout with everything that is on your remote. Open it in a text editor, delete what you don't want, and
rename the rest. [examples/layout.json](examples/layout.json) shows every feature.

## 3. Build it

```sh
node bin/harmony880.js build backup.EZHex my-layout.json new.EZHex
```

This checks the result against your backup and draws every new screen in `new.png`. If a check fails, it writes nothing.
**Look at the picture before you go on.**

## 4. Put it on the remote

```sh
concordance --no-web --write-config new.EZHex
```

Leave the cable in until it says it's done. Then try every button.

## Going back

```sh
concordance --no-web --write-config backup.EZHex
```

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

Add `"device": "Amplifier"` to take a key or button from another device.

![All icons with their names](docs/images/icons.png)

### New devices

Leave out `from`, and give the codes one of these ways:

```json
"codes": {
  "power": { "protocol": "NEC", "address": "04", "command": "08" },
  "mute": { "frequency": 38000, "timings": [9000, 4500, 562, 562], "repeat": false }
}
```

- **Protocols:** `NEC`, `NECext` and `Samsung32`.
- **Anything else:** `timings`, in microseconds, on and off taking turns.
- **Flipper Zero files:** `"codesFile": "lamp.ir"`, next to your layout.
  [Flipper-IRDB](https://github.com/Lucaslhm/Flipper-IRDB) has thousands.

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

## What has been tested

| | |
| --- | --- |
| On a real Harmony 880 | **One**, by its owner, written with Concordance 1.5 on a Mac. It ran an earlier build of this same code, with the activities hidden. Not every key was confirmed |
| Showing activities, the `paper` look, new devices | Checked in files only, never on a real remote |
| On public 880 and 885 backups | 13 files, most of them copies of the same few setups, with six layouts each. Every build passed every check |

The checks confirm that every old code and key map is unchanged, that every key and button sends what the layout says,
that every action leads somewhere, and that every screen draws. They use this project's own reader, so a mistake in how
it understands the format could slip past.

```sh
npm test                                     # without backups
HARMONY_BACKUPS=/path/to/backups npm test    # and with yours
```

**Tried it?** Please open an issue and say how it went. Don't attach your backup, because it holds your setup.

## How it works

A Harmony configuration is a small program: screens, lists of actions, key maps and infrared codes, joined by addresses.
This project adds its own screens and codes at the end and points the menus at them. Old data stays where it was, except
that the remaining old screens get new colours in place.

## Credits

- [harmony-explorations](https://github.com/dannybloe/harmony-explorations) by Danny Bloemendaal worked out and wrote
  down the format. This project's reader is written from that reference.
- [harmony-decompiler](https://github.com/trelowney/harmony-decompiler) and its contributors shared the backups this was
  tested on. No code or backup from it is included.
- [Concordance](https://github.com/jaymzh/concordance) does the reading and writing.
- [Inter](https://github.com/rsms/inter) by The Inter Project Authors is the typeface.

Written with the help of an AI, Claude.

## License

Copyright (C) 2026 the Harmony 880 new look contributors. [GPL-3.0-or-later](LICENSE), except:

- `src/fonts.js` is under the [SIL Open Font License 1.1](LICENSES/Inter-OFL-1.1.txt).
- The key numbers in `src/config.js` and the status texts in `src/read.js` come from harmony-explorations, under the
  [MIT license](LICENSES/harmony-explorations-MIT.txt).

This project isn't affiliated with, or endorsed by, Logitech. Logitech and Harmony are trademarks of Logitech, used here
only to say which remote this is for.
