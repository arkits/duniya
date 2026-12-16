# Duniya in Unreal Engine 5.9

Run **Play.cmd** on Windows to compile the development module and start in Fort. This uses Unreal Editor in standalone game mode. In the editor, use Play to enter the world. The entry level is empty until the game creates the Mumbai scene.

| Input | Action |
| --- | --- |
| 1 or R | Fort District |
| 2 | Girgaum Chowpatty at dusk |
| 3 | Bandra-Worli Sea Link, on foot |
| 4 | Gateway of India at Apollo Bunder |
| WASD | Walk relative to the camera |
| Left Shift | Sprint |
| Space | Jump |
| E | Wave while standing still |
| Left mouse drag or left/right arrows | Orbit the camera |
| Mouse wheel | Zoom between chase and portrait framing |
| Alt + F4 | Close the standalone game |

The four destinations occupy one continuous coordinate system. The map includes original buildings and shops, parked vehicles, animated residents and moving Sea Link traffic. Driving, Fort traffic simulation, fare missions and Mira remain in the Three.js version.

## Rendering

The project targets DirectX 12 and Shader Model 6 on a hardware ray tracing GPU. The current configuration was tested on an RTX 4070 Ti. It uses Lumen, ray-traced shadows for sunlight and streetlamps, temporal super resolution, volumetric clouds and fog. Virtual Shadow Maps are configured as a fallback. Switching districts changes the sun, sky and haze. At Chowpatty the original promenade and stall lights turn on. Fort uses an additional diffuse directional light to approximate the light reflected by the facades.

Kabir's original rig has fitted sleeves, torso, jeans, hair cards and a raised sling bag. The material script builds separate skin, hair, jacket, denim and leather finishes. His eyelids blink through a vertex offset driven by the pawn clock. Skin shading uses subsurface scattering and a small simulated catchlight on each iris.

Ten Fort junctions have overhead signals, stop lines and bilingual signs. The signal heads share a 32-second visual cycle. They do not control traffic or pedestrians. Street names are illustrative for the existing fictional layout. The pavement and individual bevelled curb blocks use separate wetness and paint wear treatments.

Kabir uses a native Unreal animation instance. Walk and run share a distance-based cycle. The animation blends in turns, head tracking, a short takeoff crouch, an airborne pose and a landing weighted by impact speed. The jump and greeting are procedural. Moving or jumping releases the greeting. Each shoe samples the 25 cm walk grid at the heel and toe. A two-bone IK solve bends each leg independently on steps and tilts the ankle on gradual slopes. Small surface features below the grid resolution do not affect foot placement.

The vehicle exporter fits additional hardware to the existing Premier, auto rickshaw and BEST bus before cloning them. The coachwork material uses Unreal's clear coat shading model with separate metalness, surface roughness, clear coat roughness and local dust. The bus and rickshaw use translucent glass. The Premier's original body is a closed scan, so its smoked windshield is reflective and opaque. Moving Sea Link vehicles rotate their wheels by distance travelled and the exported wheel radius.

The crowd shares ten Nanite static meshes from the two original character scans. Each model has three conversation poses, a seated pose and a walking mesh. Two floating-point textures carry the motion data. The shader interpolates eight walk keys based on distance travelled. Nearby walkers follow short paths, using the collision grid for ground height and turning at obstacles. Seated and standing groups make small head and breathing movements. The routes are local and crowd avoidance is approximate.

