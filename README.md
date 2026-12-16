# Dhanush

Chariot archery duels from the Mahabharata, in the browser. Built with **Next.js (App Router) + TypeScript + HTML5 canvas**, exported as a static site and deployed to **GitHub Pages** by GitHub Actions.

Every duel is fought on the field of Kurukshetra during the eighteen days of the war, narrated by Sanjaya to the blind king Dhritarashtra.

**Current state:** one playable duel, Arjuna vs Ashwatthama. First to strike the opponent's body 5 times wins.

- Drag back to draw, release to shoot; arrows fly under gravity, air drag and wind
- Drive the chariot to dodge; shoot incoming arrows out of the air
- A heavy draw sways, and holding it tires the arm (aim wanders more)
- The opponent wanders, dodges, intercepts and (from slot 7) leads moving targets
- Synthesized sound (bow creak, twang, hits, clashes, conch on victory), blood, and a slow-motion fall

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # physics, collision, rules and AI accuracy tests (Vitest)
npm run lint
npm run build      # static site -> ./out
```

Dev URL options: `?slot=1..10` sets the opponent's difficulty tier, `?seed=123` makes a duel reproducible.

Preview the production build exactly as GitHub Pages will serve it (under `/<repo>/`):

```bash
BASE_PATH=/dhanush npm run build
mkdir -p /tmp/site && rm -rf /tmp/site/dhanush && cp -R out /tmp/site/dhanush
python3 -m http.server -d /tmp/site 8000   # open http://localhost:8000/dhanush/
```

## Controls

| Action | Mouse / touch | Keyboard |
|---|---|---|
| Draw and shoot | Press on the left of the field, drag back, release | Hold Space, aim with ↑ ↓ (or W S), release |
| Drive the chariot | ◀ ▶ buttons (touch screens) | A D or ← → |
| Mute | 🔊 button | — |
| Pause | ❚❚ button | Esc / P |
| Start / retry | Buttons | Enter |

## Deploy to GitHub Pages

1. Push to GitHub.
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or run the workflow manually). `.github/workflows/deploy.yml` builds and publishes `./out`.

Every push and pull request on any branch is linted and built, so a broken commit fails CI. Only commits on `main` are deployed. Other branches never overwrite the live site.

The site appears at `https://<user>.github.io/<repo>/`. The base path is detected by `actions/configure-pages` and passed in as `BASE_PATH`, so it also works for `<user>.github.io` repos and custom domains with no changes.

## Layout

```
src/
  app/                    # html shell, page, global styles, favicon
  components/
    DuelScreen.tsx        # React: mounts the engine, intro card, HUD, pause, result
  game/
    engine/               # framework-agnostic: loop, input, scaling, rng, audio, assets, storage
    data/
      archers.ts          # the six archers' looks
      difficulty.ts       # AI strength per duel slot 1–10
      duels.ts            # duel definitions (opponent, day of the war, Sanjaya's narration)
    duel/
      sim.ts              # pure simulation: chariots, arrows, clashes, hits, scoring, win rule
      ballistics.ts       # air model (gravity, drag, wind), aim solver, trajectory preview
      wind.ts             # per-duel wind with gusts
      sway.ts             # aim sway from draw power and fatigue
      intercept.ts        # solve a shot that meets an incoming arrow
      collision.ts        # swept circle / capsule / box tests
      layout.ts           # stage, chariot tracks, hit shapes
      ai.ts               # opponent: aim, lead, dodge, intercept, wander
      game.ts             # Game: player input, camera, slow-mo, effects, sounds, events to React
      sfx.ts              # synthesized sound effects (Web Audio)
      fx.ts               # particles and ground stains
      render/             # background, chariot, horses, archer, bow, arrows, wounds
```

The simulation (`sim.ts`, `ai.ts`, `ballistics.ts`, `intercept.ts`, `sway.ts`, `collision.ts`) has no rendering or DOM code, so it runs under Vitest. Rendering only reads simulation state; the game talks to audio through a small `SoundSink` interface.

In development, `window.__renderSfx("shoot")` renders a sound effect offline and returns its peak and RMS level.

## Static export limits

`output: "export"` means no server features: no API routes, Server Actions, cookies, rewrites/redirects, ISR, or default `next/image` optimization (disabled via `images.unoptimized`). Save game state in the browser (`storage.ts`). `cacheComponents` / `partialPrefetching` are off because static export does not support them yet.

## Music

Background score by Kevin MacLeod ([incompetech.com](https://incompetech.com)), licensed under [Creative Commons: By Attribution 4.0](https://creativecommons.org/licenses/by/4.0/):

- "Dhaka" (sarod, dilruba, drone): narration, menus and results
- "Vadodora" (sitar, tambura, bansuri, percussion): duels

Both were transcoded from MP3 to 96 kbps AAC (`public/music/`); see `public/music/CREDITS.txt`. The ♫ button turns the music off; 🔊 mutes everything.

