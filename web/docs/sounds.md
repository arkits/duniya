# Recorded sounds

The engines, horns, crashes, blows, footsteps and place sounds in `public/audio` were generated with ElevenLabs Sound Effects v3 from the prompts below. The gunshots are field recordings (see the [credits](../public/credits.txt)), and the sirens are synthesised.

`src/gameplay/city-audio.ts` decides what is heard, and `src/gameplay/recordings.ts` lists the files. Until a recording has loaded, or if it fails to, `src/gameplay/street-audio.ts` plays a synthesised one for blows, crashes, splashes and explosions.

## Adding or replacing a sound

1. Generate takes and save them as `<sound>-<take>.mp3` in one folder.
2. Add the sound to the tables at the top of `scripts/sounds.py`, then run `python3 scripts/sounds.py <folder>` from `web/`. It needs the takes of every sound, numpy and ffmpeg.
3. Add it to `TAKES` or `LOOPS` in `src/gameplay/recordings.ts`.

## Prompts

`wind` and `road` have no prompt: `scripts/sounds.py` makes them from shaped noise.

**No voices in the background.** Asking for a street, even one empty of people, gave recordings with someone talking in them, and in a loop that is all anyone hears. So the game never plays a recorded place. `breathe()` in `scripts/sounds.py` plays noise that only follows how loud each pitch range of the take is, about once a second or slower, which is too slow to carry speech. Distant traffic is `passing`, made from the engine loops, and it, horns and crows come at random times from random directions (`distance()` in `city-audio.ts`). There is no market recording, because a market is people talking.

To check a new sound for voices, run an AudioSet classifier such as `MIT/ast-finetuned-audioset-10-10-0.4593` over it. Speech recognition does not work: it found no words in a street where someone sang. Recordings with a voice score over 0.1 for "Speech" in 10 s of sound, and the backgrounds here score 0.01.

Loops were generated with looping on. Each is as long as its entry in `LOOPS`, except the skid and the scrape, which are cut from longer takes.

