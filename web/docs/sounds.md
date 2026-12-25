# Recorded sounds

The engines, horns, crashes, blows, footsteps, bullet hits, menu and place sounds in `public/audio` were generated with ElevenLabs Sound Effects v3 from the prompts below. The gunshots of the Tara and the Vaayu are field recordings (see the [credits](../public/credits.txt)), those of the [other guns](#arsenal-and-gun-stores) are generated, and the sirens are synthesised.

`src/gameplay/city-audio.ts` decides what is heard, and `src/gameplay/recordings.ts` lists the files. Until a recording has loaded, or if it fails to, `src/gameplay/street-audio.ts` plays a synthesised one for blows, crashes, splashes and explosions.

## Haji Ali Dargah

The minaret plays a 90-second adhan generated with ElevenLabs Music v2. The four horns share one mono recording. The call begins with the opening line on entering earshot, repeats after the final echo and fades towards the mainland. Camera direction controls the stereo pan.

The generation used the Arabic words of the adhan with a solo, unaccompanied tenor, free timing, Hijaz phrasing and light outdoor echo. To rebuild the game file from the original take, run `python3 scripts/sounds.py sound-takes/raw haji-ali` from `web/`. The edit in `adhan()` uses the second rendition of “as-salah” to repair a dropped syllable in the first. Its timing is specific to this take. The script then filters the voice for the horn speaker and pads the loop.

## Adding or replacing a sound

1. Generate takes and save them as `<sound>-<take>.mp3` in one folder.
2. Add the sound to the tables at the top of `scripts/sounds.py`, then run `python3 scripts/sounds.py <folder> <sound>` from `web/`. It needs numpy and ffmpeg. Without a sound it bakes them all, and needs the takes of every one.
3. Add it to `TAKES` or `LOOPS` in `src/gameplay/recordings.ts`. The bullet hits are listed in `src/render/shot-effects.ts` instead, with the gunshots.

## Prompts

`wind` and `road` have no prompt: `scripts/sounds.py` makes them from shaped noise.

**No incidental voices in street, beach or rain loops.** Asking for a street, even one empty of people, gave recordings with someone talking in them, and in a loop that is all anyone hears. `breathe()` in `scripts/sounds.py` plays noise that only follows how loud each pitch range of the take is, about once a second or slower, which is too slow to carry speech. Distant traffic is `passing`, made from the engine loops, and it, horns and crows come at random times from random directions (`distance()` in `city-audio.ts`). There is no market recording, because a market is people talking.

To check a new sound for voices, run an AudioSet classifier such as `MIT/ast-finetuned-audioset-10-10-0.4593` over it. Speech recognition does not work: it found no words in a street where someone sang. Recordings with a voice score over 0.1 for "Speech" in 10 s of sound, and the backgrounds here score 0.01.

Loops were generated with looping on. Each is as long as its entry in `LOOPS`, except the skid, the scrape and the rotor, which are cut from longer takes.

| Sound             | Prompt                                                                                                                                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `auto-idle`       | Small single-cylinder auto rickshaw engine idling, steady puttering, close-mic                                                                                                                                          |
| `auto-drive`      | Auto rickshaw three-wheeler engine running at steady mid throttle, raspy single-cylinder buzz, constant pitch, no horn                                                                                                  |
| `car-idle`        | Old small petrol car engine idling, steady low hum with slight rattle, constant pitch, close-mic                                                                                                                        |
| `car-drive`       | Four-cylinder petrol car engine held at steady mid RPM under load, constant pitch, no gear changes                                                                                                                      |
| `bike-idle`       | Single-cylinder four-stroke motorcycle idling, deep slow thumping exhaust, steady, close-mic                                                                                                                            |
| `bike-drive`      | Single-cylinder motorcycle engine held at steady mid RPM, throaty exhaust drone, constant pitch, no gear changes                                                                                                        |
| `truck-idle`      | Heavy diesel truck idling, deep clattering engine knock, steady, close-mic                                                                                                                                              |
| `truck-drive`     | Heavy diesel truck engine pulling at steady mid RPM, low growl with turbo whine, constant pitch, no gear changes                                                                                                        |
| `heli-rotor`      | Helicopter hovering close overhead, powerful rhythmic chop of the main rotor blades, each blade a deep punchy whump with an airy slap, steady constant speed, turbine engine underneath, no voices, no radio, close-mic |
| `heli-turbine`    | Helicopter jet turbine whine, clear steady high-pitched tonal whistle with a lower gearbox whirr, constant pitch, clean and bright, very little air noise, no voices, close-mic                                         |
| `heli-start`      | Helicopter turbine engine starting up quickly, starter whirr and igniter clicking, then the jet whine rising fast from low to high pitch, no rotor blades, no voices, dry, close-mic                                    |
| `cessna-idle`     | Small single-propeller piston aeroplane engine idling on the ground, slow uneven chugging flat-four, propeller ticking over, steady, close-mic, no voices, no radio                                                     |
| `cessna-drive`    | Small single-propeller piston aeroplane at full power, deep throaty flat-four engine drone with a buzzing propeller, constant pitch, steady, close-mic, no voices, no radio                                             |
| `cessna-start`    | Small propeller aeroplane engine starting, starter motor cranks the propeller a few turns, engine coughs, fires and settles into a chugging idle, close-mic, dry, no voices                                             |
| `turboprop`       | Twin turboprop aeroplane engines running, deep humming propeller drone with a tonal turbine whine on top, constant pitch, steady, powerful, close-mic, no voices, no radio                                              |
| `jet-idle`        | Airliner jet engine whine on the airport apron, loud screaming turbine whistle of a passenger jet taxiing past, steady, no voices                                                                                       |
| `jet-roar`        | Jet airliner taking off, loud jet engine roar with a high turbine whine, heard from beside the runway, continuous, no voices                                                                                            |
| `skid`            | Car tyres skidding on dry asphalt, harsh sustained screech                                                                                                                                                              |
| `engine-start`    | Old car starter motor cranking briefly then engine catching and settling                                                                                                                                                |
| `bike-start`      | Royal Enfield motorcycle kick-started, engine fires straight away, revs up once, then keeps running at a steady thumping idle, close-mic                                                                                |
| `scooter-start`   | Small petrol scooter started with the electric button, quick starter whirr, engine fires and revs up once, then keeps running at a light puttering idle, close-mic                                                      |
| `door`            | Car door slamming shut, solid metal thunk, close-mic                                                                                                                                                                    |
| `horn-car`        | Single short car horn beep, small Indian hatchback, dry, close-mic                                                                                                                                                      |
| `horn-auto`       | Auto rickshaw horn, thin nasal electric buzzer, two quick beeps, dry, close-mic                                                                                                                                         |
| `horn-bike`       | Motorcycle horn, single short high-pitched electric beep, dry, close-mic                                                                                                                                                |
| `horn-truck`      | Indian truck musical pressure horn, loud multi-tone air horn melody, dry                                                                                                                                                |
| `horn-bicycle`    | Old Indian bicycle bell, one quick double ring with the thumb lever, bright metal, dry, close-mic                                                                                                                       |
| `crash`           | Violent car crash impact, heavy crunch of sheet metal, debris rattle, dry                                                                                                                                               |
| `bump`            | Minor car bump, dull dent in sheet metal panel, one single hit, short, dry                                                                                                                                              |
| `hit-person`      | Person hit by a car, heavy dull body thud on a hollow metal bonnet, one single hit, no voice, dry                                                                                                                       |
| `smash-wood`      | Car smashing through a wooden market stall, planks splintering and cracking, pieces clattering down, one single hit, dry                                                                                                |
| `smash-stone`     | Car slamming into a brick wall, deep heavy thud, masonry cracking, bricks and rubble tumbling down, one single hit, dry                                                                                                 |
| `smash-plastic`   | Car knocking over plastic crates and a plastic bin, hollow plastic clatter and bounce, one single hit, dry                                                                                                              |
| `pole`            | Car hitting a steel lamp post, hard metal clang, hollow pole ringing and humming, one single hit, dry                                                                                                                   |
| `pole-fall`       | Steel lamp post toppling onto a road, heavy metal pole clanging, bouncing once and rattling to rest, dry                                                                                                                |
| `tree`            | Tree trunk snapping under a hard hit, loud wood crack, branches and leaves crashing down, one single break, dry                                                                                                         |
| `tree-fall`       | Felled tree crashing to the ground, heavy thud with a big rush of leaves and breaking twigs, settling, dry                                                                                                              |
| `scrape`          | Car body scraping along a concrete wall, continuous harsh metal grinding, steady, no impact, no engine, dry                                                                                                             |
| `punch`           | Single quick jab punch landing on a clothed body, tight smack, dry, close-mic                                                                                                                                           |
| `punch-heavy`     | Single heavy punch landing on a body, deep meaty thud with a sharp slap, dry, close-mic                                                                                                                                 |
| `body-fall`       | Body falling onto concrete, heavy limp thud with cloth rustle, dry                                                                                                                                                      |
| `steps-pavement`  | One person walking on concrete pavement in sneakers, separate distinct footsteps, steady pace, dry, close-mic, no background                                                                                            |
| `steps-sand`      | One person walking on dry beach sand, separate soft crunching footsteps, steady pace, close-mic, no waves, no wind                                                                                                      |
| `splash`          | Heavy object plunging into deep water, big splash with droplets falling back                                                                                                                                            |
| `explosion`       | Car exploding nearby, sharp blast, deep low boom, rolling echo off buildings, debris falling                                                                                                                            |
| `glass`           | Large shop window shattering, sharp bright break, shards raining onto pavement, dry                                                                                                                                     |
| `fare-paid`       | Payment received, handful of coins dropping with a small bright bell ding, short, clean                                                                                                                                 |
| `whoosh`          | Smooth cinematic whoosh sweeping past from left to right, airy, rising then falling, clean tail, no impact, no music                                                                                                    |
| `crow`            | Single house crow cawing two or three times, harsh nasal caws, dry, close-mic, no other birds, no background                                                                                                            |
| `crows`           | Small flock of house crows squabbling, overlapping harsh caws, dry, no other birds, no background                                                                                                                       |
| `train`           | Electric suburban commuter train passing by at speed, rhythmic wheel clatter over rail joints, rising then fading away, no horn, no voices                                                                              |
| `train-horn`      | Indian electric train horn, one long two-tone air horn blast, heard across open ground, no engine, no voices                                                                                                            |
| `amb-street` 1, 2 | Busy main road in the next block, constant wash of cars, motorbikes and heavy buses, soft distant honking, engine drone, wordless instrumental traffic recording without any people                                     |
| `amb-beach`       | Gentle sea waves rolling onto a flat sandy beach, soft wash and fizz, light breeze, no birds                                                                                                                            |
| `amb-rain`        | Heavy monsoon rain pouring on a city street, steady dense downpour, gusty wind, no thunder                                                                                                                              |
| `menu-open`       | Quick airy swoosh of rushing air sweeping downward from bright to dark, smooth user interface transition, breathy filtered noise, no bass, no impact, no music                                                          |
| `menu-close`      | Short light airy whoosh rising in pitch, quick smooth swipe away, game menu closing, clean, dry, no impact, no music                                                                                                    |
| `map-open`        | Large paper map whipped open in one quick motion, airy whoosh with a crisp paper flutter, close-mic, dry, no music                                                                                                      |
| `map-close`       | Large paper map folded shut in one quick motion, short whoosh ending in a soft paper slap, close-mic, dry, no music                                                                                                     |
| `bullet-body`     | Single bullet hitting a clothed body, deep heavy meaty thud with a short wet smack, one single hit, no gunshot, no voice, dry, close-mic                                                                                |
| `bullet-car`      | Single bullet punching through a car door panel, heavy dull low thunk of thick sheet metal, one single hit, no ringing, no ricochet, no gunshot, dry, close-mic                                                         |
| `bite`            | One big crunchy bite of fried food in a soft bun, then two quick chews, dry, close-mic, no voice, no music                                                                                                              |
| `slurp`           | One short loud slurp of hot tea from a small glass, dry, close-mic, no voice, no music                                                                                                                                  |
| `gurgle`          | Loud comic stomach gurgle, long bubbling upset tummy rumble, dry, close-mic, no voice, no music                                                                                                                         |
| `retch`           | Man vomiting, comic exaggerated retch then a big wet splatter hitting pavement, one single heave, no words, dry, close-mic, no music, no background                                                                     |

## Helicopter

`heliMix()` in `city-audio.ts` mixes the rotor and the turbine. Their level and speed follow the engine's power, so they wind up on boarding and wind down once the pilot has got out. The blades slap harder in a climb, in a turn and at speed.

The takes are `heli-rotor` 1 (h58KqWVLAtWnIXS7zvV7) and `heli-start` 2 (Tirx24hTpPZNYh4jVdxd), at a prompt influence of 0.6, and `heli-turbine` 4 (O2gLxgUZzYXh64PPbSJf) at 0.7. They were picked by measurement, not by ear. The rotor take has the clearest beat, 9.2 blades a second. `CHOP` in `scripts/sounds.py` cuts out the stretch where it is strongest, from beat to beat. Prompts for a turbine that did not ask for a tonal whistle gave plain noise.

## Planes

`planeMix()` in `city-audio.ts` mixes each plane's engines from its thrust and from how far they have started. The Cessna goes from `cessna-idle` to `cessna-drive`. The jets whine on `jet-idle` and roar on `jet-roar`, and the widebody plays both lower. The turboprop has its own loop with some of `jet-roar` underneath. The engines start on boarding and run down over 1 to 3 seconds once the pilot has got out.

| Sound          | Takes                                                  | Prompt influence |
| -------------- | ------------------------------------------------------ | ---------------- |
| `cessna-idle`  | 1 (mEnint7Pnqi4VVQKQeQc)                               | 0.6              |
| `cessna-drive` | 3 (rkZS8nMX3Gs1oYn67ZdQ)                               | 0.6              |
| `cessna-start` | 1 (9YYp0sI9lzN2KHlSD3Fg)                               | 0.6              |
| `turboprop`    | 2 (VuFE5nZ4jk2KUwCx5rHu)                               | 0.6              |
| `jet-idle`     | 6 (td69wQkdPu8iAQZyraQQ) over 3 (mnUjmqePb59CDct4bPi6) | 0.5 and 0.7      |
| `jet-roar`     | 5 (j6WbJCHqIibbzcrCPAQ8) over 1 (j3tr0OhNxtGKcPEoL0jK) | 0.5 and 0.6      |

They were picked by measurement and with the classifier above, not by ear. The jets' prompts in the first table are for takes 6 and 5. The takes underneath came from "Passenger jet turbofan engine at idle, clear steady tonal fan whine, high whistling hum, constant pitch, close-mic, no voices, no radio" and "Passenger jet engines at full take-off thrust, thunderous deep roar with crackling low rumble and buzz-saw fan drone, constant, steady, close, no voices, no radio". On their own those sounded like air conditioning to the classifier.

The good jet takes are of a plane going past. `scatter()` in `scripts/sounds.py` lays pieces of their steadiest part over each other in random order, so that the loop has no fly-past in it. There is no recording of a jet starting. Every take of one made the classifier hear a train, and `jet-idle` played from half its speed upwards did not.

## Arsenal and gun stores

ElevenLabs Sound Effects v3 made these at a prompt influence of 0.6, and ElevenLabs Music v2.5 the radio. The takes used are in `sound-takes/raw`, listed here with their generation IDs. They were picked by waveform and level, not by ear.

| Sound             | Takes                                                                                                  | Prompt                                                                                                                                                                                                                                                                                       |
| ----------------- | ------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ak`              | 1 (1e1QbjxQYLBn48gx1HbE), 2 (vGqfxNfCEFW9tSDOfR0P), 3 (jtSps6FbgMUJHh0u05aS), 4 (j58Om8M3dAr1gi2NBcGQ) | One single AK-47 rifle shot outdoors in a city street, sharp heavy crack with a deep low punch, short echo off concrete buildings, one shot only, no voice, no shell casing, close-mic                                                                                                       |
| `m4`              | 2 (nMDMufmby6I0dhmDm3mq), 3 (yVoXUPgd6nPSBFSyuFzY), 4 (D5O8EMcod61TpWTdOD9d)                           | One single M4 carbine rifle shot outdoors in a city street, tight bright high-pressure crack with a fast punch, short echo off buildings, one shot only, no voice, no shell casing, close-mic                                                                                                |
| `katta`           | 1 (55dkhE0H0KnTQOlwokvs), 3 (x44NSXPfIyp6EB5ovZih), 4 (3r3PNHHoyUxhIFpfQUP4)                           | One single shot from a crude homemade single-barrel pistol, loud hollow boom like a small shotgun with a raspy metallic pipe ring, short echo off buildings, one shot only, no voice, close-mic                                                                                              |
| `revolver`        | 2 (uweYC2wAh7XUOdb6B31k), 3 (ni2J3F3S9srjWqpHIBej), 4 (GbQzW5qQ9voIGW5Pj2U9)                           | One single heavy revolver gunshot, big round booming bang like a 1990s action film, deep punch and short echo off buildings, one shot only, no voice, close-mic                                                                                                                              |
| `rocket`          | 1 (ioZtbYZSvhCw1PzFGwhW), 2 (ph0DsRQyV3kToNAwvOvh), 4 (SiXMOQNeo3Sj1Ba1pB3a)                           | Shoulder rocket launcher firing once, violent booming thump of the launch charge then a loud rushing rocket motor hiss flying away into the distance, no explosion at the end, no voice, dry                                                                                                 |
| `katta-reload`    | 1 (Qi8gC3noKbwgx9NnM5yK)                                                                               | Reloading an old break-action single-barrel gun: stiff hinge clacks open, empty brass shell pulled out, new shell pushed in, barrel snapped shut, hammer cocked, close-mic, dry, no gunshot, no voice                                                                                        |
| `revolver-reload` | 2 (M3KQvcxrqdvHDuREY3aN)                                                                               | Reloading an old service revolver: frame breaks open, empty cases tinkle out, six rounds drop into the cylinder, frame snaps shut and the cylinder spins with fast clicks, close-mic, dry, no gunshot, no voice                                                                              |
| `ak-reload`       | 1 (fodfuRuRyDBp9ZmQ2vhF)                                                                               | Reloading an AK-47 rifle: steel magazine knocked out, new magazine rocked in with a heavy clack, bolt handle racked back and slammed forward, close-mic, dry, no gunshot, no voice                                                                                                           |
| `m4-reload`       | 1 (jxeeH6Rcdm5R7DYXbcdg)                                                                               | Reloading an M4 carbine: aluminium magazine slides out, new magazine slaps in with a click, bolt released with a sharp metallic snap, close-mic, dry, no gunshot, no voice                                                                                                                   |
| `rocket-reload`   | 1 (6aElFBBGh0xTspQisacK)                                                                               | Loading a shoulder rocket launcher: heavy rocket slides down into a steel tube with a long metallic scrape, twists and locks with a solid clunk, hammer cocked, close-mic, dry, no explosion, no voice                                                                                       |
| `talwar`          | 2 (1Y06SALMUg95qFMxChzW), 4 (Aybw4lOpEIx67u3vOVd4)                                                     | One fast swing of a long curved steel sword through the air, sharp airy swish with a faint bright steel ring, one swing only, no impact, dry, close-mic                                                                                                                                      |
| `blade-hit`       | 2 (IbcKf1VK3siKBBLTHtIQ), 3 (RIFnpTHTqaFLyA8z8R08), 4 (DD9UeKwRBNnGEtvq5a2R)                           | One sword cut landing on a clothed body, quick sharp slice of cloth then a dull meaty thud, one single hit, no voice, dry, close-mic                                                                                                                                                         |
| `draw`            | 1 (9xR5WNRbfGirOgq72R4Z), 2 (6P5aCm9q7tUsPks4CAJm)                                                     | Long curved sword drawn from a leather and metal scabbard, smooth rising steel scrape ending in a clear ringing note, dry, close-mic                                                                                                                                                         |
| `whip`            | 1 (kn9kwNziHNFoFsiokRZU), 2 (E17nYGkKVkBarH1zqXV2), 3 (0WEm6JBO2NGPhW4FtkW1), 4 (6M6p8lF1JYSG7fIjk1NR) | One single leather bullwhip crack, quick rushing swish of the lash then one very sharp loud snap, tiny bells jingle after it, one crack only, no voice, dry, close-mic                                                                                                                       |
| `claws`           | 1 (PjHnZ09HbW3gjFcWaYje), 2 (BD9x8ZhNEAWtmnssNfCJ), 4 (2fen2iUGAsxOi8WbXLF6)                           | One quick swipe of small steel claws through the air, short airy whoosh with several thin metallic whispers, one swipe only, no impact, dry, close-mic                                                                                                                                       |
| `claws-hit`       | 1 (1lnlS1rYrwmZ0J65LM4f), 2 (b07RDhFAxBK2AVf356HZ), 3 (GFYpt3HsnmwrjRYGwTBE)                           | Steel claws raking across a clothed body, fast ripping tear of cloth in four strands with a short dull thud, one single hit, no voice, dry, close-mic                                                                                                                                        |
| `shop-bell`       | 1 (Ekvd2cVO2iGE2cmGjRT5), 2 (MOCOUn2DpOkYYajiQ4OR)                                                     | Small brass bell over an old shop door, struck by the opening door, two or three bright jingles dying away, dry, no voice, no door creak                                                                                                                                                     |
| `shop-buy`        | 1 (SdNWjbFOcVNwwpVHKvrG), 2 (UtDEtTHkMqXhrT7HcvAn)                                                     | Old mechanical brass cash register: keys punched, bell dings, wooden drawer slides open and coins rattle, short, dry, no voice                                                                                                                                                               |
| `shop-room`       | 1 (Q2WXlcyR2B7l7SOhxWxU)                                                                               | Quiet small shop interior, slow old ceiling fan turning with a soft rhythmic tick, faint electric hum of a fluorescent tube light, wall clock ticking, steady, no people, no voices, no traffic                                                                                              |
| `shop-radio`      | 1 (mZUeU0Z5otRF4ZOH3k57)                                                                               | Instrumental in the style of a 1990s Hindi film song, tabla and dholak groove, sweeping string section, bansuri flute lead answered by an accordion, romantic and slightly mysterious, medium tempo 92 bpm, steady from start to end with no intro and no ending, wordless, no vocals at all |

`shop-radio` comes from the counter: from the street it is muffled and faint, and inside it is clear. On the shop floor `ambience()` in `city-audio.ts` turns the street down.

## Street animals

ElevenLabs Sound Effects v2 generated the following takes. Each generation ID corresponds to the numbered file in `sound-takes/raw` and the trimmed mono clip in `public/audio`.

- `meow-1.mp3` (mXcouLeyGwCs1GdPh6Os) and `meow-2.mp3` (JsolyelWeucScBgu7XkF) — A single short inquisitive meow from an adult domestic cat, rising then falling, close and dry, isolated, no human voices or background.
- `bark-1.mp3` (D9D23ni3jICY8vER4RKk) and `bark-2.mp3` (mbpbo410nLFVnh4yXr8Q) — Medium sized Indian street dog barks twice in quick succession, alert, slightly raspy, close and dry, isolated, no human voices or background.

## Police loudspeaker

In a chase, the nearest police vehicle that sees the player calls them out every 7 to 14 seconds (`hails()` in `city-audio.ts`). Drivers hear `police-driver` or `police-anyone`, and people on foot only `police-anyone`.

The lines were generated with Eleven v4, each starting with `[shouting]` and the English ones also with `[strong Indian accent]`. `loudspeaker()` in `scripts/sounds.py` makes them sound like the horn on a car roof. Voice A is Reyaansh (`8u3JpiL51GZL3tLVsceU`) and voice B is Raqib (`QCoV0Kn148gUghevEKxC`).

| Files                | Voice | Line                                        | Meaning                                            |
| -------------------- | ----- | ------------------------------------------- | -------------------------------------------------- |
| `police-driver` 1, 5 | A     | Mumbai Police! Pull over, asshole!          |                                                    |
| `police-driver` 2    | A     | मुंबई पुलिस! गाड़ी साइड में ले, चल!                | Mumbai Police! Pull the car over, come on!         |
| `police-driver` 3    | B     | ए हीरो! बहुत हो गया तेरा ड्रामा! गाड़ी रोक!     | Hey, hero! Enough of your drama! Stop the car!     |
| `police-driver` 4    | B     | Mumbai Police! Stop the vehicle! Right now! |                                                    |
| `police-anyone` 1, 5 | A, B  | मुंबई पुलिस! तू गया साले!                        | Mumbai Police! You're done for, you bastard!       |
| `police-anyone` 2    | A     | अबे रुक! भाग के जाएगा कहाँ?                     | Oi, stop! Where will you run to?                   |
| `police-anyone` 3    | B     | पूरी मुंबई पुलिस तेरे पीछे है, साले!                 | The whole Mumbai Police is after you, you bastard! |
| `police-anyone` 4    | A     | मुंबई पुलिस! हाथ ऊपर! हिलना मत!                | Mumbai Police! Hands up! Don't move!               |
