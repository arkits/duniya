import * as T from "three";
import { windMaterial } from "../render/breeze.ts";
import { shineThrough } from "../render/leaf-light.ts";
import { patchShader } from "../render/patch-shader.ts";
import { POLE, seeThrough } from "../render/see-through.ts";

const V = T.Vector3;
const tau = 2 * Math.PI;
const offset = (a: number, r: number, y: number) =>
  new V(Math.cos(a) * r, y, Math.sin(a) * r);

// Cultivated avenue trees of south Mumbai. Heights and spreads are for
// pruned specimens, measured in metres from the soil to the outer branches.
/** How a species grows: metres, and the tile of its leaves in the atlas. */
interface Species {
  spread: number;
  height: number;
  fork: number;
  girth: number;
  tile: number;
  greens: number[];
  flowers?: number[];
}
const species: Record<string, Species> = {
  rain: {
    spread: 3.85,
    height: 5.7,
    fork: 1.95,
    girth: 0.29,
    tile: 0,
    greens: [0x477541, 0xa7be54],
  },
  gulmohar: {
    spread: 3.28,
    height: 5.5,
    fork: 2.15,
    girth: 0.22,
    tile: 2,
    greens: [0x478044, 0xb0ca50],
    flowers: [0xc92d1c, 0xff7829],
  },
  badam: {
    spread: 2.32,
    height: 6.9,
    fork: 2.55,
    girth: 0.21,
    tile: 1,
    greens: [0x36644a, 0x9dbb49],
  },
  copperpod: {
    spread: 2.55,
    height: 6.75,
    fork: 2.45,
    girth: 0.24,
    tile: 0,
    greens: [0x386b41, 0x8fa749],
    flowers: [0xffac0c, 0xffe14a],
  },
};

// Share the texture uploads between Fort and Apollo Bunder.
let shared;
export function treeMaterials() {
  if (typeof document === "undefined") return Promise.resolve(materials());
  const loader = new T.TextureLoader();
  shared ??= Promise.all(
    ["/bark.jpg", "/sprays.png"].map(async (path) => {
      const texture = await loader.loadAsync(path);
      texture.colorSpace = T.SRGBColorSpace;
      texture.anisotropy = 4;
      return texture;
    }),
  ).then(([bark, sprays]) => materials(bark, sprays));
  return shared;
}

function materials(
  bark?: T.Texture<HTMLImageElement>,
  sprays?: T.Texture<HTMLImageElement>,
) {
  if (bark) bark.wrapS = bark.wrapT = T.RepeatWrapping;
  const foliage = new T.MeshStandardMaterial({
    map: sprays ?? null,
    vertexColors: true,
    side: T.DoubleSide,
    alphaTest: 0.36,
    roughness: 0.92,
  });
  foliage.onBeforeCompile = (shader) => {
    shader.fragmentShader = patchShader(
      shader.fragmentShader,
      // Lit by which way the tuft faces, whichever side of a card shows.
      [
        "#include <normal_fragment_maps>",
        "#include <normal_fragment_maps>\nnormal *= faceDirection;",
      ],
      // Let a little of the sky fill through thin leaves on the shaded side.
      [
        "#include <lights_fragment_end>",
        `#include <lights_fragment_end>
         reflectedLight.indirectDiffuse += diffuseColor.rgb * 0.12;`,
      ],
    );
  };
  shineThrough(foliage);
  return {
    bark: seeThrough(
      new T.MeshStandardMaterial({
        map: bark ?? null,
        bumpMap: bark ?? null,
        bumpScale: 0.055,
        vertexColors: true,
        roughness: 0.96,
      }),
      POLE,
    ),
    foliage: windMaterial(foliage),
  };
}

function meshData() {
  const positions: number[] = [],
    uvs: number[] = [],
    colors: number[] = [],
    indices: number[] = [],
    flex: number[] = [];
  return {
    vertex(
      p: T.Vector3,
      u: number,
      v: number,
      color: Iterable<number>,
      bend?: number,
    ) {
      if (bend !== undefined) flex.push(bend);
      positions.push(...p);
      uvs.push(u, v);
      colors.push(...color);
      return positions.length / 3 - 1;
    },
    quad(a: number, b: number, c: number, d: number) {
      indices.push(a, b, c, a, c, d);
    },
    geometry() {
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(uvs, 2));
      g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      if (flex.length)
        g.setAttribute("flex", new T.Float32BufferAttribute(flex, 1));
      g.setIndex(indices);
      g.computeVertexNormals();
      return g;
    },
  };
}

