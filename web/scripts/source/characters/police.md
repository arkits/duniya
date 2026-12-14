# Apollo Bunder police textures

The built-in image generator produced the shirt atlas tiles, sleeve fabric and vehicle textures. The uniform names and vehicle registration are fictional. References include a [Mumbai Police sleeve photograph](https://www.indiatoday.in/amp/law/story/bombay-high-court-mumbai-cuffe-parade-police-station-missing-complaint-abduction-2589732-2024-08-29) and [front](https://www.flickr.com/photos/71144572%40N00/21921553449) and [rear](https://commons.wikimedia.org/wiki/File:Mumbai_Police_Mahindra_Bolero_Patrol_Car.jpg) views of Mumbai Police Boleros.

## Atlas

Resize each image to 640 × 640 and pack in row-major order in a 1280 × 1280 WebP at quality 90. The top row is Patil and Shinde. The bottom row is More and the sleeve patch. The game reads the atlas from `web/public/crowd/police.webp` with the origin at the top left. Keep the patch on white for the sleeve cutout. Its centre also supplies the cap badge.

## Shirt prompts

Use this shared text followed by one of the three endings below.

> Game PBR albedo texture, square. An orthographic dead straight-on, perfectly flat, extremely tight macro crop of the FRONT TORSO PANEL of a Mumbai police khaki duty shirt. The entire image is covered edge-to-edge in warm medium tan khaki cotton twill, NO sleeves or outer silhouette visible, NO background. From the open pointed collar at the very top edge to tucked waist just before belt at bottom. Centered straight vertical placket with small matching buttons. Two tailored symmetrical box pleated breast pockets with peaked flap and single button, each about 30% of image width, top flaps at 36% height. Crisp seam shadows, some natural soft folds, realistic cloth grain, subtle ambient occlusion, even diffuse studio lighting, no directional light. No head, no tie, no hands, no jacket, no belt, no watermark.

> On viewer LEFT just above pocket a black enamel nameplate reading "S. PATIL" in white. A blue pen clipped in viewer right pocket. Simple everyday uniform, no medals or cords.

> On viewer LEFT above pocket a slim black enamel nameplate reading "R. SHINDE" in white. Above viewer right pocket a small single horizontal row of rectangular colourful Indian service ribbons. Golden yellow braided lanyard looping from top right edge into right pocket.

> On viewer LEFT above pocket a narrow black nameplate reading "A. MORE" in white. Dark navy blue braided police lanyard from top right shoulder across to viewer right pocket. Lightly worn and sun faded khaki, gently wrinkled.

## Sleeve prompt

> Game texture. Square macro product photograph of ONE embroidered Maharashtra Police shoulder patch front view, upright, centered flat on a plain white ground. The whole navy blue patch has a rounded arched top and subtly tapers to a straight narrower bottom with softened corners. Fills 85% width and 94% height of image. Embroidered yellow Devanagari text "महाराष्ट्र" following arch above a large emblem. Emblem consists of a thick red circular ring with a thin gold inner trim enclosing a dark navy disc with a simple five pointed white outline star with white hand palm symbol at its center. Below the circle, yellow embroidered text "पोलीस". Clean dense real thread texture, diffuse light, crisp and legible. Only those two words. No fabric outside patch, no shadows, no English, no flags.

## Sleeve fabric

The built-in image generator used the existing shirt atlas as the colour and weave reference. The sleeve uses the luminance of `web/public/crowd/police-twill.webp`, tinted with each uniform's khaki. Its 448 × 672 UV layout wraps around the arm, with the elbow folds in the middle.

> Original game character PBR fabric diffuse texture. Use the reference ONLY to match the exact khaki twill material and scale of cloth creasing seen on the fronts of the police shirts. Create a single rectangular unwrapped sleeve fabric swatch filling the ENTIRE image, portrait 2:3. Plain uninterrupted tan khaki cotton everywhere. Natural irregular soft diagonal wrinkles gathered near the middle (elbow folds) and lower part of the fabric and subtle longitudinal tension lines. Mostly flat at the top for a sleeve emblem to be added later. High frequency fine woven detail, subtle ambient occlusion in creases, even tone without vignetting, orthographic, seamless horizontally. Realistic neutral diffuse soft light. NO patches, no insignia, no buttons, no words, no hems, no borders, no pockets, no garment outline, NO skin, no blank space, no other objects or backdrop. Just the continuous textile.

## Bolero panels

The [Mumbai Police Bolero rear view](https://commons.wikimedia.org/wiki/File:Mumbai_Police_Mahindra_Bolero_Patrol_Car.jpg) informed the three-colour bands, roof PA and spare cover. The built-in generator produced four maps. All four are WebP at quality 88. The side profile sets the placement of the window cut-outs and wheel arches. Keep those coordinates aligned when changing the map.

### Nose

`web/public/gateway/bolero-nose.webp` at 1152 pixels wide

> Game asset diffuse texture sheet. A dead straight front-on orthographic photograph of ONLY the painted front fascia of a white 2014 Indian Mahindra Bolero SLX rugged utility jeep. The entire wide rectangular image from edge to edge shows the full-width NOSE of this vehicle including its front bumper. Upper edge of image cuts at bonnet lip, NO visible windscreen, NO upper hood, NO roof, no tires, no ground. Bottom edge is the lower edge of the bumper. Exact bilateral symmetry. The upper 53% of image is a classic white 5-slot recessed grille with arched white slats and small chrome Mahindra oval badge at center, flanked on both sides by large clear detailed trapezoidal silver multi reflector glass headlamp assemblies and amber corner indicators. Bottom 47% is matching white molded bumper with two inset circular fog lights, central blank number plate area, black intake. Headlights off. Timeworn satin pearl-white paint, with fine road dust, light grime in recessed seams, slight scuffs at bumper corners, realistic chrome, fine mesh and lens textures. Professional photogrammetry even natural soft lighting. No words, no number plate, no extra objects. 2.25:1 landscape composition, crop tight with zero margins.

### Side panels

`web/public/gateway/bolero-side.webp` at 1792 pixels wide

> Realistic seamless game asset albedo, wide panoramic orthographic 2.6:1 side elevation of a white 2014 Indian Mahindra Bolero SLX utility vehicle, FRONT POINTS LEFT. Show the EXACT entire side in strict profile, perfectly parallel to camera, level wheels, no foreshortening, no front or rear face visible. Plain flat neutral charcoal grey background. Body fills whole frame horizontally, bumper to bumper. White unmarked factory paint, absolutely NO lettering, markings or stripes. Two pressed white doors on visible side, external hinges, black pull handles. Boxy high roof, three separate dark windows, rear vent, short square bonnet, characteristic angular square wheel arches and pale silver fender flares, running board. Steel rims. Side mirror removed. Used municipal SUV, light dust and faint dirty splash marks along the bottom of doors, subtle chipped edges, seams, patina, clean ivory white above. Even bright overcast, no hard sunlight, no cast shadow or reflection of surroundings. High detail sharp photogrammetry base color texture.

### Wheel

`web/public/gateway/bolero-rim.webp` at 640 pixels wide

> Square PBR game asset albedo texture, one realistic rugged used Indian jeep wheel closeup viewed straight from side (wheel face dead straight on), wheel circle fills the square corner to corner touching all four edges, no crop. Factory utilitarian 15 inch grey stamped steel Mahindra Bolero pressed steel wheel rim with 10 oval cutouts, 5 lug nuts and old axle cap, mounted in a chunky 215/75R15 black all-terrain tyre. Steel rim outer diameter about 58% of tyre diameter. Slight scratches, lightly dusty uneven warm Indian road grime, stamped rubber sidewall detail, fine ridges, molding lines, embossed letters, visible block tread at circumference, lug recesses and rim occlusion. Soft even lighting, no glare. Plain black background. No vehicle or ground, no perspective.

### Tailgate

`web/public/gateway/bolero-rear.webp` at 896 pixels wide

> Photogrammetry albedo texture for a game asset. Orthographic perfectly centered straight rear elevation of a white Indian 2014 Mahindra Bolero SLX utility vehicle. No perspective, no side panels visible. Tight square crop edge to edge on the back face of vehicle, top edge of image is roof lip, bottom edge just below white molded bumper step, NO wheels underneath, no pavement, no sky or other vehicles, no background except dark gray. Wide single rear window in black rubber gasket, crisp tailgate seams and external chrome hinges; white bumpers with some scuffs. Classic red orange and clear vertical tail lights on the outer corners of the lower body. Prominent round white painted spare wheel cover on rear door slightly to viewer RIGHT with horizontal molded ridge and exact navy text "BOLERO" across center of cover. Dusty white Indian municipal jeep paint, chips and fine dirt in seams and along lower bumper. No other lettering, no stripes, no plate numbers. Very fine detail, overcast diffuse light, no hard reflections.
