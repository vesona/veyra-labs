# A desktop app or wallpaper

The two desktops share one shell, `web/src/screens/os/Shell.tsx`. It draws icons, windows, the taskbar and menus; an
app is only what goes inside a window. Read [terminal-and-desktop.md](../terminal-and-desktop.md) for the pieces.

## An app

An app is one entry: `{ id, title, icon, body, size? }` (the `App` type in `Shell.tsx`).

| For | Add it in |
| --- | --- |
| The Linux server's desktop | A file in `web/src/cases/desktop/linux/`, and one line in `apps.tsx` there |
| The clinic's Windows server | The `apps` list in `web/src/cases/ServerDesktop.tsx` |
| Any desktop that lists the shared programs | `web/src/screens/os/apps/index.tsx` |
| A game | A folder in `web/src/games/`, and one line in `games/apps.ts` |

- A new icon is one path in `web/src/screens/os/kit.tsx`, on the same 24 grid as the others.
- An app keeps nothing of its own about the machine. On Linux, read it with `useMachine` (`OnMachine` in `parts.tsx`)
  and change it with `useCommands`, which runs a command as the learner. On Windows, take `site` and `change`.
- A terminal is `dark: true, wide: true`. `offDesktop: true` leaves out the desktop icon.
- A game's rules live apart from its drawing, with tests in `web/tests-games/` (`node --test tests-games/*.test.ts` in `web/`).

## A program for the Linux server

One file that exports the window's contents, and two lines in `apps.tsx`:

```tsx
const Disks = program(() => import('./Disks'))   // fetched when the window first opens
{ id: 'disks', title: 'Disks', icon: 'disk', size: [700, 500], body: <Disks attempt={attempt} /> },
```

- Read what the machine says with `useOutput(attempt, command, machine)` (`program.tsx`). It reads again when the
  machine changes and not at all while the window is minimised. No timers of your own.
- Change it with `useCommands` (`parts.tsx`), so a button is a command the learner could type, and grading sees the
  result. Ask first (`ask`) before anything that cannot be undone. Put only checked words in a command (`plain`).
- Show what a real tool shows. Nothing may point at a problem's fault.
- To let it be pinned to the dock, add it to `deskPins` in `web/src/lib/settings.json`. Its id must not be one the
  Windows desktop uses.
- Add its commands to `tests/VeyraLabs.Tests/SimDesktopTests.cs` and a step to `web/e2e/desktop.spec.ts`.

## A program for the Windows server

A file in `web/src/cases/desktop/windows/` that takes `site` and `change`, and two lines in `ServerDesktop.tsx`:

```tsx
const Shares = program(() => import('./desktop/windows/Shares'))   // from screens/os/program
app('shares', 'Shared folders', 'folder', <Shares site={site} change={change} />),
```

- Change the server only through `site/model.ts`, so PowerShell, the room and grading see the same thing.
- Offer only what the model really does. A test tool runs the same command PowerShell would (`NetworkTest.tsx`).
- Try it with no 3D rooms at `desktop.html?os=windows` (`npm run dev`).

## A wallpaper

Wallpapers are drawn in code, so nothing is downloaded.

- **Linux:** add a `Wall` to `web/src/screens/os/linux/paint.ts` and to its `WALLS` list. `paint` draws on a 1600 by
  900 canvas, in light and dark. Use `dice` for anything scattered, so the picture is the same every time.
- **Windows:** add an SVG component to `web/src/cases/desktop/walls.tsx` and to its `WALLS` list. The first is the start.

## Looking at it

`web/desktop.html` shows both desktops without the 3D rooms: `?os=linux` (needs the running app) or `?os=windows`. It
is built into the app only with `DESKTOP_PAGE=1`. The development server serves it as it is.
