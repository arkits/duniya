import * as T from "three";

// Fort and the streamed districts share one upload. Fort's individual
// materials clone the UV transform but keep this same Texture.source.
let atlas: Promise<T.Texture<HTMLImageElement>> | undefined;
export function facadeAtlas() {
  return (atlas ??= new T.TextureLoader()
    .loadAsync("/facades.webp")
    .then((map) => {
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 8;
      return map;
    }));
}
