# Credits

Every third-party asset in Dhanush is free to use: CC0, CC-BY or OFL. Each
one is listed here with its source, its author, its licence and what was
changed. An asset not listed here was made for this project and is all
rights reserved (see LICENSE). Third-party software shipped with the game is
listed, with its licence, in THIRD_PARTY_NOTICES.txt on the site.

## Music

| Asset | Author | Licence | Changes |
| --- | --- | --- | --- |
| Intro screen theme (`public/music/narration.m4a`) | Generated with Google Gemini from the project author's prompt | Made for Dhanush (AI-generated) | Cut to loop seamlessly; 48 kbps HE-AAC |
| Gameplay theme (`public/music/battle.m4a`) | Generated with Google Gemini from the project author's prompt | Made for Dhanush (AI-generated) | Cut to loop seamlessly; 48 kbps HE-AAC |

## Art

Rendered sprites are made in Blender from the sources below.

| Asset | Source | Author | Licence | Used for |
| --- | --- | --- | --- | --- |
| Belfast Sunset (Pure Sky) HDRI | [Poly Haven](https://polyhaven.com/a/belfast_sunset_puresky) | Dimitrios Savva (photography), Jarod Guest (sky edits), Greg Zaal (processing) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Dusk sky and light (`env-dusk`) |
| Kloppenheim 06 (Pure Sky) HDRI | [Poly Haven](https://polyhaven.com/a/kloppenheim_06_puresky) | Greg Zaal (original), Jarod Guest (sky edits) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Dawn sky and light (`env-dawn`) |
| Kloofendal 48d Partly Cloudy (Pure Sky) HDRI | [Poly Haven](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) | Greg Zaal (original), Jarod Guest (sky edits) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Noon sky and light (`env-noon`) |
| Qwantani Night (Pure Sky) HDRI | [Poly Haven](https://polyhaven.com/a/qwantani_night_puresky) | Greg Zaal (photography), Jarod Guest (processing) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Night sky (`env-night`, cooled to moonlight) |
| Kloppenheim 07 (Pure Sky) HDRI | [Poly Haven](https://polyhaven.com/a/kloppenheim_07_puresky) | Greg Zaal (original), Jarod Guest (sky edits) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Storm sky and light (`env-storm`) |
| Hanuman, Kalighat painting (c. 1880), museum no. 1980.217 | [Cleveland Museum of Art](https://clevelandart.org/art/1980.217), via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Kalighat_painting,_19th_century_-_Hanuman_-_1980.217_-_Cleveland_Museum_of_Art.tif) | Unknown Kalighat painter | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Hanuman on Arjuna's banner (`banners`), cropped and set in a medallion |
| "Rigged Horse" (the horse from Lyndon Daniels' Realtime Rancher pack, rigged) | [OpenGameArt](https://opengameart.org/content/rigged-horse) | Lyndon Daniels (model), rig by its OpenGameArt uploader | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | The chariot horses (`horse-white`, `-grey`, `-dun`, `-chestnut`, `-bay`, `-black`): materials rebuilt, recoloured, made a little leggier, gallop, trot and idle keyed |
| Gravelly Sand texture | [Poly Haven](https://polyhaven.com/a/gravelly_sand) | Dario Barresi | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Ground of the field (`env-dusk`) |

## Sounds

Recorded sounds are cut into `public/sfx` by `npm run sfx` (`tools/audio/sfx.ts`): one take each, mono, faded and normalised. Sounds not listed are synthesized in the game.

| Asset | Source | Author | Licence | Used for |
| --- | --- | --- | --- | --- |
| "Medieval Sound Effects - Weapon Textures": Scythian Recurve Draw, Shoot, Arrow Passby | [OpenGameArt](https://opengameart.org/content/medieval-sound-effects-weapon-textures) | Still North Media (Ben Jaszczak & Brian Nelson), posted by MedicineStorm | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Bow draw, release and the arrow's flight (`bow-draw`, `bow-shoot`, `arrow-pass`) |
| "Horse gallop on different surfaces": ground, from "Single Horse Galopp" | [OpenGameArt](https://opengameart.org/node/167525) (congusbongus), from [Freesound](https://freesound.org/people/D4XX/sounds/564628/) | D4XX | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Galloping hoofbeats (`hooves-gallop`) |
| "Horse gallop on different surfaces": muffled, from "SFX - Horse - Trot" | [OpenGameArt](https://opengameart.org/node/167525) (congusbongus), from [Freesound](https://freesound.org/people/MrFizzywig/sounds/581834/) | MrFizzywig | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Trotting hoofbeats (`hooves-trot`) |
| "150 Combat Sound Effects" (a CC0 compilation; sources credited in its LICENSES.txt): Fire, Water, Lightning Spell Impacts from "Free CC0 Basic Spell Impacts" ([lentikula](https://lentikula.itch.io/freecc0-basic-spell-impacts-sfx)); Wind Spell Impact from "Druid Spell Impacts" ([lentikula](https://lentikula.itch.io/druid-spell-impacts)); Healing Spell Impact from "Healing Spell Impacts" ([lentikula](https://lentikula.itch.io/healing-spell-impacts)); explosion_crunch, low_frequency_explosion from "Sci-fi Sounds" ([Kenney](https://kenney.nl/assets/sci-fi-sounds)) | [OpenGameArt](https://opengameart.org/content/150-combat-sound-effects) (untamedpixels) | lentikula; Kenney | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | The astras, laid over their synthesized sounds: fire, flare, blast, rain, deluge, gust, gale, radiance, thunder, boom and Brahmastra's blast (`astra-*`); two astras meeting in the air (`astra-clash-*`) and two Brahmastras (`astra-cataclysm`), lightning and explosions slowed and mixed |
| "Conch shell" (a conch blown) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Conch_shell.ogg) | David Bolton | [CC BY 2.5](https://creativecommons.org/licenses/by/2.5/) | The shankha at each duel's start and end (`conch-call`): its first note cut, faded and normalised; the far army's played lower |
| "Wiehern" (a horse neighing) | [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Wiehern.ogg) | Hü. | Public domain | The horses answering the conches, and crying out when their archer falls (`horse-neigh`) |
| "Male grunt/yelling sounds": 3grunt1, 3grunt4, 3grunt5 | [OpenGameArt](https://opengameart.org/content/male-gruntyelling-sounds) | HaelDB | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | An archer struck (`grunt-1` to `grunt-3`), each played a little higher or lower |

## Tools whose output ships

| Tool | Licence | Output |
| --- | --- | --- |
| [Blender](https://www.blender.org) | GPL-3.0 (output is the user's) | All rendered sprites |
| [MPFB](https://extensions.blender.org/add-ons/mpfb/) with the [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) | GPL-3.0 code; CC0 assets and output | Human figures |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) via [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) | Apache-2.0 model and voices, MIT runtime | Narration voice-over (`public/voice`, Indian English voice `hm_omega`) |
| [FFmpeg](https://ffmpeg.org) | LGPL-2.1+ (output is the user's) | Cut and encoded sounds and music |
| [KTX-Software](https://github.com/KhronosGroup/KTX-Software) | Apache-2.0 | Compressed textures; its transcoder ships in `public/transcoders` |
