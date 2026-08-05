# Realms of the Meridian

An **Ultima-style tile RPG that runs on iPhone** — no App Store, no Xcode, no Mac
required. It's a self-contained Progressive Web App (PWA): open it in Safari and,
via **Share → Add to Home Screen**, it installs as a full-screen app with its own
icon and works offline.

> This is an **original** game inspired by the classic top-down Ultima games
> (tile world, virtue quest, turn-based combat). It ships **none** of EA/Origin's
> code or assets and is **not affiliated with Ultima™ or Electronic Arts**.

![screenshot](docs/screenshot.png)

## Why a web app and not a native iOS build?

Shipping a native `.ipa` to a physical iPhone requires macOS + Xcode + an Apple
Developer account for code-signing. A PWA sidesteps all of that: it runs in
Mobile Safari's engine, installs to the home screen, and plays offline — which is
the fastest path to *actually holding it on your phone today*. If you later want a
true native build, the same game logic can be wrapped with Capacitor or ported to
SpriteKit; see **Roadmap** below.

## Play it on your iPhone

You need to serve the files over HTTP(S) (a service worker won't run from a raw
`file://`). Two easy options:

**A. Free hosting (recommended) — GitHub Pages**
1. Push this repo to GitHub.
2. Repo **Settings → Pages → Deploy from branch**, pick your branch, folder `/root`.
3. Open the published `https://…github.io/…/` URL in **Safari on your iPhone**.
4. Tap **Share → Add to Home Screen**. Launch it from the new icon.

**B. Local network (same Wi-Fi)**
```bash
npm run serve            # serves at http://localhost:8080
```
Find your computer's LAN IP and open `http://<that-ip>:8080` in Safari on the
phone, then **Add to Home Screen**.

## Play in a desktop browser
Just run `npm run serve` and open `http://localhost:8080`. Use arrow keys / WASD
to move, **Space/Enter** to act, **I** for the journal.

## How to play
- **Move** — on-screen D-pad (or arrows / WASD).
- **A** — talk to a neighbour, search, or interact.
- **B** — journal (stats, quest, quaff a potion).
- **Combat** — step into a monster; fights are turn-based (Attack / Potion / Flee).
- **Quest** — raise your **Avatarhood to 8** by aiding folk and defeating the
  shadows that haunt the caves. Your progress **auto-saves** to the device.

## Project layout
```
index.html              # app shell, title/help/game screens, PWA meta tags
css/style.css           # mobile-first UI, D-pad, HUD, modals (light/dark safe)
js/game.js              # the engine: world, render, movement, NPCs, combat, save
manifest.webmanifest    # PWA manifest (name, icons, standalone display)
sw.js                   # service worker — offline caching (makes it installable)
icons/                  # app icons (generated PNGs)
tools/make-icons.js     # regenerates the icons (no image libs needed)
tools/serve.js          # tiny local static server
tools/smoke.js          # headless Chromium end-to-end test
```

## Developing
```bash
npm install              # dev-only: playwright-core, for the smoke test
npm run icons            # regenerate app icons
npm test                 # headless end-to-end test (new game → combat → save)
```

The engine is plain vanilla JS with **no runtime dependencies** — everything the
game needs ships in the repo. `playwright-core` is used only to run the test.

## Roadmap toward a native iOS build
- **Wrap as native**: run the exact same code inside a WKWebView via
  [Capacitor](https://capacitorjs.com/) → a real App Store `.ipa` (needs a Mac).
- **Real Ultima IV**: Ultima IV was released as freeware; the open-source
  [xu4](https://github.com/xu4/u4) engine recreates it and could be ported to iOS
  (C++/SDL2 → Xcode) for the authentic original.
- Gameplay: more towns, dungeons with levels, a party system, and the eight
  virtues of the original tracked individually.