| Sound             | Prompt                                                                                                                                                                              |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auto-idle`       | Small single-cylinder auto rickshaw engine idling, steady puttering, close-mic                                                                                                      |
| `auto-drive`      | Auto rickshaw three-wheeler engine running at steady mid throttle, raspy single-cylinder buzz, constant pitch, no horn                                                              |
| `car-idle`        | Old small petrol car engine idling, steady low hum with slight rattle, constant pitch, close-mic                                                                                    |
| `car-drive`       | Four-cylinder petrol car engine held at steady mid RPM under load, constant pitch, no gear changes                                                                                  |
| `bike-idle`       | Single-cylinder four-stroke motorcycle idling, deep slow thumping exhaust, steady, close-mic                                                                                        |
| `bike-drive`      | Single-cylinder motorcycle engine held at steady mid RPM, throaty exhaust drone, constant pitch, no gear changes                                                                    |
| `truck-idle`      | Heavy diesel truck idling, deep clattering engine knock, steady, close-mic                                                                                                          |
| `truck-drive`     | Heavy diesel truck engine pulling at steady mid RPM, low growl with turbo whine, constant pitch, no gear changes                                                                    |
| `skid`            | Car tyres skidding on dry asphalt, harsh sustained screech                                                                                                                          |
| `engine-start`    | Old car starter motor cranking briefly then engine catching and settling                                                                                                            |
| `bike-start`      | Royal Enfield motorcycle kick-started, engine fires straight away, revs up once, then keeps running at a steady thumping idle, close-mic                                            |
| `scooter-start`   | Small petrol scooter started with the electric button, quick starter whirr, engine fires and revs up once, then keeps running at a light puttering idle, close-mic                  |
| `door`            | Car door slamming shut, solid metal thunk, close-mic                                                                                                                                |
| `horn-car`        | Single short car horn beep, small Indian hatchback, dry, close-mic                                                                                                                  |
| `horn-auto`       | Auto rickshaw horn, thin nasal electric buzzer, two quick beeps, dry, close-mic                                                                                                     |
| `horn-bike`       | Motorcycle horn, single short high-pitched electric beep, dry, close-mic                                                                                                            |
| `horn-truck`      | Indian truck musical pressure horn, loud multi-tone air horn melody, dry                                                                                                            |
| `horn-bicycle`    | Old Indian bicycle bell, one quick double ring with the thumb lever, bright metal, dry, close-mic                                                                                   |
| `crash`           | Violent car crash impact, heavy crunch of sheet metal, debris rattle, dry                                                                                                           |
| `bump`            | Minor car bump, dull dent in sheet metal panel, one single hit, short, dry                                                                                                          |
| `hit-person`      | Person hit by a car, heavy dull body thud on a hollow metal bonnet, one single hit, no voice, dry                                                                                   |
| `smash-wood`      | Car smashing through a wooden market stall, planks splintering and cracking, pieces clattering down, one single hit, dry                                                            |
| `smash-stone`     | Car slamming into a brick wall, deep heavy thud, masonry cracking, bricks and rubble tumbling down, one single hit, dry                                                             |
| `smash-plastic`   | Car knocking over plastic crates and a plastic bin, hollow plastic clatter and bounce, one single hit, dry                                                                          |
| `pole`            | Car hitting a steel lamp post, hard metal clang, hollow pole ringing and humming, one single hit, dry                                                                               |
| `pole-fall`       | Steel lamp post toppling onto a road, heavy metal pole clanging, bouncing once and rattling to rest, dry                                                                            |
| `tree`            | Tree trunk snapping under a hard hit, loud wood crack, branches and leaves crashing down, one single break, dry                                                                     |
| `tree-fall`       | Felled tree crashing to the ground, heavy thud with a big rush of leaves and breaking twigs, settling, dry                                                                          |
| `scrape`          | Car body scraping along a concrete wall, continuous harsh metal grinding, steady, no impact, no engine, dry                                                                         |
| `punch`           | Single quick jab punch landing on a clothed body, tight smack, dry, close-mic                                                                                                       |
| `punch-heavy`     | Single heavy punch landing on a body, deep meaty thud with a sharp slap, dry, close-mic                                                                                             |
| `body-fall`       | Body falling onto concrete, heavy limp thud with cloth rustle, dry                                                                                                                  |
| `steps-pavement`  | One person walking on concrete pavement in sneakers, separate distinct footsteps, steady pace, dry, close-mic, no background                                                        |
| `steps-sand`      | One person walking on dry beach sand, separate soft crunching footsteps, steady pace, close-mic, no waves, no wind                                                                  |
| `splash`          | Heavy object plunging into deep water, big splash with droplets falling back                                                                                                        |
| `explosion`       | Car exploding nearby, sharp blast, deep low boom, rolling echo off buildings, debris falling                                                                                        |
| `glass`           | Large shop window shattering, sharp bright break, shards raining onto pavement, dry                                                                                                 |
| `fare-paid`       | Payment received, handful of coins dropping with a small bright bell ding, short, clean                                                                                             |
| `whoosh`          | Smooth cinematic whoosh sweeping past from left to right, airy, rising then falling, clean tail, no impact, no music                                                                |
| `crow`            | Single house crow cawing two or three times, harsh nasal caws, dry, close-mic, no other birds, no background                                                                        |
| `crows`           | Small flock of house crows squabbling, overlapping harsh caws, dry, no other birds, no background                                                                                   |
| `train`           | Electric suburban commuter train passing by at speed, rhythmic wheel clatter over rail joints, rising then fading away, no horn, no voices                                          |
| `train-horn`      | Indian electric train horn, one long two-tone air horn blast, heard across open ground, no engine, no voices                                                                        |
| `amb-street` 1, 2 | Busy main road in the next block, constant wash of cars, motorbikes and heavy buses, soft distant honking, engine drone, wordless instrumental traffic recording without any people |
| `amb-beach`       | Gentle sea waves rolling onto a flat sandy beach, soft wash and fizz, light breeze, no birds                                                                                        |
| `amb-rain`        | Heavy monsoon rain pouring on a city street, steady dense downpour, gusty wind, no thunder                                                                                          |
