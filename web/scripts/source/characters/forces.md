# Duniya pursuit models

## Rebuild

From the repository root, with the workspace dependencies installed, use Python with NumPy and Pillow, DejaVu Sans Bold, Blender on PATH and the Playwright Chromium build.

```sh
python web/scripts/forces/people.py
node web/scripts/forces/rifles.mjs
node web/scripts/forces/vehicles.mjs
node web/scripts/forces/check.mjs /tmp/duniya-force-renders
```

The vehicle generator accepts `cid` or `army` to rebuild one file. The check accepts `people` or `vehicles` after its output directory. It loads the public GLBs in Three.js, compares every joint and inverse bind matrix with the commuter, runs the game's retargeter over Xbot idle, walk and run, and checks wheel centres. It saves front, side, rear and detail views with a sample two-hand pose using the game's arm rig. The pose is for visual inspection and runs independently of the chase logic.

## Art and sources

The [Army Day uniform report](https://indianexpress.com/article/explained/indian-army-new-uniform-7724923/) informed the digital olive and earth colours. The [Ministry of Defence release](https://www.pib.gov.in/Pressreleaseshare.aspx?PRID=1873430&lang=2&reg=48) records the 15 January 2022 introduction and NIFT collaboration. The artwork uses an original seeded pattern, a fictional A. Rane name tape and no unit crest. The CID markings, registrations and equipment are fictional. No reference photos are embedded.

The head, eyes, teeth, hands, trouser and shoe bases and full joint data come from Duniya's `commuter.glb`, adapted from the [Ready Player Me Three.js example](https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/readyplayer.me.glb) credited in `web/public/credits.txt`. The inspection script uses the project's [Xbot](https://github.com/mrdoob/three.js/blob/dev/examples/models/gltf/Xbot.glb) clips. The existing [police twill](police.md) provides the folds under the printed fabric. The rest of each 2048 × 2048 JPEG atlas is generated locally. Blender casts short rays in bind space to shade seams and equipment contacts into the vertex colours. No new third-party asset downloads are required.

The SUV reuses the project's parametric fleet Scorpio with new lights, finishes and plates. The armoured truck has its own body panels, roof hatch, split windscreen and rear fittings. Both use the fleet tyre geometry, and the truck uses the fleet cabin helper. The prop silhouettes are original meshes built with the same geometry helpers.

## Runtime details

Each character is a single skinned mesh and material. The identity Armature contains the commuter's 67 joints. The mesh is its scene sibling. Clone the whole scene with the game's figure helper. The helmet tops are 1.867 m above the soles. There are no animation tracks in these files.

Both prop roots use +Z forward and +Y up. Both contain nodes named `Support` and `Muzzle` in glTF. Three.js assigns unique scene names, so the second pair loads as `Support_1` and `Muzzle_1`. Match `child.userData.name` under each prop root to recover the original names.

Vehicles face −Z with the driver at +X. The tyre meshes `WheelFL`, `WheelFR`, `WheelRL` and `WheelRR` are direct children of the vehicle root, mirrored by their scale like those of the fleet. The root contains capsule dimensions, door centre and wheelbase in metres. Width excludes mirrors for collision. The SUV lamps are ordered red roof, red grille, blue roof, blue grille. The army lamp list is empty.

| Root or mesh        | Mesh names                                                    | Material names                            |
| ------------------- | ------------------------------------------------------------- | ----------------------------------------- |
| CIDCommando         | CIDCommando                                                   | CIDCommandoCloth                          |
| ArmySoldier         | ArmySoldier                                                   | ArmySoldierCloth                          |
| RifleCID, RifleArmy | RifleCID_trim, RifleArmy_trim                                 | Graphite                                  |
| CIDSUV              | CIDSUV_paint, CIDSUV_trim, CIDSUV_glass, CIDSUV_brake         | Obsidian, FleetTrim, Smoke, a71512        |
| CIDSUV lights       | Lightbar_trim, BeaconRed, BeaconBlue                          | FleetTrim, BeaconRed, BeaconBlue          |
| ArmyALSV            | ArmyALSV_paint, ArmyALSV_trim, ArmyALSV_glass, ArmyALSV_brake | FieldOlive, FleetTrim, FleetGlass, a71512 |
| Both vehicles       | Plates, WheelFL, WheelFR, WheelRL, WheelRR                    | Registration, FleetTrim                   |
