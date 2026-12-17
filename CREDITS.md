# Credits

Every asset in Dhanush is free to use: CC0, CC-BY or OFL. Each one is
listed here with its source, its author, its licence and what was changed.
An asset not listed here was made for this project.

## Music

| Asset | Author | Licence | Changes |
| --- | --- | --- | --- |
| "Dhaka" | Kevin MacLeod ([incompetech.com](https://incompetech.com)) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Transcoded to 48 kbps HE-AAC (`public/music/dhaka.m4a`) |
| "Clash Defiant" | Kevin MacLeod ([incompetech.com](https://incompetech.com)) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Transcoded to 48 kbps HE-AAC (`public/music/clash-defiant.m4a`) |

## Art

Rendered sprites are made in Blender from the sources below.

| Asset | Source | Author | Licence | Used for |
| --- | --- | --- | --- | --- |
| Belfast Sunset (Pure Sky) HDRI | [Poly Haven](https://polyhaven.com/a/belfast_sunset_puresky) | Dimitrios Savva (photography), Jarod Guest (sky edits), Greg Zaal (processing) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Dusk sky and light (`env-dusk`) |
| Hanuman, Kalighat painting (c. 1880), museum no. 1980.217 | [Cleveland Museum of Art](https://clevelandart.org/art/1980.217), via [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Kalighat_painting,_19th_century_-_Hanuman_-_1980.217_-_Cleveland_Museum_of_Art.tif) | Unknown Kalighat painter | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Hanuman on Arjuna's banner (`banners`), cropped and set in a medallion |
| "Rigged Horse" (the horse from Lyndon Daniels' Realtime Rancher pack, rigged) | [OpenGameArt](https://opengameart.org/content/rigged-horse) | Lyndon Daniels (model), rig by its OpenGameArt uploader | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | The chariot horses (`horse-white`, `horse-bay`): materials rebuilt, recoloured, made a little leggier, gallop, trot and idle keyed |
| Gravelly Sand texture | [Poly Haven](https://polyhaven.com/a/gravelly_sand) | Dario Barresi | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Ground of the field (`env-dusk`) |

## Sounds

Recorded sounds are cut into `public/sfx` by `npm run sfx` (`tools/audio/sfx.ts`): one take each, mono, faded and normalised. Sounds not listed are synthesized in the game.

| Asset | Source | Author | Licence | Used for |
| --- | --- | --- | --- | --- |
| "Medieval Sound Effects - Weapon Textures": Scythian Recurve Draw, Shoot, Arrow Passby | [OpenGameArt](https://opengameart.org/content/medieval-sound-effects-weapon-textures) | Still North Media (Ben Jaszczak & Brian Nelson), posted by MedicineStorm | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Bow draw, release and the arrow's flight (`bow-draw`, `bow-shoot`, `arrow-pass`) |
| "Horse gallop on different surfaces": ground, from "Single Horse Galopp" | [OpenGameArt](https://opengameart.org/node/167525) (congusbongus), from [Freesound](https://freesound.org/people/D4XX/sounds/564628/) | D4XX | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Galloping hoofbeats (`hooves-gallop`) |
| "Horse gallop on different surfaces": muffled, from "SFX - Horse - Trot" | [OpenGameArt](https://opengameart.org/node/167525) (congusbongus), from [Freesound](https://freesound.org/people/MrFizzywig/sounds/581834/) | MrFizzywig | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Trotting hoofbeats (`hooves-trot`) |

## Tools whose output ships

| Tool | Licence | Output |
| --- | --- | --- |
| [Blender](https://www.blender.org) | GPL-3.0 (output is the user's) | All rendered sprites |
| [MPFB](https://extensions.blender.org/add-ons/mpfb/) with the [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) | GPL-3.0 code; CC0 assets and output | Human figures |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) via [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) | Apache-2.0 model and voices, MIT runtime | Narration voice-over (`public/voice`, Indian English voice `hm_omega`) |
| [FFmpeg](https://ffmpeg.org) | LGPL-2.1+ (output is the user's) | Cut and encoded sounds and music |
| [KTX-Software](https://github.com/KhronosGroup/KTX-Software) | Apache-2.0 | Compressed textures; its transcoder ships in `public/transcoders` |
