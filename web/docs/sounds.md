# Recorded sounds

The engines, horns, crashes, blows, footsteps and place sounds in `public/audio` were generated with ElevenLabs Sound Effects v3 from the prompts below. The gunshots are field recordings (see the [credits](../public/credits.txt)), and the sirens are synthesised.

`src/gameplay/city-audio.ts` decides what is heard, and `src/gameplay/recordings.ts` lists the files. Until a recording has loaded, or if it fails to, `src/gameplay/street-audio.ts` plays a synthesised one for blows, crashes, splashes and explosions.

## Adding or replacing a sound

1. Generate takes and save them as `<sound>-<take>.mp3` in one folder.
2. Add the sound to the tables at the top of `scripts/sounds.py`, then run `python3 scripts/sounds.py <folder>` from `web/`. It needs the takes of every sound, numpy and ffmpeg.
3. Add it to `TAKES` or `LOOPS` in `src/gameplay/recordings.ts`.

## Prompts

`bike-start` and `scooter-start` have no prompt: `scripts/sounds.py` builds them from `bike-idle`, `bike-drive` and the cranking in `engine-start`.

`wind` and `road` are shaped noise from the same script.

The four `amb-street` variations are laid out by the script too: the wordless stretches of one generated take, with distant engines and horns over it. The game drifts between them at random.

Loops were generated with looping on. Each is as long as its entry in `LOOPS`, except the skid, which is cut from a 3 s take.

| Sound            | Prompt                                                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `auto-idle`      | Small single-cylinder auto rickshaw engine idling, steady puttering, close-mic                                               |
| `auto-drive`     | Auto rickshaw three-wheeler engine running at steady mid throttle, raspy single-cylinder buzz, constant pitch, no horn       |
| `car-idle`       | Old small petrol car engine idling, steady low hum with slight rattle, constant pitch, close-mic                             |
| `car-drive`      | Four-cylinder petrol car engine held at steady mid RPM under load, constant pitch, no gear changes                           |
| `bike-idle`      | Single-cylinder four-stroke motorcycle idling, deep slow thumping exhaust, steady, close-mic                                 |
| `bike-drive`     | Single-cylinder motorcycle engine held at steady mid RPM, throaty exhaust drone, constant pitch, no gear changes             |
| `truck-idle`     | Heavy diesel truck idling, deep clattering engine knock, steady, close-mic                                                   |
| `truck-drive`    | Heavy diesel truck engine pulling at steady mid RPM, low growl with turbo whine, constant pitch, no gear changes             |
| `skid`           | Car tyres skidding on dry asphalt, harsh sustained screech                                                                   |
| `engine-start`   | Old car starter motor cranking briefly then engine catching and settling                                                     |
| `door`           | Car door slamming shut, solid metal thunk, close-mic                                                                         |
| `horn-car`       | Single short car horn beep, small Indian hatchback, dry, close-mic                                                           |
| `horn-auto`      | Auto rickshaw horn, thin nasal electric buzzer, two quick beeps, dry, close-mic                                              |
| `horn-bike`      | Motorcycle horn, single short high-pitched electric beep, dry, close-mic                                                     |
| `horn-truck`     | Indian truck musical pressure horn, loud multi-tone air horn melody, dry                                                     |
| `crash`          | Violent car crash impact, heavy crunch of sheet metal, debris rattle, dry                                                    |
| `bump`           | Minor car bump, dull dent in sheet metal panel, one single hit, short, dry                                                   |
| `punch`          | Single quick jab punch landing on a clothed body, tight smack, dry, close-mic                                                |
| `punch-heavy`    | Single heavy punch landing on a body, deep meaty thud with a sharp slap, dry, close-mic                                      |
| `body-fall`      | Body falling onto concrete, heavy limp thud with cloth rustle, dry                                                           |
| `steps-pavement` | One person walking on concrete pavement in sneakers, separate distinct footsteps, steady pace, dry, close-mic, no background |
| `steps-sand`     | One person walking on dry beach sand, separate soft crunching footsteps, steady pace, close-mic, no waves, no wind           |
| `splash`         | Heavy object plunging into deep water, big splash with droplets falling back                                                 |
| `explosion`      | Car exploding nearby, sharp blast, deep low boom, rolling echo off buildings, debris falling                                 |
| `glass`          | Large shop window shattering, sharp bright break, shards raining onto pavement, dry                                          |
| `fare-paid`      | Payment received, handful of coins dropping with a small bright bell ding, short, clean                                      |
| `whoosh`         | Smooth cinematic whoosh sweeping past from left to right, airy, rising then falling, clean tail, no impact, no music         |
| `amb-street`     | Busy Indian city street ambience, distant traffic, occasional horns, murmuring crowd                                         |
| `amb-market`     | Crowded Indian bazaar ambience, dense chatter, distant vendor calls, clinking utensils, no music, no horns                   |
| `amb-beach`      | Gentle sea waves rolling onto a flat sandy beach, soft wash and fizz, light breeze, no birds                                 |
| `amb-rain`       | Heavy monsoon rain pouring on a city street, steady dense downpour, gusty wind, no thunder                                   |
