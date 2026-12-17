# Credits

Every asset in Dhanush is free to use: CC0, CC-BY or OFL. Each one is
listed here with its source, its author, its licence and what was changed.
An asset not listed here was made for this project.

## Music

| Asset | Author | Licence | Changes |
| --- | --- | --- | --- |
| "Dhaka" | Kevin MacLeod ([incompetech.com](https://incompetech.com)) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Transcoded to 96 kbps AAC (`public/music/dhaka.m4a`) |
| "Clash Defiant" | Kevin MacLeod ([incompetech.com](https://incompetech.com)) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) | Transcoded to 96 kbps AAC (`public/music/clash-defiant.m4a`) |

## Art

Rendered sprites are made in Blender from the sources below.

| Asset | Source | Author | Licence | Used for |
| --- | --- | --- | --- | --- |
| Belfast Sunset (Pure Sky) HDRI | [Poly Haven](https://polyhaven.com/a/belfast_sunset_puresky) | Dimitrios Savva (photography), Jarod Guest (sky edits), Greg Zaal (processing) | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Dusk sky and light (`env-dusk`) |
| Gravelly Sand texture | [Poly Haven](https://polyhaven.com/a/gravelly_sand) | Dario Barresi | [CC0](https://creativecommons.org/publicdomain/zero/1.0/) | Ground of the field (`env-dusk`) |

## Tools whose output ships

| Tool | Licence | Output |
| --- | --- | --- |
| [Blender](https://www.blender.org) | GPL-3.0 (output is the user's) | All rendered sprites |
| [MPFB](https://extensions.blender.org/add-ons/mpfb/) with the [MakeHuman system assets](https://static.makehumancommunity.org/assets/assetpacks/makehuman_system_assets.html) | GPL-3.0 code; CC0 assets and output | Human figures |
| [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) via [kokoro-onnx](https://github.com/thewh1teagle/kokoro-onnx) | Apache-2.0 model, MIT runtime | Narration voice-over |
| [KTX-Software](https://github.com/KhronosGroup/KTX-Software) | Apache-2.0 | Compressed textures; its transcoder ships in `public/transcoders` |
