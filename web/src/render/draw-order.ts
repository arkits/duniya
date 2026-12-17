// Solid things are drawn shader by shader.
//
// three sorts them by material alone, so a street of 1,200 draws went back and
// forth between its shaders some 400 times, and each change sets the camera,
// the lights, the fog and the textures again.
import type { Material, WebGLRenderer } from "three";

type Item = Parameters<
  NonNullable<Parameters<WebGLRenderer["setOpaqueSort"]>[0]>
>[0] & { materialVariant?: number }; // skinned, instanced and so on

const PROGRAM = Symbol("program");
type Marked = Material & { [PROGRAM]?: number };

export function drawByProgram(renderer: WebGLRenderer) {
  const { properties } = renderer;
  // Looked up once. If a material changes shaders later, those it shared the
  // old one with nearly always follow, and any order draws the same picture.
  function program(material: Marked) {
    const known = material[PROGRAM];
    if (known !== undefined) return known;
    const { currentProgram } = properties.get(material) as {
      currentProgram?: { id: number };
    };
    if (!currentProgram) return -1; // not drawn yet
    return (material[PROGRAM] = currentProgram.id);
  }
  renderer.setOpaqueSort((a: Item, b: Item) => {
    if (a.groupOrder !== b.groupOrder) return a.groupOrder - b.groupOrder;
    if (a.renderOrder !== b.renderOrder) return a.renderOrder - b.renderOrder;
    if (a.material !== b.material)
      return (
        program(a.material) - program(b.material) ||
        a.material.id - b.material.id
      );
    return (
      (a.materialVariant ?? 0) - (b.materialVariant ?? 0) ||
      a.z - b.z ||
      a.id - b.id
    );
  });
}
