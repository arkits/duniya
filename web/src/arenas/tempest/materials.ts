import * as T from "three";

// Define regions in the atlas's design coordinates. Give the tiling skin
// and metal their own borders so mipmaps never sample an adjacent panel.
function region(
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  cut = false,
) {
  const c = document.createElement("canvas");
  c.width = Math.round((image.width * w) / 390);
  c.height = Math.round((image.height * h) / 390);
  const ctx = c.getContext("2d")!;
  ctx.drawImage(
    image,
    (-x * c.width) / w,
    (-y * c.height) / h,
    (390 * c.width) / w,
    (390 * c.height) / h,
  );
  if (cut) {
    const pixels = ctx.getImageData(0, 0, c.width, c.height),
      p = pixels.data;
    for (let i = 0; i < p.length; i += 4)
      p[i + 3] = (Math.max(p[i], p[i + 1], p[i + 2]) - 6) * 30;
    ctx.putImageData(pixels, 0, 0);
  }
  const t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export async function loadStormMaps() {
  const loader = new T.TextureLoader();
  const maps: Record<string, T.Texture<any>> = {};
  await Promise.all(
    [
      "visage",
      "cuirass",
      "monsoon",
      "surf",
      "seawall",
      "breaker",
      "steel",
      "facade",
    ].map(async (n) => {
      const map = await loader.loadAsync("/arenas/tempest/" + n + ".webp");
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 4;
      maps[n] = map;
    }),
  );
  const atlas = maps.cuirass.image;
  maps.torso = region(atlas, 0, 0, 195, 174);
  maps.hide = region(atlas, 198, 2, 189, 179);
  maps.metal = region(atlas, 200, 191, 184, 191);
  maps.skirt = region(atlas, 2, 183, 191, 206, true);
  for (const map of [maps.hide, maps.metal, maps.monsoon])
    map.wrapS = map.wrapT = T.MirroredRepeatWrapping;
  for (const map of [maps.surf, maps.seawall, maps.facade, maps.steel])
    map.wrapS = map.wrapT = T.RepeatWrapping;
  return maps;
}

// Mapped relief with a little of the sky's diffuse bounce baked into the albedo.
export function relief(
  map: T.Texture,
  light = 0.27,
  metalness = 0.12,
  roughness = 0.44,
) {
  return new T.MeshStandardMaterial({
    map,
    bumpMap: map,
    bumpScale: 0.014,
    emissiveMap: map,
    emissive: 0xffffff,
    emissiveIntensity: light,
    roughness,
    metalness,
    side: T.DoubleSide,
  });
}
