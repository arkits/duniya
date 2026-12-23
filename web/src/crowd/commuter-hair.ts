// The Fort commuters wear the haircuts of the crowd (hair.ts) on their own
// rig: strips combed over the head they share, bound to its bone.
import * as T from "three";
import { patchShader } from "../render/patch-shader.ts";
import { PIECES } from "./crowd-outfits.ts";
import { haircuts, lightHair } from "./hair.ts";
import type { Haircut } from "./hair.ts";

/** Between the eyes and over the ears, on the rig at rest. */
const FACE = new T.Vector3(0, 1.726, 0.014);
// The skull of the rig is small under the curls it came with.
const FULLER = 0.004;

/** Close-cropped, parted, brushed back, curls. */
export const CUTS = [0, PIECES.part, PIECES.crop, PIECES.curls];

interface Hair {
  full: T.BufferGeometry;
  /** Without strips, for shadows and from afar. */
  simple: T.BufferGeometry;
}
const made = new WeakMap<T.BufferGeometry, Hair[]>(); // head -> by cut

/**
 * @param head the mesh of the head, whose skull they are combed over
 * @param old the hair it came with, for the bone it hangs from
 */
export function commuterHair(
  head: T.BufferGeometry,
  old: T.BufferGeometry,
  cut: number,
): Hair {
  let list = made.get(head);
  if (!list) made.set(head, (list = build(head, old)));
  return list[cut];
}

function build(head: T.BufferGeometry, old: T.BufferGeometry): Hair[] {
  const { position } = head.attributes,
    skull: T.Vector3[] = [];
  for (let i = 0; i < position.count; i++) {
    const p = new T.Vector3().fromBufferAttribute(position, i);
    if (p.y < 1.64) continue;
    p.sub(FACE);
    if (p.length() > 0.055) skull.push(p.multiplyScalar(1 + FULLER / 0.09));
  }
  const bone = old.attributes.skinIndex.getX(0),
    styles = haircuts(skull, false);
  const coat = styles[0];
  /** @param out m further from the head */
  const geometry = (parts: Haircut[], out = 0) => {
    const at: number[] = [],
      index: number[] = [],
      p = new T.Vector3(),
      middle = new T.Vector3(0, 0.03, 0.01);
    const strand: number[] = [];
    for (const part of parts) {
      const first = at.length / 3;
      for (const j of part.index) index.push(first + j);
      strand.push(...part.strand);
      for (let i = 0; i < part.position.length; i += 3) {
        p.fromArray(part.position, i);
        // Not at the hairline, which lies on the skin.
        const up = T.MathUtils.smoothstep(p.y, 0.03, 0.09);
        p.addScaledVector(p.clone().sub(middle).normalize(), out * up);
        at.push(...p.add(FACE).toArray());
      }
    }
    const g = new T.BufferGeometry(),
      count = at.length / 3,
      joints = new Uint8Array(count * 4),
      weights = new Float32Array(count * 4);
    for (let i = 0; i < count; i++) {
      joints[i * 4] = bone;
      weights[i * 4] = 1;
    }
    g.setIndex(index);
    g.setAttribute("position", new T.Float32BufferAttribute(at, 3));
    g.setAttribute("strand", new T.Float32BufferAttribute(strand, 2));
    g.setAttribute("skinIndex", new T.BufferAttribute(joints, 4));
    g.setAttribute("skinWeight", new T.BufferAttribute(weights, 4));
    g.computeVertexNormals();
    // Lit by the roundness of the head, as in roundHair().
    const n = g.attributes.normal,
      flat = new T.Vector3();
    middle.add(FACE);
    for (let i = 0; i < count; i++) {
      p.fromBufferAttribute(g.attributes.position, i).sub(middle).normalize();
      flat.fromBufferAttribute(n, i);
      if (flat.dot(p) < 0) flat.negate();
      p.lerp(flat, 0.28).normalize();
      n.setXYZ(i, p.x, p.y, p.z);
    }
    return g;
  };
  return CUTS.map((mask) => {
    const strips = styles.slice(1).filter((cut) => cut.mask === mask);
    return {
      full: geometry([coat, ...strips]),
      simple: geometry([coat], mask ? 0.012 : 0),
    };
  });
}

/**
 * For the material of the hair.
 * @param grey 0 to 1
 * @param seed 0 to 1, tells people of the same cut apart
 */
export function strandShader(
  shader: T.WebGLProgramParametersWithUniforms,
  { grey, seed, wavy }: { grey: number; seed: number; wavy: boolean },
) {
  shader.uniforms.hairLook = { value: new T.Vector3(grey, +wavy, seed) };
  shader.vertexShader =
    "attribute vec2 strand;varying vec2 vStrand;\n" +
    patchShader(shader.vertexShader, [
      "#include <begin_vertex>",
      "#include <begin_vertex>\n vStrand=strand;",
    ]);
  shader.fragmentShader =
    "varying vec2 vStrand;uniform vec3 hairLook;\n" +
    patchShader(shader.fragmentShader, [
      "#include <color_fragment>",
      `#include <color_fragment>
      diffuseColor.rgb=hairStrands(vStrand.x,vStrand.y,hairLook.x,hairLook.y,hairLook.z);`,
    ]);
  lightHair(shader, "true");
}
