import type { IUniform, Texture, Vector3 } from "three";

/** Uniforms by name, as onBeforeCompile and ShaderMaterial take them. */
export type Uniforms = Record<string, IUniform>;

/** What the Tempest arena's sky, sea and promenade share. */
export type Storm = {
  time: { value: number };
  flash: { value: number };
  flashDir: { value: Vector3 };
  surge: { value: number };
  bossPos: { value: Vector3 };
  cloudMap: { value: Texture<HTMLImageElement> };
  whitecaps: { value: Texture<HTMLImageElement> };
  coast: { value: Vector3 };
};
