// SPDX-License-Identifier: GPL-3.0-or-later
// The three byte instructions a key press runs, by opcode, and the order of the eight keys beside the screen.
export const CALL = 0x7f; // run another list
export const SHOW = 0x7e; // open a screen
export const SEND = 0x7d; // send an infrared code: device group in the high byte, command in the low byte
export const WAIT = 0x7c; // wait before the next code to a device, in tenths of a second
export const RUN = 0x73; // run a drawing program
export const MAP = 0x72; // look a state variable up in a table and run what it says
export const TIMER = 0x1f; // start (0xEBnn) or stop (0xEAnn) a timer, among others
export const SIDE = [5, 45, 6, 46, 7, 48, 8, 44]; // left 1, right 1, left 2, right 2, and so on
