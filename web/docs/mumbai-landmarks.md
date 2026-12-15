# Mumbai landmarks

Press **M** and select a pin. The seven sites have proportions adapted to the compressed city. Buildings are exterior models. The paths, planting and viewpoints are original arrangements for the game. The lookout sits on a tidal inlet near Bhandup. The flock stays there throughout the game.

| Area      | What to look for                                                                                                                                          | Reference                                                                                                                                        |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Worli     | The cratered dome of Nehru Planetarium above a perforated screen. The circular inlays on the walk echo the dome.                                          | [The Indian Express on the lunar mural](https://indianexpress.com/article/cities/mumbai/nehru-planetarium-unveils-moon-like-dome-6131137/)       |
| Mahalaxmi | Follow the raised causeway to Haji Ali Dargah. Walk around the white dome and minaret or look back across the bay.                                        | [Haji Ali Dargah Trust on the approach and complex](https://hajialidargah.in/hajiali_complex3.html)                                              |
| Bandra    | Mount Mary Basilica's twin spires, pointed arches and rose window at the top of the hill.                                                                 | [Basilica architecture guide](https://www.mountmarybasilicabandra.in/Architecture.html)                                                          |
| Airport   | A twisting shaft with a dark glazed control room. The broad apron keeps the tower visible from its base.                                                  | [HOK's tower design](https://www.hok.com/projects/view/chhatrapati-shivaji-international-airport-air-traffic-control-tower/)                     |
| Andheri   | At Gilbert Hill, follow the stairs around the basalt columns to two temples and a lookout. The stair begins on the left as you approach from the map pin. | [Basalt columns](https://www.atlasobscura.com/places/gilbert-hill) and [summit temples](https://en.wikipedia.org/wiki/Gilbert_Hill)              |
| Gorai     | The gold tiers of the Global Vipassana Pagoda rise between two smaller pagodas.                                                                           | [Construction history](https://www.globalpagoda.org/construction-and-development)                                                                |
| Bhandup   | Feeding and upright flamingos on Thane Creek, seen from the mangrove bank.                                                                                | [Sanctuary management plan, birdwatching sites](https://rsis.ramsar.org/RISapp/files/4831683/documents/IN2490_mgt220404__TCFS_MPlan.pdf#page=82) |

## Another site worth building

- **[Kanheri Caves](https://www.incredibleindia.gov.in/en/maharashtra/mumbai/kanheri-caves)** would give the Sanjay Gandhi National Park hills a walking destination. Start with a trail and a basalt rock face with recessed entrances. The terrain mesh needs an opening wherever a cave extends into the hillside.

## Placement

[landmarks.js](../src/world/open/landmarks.js) projects coordinates and reserves each approach across tile boundaries. The pin marks the arrival point, which can be in a different tile from the building. This also allows travel to Gorai without snapping to a distant road. [monuments.js](../src/world/open/monuments.js) merges each exterior into one mesh per detail level. [flamingos.js](../src/world/open/flamingos.js) instances the two poses over submerged terrain and animates the necks with the shared wind clock.
