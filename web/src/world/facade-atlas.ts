import * as T from "three";

// Keep both sheets square so the handheld texture cap gives each design
// the same number of pixels. Fort clones the transforms, sharing uploads.
let atlases: Promise<T.Texture<HTMLImageElement>[]> | undefined;
export function facadeAtlases() {
  return (atlases ??= Promise.all(
    ["/facades.webp", "/facades-2.webp"].map(async (path) => {
      const map = await new T.TextureLoader().loadAsync(path);
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 8;
      return map;
    }),
  ));
}
