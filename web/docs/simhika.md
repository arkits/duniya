# Asuri Simhika, the Shadow-Eating Sovereign

Press **8** to enter Mumbai Port. Move with **WASD**. Use **J** or click within reach to cut a seal. Dodge a wave with **O** or **Q** as it reaches you to break two seals. Use **A** or **D** to choose the dodge direction. When all six seals are gone, land three-hit combos. Watch for the second wave below half health. Press **1** to return to Fort.

[Opening stance](simhika.jpg) · [Shadow wave release](simhika-release.jpg)

The [runtime model](../src/arenas/docks/boss.ts) is assembled in Three.js. The elevation uses the supplied 2000 × 1125 composition with the centreline at x = 1000 and the waterline at y = 950. [Sculpt helpers](../src/arenas/docks/sculpt.ts) change those coordinates to the model's local space. The arm chains carry four crescent blades and two spell sockets. The player uses the existing character rig, with a separate curved blade and trail.

## Texture sources

The built-in imagegen tool generated these six textures using the supplied Simhika dockyard image as reference. The WebP versions retain the full source dimensions. The vortex has an alpha channel. The costume uses a black matte keyed at load time. The engraved metal is shared with the [temple arena](../public/arenas/temple/metal.webp).

### [face.webp](../public/arenas/docks/face.webp)

> Image one is design reference for Asuri Simhika. Generate a square front projection texture for the face of this adult Indian shadow queen, a lifelike AAA game sculpt. Fill the square completely with her face, chin at bottom, forehead at top, temples touching side edges. Orthographic, square-on, perfectly symmetrical, looking directly forward. Beautiful imposing angular features, lavender-grey desaturated purple skin, high cheekbones, intense small brilliant glowing lilac eyes with white pupils surrounded by dark kohl smoky purple makeup, dark arched brows, straight elegant nose, full closed dark plum black lips, cold imperious gaze, delicate dark branching vein markings over temples. Fine skin texture and soft chiaroscuro, soft neutral frontal light. No jewelry, no crown, no hair, no ears, no background, no text.

### [regalia.webp](../public/arenas/docks/regalia.webp)

> Image one is design reference. Create a square orthographic front-view texture atlas for the Indian shadow queen's antique brass costume, 4 equal quadrants on pure pitch black background. NO characters, skin, bodies, mannequin, text, borders or labels. Every item centered and large, extends nearly to edges of its own quadrant. Upper left quadrant: the tall symmetrical intricate pointed golden crown tiara with a long single center spire, small amethyst center stone, filigree and smaller pointed wings on sides, WITHOUT horns. Upper right quadrant: the full upper bodice with a wide gold ceremonial round neck collar, a fitted midnight black purple V shaped wrap top and many hanging gold necklaces, coin pendants. Lower left quadrant: the wide ornate ornate gold belt girdle, rich large pointed central gold paisley buckle and dangling chain and coin details with layered pointed loincloth armored panel tapering down from center. Lower right quadrant: one flared upturned pointed Indian shoulder pauldron made of stepped tiers of gold with ornate engraved patterns. Extremely intricate cinematic photorealistic game material, dark tarnished metals, engraved tiny flowers, bright warm gold edges and dark grooves, deep occlusion. Straight frontal view.

### [silk.webp](../public/arenas/docks/silk.webp)

> Image one is reference. Create ONE seamless full bleed square texture of the deep purple, almost black silk of the shadow queen's torn skirt. Top down flat view of subtle long vertical draped folds of black indigo and muted plum silk, faint worn antique Indian tone-on-tone brocade paisley patterns, wispy dark frayed thread details. Realistic, richly tactile with satin highlights, shadow in folds. Entire image is fabric, no edges, borders, text, objects or people.

### [port.webp](../public/arenas/docks/port.webp)

> Image one is visual reference. Generate ONE flat wide landscape 2.4:1 texture map, orthographic straight on view of just the entire corrugated steel long SIDE of a weathered blue grey freight shipping container, cropped exactly to the edges, no surroundings. Regular narrow vertical steel corrugations with fine bright edges and recessed shadows, about 40. Thin horizontal metal rail along top and bottom. Muted steel blue-gray paint, gritty rust flecks, chipped paint edges, rain streaks, a small faded off-white stencil "MUMBAI PORT TRUST" and "INMU 370412" near the upper right corner. Photoreal AAA game environment, overcast diffuse lighting. No perspective, no doors, no background, no people.

### [sky.webp](../public/arenas/docks/sky.webp)

> Create a wide 2.4:1 panoramic texture of JUST the moody monsoon dusk storm cloud sky from the reference, distant soft roiling slate indigo grey cloud layers opening to pale mauve light along the entire bottom horizon, dramatic but subtle and luminous. Top third dark blue grey, middle muted purple-grey, bottom pinkish lavender-grey. Cinematic realistic game sky, full bleed. Only clouds, NO sun, land or water, lightning, buildings, figures or UI.

### [vortex.webp](../public/arenas/docks/vortex.webp)

> Image one is reference. Make a single square visual effects texture of one of the shadow vortex spells above her hands. One round swirling black hole of midnight inky smoke with small bright purple violet plasma energy in the center, like a whirlpool of black feathered curving wispy brushstrokes spiraling inwards to an ultraviolet heart. Detailed delicate billows and debris splintering off into space. Straight front view. Dramatic realistic cinematic dark fantasy magic spell. Isolated on a fully TRANSPARENT background, the outer wisps fade to transparency before edges. No hands, characters or environment, no graphics.