export function treeGeometry(name: string, seed: number) {
  const spec = species[name];
  const tiered = name === "badam";
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const range = (lo: number, hi: number) => lo + (hi - lo) * random();
  const bark = meshData(),
    foliage = meshData();
  const tint = ([a, b]: T.ColorRepresentation[], t: number) =>
    new T.Color(a).lerp(new T.Color(b), t);

  // Sweep fluted rings along a limb. Transport the radial axis around bends
  // so the bark grain follows the wood, including the exposed root flare.
  function limb(points: T.Vector3[], radii: number[], sides: number) {
    let radial = new V(1, 0, 0),
      distance = 0;
    for (const [k, p] of points.entries()) {
      const axis = (points[k + 1] ?? p)
        .clone()
        .sub(points[k - 1] ?? p)
        .normalize();
      const across = new V().crossVectors(axis, radial).normalize();
      radial = new V().crossVectors(across, axis);
      if (k) distance += p.distanceTo(points[k - 1]);
      for (let i = 0; i <= sides; i++) {
        const a = (tau * i) / sides;
        const ridge =
          Math.sin(5 * a + k * 0.32) + 0.4 * Math.sin(8 * a - k * 0.21);
        const width = radii[k] * (1 + 0.085 * ridge);
        const q = p
          .clone()
          .addScaledVector(radial, width * Math.cos(a))
          .addScaledVector(across, width * Math.sin(a));
        const light =
          (0.96 + 0.14 * ridge) * (0.54 + 0.46 * Math.min(1, p.y * 2));
        const j = bark.vertex(
          q,
          (i / sides) * Math.max(0.1, radii[0] * 3),
          distance * 0.59,
          [light, light, light],
        );
        if (i && k) bark.quad(j - sides - 2, j - sides - 1, j, j - 1);
      }
    }
  }

  // Bend each spray over its midrib and vary its roll. Tile roots coincide
  // with the twig, even on the drooping outer edge of a crown.
  function spray(
    base: T.Vector3,
    angle: number,
    rise: number,
    length: number,
    tile: number,
    color: T.Color,
  ) {
    const forward = offset(angle, 1, rise).normalize();
    const across = offset(angle + Math.PI / 2, 1, 0).applyAxisAngle(
      forward,
      range(-1.15, 1.15),
    );
    const width = length * range(0.35, 0.55);
    for (const v of [0, 0.5, 1]) {
      const mid = base.clone().addScaledVector(forward, length * v);
      if (v === 0.5) mid.y += length * 0.095;
      const tone = color.clone().multiplyScalar(0.68 + 0.48 * v);
      for (const u of [0, 1]) {
        const p = mid.clone().addScaledVector(across, (2 * u - 1) * width);
        const j = foliage.vertex(
          p,
          ((tile % 2) + u) / 2,
          (1 - Math.floor(tile / 2) + v) / 2,
          tone,
          length * 0.095 * v * v,
        );
        if (v && u) foliage.quad(j - 3, j - 2, j, j - 1);
      }
    }
  }

  function tuft(bud: T.Vector3, azimuth: number, flowering: boolean) {
    const light = T.MathUtils.clamp(bud.y / spec.height - 0.5, 0, 0.55);
    for (let i = 0; i < 6; i++) {
      const russet = tiered && random() < 0.055;
      const color = russet
        ? new T.Color(0xc26632)
        : tint(spec.greens, light + range(-0.12, 0.45));
      const size = name === "gulmohar" ? 0.93 : 0.82;
      spray(
        bud,
        azimuth + 2.4 * i,
        range(-0.73, tiered ? 0.6 : 1.12),
        range(0.46, size),
        spec.tile,
        color,
      );
    }
    if (flowering) {
      for (let i = 0; i < 4; i++) {
        const color = tint(spec.flowers!, random()).multiplyScalar(1.85);
        spray(
          bud,
          azimuth + 2.4 * i,
          range(0.35, 1.9),
          range(0.48, 0.88),
          3,
          color,
        );
      }
    }
  }

  const { girth, fork, height, spread } = spec;
  const lean = range(0, tau);
  const trunk = [
    new V(0, -0.07, 0),
    new V(0, 0.27, 0),
    offset(lean, 0.09, fork * 0.54),
    offset(lean + 0.75, range(0.14, 0.38), fork),
  ];
  const widths = [girth * 1.68, girth * 1.19, girth, girth * 1.1];
  const levels = tiered ? 4 : 3;
  for (let i = 1; i < levels; i++) {
    const rise = tiered ? 1.42 : (height - fork) * 0.32;
    trunk.push(
      trunk
        .at(-1)!
        .clone()
        .add(offset(range(0, tau), tiered ? 0.12 : 0.37, rise)),
    );
    widths.push(girth * (1 - i / levels));
  }
  limb(trunk, widths, 18);
  for (let i = 0; i < 8; i++) {
    const a = (i * tau) / 8 + range(-0.21, 0.21);
    limb(
      [
        trunk[1].clone().lerp(trunk[2], 0.49),
        offset(a, girth * 0.98, 0.3),
        offset(a + 0.15, girth * 1.45, 0.09),
        offset(a, range(0.66, 0.97), -0.04),
      ],
      [0.12, 0.12, 0.095, 0.025],
      7,
    );
  }

  // Almond grows in horizontal whorls. The others fan out, with a lower
  // umbrella on the rain tree and an upright centre on the copperpod.
  for (let level = 0; level < levels; level++) {
    const count = tiered ? 5 : [5, 5, 3][level];
    for (let i = 0; i < count; i++) {
      const start = trunk[3 + level].clone();
      if (level + 1 < levels) start.lerp(trunk[4 + level], (0.71 * i) / count);
      const a = (tau * i) / count + level * 2.4 + range(-0.3, 0.3);
      const r =
        spread * (1 - level * (tiered ? 0.2 : 0.33)) * range(0.78, 1.08);
      const y = tiered
        ? trunk[3 + level].y + range(0.32, 0.6)
        : height -
          (2 - level) * (name === "copperpod" ? 1.13 : 0.61) +
          range(-0.45, 0.42);
      const end = offset(a, r, y);
      const bend = start
        .clone()
        .lerp(end, 0.42)
        .add(
          offset(
            a + 1.57,
            range(-0.52, 0.52),
            tiered ? 0.05 : range(-0.14, 0.49),
          ),
        );
      const elbow = bend
        .clone()
        .lerp(end, 0.53)
        .add(offset(a - 1.57, range(-0.25, 0.25), -0.13));
      const radius = widths[3 + level] * range(0.39, 0.58);
      const curve = new T.CatmullRomCurve3([start, bend, elbow, end]);
      limb(
        curve.getPoints(6),
        [radius, radius * 0.83, radius * 0.7, 0.051, 0.039, 0.027, 0.015],
        9,
      );
      for (let j = 0; j < (tiered ? 4 : 6); j++) {
        const from = j === 0 ? bend : j < 3 ? elbow : end;
        const az = a + j * 2.4;
        const tip = from
          .clone()
          .add(
            offset(az, range(0.43, 1.08), range(0.06, tiered ? 0.26 : 0.89)),
          );
        const joint = from
          .clone()
          .lerp(tip, 0.55)
          .add(offset(az + 1.57, 0.095, -0.055));
        limb([from, joint, tip], [0.034, 0.023, 0.009], 5);
        const flowers =
          spec.flowers && random() < (name === "gulmohar" ? 0.62 : 0.34);
        for (let k = 0; k < 3; k++) {
          const origin = k ? tip : joint;
          const angle = az + k * 2.4;
          const bud = origin
            .clone()
            .add(offset(angle, range(0.21, 0.56), range(-0.14, 0.41)));
          limb([origin, bud], [0.013, 0.004], 4);
          tuft(bud, angle, (flowers && random() < 0.8) as boolean);
        }
      }
    }
  }
  return {
    bark: bark.geometry(),
    foliage: rounded(foliage.geometry(), height),
  };
}

