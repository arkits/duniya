import * as T from "three";
import { ownInstances, unbreakable } from "../physics/props.ts";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { Post } from "../physics/props.ts";
import type { SceneYard } from "./yard.ts";
import type { Prop } from "../physics/props.ts";

type CreateCanvas = (width: number, height: number) => HTMLCanvasElement;

// Reuse the exact curb placements from world.ts. A small chamfer along
// both exposed edges catches direct light. Narrow gaps reveal the joints.
function castKerbs(scene: T.Scene) {
  const profile = new T.Shape();
  profile.moveTo(-0.145, 0);
  profile.lineTo(0.145, 0);
  profile.lineTo(0.145, 0.169);
  profile.lineTo(0.138, 0.187);
  profile.lineTo(0.12, 0.2);
  profile.lineTo(-0.12, 0.2);
  profile.lineTo(-0.138, 0.187);
  profile.lineTo(-0.145, 0.169);
  profile.closePath();
  const edge = new T.ExtrudeGeometry(profile, {
    depth: 0.993,
    bevelEnabled: false,
  }).translate(0, 0, -0.4965);
  const blocks: [T.Matrix4, T.Color][] = [],
    frame = new T.Matrix4(),
    color = new T.Color();
  scene.traverseVisible((o) => {
    if (
      !o.isInstancedMesh ||
      !(o as T.InstancedMesh).instanceColor ||
      o.geometry.type !== "BoxGeometry" ||
      o.material.roughness !== 0.93
    )
      return;
    let keep = 0;
    for (let k = 0; k < o.count!; k++) {
      (o as T.InstancedMesh).getMatrixAt(k, frame);
      (o as T.InstancedMesh).getColorAt(k, color);
      const e = frame.elements;
      const road =
        Math.abs(e[5] - 0.2) < 0.001 && Math.abs(e[13] - 0.1) < 0.001;
      const alongX =
        Math.abs(e[0] - 1) < 0.001 && Math.abs(e[10] - 0.29) < 0.001;
      const alongZ =
        Math.abs(e[10] - 1) < 0.001 && Math.abs(e[0] - 0.29) < 0.001;
      if (road && (alongX || alongZ)) {
        const pose = new T.Matrix4().makeRotationY(alongX ? Math.PI / 2 : 0);
        const shade = 0.83 + 0.16 * Math.sin(31 * e[12] + 67 * e[14]);
        pose.setPosition(e[12], 0, e[14]);
        blocks.push([pose, color.clone().multiplyScalar(shade)]);
      } else {
        if (k !== keep) {
          (o as T.InstancedMesh).setMatrixAt(keep, frame);
          (o as T.InstancedMesh).setColorAt(keep, color);
        }
        keep++;
      }
    }
    o.count = keep;
    if (keep === 0) o.visible = false;
  });
  const kerb = new T.InstancedMesh(
    edge,
    new T.MeshStandardMaterial({ roughness: 0.76 }),
    blocks.length,
  );
  blocks.forEach(([m, c], i) => {
    kerb.setMatrixAt(i, m);
    kerb.setColorAt(i, c);
  });
  kerb.name = "FortKerbs";
  kerb.castShadow = kerb.receiveShadow = true;
  scene.add(kerb);
  return blocks.length;
}

function streetPlate(createCanvas: CreateCanvas, local: string, latin: string) {
  const canvas = createCanvas(1024, 280),
    g = canvas.getContext("2d")!;
  g.fillStyle = "#114356";
  g.fillRect(0, 0, 1024, 280);
  g.strokeStyle = "#e5e6cf";
  g.lineWidth = 7;
  g.strokeRect(12, 12, 1000, 256);
  g.fillStyle = "#fff6dc";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = 'bold 115px "Nirmala UI", "Devanagari Sangam MN", sans-serif';
  g.fillText(local, 512, 77, 932);
  g.font = "bold 91px Arial";
  g.fillText(latin, 512, 203, 934);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshStandardMaterial({
    map,
    roughness: 0.46,
    metalness: 0.17,
  });
}

const avenues = [72, 144];
const streets = [-168, -84, 0, 84, 168];
const lampColors = [0xff1004, 0xff9905, 0x00ff8f];

