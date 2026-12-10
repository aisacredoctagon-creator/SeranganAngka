# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Serangan Angka: a rhythm math game in plain HTML/CSS/JS (no build step, no bundler). Solo mode runs from static files; classroom (multiplayer) mode needs the small Node server in `server/`. UI copy is Indonesian. `README.md` is the long reference (gameplay rules, `js/config.js` knobs, hosting); this file only covers what you need to work on the code.

## Commands

```
npm install                       # one dependency: ws
npm start                         # server + static files on :8123, prints the Wi-Fi address for phones
node serve.js                     # static-only server (solo mode)
npm test                          # node --test over tests/*.test.js
node --test --test-force-exit tests/room.test.js     # one test file
node --test --test-force-exit --test-name-pattern="podium" tests/room.test.js   # one test by name
npm run lint:tokens               # CSS lint (see "CSS tokens")
node scripts/verify-ui.js multi   # real-Chrome end-to-end: teacher + 3 students + 200 bots (needs `npm start` running)
node scripts/verify-ui.js screens # screenshot sweep of the app states
node server/bots.js ABC234 -n 20  # fake students joining a room
```

There is no build/deploy script. `main` is published to GitHub Pages (static, solo only); classroom mode online needs the Node server (`render.yaml`, one instance only because rooms live in memory). Git: work on a branch, open a PR, merge into `main`; pushing straight to `main` is blocked in this environment.

## Architecture

**Shared logic, two runtimes.** `js/score.js`, `js/sequence.js` and `js/room-shared.js` are loaded by the browser (plain `<script>`, attached to `window.NA`) and `require`d by the server. The server is authoritative: browsers report only `{no, lane, kind}` per question; `server/room.js` checks the next question number and lane against the same seeded sequence and computes the score. Never put scoring or rank logic only in the client. `room-shared.js` also holds error texts (`R.ERROR_TEXT`) the server sends verbatim.

**Browser scripts** are ordered `<script>` tags at the end of `index.html` (no modules). Everything hangs off `window.NA`. The classroom code is three IIFEs that share `NA.RoomUI`: `js/room-ui.js` (modal, toast, `UI.confirm`, countdown, rank list, podium, result list, confetti), `js/host.js` (teacher: lobby → live → result) and `js/student.js` (join → wait → play → result). `js/ui.js` owns `show(name)` which switches `.screen` sections (`screen-home`, `-menu`, `-game`, `-join`, `-wait`, `-host`, `-sresult`) and starts/stops the menu BGM; the teacher's lobby/live/result are views inside `#screen-host` (`data-view`). `js/net.js` is the HTTP/WebSocket client with reconnect; sessions persist in `sessionStorage` (student) and `localStorage` (teacher).

**Server** (`server/index.js`): HTTP static files (served `no-store`) + `/healthz` + `/api/info` (LAN addresses) + WebSocket. `server/room.js` is the room state machine (testable with a fake clock, see `tests/room.test.js`).

**Shared UI components** (reused by teacher and student screens, keep them single-source):
- Podium: `UI.createHostPodium`, CSS `.hpod*`. Slot = avatar + crown above the block; the block holds rank number, name, score. The viewer's own slot gets `data-self="true"` (filled name pill, no layout shift).
- Full ranking list: `UI.createResultList(ol).render(rows, meKey)`, CSS `.rtab*` / `.rt-row`; score column is fixed width and left-aligned. Teacher result and student result (S8) both use it. `.rank-list` / `.rk-row` is only the teacher's live board.
- The student never types a room code: the code comes from the QR / link (`?room=CODE`) into the hidden `#join-code` input, and no screen displays it. Leaving a room (back, Keluar) returns to the name form of the same room, not home.

## Debug panel and screen codes

Open `/?debug` (toggle with `` ` ``). Type a code in the box or click one to jump to a screen with sample data: S1 home, S2 menu, S3 solo game, S3.r student in-room HUD, S6 join form, S7 waiting room, S8 student result (S8.1–S8.7 variants), S9.1 teacher lobby, S9.2 live board (S9.2a/b/c = 0/1/40 students), S9.3 teacher result (S9.3a–d variants). `NA.Debug.jump('S9.3')` works from the console too. Bug reports and screenshots refer to these codes; if the code on screen disagrees with this list, follow the code in `js/debug.js`.

## CSS tokens

Tokens live in `:root` of `css/style.css` (spacing `--space-*`, `--corner-*`, `--hpod-*`, `--wait-*`, `--result-*`, `--hud-btn-h`, …). `npm run lint:tokens` fails on: raw hex outside `:root`, raw `z-index`, font below 12px, and breakpoints that are not `max N` / `min N+1` pairs. New layout values should become tokens. Layout targets: 360px phones up to 1920px desktop, plus landscape phones (844×390, 740×360); touch targets ≥48px (small visual buttons extend with `::after`); use `dvh`/`svh` and `env(safe-area-inset-*)`.

Gotcha: `.screen` hides inactive screens with `opacity:0; pointer-events:none`, so any rule that sets `pointer-events: auto` on a descendant must be scoped to `.screen.active`, otherwise an invisible screen's button (e.g. the teacher's back arrow in the same corner) swallows taps on the visible one.

## Conventions worth knowing

- Classroom confirmations are deliberately minimal: Akhiri, Tutup Ruangan, student Keluar and the student back arrow act immediately; the only confirm is the teacher's lobby back arrow ("Tutup ruangan?"). Form dialogs ("Atur Permainan") stay. Do not add confirms elsewhere without being asked.
- The menu BGM keeps playing on home, menu, join and the teacher's lobby/result, and stops only during play (`onMenuScreen`/`syncMusic` in `js/ui.js`).
- Source files have mixed CRLF/LF line endings; edit with tools that tolerate both and avoid whole-file rewrites that normalise them.
- Screenshots/E2E use the Chrome DevTools harness exported by `scripts/verify-ui.js` (`Browser`, `Page`); Playwright is not installed.
- `audit-screens/*.jpg` are generated audit images tracked in git; leave them out of unrelated commits.

## Standing requirement

Always check padding and spacing for tidiness, and optimize so the game stays light to play and responsive across every kind of device and platform (phones, tablets, laptops, large screens, portrait and landscape).