/** Turn the normals of loose cards out of the crown they belong to. */
function rounded(leaves: T.BufferGeometry, height: number) {
  const { position, normal } = leaves.attributes,
    heart = new V(0, height * 0.62, 0),
    out = new V(),
    own = new V();
  for (let i = 0; i < position.count; i++) {
    out.fromBufferAttribute(position, i).sub(heart).normalize();
    own.fromBufferAttribute(normal, i);
    if (own.dot(out) < 0) own.negate();
    out.addScaledVector(own, 0.45);
    out.y += 0.2;
    out.normalize();
    normal.setXYZ(i, out.x, out.y, out.z);
  }
  return leaves;
}

export function palmFrond() {
  const frond = new T.PlaneGeometry(1, 1, 4, 13),
    a = frond.attributes.position;
  const flex = [];
  for (let i = 0; i < a.count; i++) {
    const t = 0.5 - a.getY(i);
    flex.push(0.46 * t * t);
    frond.attributes.uv.setXY(i, t, a.getX(i) + 0.5);
    a.setXYZ(
      i,
      a.getX(i),
      t * 1.19 - t * t * 1.6 - Math.abs(a.getX(i)) * 0.18,
      t,
    );
  }
  frond.setAttribute("flex", new T.Float32BufferAttribute(flex, 1));
  frond.computeVertexNormals();
  return frond;
}
