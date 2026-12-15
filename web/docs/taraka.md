# Asuri Taraka

Press **5** to enter the flooded temple. Move into reach and use **J** or click to swing. **O** and **Q** dodge. Press **1** to return to Fort.

[Reference art](mocks/Gemini_Generated_Image_fdtyzofdtyzofdty%20%281%29.jpeg) · [In-game capture](taraka.jpg)

The game uses the body, skeleton and five actions from [taraka.glb](../public/arenas/temple/taraka.glb). [The runtime model](../src/arenas/temple/boss.ts) replaces the original accessory meshes and adds the third pair of arms. View the assembled model in the game. The GLB alone shows the original four-arm rig.

## Texture sources

Generated with the built-in imagegen tool using the reference above. The six WebP files are local game assets. The regalia atlas uses black as a matte. Its projection coordinates in [regalia.ts](../src/arenas/temple/regalia.ts) are expressed on a 1254-unit square, independent of the stored resolution.

### [face.webp](../public/arenas/temple/face.webp)

> Use image 1 as reference. Isolate and enlarge ONLY Asuri Taraka's beautiful imposing adult blue demon queen FACE as a square orthographic FRONT PROJECTION TEXTURE for a 3D sculpt. Fill frame edge to edge with the face, square-on, perfectly symmetrical, face straight upright, gaze forward, chin near bottom edge, forehead to top, cheeks reaching edges. Crop out all crown, horns, ears, hair, costume and jewelry. Dark slate indigo blue skin, intense threatening expression, luminous scarlet eyes beneath sharp black arched angled brows, high sculpted cheekbones, straight nose, full closed dark aubergine lips, angular chin, elegant red curving ritual fine line tattoos across temples and cheeks, glowing vertical ruby third eye. Cinematic realistic AAA game character, fine pores, crisp microdetail, soft frontal neutral studio light, soft occlusion. Square. No text, no graphics.

### [regalia.webp](../public/arenas/temple/regalia.webp)

> Image 1 is reference. Generate an orthographic costume texture sheet for the boss in this picture. Square 1:1 image, four equal square quadrants against solid black. NO borders, no text, NO people, NO bodies. Each quadrant shows one iconic item in straight front elevation, symmetrical, separate, occupying its whole square. Top LEFT: the complete tall pointed symmetrical filigree antique GOLD CROWN with a ruby, central spire and sweeping wings, WITHOUT horns, just crown. Top RIGHT: the complete deep wine-red silk and gold armoured fitted bodice with ornate gold-trimmed V neckline, ornate jewelled center clasp, Indian layered gold necklaces, draped fine chains. Bottom LEFT: ornate layered crimson silk hip sash with ornate gold jeweled girdle belt, festooned hanging traditional Indian gold chains and a long ornate brocaded central loincloth tab panel tapering to point. Bottom RIGHT: one pointed convex antique gold ornate pauldron shield, repoussé relief swirling floral motifs with a central ruby stud. Extremely fine material realism, tarnished hammered metal, dark engraved grooves, raised pale warm gold edges, faceted crimson stones. AAA high detail photoreal game texture baking, evenly lit. No mannequin or skin.

### [metal.webp](../public/arenas/temple/metal.webp)

> Use the provided image as reference for a fantasy game material. Make ONE square seamless PBR texture of engraved darker antique silver steel. Dense delicate curling damascene vine floral scrollwork and tiny gold inlays on the entire surface of the metal like the ornate enchanted axe in the game screenshot. Dark tarnished grooves, finely scratched bright brushed silver details along raised edges, ornate Indian metalwork. Even diffuse light, orthogonal, no distinct objects or edges, evenly distributed detail. No text or symbols, no borders.

### [stone.webp](../public/arenas/temple/stone.webp)

> Extract the style of the ancient cave temple stone from image 1. Generate a single square photorealistic seamless TILEABLE PBR base color texture map of weathered rough hewn warm grey basalt stone surface. One continuous large solid stone with chipped granular stone, lighter worn mottling, small erosion pits, dark crevices, tiny sparse lichen. Top down orthogonal flat even diffuse illumination, fine grainy high frequency detail. NO lettering, joints, bricks, patterns, drawings, carvings, lighting gradient, or perspective.

### [relief.webp](../public/arenas/temple/relief.webp)

> Image 1 as reference. Generate a single square PBR surface texture of the dark weathered basalt stone carving for an Indian rock-cut temple pillar, one ornate Hindu stone relief panel. Flat orthographic frontal view, fills the entire square with NO surrounding space. A central large stylized lotus rosette mandala with intricate petals and four corner curling vine scrolls, narrow geometric worn stone border, deep cut shadows in grooves. Same muted warm grey-brown weathered coarse stone and pits and worn chipped edges as in the reference, subtle grime. Gentle diffuse light from above highlighting chiseled edges. Realistic archaeological detail, AAA photogrammetry. No perspective, no text.

### [fire.webp](../public/arenas/temple/fire.webp)

> Make a single vertical high detail realistic burning torch flame texture for a game, matching the style of the fire on pillars in image 1. ONLY the isolated fire against pure pitch BLACK #000000, no objects, no torch base, no context or environment, no text. One wild, bright, forking twisting flame with intensely realistic detailed translucent licking ribbons of fire, white-hot core at bottom center, yellow gold, orange wisps, a few tiny sparks, dark edges fading out to pure black on all sides, slight upwards drift. Portrait 2:3, centered.
