# Asura Vritra

Press **6** to enter Marine Drive. Click or press **J** to cast lightning. Every sixth successful hit releases the stored charge. Use **Q** or **O** to dash out of a strike and **Space** to jump a wave. Press **C** to switch heroes and **1** to return to Fort.

[Reference art](mocks/Gemini_Generated_Image_fdtyzofdtyzofdty%20%282%29.jpeg) · [In-game capture](vritra.jpg)

## Model and effects

The [runtime model](../src/arenas/tempest/titan.js) uses the skeleton and five animation clips from [vritra.glb](../public/arenas/tempest/vritra.glb). The GLB on its own contains the original proxy mesh. Play the scene to see the sculpted head, horn pairs, wind-driven locks, torso, kilt, and five visible arms. The extra arm reaches the second grip on the moving trident. The upper hands and both weapon tips supply the lightning anchors.

The [seafront](../src/arenas/tempest/environment.js) uses a displaced ocean with drifting whitecaps, wet pavement, instanced apartment blocks, and animated spray. The storm grade only applies while the arena is active. The [player blade](../src/arenas/tempest/weapon.js) uses the same hand posing and swing trail as the temple axe.

## Texture sources

The built-in imagegen tool generated eight individual images from the reference above. The WebP files load locally. The cuirass atlas contains Vritra's torso, skin, torn kilt and chased bronze. [The texture loader](../src/arenas/tempest/materials.js) splits them before generating mipmaps.

### [visage.webp](../public/arenas/tempest/visage.webp)

> Use this image as reference for the adult blue monster Vritra. Isolate and enlarge ONLY the face as a square frontal projection texture for a sculpted 3D game boss. Straight on, symmetrical, fill the frame edge to edge with face. Exactly the same mythical ferocious snarling adult Indian sea demon, chiseled weathered deep blue teal slate skin, furrowed pointed brows, glowing ice blue eyes, sharp cheekbones, broad low nose, bared wet ivory fangs, wide open roaring mouth, black moustache and scruffy black beard framing the mouth. Radiant small white blue diamond jewel centred on forehead. Crown, horns, ears, neck, and most beard cropped OUT. Frame from forehead at top edge to chin at bottom edge, temples touch both sides. Photorealistic extremely detailed AAA game character, sharp micro detail, diffuse cool frontal lighting. No text.

### [cuirass.webp](../public/arenas/tempest/cuirass.webp)

> Use image as reference for the imposing blue sea titan Vritra. Square UV texture atlas of isolated anatomical and costume surface details, orthographic straight-on front elevation. Four equally sized squares on pure black without borders or text. Upper LEFT quadrant: the very muscular bare teal-blue pectorals and 8-pack abdominal muscles of this gigantic male sea titan from collarbones to waist, with the same antique angular bronze collar necklace, no head, no arms, no beard. Upper RIGHT: close-up texture of rough worn wet blue-grey teal sea monster skin with pores, mottling, veins and faint subtle cyan lightning fissures, fills quadrant. Lower LEFT: Vritra's deep blue and black layered ripped silk loincloth hanging from bronze battle belt with large pointed overlapping intricately engraved bronze triangular central panels, gold borders, torn hem. Lower RIGHT quadrant: a square flat panel of ornate deep-relief engraved antique bronze with concentric swirling Indian vine motifs and aged blue verdigris, fills the quadrant. Authentic realistic AAA character material detail, diffuse light, dark grooves, wet highlights, same palette and style as reference. No text, no UI.

### [monsoon.webp](../public/arenas/tempest/monsoon.webp)

> Using image as a reference extract ONLY the storm cloud sky high above Marine Drive. Fill entire 16:9 widescreen image edge to edge with SKY. Layers and billowing foaming swirls of blue black and dark slate monsoon storm clouds, dramatically lit from within behind the clouds by cold desaturated silver blue light in upper middle, darker at edges. Distant bottom 15% of frame paler grey blue atmospheric storm haze. Highly detailed realistic fine-grained cinematic photograph, brooding, dramatic hurricane. NO sea, no city, no objects, no people or monsters, NO horizon, no lightning bolts, no stars, no moon, no rain streaks, no text, no HUD.

### [surf.webp](../public/arenas/tempest/surf.webp)

> Create a single square seamless tileable PBR albedo map of the stormy Arabian Sea surface in this reference, orthographic straight DOWN top view, full bleed. Deep muted dark blue-green slate-grey water in a raging storm, realistic natural fine streaks, white caps, lacework ocean foam swirling across breaking waves, mostly dark sea water and about 20 percent foam. Photoreal AAA game ocean texture, balanced diffuse lighting, no horizon no sky no sun no reflections of objects, no text, absolutely no perspective or other objects.

### [seawall.webp](../public/arenas/tempest/seawall.webp)

> Generate one square photoreal seamless tiled PBR diffuse texture map for the damaged promenade in image 1. Straight DOWN orthographic close view of rough dark cool charcoal concrete cracked pavement. A web of irregular deep narrow large jagged branching dark cracks breaks the slab into a few large pieces with chipped edges and worn exposed fine aggregate, pebbly salt staining. Rain darkened blue-grey surface. Fine high frequency microdetail. Flat ambient evenly lit only, no highlights, no puddles, no objects no text. Fills frame.

### [breaker.webp](../public/arenas/tempest/breaker.webp)

> Using the sea spray in the image as reference, generate a wide landscape isolated VFX texture for a realistic game wave splash against a perfectly pure black background. ONLY the luminous white ocean spray flung upwards as a powerful breaking wave crashes into a wall. One low very wide large asymmetric sweeping crest of turbulent blue-white foam at bottom, spreading outward with feathery fine veils of thousands of suspended white water droplets bursting upward, fine lace, bright white tips. Preserve pure black around it on all sides. Freeze motion at peak wave splash, telephoto high speed photo, high resolution. NO scene, NO rocks, no wall, no objects, no horizon, no reflections, no sea below, no text.

### [steel.webp](../public/arenas/tempest/steel.webp)

> Extract a SINGLE surface detail map from this image for a game prop. Seamless square full-frame borderless extremely detailed blue-silver ice metal pattern with ornate symmetrical engraved mythical Indian angular foliate patterns, very fine scrolls and tiny glints of silver, faint engraved crackling cyan energy veins. Dark steel and worn polished silver with hints of etched bronze filigree. Mood inspired by Vritra's metalwork in this image, under cool light at dusk. Seamless repeat texture, no lighting gradient, even illumination. High fidelity AAA materials. Nothing else. No object shape or outline, no perspective, no writing.

### [facade.webp](../public/arenas/tempest/facade.webp)

> Use the buildings in the left of this reference only. Generate a square photorealistic seamless architectural repeating texture, orthographic front elevation of the blue grey concrete and glass apartment block facades in Mumbai, India seen here. Full bleed, no border. Exactly 9 floors and about 10 bays across, entirely fill the image, no roof, no sky, no people, road, vegetation, horizon, text or signage. Flat and square aligned to edges, seamless dark concrete balconies, deep window recesses, dark rainwashed windows, grilles, air conditioning units, exterior pipes, 12% of windows glow with warm soft light, all other windows are dark. Gritty, wet, realistic photography. Late twilight during a monsoon, same mood as reference, no visible rain in air.
