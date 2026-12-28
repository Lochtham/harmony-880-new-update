// SPDX-License-Identifier: GPL-3.0-or-later
// The lines to copy, for each kind of computer. The guide shows the same ones, and a test keeps the two alike.
// The backup line never replaces a backup, and the last line takes the newest file the page made.
const mac = {
  where: 'Terminal',
  backup:
    '[ -e ~/Downloads/harmony-backup.EZHex ] && echo "You already have a backup" || sudo concordance --dump-config ~/Downloads/harmony-backup.EZHex',
  write: 'sudo concordance --no-web --write-config "$(ls -t ~/Downloads/harmony-new*.EZHex | head -1)"',
  restore: 'sudo concordance --no-web --write-config ~/Downloads/harmony-backup.EZHex',
};
const find = '$c = (Get-Item "C:\\Program Files*\\Concordance\\concordance.exe").FullName; ';
export const COMMANDS = {
  mac: { name: 'Mac', ...mac },
  windows: {
    name: 'Windows',
    where: 'PowerShell',
    backup:
      find +
      '$b = "$HOME\\Downloads\\harmony-backup.EZHex"; if (Test-Path $b) { "You already have a backup" } else { & $c --dump-config $b }',
    write:
      find +
      '& $c --no-web --write-config (Get-ChildItem "$HOME\\Downloads\\harmony-new*.EZHex" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName',
    restore: find + '& $c --no-web --write-config "$HOME\\Downloads\\harmony-backup.EZHex"',
  },
  linux: { name: 'Linux', ...mac },
};
