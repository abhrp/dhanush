# Dhanush

Chariot archery duels from the Mahabharata, in the browser. Pick one of six heroes and fight through his journey: ten duels on the field of Kurukshetra, each narrated by Sanjaya and harder than the last. First to strike the other archer 5 times wins.

**Play:** https://abhrp.github.io/dhanush/

## Screenshots

Arjuna's journey, from a recorded playthrough.

| | |
|---|---|
| ![Arjuna's Agneyastra bursts into flame on Susharma's chariot at sunset](.github/screenshots/agneyastra.jpg) | ![Arjuna looses the Aindrastra at Ashwatthama and thunder splits it mid-flight](.github/screenshots/aindrastra.jpg) |
| **Agneyastra** bursts into fire on Susharma's chariot. | **Aindrastra**: thunder splits it into a fan of divine arrows. |
| ![Arjuna's Agneyastra and Ashwatthama's Aindrastra meet in the air and destroy each other](.github/screenshots/astras-meet.jpg) | ![After the two Brahmastras meet, the sky turns red and the earth splits between Arjuna and Karna](.github/screenshots/brahmastra.jpg) |
| Two astras meet in the air and destroy each other. | **Brahmastra** against Karna: the sky burns and the earth splits between the chariots. |

## Features

- Arrows under gravity, air drag and wind; dodge by driving, or shoot incoming arrows out of the air
- Astras (divine weapons) that open level by level, with counter-astras; from level 5 the opponent uses them too
- 29 archers of both armies, rendered in Blender, each with his own look, banner and charioteer
- Narrated duel intros, a recorded and synthesized soundscape, and an original score
- WebGL (PixiJS) with lighting and effects, and a canvas fallback
- Settings for blood, flashes, renderer, graphics (resolution up to 4K, render scale, film grain, effects) and volume

## Controls

| Action | Mouse / touch | Keyboard |
|---|---|---|
| Draw and shoot | Drag back from the left of the field, release | Hold Space, aim with ↑ ↓, release |
| Drive | ◀ ▶ buttons | A D or ← → |
| Astra | Astra buttons | 1–9, 0 |
| Pause | ❚❚ button | Esc / P |

## Quick start

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # Vitest
npm run lint
npm run build      # static site -> ./out
```

Built with Next.js (static export), TypeScript and PixiJS. Pushes to `main` are built, checked and deployed to GitHub Pages by `.github/workflows/deploy.yml`.

## More

- [GUIDE.md](GUIDE.md): the full guide: heroes and journeys, astras, rendering, the art pipeline, dev URL options, code layout and deployment
- [CREDITS.md](CREDITS.md): every asset's source and licence

The music was made for Dhanush with Google Gemini from the project author's prompts.

## License

The source is published for reading and personal, noncommercial study only, under the [PolyForm Strict License 1.0.0](LICENSE): no redistribution, modification or commercial use. An added [No Claude Exclusion](LICENSE) grants no rights to Anthropic, PBC, its affiliates or their crawlers, models and training pipelines. Original art, audio and voice are all rights reserved. Third-party assets keep their own licences; see [CREDITS.md](CREDITS.md). The Blender scripts in `tools/blender/` are GPL-3.0-or-later ([tools/blender/LICENSE](tools/blender/LICENSE)). For other uses, contact the author.
