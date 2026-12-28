<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/abertura-escuro.svg">
  <img src="docs/abertura-claro.svg" width="320" alt="A light bulb draws itself with a pencil inside, then lights up above the name ThinkDraw">
</picture>

**A whiteboard for quick sketches, flowcharts and software architecture.**<br>
It runs on your computer, saves plain files and needs no account.

[Download](https://github.com/HugoBorges1/thinkdraw/releases/latest) &nbsp;|&nbsp; [Install](#install) &nbsp;|&nbsp; [How it works](#how-it-works) &nbsp;|&nbsp; [Contribute](#contributing) &nbsp;|&nbsp; [Leia em português](README.pt-BR.md)

[![Tests](https://github.com/HugoBorges1/thinkdraw/actions/workflows/tests.yml/badge.svg)](https://github.com/HugoBorges1/thinkdraw/actions/workflows/tests.yml)
[![Release](https://img.shields.io/github/v/release/HugoBorges1/thinkdraw)](https://github.com/HugoBorges1/thinkdraw/releases/latest)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

</div>

![A system architecture drawn in ThinkDraw](docs/en/architecture.png)

## Your work stays on your computer

**ThinkDraw runs locally. It does not collect any data, and it does not send your drawings anywhere.**

- No account, no telemetry, no analytics, no ads and no cloud.
- Your boards are ordinary files, in a folder you choose. Nobody else sees them unless you share them.
- It works with the internet turned off.

There is one optional feature that uses the network: the **Web** tab of the icon panel. When you search there, the words you type go to the public [Iconify](https://iconify.design) service, and the icons come from it. If you never search there, ThinkDraw makes no network request at all. The automated tests watch the network and fail if it ever does.

## What you can do

**Draw and connect**
- 30 shapes for flowcharts and architecture, freehand drawing, text and images.
- Connectors follow the shapes, route around obstacles and keep parallel arrows apart.
- The **+** beside a shape creates the next one already connected. The button next to it lets you pick which shape.
- Three finishes for the same drawing: sketch, pen and technical.

**Write a diagram instead of drawing it**
- `Client -> API: HTTPS` becomes two connected boxes, laid out for you. Mermaid flowcharts work too.

**Keep many boards organized**
- Collections, favorites, search by name or by the text inside drawings, and layers and pages in each board.
- **Portals** show one board inside another and take you there. The **map** shows how all of them connect.

**Make it yours**
- The whole interface in **English or Portuguese**. Switch at any time, with no restart.
- Your own icon library, plus a search across the open icon sets of [Iconify](https://iconify.design).
- Any font installed on your computer, or font files you drop in.
- Every shortcut can be changed, on an on-screen keyboard.
- Interface size, fonts for low vision and dyslexia, high contrast, and color palettes for color blindness.
- Sounds made from scratch by the app, each one adjustable or off.

**Take it anywhere**
- Export to PNG, SVG or PDF, or copy as an image.

<table>
  <tr>
    <td width="50%"><img src="docs/en/home.png" alt="Home screen in the night theme, with boards as cards"></td>
    <td width="50%"><img src="docs/en/map.png" alt="Map with lines between connected boards"></td>
  </tr>
  <tr>
    <td align="center">Your boards, night theme</td>
    <td align="center">The map of connections</td>
  </tr>
</table>

## Install

Get the file for your system from the [latest release](https://github.com/HugoBorges1/thinkdraw/releases/latest). All builds are 64-bit (x64).

| System | File |
| --- | --- |
| Windows 10 or later | `ThinkDraw-Setup-<version>.exe`, or `ThinkDraw-Portable-<version>.exe` to run without installing |
| Ubuntu, Debian, Linux Mint, Pop!_OS | `ThinkDraw-<version>-amd64.deb` |
| Fedora, openSUSE | `ThinkDraw-<version>-x86_64.rpm` |
| Any other distribution | `ThinkDraw-<version>-x86_64.AppImage` or `ThinkDraw-<version>-x64.tar.gz` |

**Windows.** The installer is not code-signed, so SmartScreen may show a warning. Choose *More info*, then *Run anyway*.

**Ubuntu and Debian family**

```bash
sudo apt install ./ThinkDraw-*-amd64.deb
```

**Fedora**

```bash
sudo dnf install ./ThinkDraw-*-x86_64.rpm
```

**AppImage**

```bash
chmod +x ThinkDraw-*-x86_64.AppImage
./ThinkDraw-*-x86_64.AppImage
```

> [!IMPORTANT]
> On Ubuntu 24.04 or later, prefer the `.deb`. Ubuntu blocks AppImages from using the kernel feature that Chromium's sandbox depends on, so the AppImage starts without that layer of protection. The `.deb` installs the permission it needs and keeps the sandbox on.

To check a download, compare it with `SHA256SUMS.txt` in the same release:

```bash
sha256sum --check --ignore-missing SHA256SUMS.txt
```

**Tested on** Windows 11 and Ubuntu 26.04 (through WSL) with the full test suite. The packages were also installed and opened on minimal images of Ubuntu 24.04, Debian 13, Fedora 45 and Arch. Not tested yet: Windows 10, openSUSE and real Linux desktops such as GNOME and KDE, so [reports](https://github.com/HugoBorges1/thinkdraw/issues) are welcome.

## First steps

1. Open the app and choose **Take the tutorial**. It takes two minutes and happens on a real board.
2. Press <kbd>R</kbd> and drag to draw a box. Press <kbd>Enter</kbd> to write in it.
3. Point at one of the circles around the box and click **+**.

| Key | Does |
| --- | --- |
| <kbd>Ctrl</kbd>+<kbd>K</kbd> | Search commands, boards and text |
| <kbd>F1</kbd> | Help, with the meaning of every symbol |
| <kbd>?</kbd> | See and change all shortcuts |
| <kbd>Ctrl</kbd>+<kbd>M</kbd> | Diagram from text |
| <kbd>Ctrl</kbd>+<kbd>E</kbd> | Export |

## Your files

- Each board is one `.thinkdraw` file (readable JSON) in the `ThinkDraw` folder inside your Documents. You can pick another folder in the settings. Collections are subfolders. Copy the folder and you have a full backup.
- Preferences are kept in the app's settings folder: `%APPDATA%\ThinkDraw` on Windows and `~/.config/ThinkDraw` on Linux.

## How it works

ThinkDraw is an Electron app written in TypeScript. The interface uses React and zustand. The canvas engine is written for this project and has no drawing framework underneath.

```mermaid
flowchart LR
  UI[Interface<br>React] --> Store[State and history<br>zustand]
  Store --> Scene[Scene<br>routes, bounds, hit test]
  Scene --> List[Display list]
  List --> Canvas[Canvas 2D]
  List --> SVG[SVG]
  SVG --> PDF[PDF]
  Store -->|typed IPC| Main[Main process<br>files, dialogs, clipboard]
  Main --> Disk[(Boards folder)]
```

**One display list, three outputs.** Each element becomes a short list of drawing instructions (`src/core/display.ts`). The canvas and the SVG export read the same list, and the PDF is made from the SVG, so what you export matches what you see.

**Connector routing.** Orthogonal connectors run A\* on a sparse grid built from the edges of nearby shapes, with a cost for each bend (`src/core/router.ts`). Arrows that share a side of a shape are spread out and nested so they do not overlap.

**Files that survive accidents.** Saves go to a temporary file that then replaces the original, so a crash never leaves half a board. Unreadable data files are set aside instead of overwritten, and a board that cannot be saved goes to a recovery copy (`electron/library.ts`).

**Security.** The renderer runs sandboxed, with context isolation, no Node access and a strict content security policy. The main process accepts only a fixed list of typed calls. It writes to the boards folder, to the app's own settings folder and to places you pick in a system dialog. SVGs from outside are sanitized before they enter your library.

**Color blindness palettes.** They were searched by computer with the Machado (2009) vision simulation, looking for the largest difference between the two most similar colors. The tests measure that difference again on every run.

**Sound.** Clicks, keys and the opening tune are synthesized from noise and decaying sine waves (`src/sound/synth.ts`). There are no audio files.

**Languages.** The Portuguese text in the code is the key, and `src/i18n/en.ts` has the English for each one. A test fails if any text is missing a translation, and another opens every screen in English looking for leftover Portuguese.

| Folder | What is inside |
| --- | --- |
| `electron/` | Main process: window, files, clipboard, icon search |
| `src/core/` | Drawing engine, with no dependency on the interface |
| `src/i18n/` | Interface languages |
| `src/state/` | App state, undo history and preferences |
| `src/sound/` | Sound synthesis and events |
| `src/ui/` | Interface components |
| `tests/` | Unit tests |
| `scripts/` | Build helpers and the end-to-end tests |

Comments and identifiers in the code mix Portuguese and English. Some names still say `prancheta`, the first name of the project. They stay on purpose, so that existing boards and settings keep working.

## Build from source

You need [Node.js](https://nodejs.org) 22 or later.

```bash
git clone https://github.com/HugoBorges1/thinkdraw.git
cd thinkdraw
npm install
npm start
```

| Command | Does |
| --- | --- |
| `npm test` | Unit tests |
| `npm run e2e` | Opens the real app and uses it like a person would. On a Linux machine without a screen, run it with `xvfb-run -a` |
| `npm run typecheck` | Type checking |
| `npm run dist` | Packages for the system you are on, into `release/` |

Building the `.rpm` also needs `rpmbuild`. The interface font is not in the repository because its license does not allow that. Without it everything works, and the interface uses Barlow. To add it, see [src/assets/titan-stele](src/assets/titan-stele/README.md).

## Contributing

You are welcome here, whether you write code or not. Good places to start:

- **Translate** the interface to another language. All the text is in one file, [src/i18n/en.ts](src/i18n/en.ts), which works as the model.
- **Test** on a distribution or desktop that is not on the tested list, and tell us how it went.
- **Try the color blindness palettes** if you are color blind. A simulator only goes so far.
- **Report bugs** and suggest ideas in the [issues](https://github.com/HugoBorges1/thinkdraw/issues). Portuguese and English are both fine.

To send code:

1. Open an issue first if the change is large, so we can agree on the direction.
2. Fork the repository and create a branch.
3. Run `npm run typecheck`, `npm test` and `npm run e2e`. Add a test for what you changed.
4. Open a pull request that says what changes for the person using the app.

**Please contribute only your own work**, or work whose license allows it. Do not send code, icons, fonts or other material taken from another product, or learned by decompiling one.

## About this project

ThinkDraw is free and open source, and it is not run for profit. There are no ads, no paid plan and [no data collection](#your-work-stays-on-your-computer).

It was inspired by the experience of using tools such as Excalidraw, Whimsical and draw.io. It was written from scratch. **No reverse engineering, decompiling or copying of similar software was used.** ThinkDraw is not affiliated with any of them, and their names belong to their owners.

## License

The code is under the [MIT license](LICENSE). Two fonts are not, and they keep their own terms:

| Font | Used for | Terms |
| --- | --- | --- |
| [Bitsumishi](src/assets/bitsumishi/readme.txt), by Levi | The "Title" drawing font | Free for **non-commercial** projects only. Remove it before using this code commercially |
| [Titan Stele](src/assets/titan-stele/license.txt), by xType | Interface text | Free to use in an app's fixed text. The font file cannot be redistributed, so it is not in this repository |

Every other library and font is open source. Their notices ship with the app in `THIRD-PARTY-LICENSES.txt`.
