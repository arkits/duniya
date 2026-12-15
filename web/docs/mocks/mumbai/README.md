# Mumbai neighbourhood references

These nine supplied concept images guide the environments. Open **M** and select the pin in the first column to visit the corresponding scene. The original JPEGs stay in the documentation. The game builds the scenery from geometry, shared materials and a small [sign sheet](../../../public/place-boards.webp).

| Map pin      | Concept image                            | In the game                                                                                                           |
| ------------ | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Malabar Hill | [Estate road](malabar-hill.jpg)          | An iron gate between lantern posts, a hedge, palms and a tiled villa.                                                 |
| Worli        | [Worli Sea Face](worli-sea-face.jpg)     | A sloping stone promenade with a seawall, boulders, lanterns and benches.                                             |
| Dharavi      | [Market alley](dharavi-alley.jpg)        | Walk between handcarts, shutters and hanging snack packets under cables and washing lines.                            |
| Bandra       | [Carter Road](carter-road.jpg)           | A palm-lined promenade beside the shops. The separate Bandra Railway Station pin still leads to the station.          |
| Juhu         | [Juhu Beach](juhu-beach.jpg)             | A sandy strip with seven parasol carts, walkers and tethered kites.                                                   |
| Powai Lake   | [Boathouse](powai-lake.jpg)              | Take the pier to the pavilion. Look left for the timber boathouse and skiffs.                                         |
| Trombay Hill | [Harbour overlook](trombay-hill.jpg)     | Look over the parapet towards the storage tanks, striped stacks and cranes. A lattice mast stands behind the lookout. |
| Aarey Hills  | [Forest road](aarey-forest.jpg)          | A dairy collection shed, milk cans, chevrons, power lines and taller roadside trees.                                  |
| Borivali     | [Station approach](borivali-station.jpg) | A covered footbridge and direction boards span the road. The stairways are closed.                                    |

The scenes adapt the references to the compressed map. The buildings, bridge and boats are scenery. The mission prompts and interface in the images are concept art.

[District layout](../../../src/world/open/district-layout.ts) defines viewpoints, clearings and collision footprints. [Walking routes](../../../src/world/open/walks.ts) use the existing street crowd. Run `node scripts/mumbai/place-boards.ts` from `web/` with Noto Sans Devanagari and DejaVu Sans installed to rebuild the bilingual signs.
