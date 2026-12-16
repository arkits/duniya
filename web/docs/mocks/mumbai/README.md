# Mumbai environment references

These eighteen supplied concept images guide the environments. Open **M** and select the pin in the first column to visit the corresponding scene. The original JPEGs stay in the documentation. The game builds the scenery from geometry, shared materials and a small [sign sheet](../../../public/place-boards.webp).

## Neighbourhoods

| Map pin      | Concept image                            | In the game                                                                                                                                                                                                                                              |
| ------------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Malabar Hill | [Estate road](malabar-hill.jpg)          | A banyan with hanging roots over the footpath, a clipped hedge and bougainvillea behind the railings, a tiled villa and a watchman at the gate.                                                                                                          |
| Worli        | [Worli Sea Face](worli-sea-face.jpg)     | A sloping stone promenade in low evening sun, with spray off the boulders, gulls and people at the seawall.                                                                                                                                              |
| Dharavi      | [Market alley](dharavi-alley.jpg)        | [In-game view](../../dharavi.jpg) of shoppers, steaming handcarts and kirana shelves beneath patched plaster, hanging laundry and canvas shades.                                                                                                         |
| Bandra       | [Carter Road](carter-road.jpg)           | A palm-lined promenade at golden hour, with friends along the seawall and gulls over the rocks. Across the road are a café, a juice counter and an old bungalow with tables outside. The separate Bandra Railway Station pin still leads to the station. |
| Juhu         | [Juhu Beach](juhu-beach.jpg)             | [In-game view](../../juhu.jpg) of families walking along the wet sand, seven parasol carts, toy stalls, gulls and tethered kites in the low sun.                                                                                                         |
| Powai Lake   | [Boathouse](powai-lake.jpg)              | A railed lakefront walk just after sunset, with lit lamps, benches and a crocodile warning either side of the pier. The domed Hiranandani towers stand across the water.                                                                                 |
| Trombay Hill | [Harbour overlook](trombay-hill.jpg)     | Look over a rubble wall in clear air to a working harbour: ships at the quay, gantry cranes, containers, a refinery with smoking stacks and the creek beyond.                                                                                            |
| Aarey Hills  | [Forest road](aarey-forest.jpg)          | Tall woods with bamboo, ferns, mist and sunbeams. Zebu cattle and egrets graze by the dairy shed and macaques sit on the crash barrier.                                                                                                                  |
| Borivali     | [Station approach](borivali-station.jpg) | A market of 14 stalls under blue tarpaulins, with sellers and customers, beside the covered footbridge. Autos wait in a rank and two buses stand in the yard. The stairways are closed.                                                                  |

## Landmarks

Use the details below to compare each arrival view with the supplied art. They describe the visual targets, including details still to build.

| Map pin                 | Concept image                             | What to look for in the reference                                                                                                          |
| ----------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Thane Creek Flamingos   | [Mangrove trail](thane-creek.jpg)         | Timber hides overlook muddy shallows. Pink waders dip their heads beside their reflections as a second flock flies low across the channel. |
| Nehru Planetarium       | [Entrance gardens](nehru-planetarium.jpg) | Sloping ribs frame dark window bands beneath the white dome. Visitors cross between globe lamps, iron gates and clipped hedges.            |
| Haji Ali Dargah         | [Causeway](haji-ali.jpg)                  | Two streams of pilgrims pass seated flower sellers. Waves break against dark rocks below low stone walls, with the minaret on the right.   |
| Mount Mary Basilica     | [Basilica approach](mount-mary.jpg)       | Pale tracery frames stained glass against dark masonry. Garlands and candle stalls flank the shaded road.                                  |
| Bandra Railway Station  | [Station forecourt](bandra-station.jpg)   | The clock rises above tiled gables. Commuters, fruit carts and waiting autos fill the space beneath the footbridge.                        |
| Mumbai Airport Tower    | [Airport at dusk](mumbai-airport.jpg)     | Red beacons outline two glazed control rooms. A warm scalloped terminal and lights reflected on wet asphalt stand out against a blue sky.  |
| Gilbert Hill            | [Temple steps](gilbert-hill.jpg)          | Broken basalt columns rise through patches of scrub above a stairway, a roadside shrine and tangled overhead wires.                        |
| Kanheri Caves           | [Cave 3](kanheri-caves.jpg)               | Carved figures flank a recessed horseshoe arch. Hikers and macaques cross the stone terraces between ferns and boulders.                   |
| Global Vipassana Pagoda | [Pagoda courtyard](vipassana-pagoda.jpg)  | Red and gold gateways frame a tiered golden bell. Visitors gather along rose-bordered paving between flower beds and benches.              |

## Scene construction

The scenes adapt the references to the compressed map. The buildings, bridge and boats are scenery. The mission prompts and interface in the images are concept art.

[Planting](../../../src/world/open/planting.ts) places the undergrowth, [fauna](../../../src/world/open/fauna.ts) the animals, [station layout](../../../src/world/open/station-layout.ts) the market yard and [district folk](../../../src/crowd/district-folk.ts) the people who stay in one place. Plants and animals move in their vertex shaders. [Moods](../../../src/world/open/moods.ts) sets the low sun, dusk at the lake, forest mist and clear hilltop air, [cafés](../../../src/world/open/cafes.ts) builds the Carter Road row, [docks](../../../src/world/open/docks.ts) builds the harbour, and [plumes](../../../src/world/open/plumes.ts) and [gulls](../../../src/world/open/gulls.ts) add smoke, steam, spray and birds.

[District layout](../../../src/world/open/district-layout.ts) defines viewpoints, clearings and collision footprints. [Walking routes](../../../src/world/open/walks.ts) use the existing street crowd. Run `node scripts/mumbai/place-boards.ts` from `web/` with Noto Sans Devanagari and DejaVu Sans installed to rebuild the bilingual signs.
