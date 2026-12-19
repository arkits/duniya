# Duniya (web)

Duniya is a Three.js game for desktop and phones, set in a fictional Mumbai. Explore the eight hand-built blocks of Fort, take taxi and auto-rickshaw fares across the city, walk along Marine Drive to Chowpatty, visit the Gateway of India or ride the Sea Link. All eleven streets of Fort run on into a [simplified map of the real city](#the-mumbai-map), from Colaba to the hills of Sanjay Gandhi National Park, which streams in as you drive. The streets, waterfront and bridge connect in the same scene. Building interiors are decorative.

## Run locally

From the repository root, run `npm ci` with a recent version of Node.js, then `npm run dev`. The root scripts forward to this `web` workspace, and every command below also works from inside `web/`. Open the URL printed by Vite in a WebGL 2 browser. The HDR pipeline uses floating-point render targets. A desktop GPU is recommended. Run `npm run build` to produce the static site in `web/dist`. No API token or Blender installation is needed to play.

| Input                      | Action                                                                                                                                                        |
| -------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1                          | [Fort District](docs/fort-street.jpg) with a taxi in reach                                                                                                    |
| 2                          | [Girgaum Chowpatty](docs/chowpatty.jpg) at dusk                                                                                                               |
| 3                          | [Bandra–Worli Sea Link](docs/sea-link.jpg) on a motorcycle                                                                                                    |
| 4                          | [Gateway of India](docs/gateway.jpg) at Apollo Bunder                                                                                                         |
| 5                          | Boss arena: flooded temple, Asuri Taraka                                                                                                                      |
| 6                          | Boss arena: Marine Drive in a monsoon storm, Asura Vritra                                                                                                     |
| 7                          | Boss arena: derelict textile mill, Asura Mahishasura                                                                                                          |
| J / click, O or Q          | Attack, and dodge or evade, inside a boss arena                                                                                                               |
| C                          | Switch between Kabir and [Mira](docs/mira.jpg) while standing or walking                                                                                      |
| WASD                       | Walk relative to the camera, or accelerate, reverse and steer                                                                                                 |
| Shift                      | Sprint                                                                                                                                                        |
| Mouse drag                 | Orbit the camera                                                                                                                                              |
| V                          | Cycle chase, driver’s seat and hood views in cars, vans and trucks. Toggle first and third person elsewhere outside arenas                                    |
| Tab / Q / H                | Hold Tab to select a weapon, press Q to cycle, or press H to holster                                                                                          |
| Right mouse                | Block with fists or the kukri, or aim with a firearm                                                                                                          |
| Left click or J            | Punch, swing the kukri, fire the Tara pistol once, or hold for automatic fire with the Vaayu SMG                                                              |
| R with a firearm           | Reload the equipped firearm                                                                                                                                   |
| Left / right arrows        | Orbit horizontally on foot                                                                                                                                    |
| Mouse wheel                | Zoom on foot or in first person                                                                                                                               |
| G                          | Wave while standing still and unarmed outside an arena                                                                                                        |
| E                          | Enter the closest parked car, truck or auto, ride a bicycle, motorcycle or scooter, steal a slow or stationary vehicle from traffic or the police, or get out |
| F                          | Kick while unarmed or holding the kukri, or request or cancel a fare in a taxi or auto-rickshaw, or switch the siren of a police vehicle                      |
| H while driving            | Sound the horn, or a bicycle's bell. The bullock cart has none                                                                                                |
| Space                      | Jump on foot, vault a low wall, bench or crate while running at it, or pull the handbrake while driving                                                       |
| X and Space in the water   | Dive and come back up. WASD and Shift swim, and under water you go where you look                                                                             |
| Arrow keys                 | Drive and steer while in a vehicle                                                                                                                            |
| P                          | Take a [photo](#photos)                                                                                                                                       |
| N                          | Turn the sound off or on, in the game or the pause menu. The choice is kept for next time                                                                     |
| R while unarmed or driving | Return to the starting point, reset the first taxi and repair drivable vehicles                                                                               |

### Phones and tablets

Touch devices get on-screen controls and play in landscape. Play makes the page full screen where the browser allows it. On an iPhone only the installed game is full screen, and the start screen says how to install it. Drag on the left side of the screen to move or steer, and push the stick all the way to sprint. Drag anywhere else to look around. The buttons change with what you are doing. Tap the minimap to open the city map, which also lists the boss arenas. Held upright, the game pauses and asks you to turn the phone. The controls are in `src/gameplay/touch.ts`.

iOS closes a page that uses too much memory, so phones and tablets default to low detail and shrink loaded textures to 512 pixels (`src/render/texture-budget.ts`). High detail chosen in the settings menu keeps the small textures. Add `?quality=high` to turn both off.

The counter beside your earnings displays rendered frames per second. It samples half a second of real time and starts over when you return to the tab.

Select the kukri at the bottom of the weapon wheel. Chain three presses for a sweep, return swing and overhead finish. A pause resets the combo.

Each firearm keeps its own ammo count when you switch. Shots travel in an arc and stop on impact. Hitting a vehicle or pedestrian raises your wanted level. Entering a vehicle or travelling holsters the weapon. All three models share a [generated texture atlas](docs/arcade-finishes.md).

### Photos

Press P, or tap Photo on a phone, to keep the current picture without the HUD. Photos in the pause menu shows every picture you have taken, where you can save, copy, share or delete it. Each one also records the position, heading, vehicle, graphics settings, frame rate and GPU. Copy details puts those on the clipboard for a bug report.

Photos are full-resolution JPEGs in this browser's storage (`src/gameplay/photos.ts`). They are never uploaded, and clearing the site's data deletes them.

### Install and play offline

The production build is a web app you can install from the browser's menu (Add to Home Screen on iOS). It opens full screen in landscape where the system allows it.

A service worker (`build/sw.js`) keeps the game's code and every model, texture and map tile you have used, so the game starts without a connection. Places you have not visited still need one. Nothing downloads the other files ahead of time, because `public/` is over 80 MB. A new release replaces only the files that changed, and the old worker stays until every tab of the game is closed. `npm run dev` has no service worker, so test it with `npm run build` and `npm run preview`.

## Riding and collisions

Press E to enter the starting taxi in Fort. Press V for the [driver’s seat](docs/taxi-cabin.jpg), again for the hood and once more to return to chase view. Drag to look around the cabin. The [Swift](docs/swift-cabin.jpg), [Punjab truck](docs/punjab-cabin.jpg) and other cars, vans and trucks use the same controls. Each model has its own seating position, steering wheel and dashboard. The mirrors share a live rear camera. Cargo vehicles have a rear monitor, and taxis display the current fare.

From the starting point in Fort, turn around and follow the taxi-side kerb to the motorcycle and auto-rickshaw. The prompt identifies the nearest vehicle. Both characters can ride motorcycles and [scooters](docs/riding-scooter.jpg). Scooters turn more tightly and have a lower top speed than motorcycles. Look for [bicycles](docs/bicycle.jpg) and scooters parked along the kerb by the shops. On a bicycle, hold W to pedal, release it to coast and use Space to brake. Only taxis and autos can take fares.

Every vehicle drives its own way. The Swift has the most grip and the sharpest nose, the Esteem is the fastest once wound up, and the Ambassador wallows and slides. The Nano and the auto-rickshaw turn tightest, and the auto lifts its inside wheel when hurried. The Thar swings its tail, the Scorpio waits for its turbo, and a loaded Punjab has to be steered one corner ahead. Holding W through a bend eases the power off by itself at the limit of grip, and braking into it tightens the line. For the tightest turns, hold Space while steering: the tail swings round, and W pulls the vehicle out of the slide. The numbers are in `src/vehicles/handling.ts`.

Fort and the Sea Link also carry the [Hindustan Ambassador](docs/ambassador.jpg), Maruti 800, Mahindra Bolero and [six cars with modelled interiors](docs/indian-cars.jpg). From the starting taxi, head straight past the first junction for the yellow Tata Nano, blue Maruti Wagon R and silver Esteem on the left. The red Swift faces the Esteem. In the other direction, look for the white Scorpio and the red two-door Thar. To find the [Punjab Roadways truck](docs/punjab-truck.jpg) from the starting taxi, turn around and follow the opposite kerb past the cream saloon to the next crossing. The [Konkan Express lorry](docs/konkan-truck.jpg) parks on Mill Road. Both have a wider turning circle and a higher chase camera than the cars.

Continue past the Esteem and cross the next junction to find the [white Maruti Omni, red tractor and bullock cart](docs/working-vehicles.jpg) parked in that order on the left. Press **E** to get in and **V** for the driver's view. The three-row Omni also appears in traffic. The tractor and the pair of bullocks have their own steering and speed limits.

On the opposite kerb, look for the [Avenger-style cruiser, Maharashtra 108 ambulance and civilian Premier Padmini](docs/cruiser-ambulance-padmini.jpg). The cruiser has forward footrests and a speedometer that turns with the bars. In the ambulance, look behind the front seats to see the stretcher bay through the partition. The blue lights flash while driving. The civilian Padmini has chrome bumpers, pleated vinyl benches and a body-coloured dashboard. It comes in turquoise, navy and cream. The black-and-yellow taxi remains available for fares.

Hard collisions dent panels and display a damage percentage below the speedometer. Damage stays with the vehicle when you get out. It reduces acceleration and top speed, but you can still reverse and drive away. Press R to repair the fleet.

Street furniture breaks when you hit it hard enough. Lamp posts, traffic signals and signs topple over. Fruit carts, kiosks, bus shelters, benches, crates and bins fly apart, and bullets wear down the lighter ones. What a thing weighs and how well it is fixed comes out of your speed: a bin barely slows a taxi, while a lamp post needs about 13 km/h to fell and takes that much off you. Hits that fall short leave it weaker. Cars can climb the kerbs to get at all this, in the Fort as well.

Everything for sale on a stall can be shot off it, across the city: coconuts, oranges, books, clay pots, newspapers, fish, vada pav. Things fall, roll and land on the counter or the road, whatever was stacked on them comes down too, and glass shatters. When the stall breaks, the rest of its goods go flying.

Trees and palms snap off above a stump and come down to the side you hit them on. A small street tree goes over at about 15 km/h, a 9 m one needs about 35. Whatever falls goes on breaking things: a lamp post flattens the stall it lands on, trunks knock people over, and pieces that land hard come apart further. Gas cylinders beside the stalls go up when they are shot, caught in a blast or rammed at speed. A hard crash into a building knocks brick and plaster out of the wall, and explosions leave soot on the road. Shop fronts break as what they are: shutters buckle and drop slats, tower glass stars and falls out, and an open shop's counter caves in and throws its stock onto the pavement: fruit at the fruit mart, books at the book depot, medicine boxes at the chemist. Each shop has less to lose with every blow. The buildings themselves, cable poles and the Fort's decorative bikes stay put.

Broken things stand again once you are far away, or when you press R.

A bent wheel that keeps being hit comes off. An engine that keeps being hit after it has failed catches fire, and the tank goes up 10 to 17 seconds after that failure. Get out when the warning shows. The blast throws cars, people and furniture, and it can set the next car alight.

Pedestrians take short steps around an approaching runner. Fast vehicles trigger evasive movement. A hard enough shove knocks people over the way they were pushed: they topple over their own feet, slide until the road or a wall stops them, lie there for a moment, then push themselves up on their hands and stand. The crowd uses temporary meshes for falls while individual Fort commuters use their existing skeletons.

Everyone has a temper. Hit somebody and they turn angry: they chase you and throw punches, which you can block with the right mouse button. Usually it stays between the two of you. Now and then a loyal friend or a hot-headed onlooker joins in, but only a couple swing at a time. Children and timid people run away, as does anyone who has taken enough of a beating. No two people fight alike: a hothead chases faster, punches more often, takes more hits and holds the grudge longer, while a half-hearted one trudges after you and soon gives up. How hard each person hits varies too, from about 5 to 10% of your health a punch. Get about 20 m away, or into a vehicle, and they soon give up and go back to what they were doing. The rules are in `src/crowd/mood.ts`, and `src/crowd/fist-fight.ts` builds the fighting poses.

People notice being stared at. Stand still within about 4.5 m of somebody on foot, keep them in the middle of the view for a second or so, and they turn round and look back. Whoever they are with catches on one by one, and a chat falls silent. Each cluster reacts in its own way: some square up and hold your eye for as long as you stare, some only peek and look away, and some hardly care. Vendors and people sitting down turn only their head and shoulders. The tempers are listed in `src/crowd/stare.ts`.

Blows also wear down a person's health, and somebody with none left dies and stays down, constables included. It takes about seven punches, four or five kicks or three swings of the kukri. Fists only reach people on their feet: kick somebody on the ground (F) or use the kukri to finish them off. Survivors heal within a minute of calming down. A killing adds a wanted star whether or not the police saw it, and scares off anyone nearby who was fighting you. Children can't be killed this way: they run. The harm each blow does is in `src/gameplay/melee.ts`.

## Health

The ring around the minimap is your health. Punches, cars, explosions, hard crashes, coming off a motorcycle and falls of more than 3 m take some of it, and the edges of the screen flash red. A guard stops a punch completely until it breaks. Six seconds after the last injury it starts to fill again. The ring turns red and pulses below 30%. When it is empty you are wasted: you wake up at the first taxi with full health and a hospital bill of up to ₹300 from your earnings. The city starts afresh too (`resetWorld` in `src/main.ts`): the dead are back on their feet, cars are mended and parked where they were, stolen ones are gone, and whatever broke is whole again. The arenas keep their own score, so the ring is hidden there. The rules are in `src/gameplay/health.ts`.

## Parkour

Run at a low obstacle and press Space to vault it instead of jumping into it. This works on the seawall along Marine Drive, the promenade benches and the shop crates. The take-off, a ballistic arc and the landing are planned before you leave the ground, and the vault is refused if anything is in the way or there is nowhere safe to land. For waist-high obstacles, the body rolls down onto one planted hand while both knees tuck over the other side. Lower ones are hurdled without a hand. Inverse kinematics keep the hand on the top and the feet above it. You land running at the speed you carried. The planner is in `src/player/vault.ts` and the pose is in `src/player/jump.ts`.

## Stealing a vehicle

Walk up to a car, van, truck, tempo, auto-rickshaw or motorcycle that is stopped or crawling in traffic, on the Fort grid, the Sea Link or any other street, and press E. You pull the driver out, they stumble away from the door and run off, and the vehicle is yours. A stolen taxi or auto can still take fares; other stolen vehicles cannot. Abandoned stolen vehicles stay where you leave them. The oldest are cleared out of sight once there are more than six. Traffic replaces each stolen vehicle out of view. The logic is in `src/gameplay/carjack.ts`.

Police vehicles can be taken the same way: a patrol jeep in the traffic, or anything sent after you, the CID's cars and the army's trucks included, as long as it is stopped or crawling. Its crew ends up in the road and comes after you on foot, so drive off at once. Taking one adds two to your crimes rather than one, which is two stars on a clean record. F switches the lights and siren of a police jeep or CID car on and off, and traffic outside Fort pulls over for it. Get out and the siren stops, but the lights keep flashing.

Every theft adds a wanted star, up to three, and each star puts one patrol SUV on your tail. They follow the streets in Fort and across the Mumbai map, and back out of jams. If a van pulls up beside you while you are stopped or on foot, you are busted. You lose ₹500 of your earnings and start again at the first taxi, in a city reset the same way. Each SUV carries one patient constable and one hard one. The hard one runs faster, goes for the cuffs sooner, fights longer once hit and swings more often; about half of the hard ones throw a few punches before anyone mentions handcuffs, while their partner waits. To escape, stay out of their sight, about 85 m, for 9 to 17 seconds depending on the stars. Fast travel or R also clears the chase. The rules are in `src/gameplay/police.ts`.

## Taking a fare

Press E at the start, then F. Follow the orange [pickup route](docs/fort-taxi.jpg) and stop in the marker until the passenger boards. Follow the teal route to the destination and stop again to collect the fare. Smooth driving helps preserve your tip. Getting out, fast travel or resetting cancels an unfinished ride. Earnings last for the session.

Passengers in Fort go to another Fort stop about half the time and out into the city otherwise. On the Mumbai map they wait along the streets near you, and the marker names the street and neighbourhood. Trips run from 300 m to about 6 km by road and can cross back into Fort. Autos get the shorter ones. The pickup is usually within 230 m, but can be up to 900 m away where streets are sparse. Nobody waits on the expressways or flyovers.

## Code layout

The game code lives in `src/`, grouped by area. The tests in `tests/` follow the same folders.

| Folder            | Contents                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------- |
| `src/start.ts`    | Entry point: the start screen, which loads the game when Play is pressed                 |
| `src/main.ts`     | Input, game loop and loading                                                             |
| `src/world/`      | Fort blocks, buildings, shops, street dressing, coast openings and walkable ground       |
| `src/world/open/` | The streamed map of Mumbai                                                               |
| `src/districts/`  | Chowpatty, Gateway of India and the Sea Link                                             |
| `src/physics/`    | Rapier rigid bodies for crashes and debris, ragdolls, pedestrian impacts and recovery    |
| `src/vehicles/`   | Driving, road clearance, city traffic, coachwork and vehicle visuals                     |
| `src/player/`     | Camera, jump, motorcycle rider, clothing and animation retargeting                       |
| `src/crowd/`      | Pedestrian decisions, group activities, commuter routes, instancing and outfits          |
| `src/render/`     | Atmosphere, monsoon reflections, the frame pipeline and the post stack in `render/post/` |
| `src/gameplay/`   | Taxi and auto-rickshaw fares                                                             |
| `src/arenas/`     | Self-contained boss arenas                                                               |
| `labs/`           | Character lab pages                                                                      |
| `scripts/`        | Blender and Node asset builds, previews and screenshot capture                           |
| `public/`         | Shipped models, textures and credits                                                     |
| `docs/`           | Gameplay screenshots and reference art                                                   |

## GPS

Open the city map with M and click any point or pin. The route by road appears on the map with its length and the time it takes, and Enter starts it. T travels there at once instead, and X or a click on the violet pin clears it. In the game the route shows on the minimap and as a violet trail on the road ahead, and a card at the top of the screen calls out each turn. A wrong turn plans a new route. Off the road, the card points to where the route runs. The trip ends at the beam of light.

The route comes from `src/gameplay/fare-map.ts`, as for taxi fares. `gps-course.ts` finds the turns and follows the player along it, `gps-trail.ts` draws the trail, and `gps.ts` draws the card and the line on both maps.

## The Mumbai map

The map covers 7.7 by 15.4 km of game world at a third of the real distances and half the real heights. It has 282 km of streets, another 20 km of flyovers above them, 10 lakes and about 69,000 generated buildings. Open the [city map](docs/mumbai-map.jpg) with M, click anywhere and press T to travel there. You arrive on foot, or swimming if you pick water, and picking a building puts you beside it. The pins take you to Malabar Hill, Worli, Dharavi, Bandra, Juhu, Powai Lake, Trombay Hill, the Aarey hills, Borivali or Ghodbunder.

Nine [landmark pins](docs/mumbai-landmarks.md) take you to Nehru Planetarium, Haji Ali Dargah, Mount Mary Basilica, Bandra Railway Station, the airport control tower, Gilbert Hill, Kanheri Caves, Global Vipassana Pagoda and a flamingo lookout on Thane Creek. Zoom in to separate nearby pins. Each arrival faces the site, and a road leads to every pin.

- `src/world/open/geo.ts` holds the projection, the scale and the tile grid. The Fort seawall stands on the real Marine Drive. `src/world/sites.ts` places Chowpatty, the Gateway of India and the Sea Link at their real positions and turns them to face the right water. Each is still modelled on its own axes.
- `src/world/fort-plan.ts` is the street plan of Fort: three avenues, five cross streets and where each one leaves. The bake clears the real streets underneath and carries every Fort street on to the nearest real one, at the same width. `src/world/open/inks.ts` holds the map colours and street widths that Fort and the rest of the city share.
- `scripts/mumbai/side-streets.mjs` picks the smaller streets that fill in between the main roads, leaving out any that would crowd one already there.
- The 46 [flyovers](docs/flyover.jpg) follow real ones, such as the Eastern Freeway, the J. J. Flyover and those along both Express Highways. `scripts/mumbai/flyovers.mjs` lists where each comes down, `overpass.mjs` lays it over its street with ramps of about 7%, `src/world/open/decks.ts` holds their measures and what of them is solid, and `deck-mesh.ts` draws the crash barriers, panelled ramp walls, box girders and piers. Traffic picks its exit early, pulls over to the ramp or past it before the walls begin, and keeps that lane until it is clear on the far side. Traffic, police and anyone on foot can use both levels. In code, `surfaceAt(x, z)` is the street on the ground. Pass the height of the feet as well to get the flyover for someone who is up on it.
- `scripts/mumbai/access-roads.mjs` lists the smaller roads the bake adds so that every pin can be driven to: up Trombay Hill, through the national park to Kanheri Caves, over a bridge to Gorai, and short ones elsewhere.
- `scripts/mumbai/bake.mjs` lines both sides of the roads with buildings, fits smaller shops into gaps on bends, then fills the blocks behind them with rows facing each other across lanes. Districts set the mix of building styles and heights. The heritage shop rows extend 110 m beyond Fort.
- `streamer.ts` picks the tiles to load. Each one is 512 m square and averages 16 KB. Within 230 m a tile has full detail, out to 1.8 km it has coarser ground and trees, and past that one low-detail mesh covers the whole city. `?quality=low` shortens both distances. A tile is built in steps (`steps.ts`) of about 3 ms a frame, and the old mesh stays until the new one can be drawn. Keep the steps short: a landmark hands its heavy parts to `later()`, and each gets a step of its own.
- `tile.ts` is the file format, `streets.ts` answers which road is under a point, `scatter.ts` places trees, lamps and street furniture, `wires.ts` puts electricity poles along one kerb of every street and hangs wires between them, across the road and into the buildings, and `mesh.ts` builds the geometry. `road-mesh.ts` lays the streets and cuts each one off where another is nearer, so kerbs, markings and gutters stop at the mouth of a junction. `signals.ts` puts traffic lights at about 200 junctions and times them. `index.ts` joins them and handles collisions.
- `plans.ts` draws the buildings on the minimap and the city map from the same tiles. The city map fetches the ones you have not been near as you pan over them.
- `details.ts` adds kiosks, bus shelters, benches, bins, utility cabinets, balconies, awnings and rooftop fittings in 128 m blocks near the player. The bilingual shopfronts, shutters, bus stop board and apartment windows share `public/shops/frontages.webp`. To rebuild the atlas, run `node scripts/mumbai/frontages.mjs` from `web/` with Noto Sans Devanagari and DejaVu Sans installed.
- Coconut, flower and nimbu soda carts share the Fort parasol and its wind animation. `groundcover.ts` places grass and wildflowers in the hills, vines on the upper beach, and reeds along water edges. The nearby plants and stones use the same 128 m blocks as street props. Run `node scripts/mumbai/groundcover.mjs` from `web/` to regenerate the plant atlas and forest floor.
- The Powai Lake pin faces a walkable pier and shaded pavilion designed for the game. `waterlife.ts` places lily beds and duck families around the ten lakes and painted skiffs and fishing launches off the coast. The boats are scenery.
- `market.ts` adds painted clay pots, second-hand books and fish counters with hanging scales. Fish stalls are more common near beaches, seawater and mangroves. Along local streets, groups of stalls alternate with shade trees and benches. Vendors and customers come from the nearby crowd.
- Newspaper kiosks, sugarcane juice stands and postboxes share a print atlas. Run `node scripts/mumbai/street-print.mjs` from `web/` to regenerate it.
- The blue plates on lampposts and red bus shelter signs use the nearest neighbourhood name in Marathi and English. Rebuild the lettering and four illustrated shelter posters with `node scripts/mumbai/districts.mjs` from `web/` after changing the place list. Crossing stripes, stop lines, raised-dot paving and inspection covers are painted by the street material. Crossings leave both kerbs free of parking, taxi stops and street furniture. Walkers still follow the pavement.
- `src/vehicles/street-traffic.ts` keeps 26 vehicles on the streets around the player, and is already doing so while the player is still in Fort. They stop at red lights and queue behind one another. `street-parking.ts` adds up to 24 drivable vehicles at nearby kerbs (12 on low quality), leaving junctions and taxi stops clear.
- `src/world/open/footpaths.ts` gives walkers routes that follow the kerb round each corner, so they never cross traffic. `src/world/fort-walks.ts` does the same round the blocks of Fort. `src/crowd/street-crowd.ts` places up to 104 residents on the footpaths within about 100 m of the player, or 48 at low quality.
- `src/gameplay/pursuit-route.ts` plans the shortest way along the streets for police SUVs, with a speed for each bend, and takes them through the gaps between Fort and the map. Other traffic pulls over for them.

Taxi and auto fares work here too. `src/gameplay/fare-map.ts` places the stops and finds the routes, and joins them to the Fort grid through its eleven exits.

Run `node scripts/mumbai/fetch.mjs` from `web/` to download the source data, then `node scripts/mumbai/bake.mjs` to rebuild `public/mumbai`. The bake takes about 13 seconds. It plants buildings at random, so any change moves them all. After a full bake, run `node scripts/mumbai/rail-line.mjs` to fit the railway to the streets again. To rework one area and keep the rest, name its corners with `--only=x0,z0,x1,z1`, which can be repeated. Streets, coast, water, parks and names come from [OpenStreetMap](https://www.openstreetmap.org/copyright), and elevation from [Terrain Tiles on AWS](https://registry.opendata.aws/terrain-tiles). Keep both credits with the game.

## World and rendering

The large JPEG textures in `public/` are compressed copies. Edit the originals in `scripts/source/textures`, then run `node scripts/compress-jpegs.mjs` from `web/`. `scripts/source/models` keeps the downloaded models as they were before `webp-textures.mjs` converted their textures.

Effects that edit three's built-in shaders do it through `patchShader` in `src/render/patch-shader.ts`. It throws if the text to replace is gone, for example after a three.js update. In the published game it logs an error instead.

- `world.ts`, `architecture.ts`, `fort-detail.ts` and `market.ts` place the buildings, stone arcades, shop interiors, bilingual signs, carts, trees, overhead wires and street furniture. The signs and the shop photos use separate UVs. The web game and Unreal exporter share the facade details in `fort-frontages.ts` and the kerbs, street plates and stop lines in `fort-junctions.ts`. `signal-post.ts` draws the traffic lights of both the Fort and the streamed map, and `signal-cycle.ts` is the 32-second cycle that the lights and the traffic share.
- `gateway.ts`, `chowpatty.ts`, `sealink.ts` and `seawall.ts` build the waterfront, its walkable surfaces and the elevated highway, and `coast.ts` decides which of them a point belongs to. At the Gateway, `pigeons.ts` tracks individual birds. Walk toward a flock, sprint past it or wait nearby to see different takeoff distances and landing sites. Lighting changes with location. The beach uses a dusk sky, while the bridge and city streets use afternoon light.
- `trees.ts` grows rain trees, desi badam, gulmohar and copperpod at [Apollo Bunder](docs/gateway-trees.jpg) and in Fort. All four grow on [Mumbai’s Lok Bhavan grounds](https://lokbhavan.maharashtra.gov.in/en/flora-and-fauna/). Run `node scripts/tree-texture.mjs` from `web/` to rebuild the leaf and flower atlas.
- `atmosphere.ts`, `monsoon.ts` and `film.ts` handle coastal haze, animated water, reflected puddles, HDR rendering, contact shading and glare. Vehicle paint and glass use a shared street reflection probe.
- `gameplay/water.ts` runs the sea and the lakes around the player. `physics/waves.ts` solves the wave equation on a square of water that follows you, so shots, falling debris, blasts and swimmers send out rings that bounce off quays. `physics/buoyancy.ts` floats wood and fruit and sinks metal, `render/splash.ts` sizes each splash by the energy of what fell in, and `player/swim.ts` moves and poses the swimmer. Cars can drive off a beach, a bank or the Gateway's steps: `vehicles/wading.ts` slows one in the shallows, and `physics/flotation.ts` floats it, fills it and sinks it engine first. Bikes throw their rider, and traffic, police and bullock carts stay on land.
- `crowd.ts` animates groups of pedestrians using instanced geometry and baked poses. `pose-blend.ts` draws whoever changes pose nearby on their own for a moment, so that nobody snaps from one batch to the next. `crowd-ai.ts` coordinates walkers, conversations, photo groups, avoidance and recovery. `commuters.ts` steers the separately skinned shoppers and walkers in Fort. `retarget.ts`, `wardrobe.ts` and `rider.ts` handle the two playable rigs, clothing materials and motorcycle poses. `mounting.ts` gets the player on and off two-wheelers. `jump.ts`, `grounding.ts` and `camera.ts` handle jumps, individual boot placement and camera clearance. Lamp posts, traffic lights, trunks and parasols that would still come between the camera and the player are cut away by `render/see-through.ts`. `locomotion.ts` uses the Unreal pawn’s acceleration, braking and air control with the web game’s walking and running speeds.
- `film.ts` combines ambient occlusion, bloom, height haze, sun shafts, district colour grades and a final lens pass. High quality uses two sun shadow maps, extra contact shading near the camera and temporal anti-aliasing. Merged meshes cast most of the shadows: `render/static-casters.ts` bakes the Fort's scenery into one per block, `vehicles/shadow-proxy.ts` gives each vehicle one, and `crowd/figure-shadow.ts` gives each commuter one. The temporal pass reduces history blending when a moving object changes colour without changing depth. Use `?debug=ao` to inspect ambient occlusion. Resolution, anti-aliasing, shadows, puddle reflections, ambient occlusion, bloom and world detail can all be changed under Settings in the pause menu. `graphics.ts` stores them, and the URL switches below overrule them for one visit. For slower GPUs, `?quality=low` uses FXAA and one shadow map. `adaptive-resolution.ts` aims for a steady 60 FPS. It draws the world at down to 0.7 of the resolution to get there, or less if it would otherwise fall below 45 FPS, and the lens pass scales it up. It sharpens again once there is time to spare, and the next visit starts where the last one ended up. The HUD always stays sharp. Use `?scale=1` to turn this off, for example when measuring, or `?scale=0.7` to fix another share. Compare AA modes with `?aa=taa`, `?aa=fxaa` or `?aa=off`. Use `?off=cascade` to isolate the cost of distant shadows. `occlusion.ts` skips whatever stands wholly behind a building; `?off=occlusion` turns that off.
- Nothing new is drawn straight away, because its first draw would stall a frame for 20 ms or more while the shader links and the textures go to the GPU. `render/warm-up.ts` does that ahead of time: everything at once behind the loading screen, then a little per frame. Ask `render.admit(...)` every frame and keep new things hidden until it returns true. Things that stand in only a few corners of the map, such as gulls or the Aarey cattle, hand the loading screen a sample (`world/open/samples.ts`), so their shaders are ready long before anyone gets there.
- The model in each kerbside bay is fixed (`vehicles/street-parking.ts`). The nearest 24 bays hold real cars. The rest, out to 420 m, are drawn as one batch per model from the same simplified mesh, so a real car can take over without being noticed. Both fade in over the last 60 m of that. Traffic appears beyond it, outside the view or behind a building.
- `vehicles/gearbox.ts` picks the gear from the speed. The engine pauses for each change up, and the driving HUD and the engine sound follow the same gears. The scooter shows drive and the bicycle shows speed only.
- Speed is felt through the camera as well: the lens widens while the boom shortens, the body squats, dives and leans on its springs, and the lens pass streaks the edges of the frame. The streaks are the Speed blur setting in the pause menu. Both they and the camera shake stay off under reduced motion. Sliding tyres smoke, and `render/skid-marks.ts` draws the rubber they leave.
- `src/arenas/registry.ts` defines the contract for self-contained set pieces. Each arena in `src/arenas/<key>/` brings its own ground, lighting, HUD and fight rules. The rules are plain functions with no three.js import, so they can be tested and ported to another engine.
- `vehicles/physics.ts` and `vehicles/collisions.ts` handle grip, steering, braking and road clearance, with the figures for each vehicle in `vehicles/handling.ts`. `physics/solver.ts` runs crashes through one [Rapier](https://rapier.rs) world, where struck cars slide, climb kerbs, roll over and hit each other, torn-off bumpers and spilled fruit. Driving itself stays with `vehicles/physics.ts`. `physics/terrain.ts` builds the ground and walls around a crash from the same queries that steer cars and people. `physics/breakables.ts` takes broken street furniture out of its shared instanced batches and turns the same instances into rigid bodies, drawn by `render/wreckage.ts`. `physics/props.ts` lists what each kind weighs and how hard it is to break. `gameplay/wares.ts` does the same for single goods on the stalls. Each stall lists its goods as it is built, with `stocktake()` from `physics/shelves.ts`: wrap whatever draws a new item in `ware()` and it can be shot. `gameplay/masonry.ts` finds the wall a vehicle or a blast struck, and `render/scars.ts` draws the marks. `world/storefronts.ts` knows which shop stands there. It also holds the GLSL that lays those shops out in the facade shader, and a test runs that text against `cityFront()`, so the two can't drift apart. `gameplay/shop-goods.ts` lists what each shop sells. `world/yard.ts` (the Fort) and `world/open/` (the streamed map) say where the furniture is. `physics/ragdoll.ts` gives each falling person jointed limbs, and `physics/get-up.ts` gets them back on their feet from however they lie. `crowd/skin.ts` bends the crowd's scans and clothes along with the joints. The solver sweeps cars against pedestrians between frames, passes impacts to the crowd and drives knockdowns on the individual rigs. Road height and slope come from the terrain. `traffic.ts` routes a pool of 52 vehicles through left-hand lanes using junction reservations. `bridge-traffic.ts` manages a separate pool of 68 vehicles. `coachwork.ts` and `vehicle-visuals.ts` add trim, articulated wheels and brake lights.

## Error reporting

Builds with `VITE_SENTRY_DSN` set report errors, lost WebGL contexts, load times and logs to Sentry (`src/telemetry/`). Local builds report nothing. iOS gives no warning before it closes a page, so the game leaves a marker while it is on screen and reports "Page was killed while running" the next time it loads. Set `SENTRY_AUTH_TOKEN`, `SENTRY_ORG` and `SENTRY_PROJECT` in the build environment to upload source maps. They are deleted from `dist` afterwards.

## Rebuilding the assets

Optimized models, image-generated textures and gun recordings are included in `public`. The [credits](public/credits.txt) identify the original authors, links and modifications. Keep the CC BY 4.0 attribution with the game. Review distribution rights for the Ready Player Me sample and Xbot animation clips before publishing.

From `web/` with Blender 5.2 on the path, run `blender -b -P scripts/models.py` for the sedan and auto, then run the same command with `scripts/motorbike.py`, `scripts/tempo.py` and `scripts/bus.py` for the motorcycle, goods carrier and BEST bus. The bus starts parked and cannot be driven.

Run `node scripts/fleet.mjs` from `web/` to rebuild [the regional fleet](public/models/fleet.glb). The scene contains seventeen separate vehicle roots. [The model builders](scripts/fleet/) generate the body panels, cabins, spinning wheels, truck loads, tractor, jointed bullocks and shared sign atlas. [The fleet selector](src/vehicles/fleet.ts) rotates paint colours and mixes these vehicles with the existing traffic.

Run `python3 scripts/gunfire.py <library> <reloads>` from `web/` to rebuild the gunshots and reloads in `public/audio`. It needs numpy, ffmpeg and the recordings linked in the credits.

The engines, horns, footsteps and other recorded sounds were generated with ElevenLabs. [Recorded sounds](docs/sounds.md) lists the prompts and explains how to add or replace one.

Run `node scripts/omni.mjs` from `web/` to rebuild the [Omni taxi](docs/omni.jpg), including its cabin and paint atlas. The game fits the shared wheels to the four axle pivots.

To rebuild the Sketchfab Premier taxi and buildings, download the original GLBs and name them with the first six characters of their model IDs. Run `blender -b -P scripts/sketchfab.py -- /path/to/downloads` after rebuilding the original vehicles.

Edit [Kabir.blend](scripts/kabir/Kabir.blend) and [Mira.blend](scripts/mira/Mira.blend) directly in Blender. Each file contains the T-pose, rig, weights, shape keys and packed atlas. The jackets, jeans, forearms and hands use topology adapted from Dan Ulrich's realistic male and female models in Blender Studio's Human Base Meshes bundle 1.4.1. In Edit Mode, select the `Field jacket`, `Jeans` or `Hands and forearms` vertex group on the corresponding mesh. The `Wear` color attribute shades creases and contact areas.

From `web/`, run `blender -b --python-exit-code 1 -P scripts/kabir.py` or `blender -b --python-exit-code 1 -P scripts/mira.py` to export the saved scene to `public/`. The exporters leave the Blender files untouched. Save your edits before exporting. The game retargets Xbot at runtime. Keep the hair texture region in sync with [wardrobe.ts](src/player/wardrobe.ts). The motorcycle helmet hides the locks on `Kabir_Strands` while the stubble and blinking lashes on `Kabir_Hair` stay visible.

After exporting `kabir.glb` or `mira.glb`, run `node scripts/webp-textures.mjs public/kabir.glb public/mira.glb` from `web/` to shrink the embedded atlas.

Check Kabir in the [portrait](docs/kabir-face.jpg), [front](docs/kabir-front.jpg) and [rear](docs/kabir-back.jpg) views. In-game captures show the [right](docs/kabir-profile.jpg) and [left](docs/kabir-opposite.jpg) profiles in Fort District, plus [front](docs/kabir-gateway.jpg) and [three-quarter](docs/kabir-three-quarter.jpg) views at Apollo Bunder. On the development server, open `/labs/lab-kabir.html?view=profile&anim=walk&t=0.25` to check the jaw and collar mid-stride. Switch the view to `opposite`, `nape`, `face`, [`crown`](docs/kabir-crown.jpg) or [`torso`](docs/kabir-torso.jpg) to check the other angles. With the dev server running, run `node tests/player/kabir-shimmer.mjs` from `web/` to check for flashes as the camera moves across the profile and crown. Use `?view=face&anim=idle&t=2.24` to freeze the closed eyelids.

The [Kabir](docs/mocks/Gemini_Generated_Image_9t7nt69t7nt69t7n.jpeg) and [Mira](docs/mocks/Gemini_Generated_Image_o4vxdqo4vxdqo4vx%20%281%29.jpeg) character sheets are visual references. See the skin texture notes for [Kabir](scripts/kabir/skin.md) and [Mira](scripts/mira/skin.md) for the portrait sources.

Check the [portrait](docs/mira-face.jpg), [outfit](docs/mira-front.jpg), [rear view](docs/mira-back.jpg), [braid](docs/mira-braid.jpg), [profile](docs/mira-profile.jpg), [in-game portrait](docs/mira-gateway.jpg), [walk](docs/mira-walk.jpg) and [run](docs/mira-run.jpg). Open `/labs/lab-mira.html?view=profile&clip=idle&t=1.5&portrait` for front lighting or omit `portrait` for the game's sun direction. The game drives the braid from the stride phase. Motorbike and scooter helmets hide the hair on the rider copy.

To rebuild the crowd, place `a46bc9.glb` and `acf520.glb` in `scripts/source/characters/dl` and run `node scripts/crowd.mjs`, then `node scripts/compress-jpegs.mjs`. See [character sources](scripts/source/characters/SOURCES.txt) for the original links.

Append `&expression` to either character lab URL to inspect the in-game gaze, eyelids, brow and jaw. For example, open `/labs/lab-kabir.html?view=face&anim=idle&expression` or `/labs/lab-mira.html?view=face&clip=idle&portrait&expression`. Switch to the run clip to see exertion. The game blends exertion in and out with speed. [expression.ts](src/player/expression.ts) builds the extra shapes once from the bind pose and the shared iris atlas coordinates. Keep the millimetre scale and cornea projection in sync with the Blender builds.

Both heads use the same facial UV layout. When editing [complexion.py](scripts/kabir/complexion.py), leave the iris free of painted highlights. [skin.ts](src/player/skin.ts) uses the surface normals, camera direction and scene lights to place them at runtime. Orbit the frozen face in the lab to check that the reflections move across the iris. When repacking the hair atlas, keep each strand triangle on one side of the 780 px boundary between the crown and loose fibres in [wardrobe.ts](src/player/wardrobe.ts).

The secondary pedestrian rig uses `scripts/character.py` and `scripts/source/resident.glb`. The Mira lab uses the game materials and retargeted clips.

`node scripts/icons.mjs` redraws the app icons in `public/icons` from `public/favicon.svg`.

## Verification

Run `npm run test:unit` for the asset, pose, world geometry, collision, camera, traffic and fare checks. Install Chromium once with `npx playwright install chromium`. With the game running on port 5173, run `npm test` to test driving, fares, jumping, both characters and travel to each area. Set `GAME_URL` to test another server.

Run `node scripts/capture.mjs` to refresh the 1920 × 1080 gameplay images in `docs`, or supply another output directory as the first argument. The script uses keyboard controls. Traffic, birds and crowds can differ between runs. The reference art lives separately in `docs/mocks`.
