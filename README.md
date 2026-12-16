# Dhanush

Chariot archery duels from the Mahabharata, in the browser. Built with **Next.js (App Router) + TypeScript + HTML5 canvas**, exported as a static site and deployed to **GitHub Pages** by GitHub Actions.

**Current state (M1):** one playable duel, Arjuna vs Ashwatthama at Drona's ashram. Drag back to draw the bow, release to shoot; first to strike the opponent's body 5 times wins.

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
    engine/               # framework-agnostic: loop, input, scaling, rng, assets, storage
    data/
      archers.ts          # the six archers' looks
      difficulty.ts       # AI strength per duel slot 1–10
      duels.ts            # duel definitions (opponent, setting, Sanjaya's narration)
    duel/
      sim.ts              # pure simulation: arrows, hits, scoring, win rule
      collision.ts        # swept circle / capsule / box tests
      ballistics.ts       # launch-angle solver, trajectory preview
      layout.ts           # stage, chariot positions, hit shapes
      ai.ts               # opponent archer
      game.ts             # Game: player input, camera, slow-mo, events to React
      fx.ts               # particles
      render/             # background, chariot, horses, archer, bow, arrows
```

The simulation (`sim.ts`, `ai.ts`, `collision.ts`, `ballistics.ts`) has no rendering or DOM code, so it runs under Vitest. Rendering only reads simulation state.

## Static export limits

`output: "export"` means no server features: no API routes, Server Actions, cookies, rewrites/redirects, ISR, or default `next/image` optimization (disabled via `images.unoptimized`). Save game state in the browser (`storage.ts`). `cacheComponents` / `partialPrefetching` are off because static export does not support them yet.
