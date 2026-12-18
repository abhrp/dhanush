# Dhanush: the full guide

The [README](README.md) has the short version. This file holds the rest: how the game plays in detail, and how it is built.

- [Gameplay](#gameplay)
- [Heroes and journeys](#heroes-and-journeys)
- [Astras](#astras)
- [Controls](#controls)
- [Rendering](#rendering)
- [Art pipeline](#art-pipeline)
- [Development](#development)
- [Deploy to GitHub Pages](#deploy-to-github-pages)
- [Code layout](#code-layout)
- [Static export limits](#static-export-limits)
- [Music](#music)

## Gameplay

- Drag back to draw, release to shoot; arrows fly under gravity, air drag and wind
- Drive the chariot to dodge; shoot incoming arrows out of the air
- A heavy draw sways, and holding it tires the arm (aim wanders more)
- The opponent wanders, dodges, intercepts and (from slot 7) leads moving targets
- Astras (divine weapons) that open level by level, each with its own power and spectacle
- From level 5 the opponent invokes astras too; break his mantra with a hit, or answer with a counter-astra
- 29 archers of both armies, each with his own face, costume, crown, banner and build (elders bearded, brahmins with the sacred thread)
- Synthesized sound (bow creak, twang, hits, clashes, conch on victory), blood, and a slow-motion fall
- Settings (⚙): blood (full, low, off), flashes (full, reduced), renderer, graphics (resolution, render scale, film grain, effects) and volume

## Heroes and journeys

| Hero | Army | His ten opponents, in order |
| --- | --- | --- |
| Arjuna | Pandava | Susharma, Bhagadatta, Duryodhana, Kripa, Bhurishravas, Jayadratha, Ashwatthama, Drona, Bhishma, Karna |
| Karna | Kaurava | Nakula, Sahadeva, Shikhandi, Satyaki, Dhrishtadyumna, Abhimanyu, Yudhishthira, Bhima, Ghatotkacha, Arjuna |
| Bhishma | Kaurava | Shweta, Virata, Drupada, Satyaki, Abhimanyu, Dhrishtadyumna, Ghatotkacha, Yudhishthira, Bhima, Arjuna |
| Drona | Kaurava | Nakula, Shikhandi, Virata, Drupada, Satyaki, Abhimanyu, Bhima, Yudhishthira, Dhrishtadyumna, Arjuna |
| Abhimanyu | Pandava | Lakshmana, Brihadbala, Dushasana, Shalya, Kritavarma, Jayadratha, Kripa, Ashwatthama, Karna, Drona |
| Yudhishthira | Pandava | Shakuni, Kritavarma, Jayadratha, Kripa, Duryodhana, Ashwatthama, Bhishma, Drona, Karna, Shalya |

Each duel follows an encounter from the epic, with Sanjaya's narration and the day of the war where the epic fixes it; the outcome is yours. The other 23 archers (Bhima, Nakula, Sahadeva, Satyaki, Dhrishtadyumna, Shikhandi, Drupada, Virata, Shweta and Ghatotkacha for the Pandavas; Ashwatthama, Duryodhana, Dushasana, Kripa, Shalya, Jayadratha, Kritavarma, Bhagadatta, Shakuni, Bhurishravas, Susharma, Lakshmana and Brihadbala for the Kauravas) appear as opponents. The difficulty and the astras open are set by the duel's number, whoever the hero.

## Astras

Choose one (number keys or the buttons along the bottom), draw to full power and hold the arrow's predicted path on the enemy's heart until the mantra completes; the ring on his heart fills and the archer glows. Then release while still aligned. Straying drains the mantra fast, and an invoked astra must be released within 0.6 s. Focus steadies the bow while invoking, but fatigue still builds, so the long mantras are hard to hold.

| Level | Astra | Deity | Mantra | Aim within | Power (uses per duel) |
|---|---|---|---|---|---|
| 1 | Agneyastra | Agni | 0.7 s | 12 px | Fireball; landing near him still counts, flames stop him drawing for 2 s (2) |
| 2 | Varunastra | Varuna | 0.8 s | 11 px | Deluge washes his arrows away, soaked bowstring: no shooting for 4 s (2) |
| 3 | Vayavyastra | Vayu | 0.85 s | 10 px | Gale hurls his chariot back, stuns 1.5 s, wind at your back for 6 s (1) |
| 5 | Sammohanastra | the Gandharvas | 0.95 s | 9 px | Blinding light; 5 s trance: no shooting, driving or dodging (1) |
| 5 | Prajnastra | wisdom | 0.6 s | 10 px | Counter only: dispels a Sammohanastra (1) |
| 6 | Nagastra | the Nagas | 1.0 s | 8 px | Serpent that can't be cut down, seeks his head; a direct hit counts twice (1) |
| 6 | Sauparnastra | Garuda | 0.6 s | 10 px | Counter only: Garuda takes a Nagastra (1) |
| 7 | Aindrastra | Indra | 1.05 s | 8 px | Thunder splits it into seven divine arrows; up to 2 count (1) |
| 9 | Narayanastra | Narayana | 1.15 s | 7 px | Burning discs rain down (up to 3 count); spares only one who has laid down his bow (1) |
| 10 | Brahmastra | Brahma | 1.4 s | 6 px | Ends the duel. Final level only, once, and only after 3 hits (1) |

Divine arrows burn through ordinary arrows that try to cut them down.

### Counter-astras

An astra loosed while one it answers is being invoked or in flight seeks that astra out, and both are destroyed in the air. The counter's button glows when it can answer.

| Answer | Destroys |
| --- | --- |
| Varunastra (water) | Agneyastra (fire) |
| Vayavyastra (wind) | Varunastra (clouds) |
| Agneyastra (fire) | Vayavyastra |
| Prajnastra | Sammohanastra |
| Sauparnastra | Nagastra |
| Brahmastra | Brahmastra (allowed before 3 hits, to answer one) |

Nothing counters the Narayanastra; as in the epic, lower your bow until it passes. Nothing counters the Aindrastra.

### The opponent's astras

From level 5 the opponent carries 1–4 attack astras (the strongest open at that level) and every counter open there. Before loosing one he stands and invokes it for its mantra plus a second: an aura swells round him, a ring closes on your heart and the astra's name appears. A hit while he invokes breaks his mantra; so does a hit on you while you invoke. He answers your astras with his counters as often as he cuts down arrows (up to 70% at level 10), and lays down his bow before a Narayanastra. Lore lines follow the epic (Wikipedia's [Astra](https://en.wikipedia.org/wiki/Astra_(weapon)) article summarises the sources); the game powers are interpretations.

## Controls

| Action | Mouse / touch | Keyboard |
|---|---|---|
| Draw and shoot | Press on the left of the field, drag back, release | Hold Space, aim with ↑ ↓ (or W S), release |
| Drive the chariot | ◀ ▶ buttons (touch screens) | A D or ← → |
| Astra | Astra buttons | 1–9, 0, then draw as usual |
| Music on/off | ♫ button | — |
| Mute | 🔊 button | — |
| Pause | ❚❚ button | Esc / P |
| Settings | ⚙ button | — |
| Perf overlay | — | F3 |
| Start / retry | Buttons | Enter |

Every button and setting can also be reached with Tab and pressed with Enter or Space; while a button or slider has focus, Space, Enter and the arrows are its keys, not the bow's. Settings is a dialog: Tab stays inside it, Esc closes it, and focus goes back to the ⚙ button.

## Rendering

The duel is drawn with **WebGL** (PixiJS 8) by default: bloom, a colour grade, vignette and film grain, every filter at the full drawing resolution. The graphics settings: **Resolution** (Auto, 1080p, 1440p, 4K or Native: the most pixels drawn, never more than the screen has; Auto draws up to 960×540, 1440×810, 2560×1440 or 3840×2160 by the effects tier and lowers the render scale when frames run slow), **Render scale** (50–100%, a manual cap under it), **Film grain** (Auto turns it off above 1440p, where it reads as noise) and **Effects** (Low, Medium, High, Ultra: bloom, grade, vignette and grain, lighting; Auto starts at High and steps down when frames run slow, after the render scale). Under them a live readout shows what is drawn ("Drawing at 3840 × 2160, 100%, ultra effects, 60 fps"). A graphics quality saved before these settings becomes the effects tier with an Auto resolution. PixiJS loads only when WebGL is used.

If WebGL2 is missing or fails to start, the game falls back to the **canvas** renderer; if the GPU context is lost, it falls back at once and then builds a new WebGL renderer (twice at most a page, then the canvas look stays). The canvas renderer can also be chosen as "Simple" in settings. Both renderers draw from the same per-frame view of the duel (`render/renderer.ts`), so gameplay is identical.

While the new art is being made, today's drawings come into the WebGL scene as canvas-texture layers (background, one per chariot); arrows, particles and stains are drawn natively on the GPU, and astra effects on a 2D overlay above.

Performance: `?perf` (or F3) shows frame time, percentiles, draw calls and counts. `npm run build && npm run bench` plays a scripted duel in headless Chrome for each renderer and quality and prints frame-time percentiles (options: `--seconds`, `--configs canvas,webgl:high,webgl:ultra:4k` as renderer:effects[:resolution], `--slot`, `--dpr`).

## Art pipeline

Rendered art goes from Blender to the screen through scripts in `tools/`:

1. **Render** (`tools/blender/render_sprites.py`): an orthographic side camera renders a `.blend`'s animation as a beauty pass (Cycles, denoised, transparent) and a normal pass (camera-space, Y up), and writes `pack.json` (scale, pivot at the scene origin, `anchor.*` empties, animation).
2. **Pack** (`npm run pack -- <renders> <out> [--ktx2]`): trims frames, packs them with MaxRects into pages shared by every pass, writes WebP pages (lossless for normals and other data; KTX2 too with `--ktx2`; PNG only with `--no-webp`, or beside WebP with `--png`) and a validated manifest (`src/game/assets/manifest.ts`).
3. **Load** (`loadAtlas` in the WebGL renderer): normal maps as KTX2 (transcoded on the GPU's format, with mipmaps); colour as WebP on desktops (it decodes clean; the colour KTX2 is ETC1S, small but blocky) and as KTX2 on phones and tablets (less GPU memory), see `colourFormat` in `src/game/assets/pages.ts`; through the asset loader so the spinner shows progress.
4. **Check** (`npm run budgets`, in CI): first-load JS, site size, and every atlas (valid, complete, within budget).
5. **Smoke test** (`BASE_PATH=/dhanush npm run build && BASE_PATH=/dhanush npm run smoke`, in CI): the built site, served under its base path as GitHub Pages serves it, opened in headless Chrome (WebGL on SwiftShader); the first rendered-art duel must start with no failed requests and with its atlas pages loaded. CI builds every commit with a base path, so a path that works only at `/` fails before it deploys. Game code passes site paths (`/atlases/…`) to the asset loader, which adds the base path itself. `asset()` also adds each game file's content version (`?v=<hash>`, from `src/game/data/asset-versions.json`, regenerated by `npm run build` via `tools/sw/versions.ts`), and in production a service worker (`public/sw.js`) keeps those versioned files and Next's hashed chunks for good, since GitHub Pages lets browsers keep files for only ten minutes: a repeat visit loads them at once, and a changed file has a new URL so nothing kept is stale. `?nosw` unregisters it and clears what it kept.

**Art sets** (`src/game/data/art.ts`): which archers have rendered art, part by part (banner, horses, wheel, archer, charioteer, chariot, arms), and each duel's time of day (dawn, noon, dusk, night or storm, where the epic sets it: Virata and Drupada fall at daybreak, Bhishma and Karna toward sunset, Ghatotkacha by night). Rendered art is used only when both archers in a duel have a set, so a duel never mixes looks; any part without art is drawn with the canvas art. The WebGL renderer builds each chariot as an actor of these parts (`webgl/actor.ts`), and the duel's atlases, recorded sounds and KTX2 transcoder start downloading while its introduction is on screen; Begin waits only for whatever is still missing and for the renderer to build the textures (`prepare`), so a duel opens with its art and, after a few seconds on the intro, at once. The battle score is fetched after them. The loading screen shows what is left and about how long; after 3 s it offers "Play now (simple art)" (the art swaps in when it arrives), and if a file fails it says so and offers Retry. The first duel with art is Arjuna vs Susharma (Arjuna's journey, duel 1); `?art=0` shows it with the drawn look. Each charioteer sits behind a thin guard along the front rail: an arrow landing there glances off in a spark rather than lodging, and arrows lodged in an archer are drawn behind his charioteer. **Lighting** (Medium quality and up): the actors are lit from their normal maps for the duel's time of day (`render/lights.ts`: sky and ground ambient, sun or moon, rim). Each frame the actor layer is drawn a second time with its normal maps into a screen-sized buffer, and a filter on the layer lights the colour from it (`webgl/lighting.ts`); the enemy's mirrored normals are flipped. The normal maps load after the duel's colour pages, and the lighting fades in when they arrive. The sprites themselves are rendered under an even, neutral light (`kit.py`: `neutral_rig`), so every time of day's colour and direction comes from the rig. Each chariot has a soft contact shadow, and, while lit, a cast shadow: the normal buffer's silhouette flattened onto the ground and sheared away from the sun (`webgl/shadows.ts`). Each time of day also sets the air (`render/atmosphere.ts`, drawn by `webgl/env.ts`): height fog on the horizon, dust sheets drifting with the wind behind and in front of the chariots, motes passing the camera, and at dawn and dusk god rays fanning from the sun (its place on the backdrop is recorded by the Blender render as an anchor). Fire lights the actors too: up to eight point lights (`render/lights.ts`) shade them from their normal maps and glow on the field (`webgl/glow.ts`): astra bursts, lightning, divine glory, astra arrows in flight, and at night a torch on each chariot. Every asset's source and licence is listed in [CREDITS.md](CREDITS.md).

`npm run art:env -- dawn|noon|dusk|night|storm` renders the duel's backdrop for a time of day (each with its own Poly Haven sky, sun or moon placed to match the game's light rig, haze, fill light and exposure) (`tools/blender/env_scene.py`: the Poly Haven sky and ground, hills, armies, scrub and wheel ruts, laid out to the stage) into `public/atlases/env-dusk/`; third-party sources are fetched into `.art/sources` and checked by MD5 (`tools/blender/sources.ts`).

`npm run art:flipbooks` simulates the astras' fire, smoke, dust and mist in Blender's Mantaflow and renders them frame by frame (`tools/blender/flipbooks.py`, about 4 minutes; `-- --only fireball` redoes one): the flames as light alone (drawn added), the smoke lit from above and white (tinted in the game). They go into `public/atlases/fx-astra/`, which the game loads after Begin, never making the duel wait for it; `?flipbooks` plays them all on the field. In the game the astras move onto the GPU one by one (`webgl/astralayer.ts`): each claims the effects it draws from `AstraFx` (which still decides what happens and when), so the 2D overlay skips them; Agneyastra flies with a burning head, lands as a rolling fireball with a shockwave (`webgl/shockwave.ts`, Medium and up) and leaves the ground burning and lighting the chariots for 3 s. Varunastra rolls storm cloud over the field with two depths of rain and darkened, wet ground, and lands as a deluge pouring from a black cloud, mist boiling up at its foot; Vayavyastra throws sheets of dust and streaming wind away from the archer who loosed it, the air buckling where it strikes. Sammohanastra lands as a blinding flare and a racing ring, and a ring of light turns over the head of the archer in its trance; Prajnastra pulses clear and shatters the trance like crystal; Aindrastra darkens the sky at the bow and splits in a forked, flickering thunderbolt that lights the field. Nagastra flies as a mighty divine cobra (its hooded head modelled and rendered in Blender, `npm run art:flipbooks -- --only naga_head`), its body rippling back along the arrow's path, venom mist where it strikes; Sauparnastra is Garuda as a form of divine fire, never a creature of flesh: a blazing body, wings of flame beating, a tail of fire, and a flash of gold where his talons meet the serpent. Narayanastra's chakra forms at the bow and wheels in the sky over its target while its burning discs rain down; Brahmastra flies inside a breathing corona and lands as a pillar of light with a shockwave rolling over the field; a counter-astra meeting its astra flares in both their colours (with steam where water or wind meets fire). Every astra arrow in flight is its hand-drawn look (the same drawing the Simple renderer uses) painted once into an animated strip on the GPU, so the WebGL scene draws no astra on the 2D overlay any more. Settings → Volume sets the master level and, apart, the music, the effects and the narrator (saved in the browser). Screen flashes come at most three a second (one that would come sooner waits), and, stacked, never cover more than 80% of the screen; the Flashes setting (Reduced, the default when the system asks for reduced motion) holds them to a soft tint, keeps big blooms dim, holds the thunderbolt steady and calms the shaking. With `?astratest`, `window.__astraLayer` exposes the GPU astras for inspection. The astras' sounds lay CC0 recordings of fire, water, wind and thunder (cut by `npm run sfx`, see CREDITS.md) over their synthesized tones; they are fetched after the duel begins, so Begin never waits for them, and the music ducks under each astra (deepest for Brahmastra).

`npm run art -- <set>` builds a set of sprite parts in Blender (e.g. `ratha`: body, wheel and spun wheel, pole, banner staff; `tools/blender/ratha.py`) and renders every `part.*` collection on its own with its pivot and anchors (`tools/blender/render_parts.py`) under the shared dusk light rig (`tools/blender/kit.py`). `npm run art -- horse-white` (and `horse-grey`, `-dun`, `-chestnut`, `-bay`, `-black`; each archer drives the coat nearest his horses' colour in `archers.ts`) turns the CC0 rigged horse into a team of four abreast with gallop, trot and idle cycles (`tools/blender/horse.py`), rendered together so they occlude and shade one another, each further one higher, smaller and out of step; the game plays the team's gait at the chariot's speed. `npm run art -- archer-arjuna` (and `archer-<id>` for each of the 29 archers) builds the archer from MPFB's CC0 MakeHuman assets, dresses him (armour, sash, crown, jewellery, quiver, bow) and renders his still body and, for every aim angle × draw stage in `src/game/duel/render/aim-grid.json`, his arms, head and bow (`tools/blender/archer.py`, `tools/blender/human.py`); the game turns the nearest frame to the exact aim and draws the string live. Each archer's look (build, age, hair, crown, armour, bow, a beard grown from the jaw for the elders) is in `tools/blender/looks.ts`. `npm run art:portraits` renders a head-and-shoulders portrait of each built archer (`tools/blender/portrait.py`) into `public/portraits`, shown on the choose-your-archer cards and either side of each duel's title. The horse coats other than white share the white team's normal maps (the geometry is the same), so a duel downloads them once; `npm run budgets` checks that no duel downloads more than 10 MB of art (and that Begin waits for at most 4 MB on the first duel). It needs [MPFB](https://extensions.blender.org/add-ons/mpfb/) installed in Blender with the MakeHuman system assets. `npm run art -- sarathi-krishna` (and `sarathi-<archer>`) builds a charioteer seated at the front of the car (`tools/blender/sarathi.py`): Krishna as the tradition shows him (shyama complexion, peacock feather, yellow silk, garland; unarmed, with the reins and whip only, and never harmed), or another archer's sarathi in his livery (a turban in his robe colour, a shawl in his trim; `tools/blender/looks.ts`), Sumitra for Abhimanyu, Indrasena for Yudhishthira, and Shalya, king of Madra, crowned and bearded, who drives Karna whenever he meets Arjuna; the game draws the reins live to the horses. `npm run art -- fx` renders the arrow, its fletching (tinted in the archer's colour in the game), drops, splinters, dust puffs and splashes (`tools/blender/fx.py`); with them, particles carry a kind (drop, chip, dust, spark) and each kind is drawn with its sprite, at every blood setting. `npm run voice` speaks every duel's introduction in an Indian English voice (Kokoro-82M's `hm_omega`) (in `.venv-tts`, model in `.art/tts`) into `public/voice`, a sentence at a time so the intro can light up the sentence being spoken; names are spoken from an IPA lexicon (`tools/audio/lexicon.json`). The intro speaks once sound is allowed (or on its play button), ducking the music; Settings → Narration turns it off. `npm run sfx` cuts the recorded sounds (bow draw and release, the arrow's flight, hoofbeats) from free libraries into `public/sfx` (`tools/audio/sfx.ts`); the game plays them where it has them and synthesizes the rest, and each chariot's hoofbeats follow its speed. Each duel opens as the Gita's first chapter does, with both armies' shankhas (a real conch; the far army's lower and softer) and a horse answering; a struck archer grunts (one of three takes, each a little higher or lower); and when an archer falls, the winner's conch sounds and the fallen archer's horses cry out. Under it all lies the field (`src/game/duel/ambience.ts`, synthesized, nothing to download): the wind, louder and brighter as it blows harder, the armies murmuring far off, crickets at night, rain in a storm, and each chariot's wheels rumbling with its speed. `npm run art:banners` draws the banner cloths (Arjuna's bears Hanuman from a 19th-century Kalighat painting); in the game each is a live mesh in the gameplay wind.

`npm run art:test-chariot` runs it all on a procedural test chariot (about 7 s) into `public/atlases/test-chariot/`; open `/?atlas=test-chariot` (add `&pass=normal` for the normal map, `&hitboxes` to check the pivot against the simulation).

Tools: Blender (`$BLENDER` or the macOS app) and, for KTX2, KTX-Software's `ktx` (`$KTX`, `~/.local/ktx/bin`, or the PATH). Work files go to `.art/` (gitignored); source `.blend` files for real art belong in a separate asset repo.

## Development

Dev URL options: `?hero=karna` picks the hero, `?slot=1..10` opens that duel of his journey (difficulty and astras), `?seed=123` makes a duel reproducible, `?renderer=canvas|webgl` overrides the renderer setting, `?perf` shows the perf overlay, `?hitboxes` outlines what arrows can hit, `?atlas=<name>` shows a packed atlas on both chariots, `?art=0` keeps the drawn look where a duel has rendered art. `?light=dawn|noon|dusk|night|storm` previews a time of day, `?nolight` shows the actors unlit, `?lightdebug` shows the normal buffer. `?astratest` adds `window.__astra(id, side)`, which looses any astra from either side straight at the other's heart, and `window.__astraReset()`, which clears both scores so the duel goes on (for filming every astra).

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

## Code layout

```
src/
  app/                    # html shell, page, global styles, favicon
  components/
    DuelScreen.tsx        # React: mounts the engine, intro card, HUD, pause, result
    SettingsPanel.tsx     # blood, renderer, graphics, volume
    LoadingSpinner.tsx    # progress ring while assets load
    PerfOverlay.tsx       # ?perf / F3 frame statistics
  game/
    engine/               # framework-agnostic: loop, input, scaling, rng, audio, assets, storage
    assets/               # atlas manifest, MaxRects packer, validation, frame geometry, size budgets
    data/
      archers.ts          # every archer: army, looks, one-line story; the six heroes
      astras.ts           # astras: lore, powers, unlock levels, mantra difficulty
      music.ts            # background score
      difficulty.ts       # AI strength per duel slot 1–10
      duels.ts            # each hero's journey: ten duels (opponent, day of the war, Sanjaya's narration)
    duel/
      sim.ts              # pure simulation: chariots, arrows, clashes, hits, scoring, win rule
      ballistics.ts       # air model (gravity, drag, wind), aim solver, trajectory preview
      wind.ts             # per-duel wind with gusts
      sway.ts             # aim sway from draw power and fatigue
      intercept.ts        # solve a shot that meets an incoming arrow
      collision.ts        # swept circle / capsule / box tests
      layout.ts           # stage, chariot tracks, hit shapes
      ai.ts               # opponent: aim, lead, dodge, intercept, wander
      astras.ts           # invoking an astra: aim error, mantra, release window
      game.ts             # Game: player input, camera, slow-mo, effects, sounds, events to React
      sfx.ts              # synthesized sound effects (Web Audio)
      fx.ts               # particles and ground stains
      view.ts             # the per-frame view of a duel that renderers draw (with the camera)
      render/             # background, chariot, horses, archer, bow, arrows, wounds, astra effects
        renderer.ts       # WorldRenderer interface; fallback.ts = canvas renderer
        quality.ts        # graphics settings, effects tiers and adaptive quality
        webgl/            # PixiJS renderer: canvas-texture bridge, GPU particles/arrows, post-processing
scripts/bench.mjs         # renderer benchmark (npm run bench)
tools/
  pack/                   # sprite packer (npm run pack)
  budget/                 # size budgets on ./out (npm run budgets)
  smoke/                  # headless-Chrome smoke test of ./out under its base path (npm run smoke)
  blender/                # render scripts; test chariot (npm run art:test-chariot)
```

The simulation (`sim.ts`, `ai.ts`, `ballistics.ts`, `intercept.ts`, `sway.ts`, `collision.ts`) has no rendering or DOM code, so it runs under Vitest. Rendering only reads simulation state; the game talks to audio through a small `SoundSink` interface.

In development, `window.__renderSfx("shoot")` renders a sound effect offline and returns its peak and RMS level, and `window.__duel()` returns the exact full-draw angle onto the enemy's heart and the invocation state (for scripted checks).

## Static export limits

`output: "export"` means no server features: no API routes, Server Actions, cookies, rewrites/redirects, ISR, or default `next/image` optimization (disabled via `images.unoptimized`). Save game state in the browser (`storage.ts`). `cacheComponents` / `partialPrefetching` are off because static export does not support them yet.

## Music

Music made for Dhanush, generated with Google Gemini from the project author's prompts:

- the intro screen theme (`public/music/narration.m4a`): narration, menus and results
- the gameplay theme (`public/music/battle.m4a`): duels

Each piece's trailing silence was cut and its fade-out crossfaded into its opening so it loops without a seam, then encoded to 48 kbps HE-AAC (640 KB for both); the player loops from after the encoder's leading silence. The duel never waits for the battle score, which streams in and fades in once decoded; see `public/music/CREDITS.txt`. The ♫ button turns the music off; 🔊 mutes everything.