// Same 32 s cycle as MumbaiSurface.hlsl, including a second of all-red
// clearance between directions. Indices follow the lights from top to bottom.
export function signalAspect(axis: number, seconds: number) {
  const phase = (seconds + (axis === 0 ? 16 : 0)) % 32;
  return phase < 12 ? 2 : phase < 15 ? 1 : 0;
}

export function greenLight(
  x: number,
  z: number,
  direction: number,
  seconds: number,
) {
  return (
    !avenues.includes(x) ||
    !streets.includes(z) ||
    signalAspect(direction % 2, seconds) === 2
  );
}

// The Unreal exporter supplies its own canvas and bakes all three lens
// colours. In the browser only update instance colours on phase changes.
// `yard` (yard.ts) makes the signals breakable.
export function fitJunctions(
  scene: T.Scene,
  posts: Post[],
  createCanvas: CreateCanvas,
  animate = false,
  yard: SceneYard | null = null,
) {
  const declare = yard?.declare ?? unbreakable;
  const kerbs = castKerbs(scene);
  const groups = new Map<
    string,
    {
      geo: T.BufferGeometry;
      material: T.Material;
      items: [T.Matrix4, T.Color, Prop | null | undefined][];
    }
  >();
  const frame = new T.Object3D(),
    base = new T.Matrix4();
  const pole = new T.CylinderGeometry(1, 1, 1, 12),
    box = new T.BoxGeometry();
  const backing = new RoundedBoxGeometry(0.47, 1.24, 0.19, 2, 0.056);
  const hood = new T.CylinderGeometry(
    0.147,
    0.157,
    0.218,
    18,
    1,
    true,
    -1.91,
    3.82,
  ).rotateX(-Math.PI / 2);
  const lamp = new T.CircleGeometry(0.133, 24),
    plane = new T.PlaneGeometry();
  const iron = new T.MeshStandardMaterial({ roughness: 0.48, metalness: 0.63 });
  const enamel = new T.MeshStandardMaterial({
    roughness: 0.44,
    metalness: 0.22,
  });
  const bands = new T.MeshStandardMaterial({ roughness: 0.72 });
  const lenses = [0, 1].map((axis) => {
    const m = animate
      ? new T.MeshBasicMaterial()
      : new T.MeshStandardMaterial({ roughness: 0.19 });
    m.name = axis ? "SignalEast" : "SignalNorth";
    return m;
  });
  const labels = [
    streetPlate(createCanvas, "दादाभाई नौरोजी मार्ग", "D. N. ROAD"),
    streetPlate(createCanvas, "महात्मा गांधी मार्ग", "M. G. ROAD"),
    streetPlate(createCanvas, "फोर्ट", "FORT"),
    streetPlate(createCanvas, "बझार गेट", "BAZAR GATE"),
  ];
  function put(
    geo: T.BufferGeometry,
    material: T.Material,
    tint: number,
    x: number,
    y: number,
    z: number,
    w = 1,
    h = 1,
    d = 1,
    rx = 0,
    rz = 0,
  ) {
    const key = geo.uuid + material.uuid;
    if (!groups.has(key)) groups.set(key, { geo, material, items: [] });
    frame.position.set(x, y, z);
    frame.rotation.set(rx, 0, rz);
    frame.scale.set(w, h, d);
    frame.updateMatrix();
    groups
      .get(key)!
      .items.push([
        new T.Matrix4().multiplyMatrices(base, frame.matrix),
        new T.Color(tint),
        yard?.owner,
      ]);
  }
  function head(x: number, y: number, axis: number) {
    put(backing, enamel, 0x191e21, x, y, 0.117);
    put(box, iron, 0x494e4b, x, y, -0.018, 0.139, 1.02, 0.115);
    for (let j = 0; j < 3; j++) {
      const h = y + 0.37 * (1 - j);
      put(pole, iron, 0x37383a, x, h, 0.22, 0.162, 0.055, 0.162, Math.PI / 2);
      put(hood, enamel, 0x1b1e1a, x, h, 0.343);
      put(lamp, lenses[axis], lampColors[j], x, h, 0.25);
    }
  }
  const oldCount = posts.length;
  for (const x of avenues)
    for (const z of streets) {
      for (let turn = 0; turn < 4; turn++) {
        // Left-hand approaches, with the stop line before the zebra crossing.
        const angle = (turn * Math.PI) / 2;
        base.makeRotationY(angle);
        const origin = new T.Vector3(-8.34, 0, 10.94)
          .applyMatrix4(base)
          .add(new T.Vector3(x, 0, z));
        base.setPosition(origin);
        // It falls where its turn of the crossing points it.
        const shape = { w: 0.34, d: 0.34, h: 6.6, yaw: angle };
        declare("signal", origin.x, origin.z, shape, () => {
          posts.push([origin.x, origin.z]);
          const axis = turn % 2;
          put(pole, iron, 0x54554f, 0, 3.21, 0, 0.098, 6.3, 0.098);
          put(pole, iron, 0x333432, 0, 0.38, 0, 0.17, 0.54, 0.17);
          for (let i = 0; i < 7; i++)
            put(
              pole,
              enamel,
              i % 2 ? 0xeeb63b : 0x242526,
              0,
              0.786 + i * 0.267,
              0,
              0.11,
              0.264,
              0.11,
            );
          put(
            pole,
            iron,
            0x595956,
            1.91,
            6.13,
            0,
            0.088,
            4.05,
            0.088,
            0,
            Math.PI / 2,
          );
          put(
            pole,
            iron,
            0x555858,
            0.79,
            5.68,
            0,
            0.047,
            1.815,
            0.047,
            0,
            -1.059,
          );
          put(pole, iron, 0x4f575a, 3.6, 5.76, 0, 0.059, 0.87, 0.059);
          head(3.6, 5.363, axis);
          head(0, 3.16, axis);
          for (const dy of [2.49, 3.813, 5.17, 6.23])
            put(pole, iron, 0x878781, 0, dy, 0, 0.119, 0.054, 0.119);
          const label = axis
            ? labels[x === 72 ? 0 : 1]
            : labels[z === 0 ? 2 : 3];
          put(box, iron, 0x3c403f, 0.57, 4.45, 0.09, 1.98, 0.56, 0.104);
          put(plane, label, 0xffffff, 0.57, 4.45, 0.148, 1.94, 0.528, 1);
          for (const side of [-1, 1])
            put(
              pole,
              iron,
              0xbdbdb2,
              0.57 + side * 0.915,
              4.45,
              0.158,
              0.022,
              0.02,
              0.022,
              Math.PI / 2,
            );
        });
        // As with the original markings the exporter flattens this in Y.
        put(box, bands, 0xe2d9bd, 4.49, 0.012, 0.05, 6.92, 0.015, 0.232);
      }
    }
  const heads: {
    mesh: T.InstancedMesh<any, any>;
    axis: number;
    aspect?: number;
  }[] = [];
  for (const { geo, material, items } of groups.values()) {
    const mesh = new T.InstancedMesh(geo, material, items.length);
    items.forEach(([mat, c], i) => {
      mesh.setMatrixAt(i, mat);
      mesh.setColorAt(i, c);
    });
    ownInstances(
      mesh,
      items.map((item) => item[2]),
    );
    mesh.castShadow = material !== bands && geo !== lamp && geo !== plane;
    if (geo === lamp)
      heads.push({ mesh, axis: (lenses as T.Material[]).indexOf(material) });
    mesh.receiveShadow = geo !== lamp;
    if (material === bands) mesh.name = "FortStopLines";
    scene.add(mesh);
  }
  if (!animate) return { kerbs, signals: posts.length - oldCount };
  const bright = lampColors.map((c) => new T.Color(c).multiplyScalar(7));
  const dark = lampColors.map((c) =>
    new T.Color(c).multiplyScalar(0.046).addScalar(0.012),
  );
  return function updateLights(seconds: number) {
    for (const head of heads) {
      const aspect = signalAspect(head.axis, seconds);
      if (aspect === head.aspect) continue;
      head.aspect = aspect;
      const mesh = head.mesh;
      for (let i = 0; i < mesh.count; i++) {
        const j = i % 3;
        mesh.setColorAt(i, j === aspect ? bright[j] : dark[j]);
      }
      mesh.instanceColor!.needsUpdate = true;
    }
  };
}
