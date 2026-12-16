# Dhanush

Browser game template: **Next.js (App Router) + TypeScript + HTML5 canvas**, exported as a fully static site and deployed to **GitHub Pages** by GitHub Actions. No server needed at runtime.

Ships with a tiny sample game (dodge falling arrows) to show the pieces working together — replace it with your own.

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
npm run build      # static site -> ./out
npm run lint
```

Preview the production build exactly as GitHub Pages will serve it (under `/<repo>/`):

```bash
BASE_PATH=/dhanush npm run build
mkdir -p /tmp/site && rm -rf /tmp/site/dhanush && cp -R out /tmp/site/dhanush
python3 -m http.server -d /tmp/site 8000   # open http://localhost:8000/dhanush/
```

## Deploy to GitHub Pages

1. Push to GitHub.
2. Repo **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Push to `main` (or run the workflow manually). `.github/workflows/deploy.yml` builds and publishes `./out`.

Every push and pull request on any branch is linted and built, so a broken commit fails CI. Only commits on `main` are deployed. Other branches never overwrite the live site.

The site appears at `https://<user>.github.io/<repo>/`. The base path is detected by `actions/configure-pages` and passed in as `BASE_PATH`, so it also works for `<user>.github.io` repos and custom domains with no changes.

## Layout

```
src/
  app/
    layout.tsx            # html shell, metadata, viewport (no pinch-zoom)
    page.tsx              # renders <GameCanvas />
    globals.css
    icon.svg              # favicon
  components/
    GameCanvas.tsx        # React: mounts the engine, menus/HUD overlays, pause, best score
    GameCanvas.module.css
  game/
    engine/
      engine.ts           # canvas + loop + input + DPI scaling/letterboxing
      loop.ts             # fixed-timestep requestAnimationFrame loop
      input.ts            # polled keyboard + pointer/touch (KEYS presets)
      types.ts            # Game interface, GameEvent union
      assets.ts           # asset() basePath helper, loadImage()
      storage.ts          # safe localStorage (save/load)
    dodge/
      dodge.ts            # sample game — replace me
public/                   # static files (sprites, audio, ...) + .nojekyll
```

React draws only UI (menus, HUD). The game itself runs outside React in the engine, so state updates never re-render the canvas.

## Making your own game

Implement the `Game` interface and swap it in `GameCanvas.tsx`:

```ts
import type { Game } from "@/game/engine/types";
import { KEYS } from "@/game/engine/input";

export function createMyGame(): Game {
  let x = 0;
  return {
    reset({ width }) { x = width / 2; },
    update(dt, { input, emit }) {
      x += input.axis(KEYS.LEFT, KEYS.RIGHT) * 300 * dt;
      if (input.wasPressed(...KEYS.CONFIRM)) emit({ type: "score", score: 1 });
    },
    render(g, { width, height }) {
      g.fillStyle = "#000"; g.fillRect(0, 0, width, height);
      g.fillStyle = "#fff"; g.fillRect(x - 10, height / 2 - 10, 20, 20);
    },
  };
}
```

- **Coordinates** are logical (`960×540` by default, set in `GameCanvas.tsx`). The engine scales to any screen and handles high-DPI.
- **`update`** runs at a fixed 60 Hz with constant `dt`; **`render`** runs every animation frame.
- **Events to the UI** (score, game over, …) go through `emit`. Add new event types to `GameEvent` in `types.ts`.
- **Assets**: put files in `public/` and load them with `asset()` so the GitHub Pages prefix is applied:
  ```ts
  const img = await loadImage(asset("/sprites/player.png"));
  ```
  Plain `"/sprites/player.png"` works locally but 404s on Pages.

## Static export limits

`output: "export"` means no server features: no API routes, Server Actions, cookies, rewrites/redirects, ISR, or default `next/image` optimization (disabled via `images.unoptimized`). Save game state in the browser (`storage.ts`). `cacheComponents` / `partialPrefetching` are off because static export does not support them yet.