Fort uses three Nanite rain-tree variants across the 23 market tree positions. A two-sided foliage material handles light transmission and wind. The bark uses the CC0 scan [Bark Brown 01 by Rob Tuytel](https://polyhaven.com/a/bark_brown_01). The facade exporter adds projecting sills, shutters, planters, rain pipes and laundry to the existing street-facing walls. The walk grid still blocks parked cars and also records roof clearance for the camera.

Buildings, road surfaces and vehicles use runtime procedural geometry without baked Lumen surface cards. The project keeps ray tracing geometry resident to avoid losing dynamic instances during jumps between districts. This increases GPU memory use. First launch and the first visit to each district may hitch while shaders and pipeline states compile.

The ground materials incorporate two CC0 scans from Poly Haven, [Worn Asphalt by Amal Kumar](https://polyhaven.com/a/worn_asphalt) and [Playground Sand by eye-candy.xyz](https://polyhaven.com/a/playground_sand). The native assets in `Content/Mumbai/Scans` include their 2K diffuse, DirectX normal and packed ambient occlusion, roughness and metalness maps. To recreate missing assets, place the original JPG files with their downloaded filenames under `unreal/Saved/Scans` before running the material script.

## Building the map

> **Known issue:** the map exporter currently fails on `main` with "Unexpected Mumbai crowd pose set". The Three.js crowd in `crowd.js` moved to a 25-frame pose layout with outfits and morph targets. `export-mumbai.mjs`, `prepare-residents.mjs` and `import_residents.py` still expect the old layout of ten pose batches, and the resident assets must be re-imported after they are updated. Until then, a clean checkout cannot rebuild `Content/MumbaiData`. An existing local cache still works.
>
> The exporter also expects the old waterfront, with Chowpatty, the Gateway and the Sea Link beside Fort and the Sea Link traffic in `bridge-traffic.ts`. The Three.js version has since moved them to their real positions. Export from commit `0beceb0` or earlier to get the old layout.

Use Node 22, Unreal 5.9, Visual Studio C++ Build Tools with a Windows SDK, and the .NET Framework 4.8 SDK. Set `UE_ROOT` to the UE_5.9 installation directory if the launcher has not registered it.

The launcher rebuilds a missing or older-format local map cache from the original JavaScript generators and public assets. After editing those sources, regenerate it from the repository root.

```powershell
npm.cmd ci
node unreal/Tools/export-mumbai.mjs
```

The exporter converts metres to Unreal centimetres, bakes per-instance tint and texture transforms, and samples the original city and waterfront collision functions on a 25 cm grid. It verifies that every arrival is reachable from Fort before replacing the cache. The generated file under `Content/MumbaiData` is ignored by Git and loaded at startup. Meshes are procedural components created at runtime. The city currently loads as a single scene.

The character assets and material graphs are included. To regenerate Kabir, run `node unreal/Tools/prepare-kabir.mjs`, then run the Unreal Python commandlet with `Tools/import_kabir.py`. For the residents, run `node unreal/Tools/prepare-residents.mjs`, then use the commandlet with `Tools/import_residents.py` and rebuild the map cache. The imported poses and their motion textures must come from the same crowd files. The runtime assigns the resident material to each group, so the importer may warn about unassigned materials.

To rebuild the street trees, run `node unreal/Tools/prepare-canopy.mjs` and then the Unreal Python commandlet with `Tools/import_canopy.py`. To rebuild the materials after editing the HLSL, run the following in PowerShell from the repository root with `UE_ROOT` set.

```powershell
& "$env:UE_ROOT\Engine\Binaries\Win64\UnrealEditor-Cmd.exe" (Resolve-Path unreal\Duniya.uproject) -unattended -nullrhi -run=pythonscript "-script=$(Resolve-Path unreal\Tools\mumbai_material.py)"
```

## Verification

Run `node --test unreal/Tools/vehicle-detail.test.mjs` to check the fitted parts against the vehicle dimensions, normals and packed finishes before baking.

After building, append `-game -RenderOffscreen -MumbaiCapture -unattended -nosound -NoScreenMessages` to the editor command with the project path. This visits the four locations, writes gameplay captures to `Saved/Screenshots/WindowsEditor`, and verifies a short walk at each arrival. A failed walk requests a nonzero exit status.

Use one of these switches in place of `-MumbaiCapture` for closer checks.

| Switch | Coverage |
| --- | --- |
| `-MumbaiVehicles` | Five views of the parked vehicles in Fort, with the HUD hidden |
| `-MumbaiDetail` | Close-ups of Kabir, his blink, outfit, the junction, market and footpath |
| `-MumbaiPoses` | Checks the ankle height difference on a 20 cm Fort curb within 3 cm and captures five phases of the greeting |
| `-MumbaiMotion` | Writes 375 frames to `Saved/Motion` at 30 Hz, covering walking, acceleration, two jumps, a turn and a wave |

Encode the motion check from the repository root with `ffmpeg -framerate 30 -i unreal/Saved/Motion/Kabir%04d.png -frames:v 375 -c:v libx264 -crf 15 -pix_fmt yuv420p unreal/Saved/MumbaiMotion.mp4`.

Retain [the source asset credits](../web/public/credits.txt) when distributing the game. The licensing notes in the [web game README](../web/README.md) also apply here.
