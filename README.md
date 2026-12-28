# Harmony 880, with new screens

<img src="docs/images/real-remote.jpg" width="380" alt="A Harmony 880 remote showing a menu of devices with simple line icons">

*A real Harmony 880 running it.*

I didn't want to add blocks of text and make this super hard. Just follow the steps, and it'll be super simple.

You need a Harmony 880, its USB cable and a computer.

> [!WARNING]
> **This is experimental, and you use it at your own risk.** So far it has run on one real Harmony 880, from a
> Mac. The Windows steps haven't been tried yet. Don't skip the backup in step 2, because it's your way back.

## Step 1. Get Concordance

Concordance is a free program that talks to the remote.

### On Windows

1. Open [the Concordance download page](https://sourceforge.net/projects/concordance/files/concordance/1.5/).
2. Download **concordance-1.5-installer.exe**.
3. Open it and press **Next** until it's done.

### On a Mac

1. Open **Terminal**. Press <kbd>⌘</kbd> and <kbd>Space</kbd>, type `Terminal`, then press <kbd>Return</kbd>.
2. Copy this, paste it into Terminal and press <kbd>Return</kbd>. Skip it if you already have Homebrew.

   ```sh
   /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)"
   ```

3. Type your Mac's password when it asks. Nothing shows while you type, and that's normal.
4. When it's done, paste this too and press <kbd>Return</kbd>. Lots of text goes by, and that's fine.

   ```sh
   eval "$(/opt/homebrew/bin/brew shellenv 2>/dev/null || /usr/local/bin/brew shellenv)"
   brew install autoconf automake hidapi libtool libzip pkgconf
   export CPATH="$(brew --prefix)/include" LIBRARY_PATH="$(brew --prefix)/lib"
   git clone https://github.com/jaymzh/concordance.git ~/concordance
   for part in libconcord concordance; do (cd ~/concordance/$part && mkdir -p m4 && autoreconf --install && ./configure && make && sudo make install) || break; done
   concordance --version
   ```

**You should see** `Concordance 1.5` near the end.

## Step 2. Back up your remote

1. Plug the remote into your computer.
2. Open **Terminal** on a Mac, or **PowerShell** on Windows. On Windows, press **Start** and type `PowerShell`.
3. Copy the line for your computer, paste it and press <kbd>Enter</kbd>.

   **Mac**

   ```sh
   [ -e ~/Downloads/harmony-backup.EZHex ] && echo "You already have a backup" || sudo concordance --dump-config ~/Downloads/harmony-backup.EZHex
   ```

   **Windows**

   ```powershell
   $c = (Get-Item "C:\Program Files*\Concordance\concordance.exe").FullName; $b = "$HOME\Downloads\harmony-backup.EZHex"; if (Test-Path $b) { "You already have a backup" } else { & $c --dump-config $b }
   ```

   If your Mac asks to let Terminal into your Downloads, press **Allow**.

4. **You should see** `Success!`, and a file called **harmony-backup** in your Downloads.
5. Copy that file somewhere safe, like a USB stick.

## Step 3. Open the page

1. At the top of this page, press the green **Code** button, then **Download ZIP**.
2. Open your Downloads and find **harmony-880-new-update-main**.
3. Unpack it. On a Mac, double-click it. On Windows, right-click it and press **Extract All**.
4. Open the folder and double-click **index.html**.

**You should see** this in your browser:

<img src="docs/images/page-open.png" width="640" alt="The page, asking for your backup">

Your backup stays on your computer. Nothing is uploaded.

## Step 4. Make it yours

1. Press **Choose file** and pick **harmony-backup**.
2. Press anything you want to change: a name, a picture, a button.
3. Press **Next: get my file**.
4. Press **Download the new file**.

<img src="docs/images/page-edit.png" width="640" alt="The page, with the remote on the left and the settings of one button on the right">

## Step 5. Put it on your remote

1. Check that the remote is still plugged in.
2. Copy the line for your computer, paste it like in step 2 and press <kbd>Enter</kbd>.

   **Mac**

   ```sh
   sudo concordance --no-web --write-config "$(ls -t ~/Downloads/harmony-new*.EZHex | head -1)"
   ```

   **Windows**

   ```powershell
   $c = (Get-Item "C:\Program Files*\Concordance\concordance.exe").FullName; & $c --no-web --write-config (Get-ChildItem "$HOME\Downloads\harmony-new*.EZHex" | Sort-Object LastWriteTime | Select-Object -Last 1).FullName
   ```

3. Wait until you see `Success!`. Don't pull the cable out before that.
4. Unplug the remote and try your buttons.

That's it. Enjoy your new remote!

## Want your old screens back?

Plug the remote in and paste this.

**Mac**

```sh
sudo concordance --no-web --write-config ~/Downloads/harmony-backup.EZHex
```

**Windows**

```powershell
$c = (Get-Item "C:\Program Files*\Concordance\concordance.exe").FullName; & $c --no-web --write-config "$HOME\Downloads\harmony-backup.EZHex"
```

## Stuck?

- **"concordance: command not found":** step 1 didn't finish, so do it again.
- **Red words on the page:** they say what's wrong. Nothing on your remote has changed.
- **Anything else:** [open an issue](../../issues) and say what you saw. Don't attach your backup, because it holds your
  setup.

---

Using Linux, or want to know more? See [the details](docs/details.md): what was tested, what it can't do, the command
line, and credits.

Free to use and change under the [GPL-3.0-or-later](LICENSE) license, with [a few exceptions](docs/details.md#license).
Not affiliated with Logitech.
