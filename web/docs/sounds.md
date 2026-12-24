# Recorded sounds

The engines, horns, crashes, blows, footsteps, bullet hits, menu and place sounds in `public/audio` were generated with ElevenLabs Sound Effects v3 from the prompts below. The gunshots are field recordings (see the [credits](../public/credits.txt)), and the sirens are synthesised.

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
| `menu-open`       | Quick airy swoosh of rushing air sweeping downward from bright to dark, smooth user interface transition, breathy filtered noise, no bass, no impact, no music                      |
| `menu-close`      | Short light airy whoosh rising in pitch, quick smooth swipe away, game menu closing, clean, dry, no impact, no music                                                                |
| `map-open`        | Large paper map whipped open in one quick motion, airy whoosh with a crisp paper flutter, close-mic, dry, no music                                                                  |
| `map-close`       | Large paper map folded shut in one quick motion, short whoosh ending in a soft paper slap, close-mic, dry, no music                                                                 |
| `bullet-body`     | Single bullet hitting a clothed body, deep heavy meaty thud with a short wet smack, one single hit, no gunshot, no voice, dry, close-mic                                            |
| `bullet-car`      | Single bullet punching through a car door panel, heavy dull low thunk of thick sheet metal, one single hit, no ringing, no ricochet, no gunshot, dry, close-mic                     |
| `bite`            | One big crunchy bite of fried food in a soft bun, then two quick chews, dry, close-mic, no voice, no music                                                                          |
| `slurp`           | One short loud slurp of hot tea from a small glass, dry, close-mic, no voice, no music                                                                                              |
| `gurgle`          | Loud comic stomach gurgle, long bubbling upset tummy rumble, dry, close-mic, no voice, no music                                                                                     |
| `retch`           | Man vomiting, comic exaggerated retch then a big wet splatter hitting pavement, one single heave, no words, dry, close-mic, no music, no background                                 |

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
