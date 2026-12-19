import * as T from "three";
import { finished } from "../render/texture-budget.ts";
import { ownInstances, ownersOf, unbreakable } from "../physics/props.ts";
import { signalAspect } from "./signal-cycle.ts";
import { AVENUES, STREETS } from "./fort-plan.ts";
import { POLE, seeThrough } from "../render/see-through.ts";
import { drawSignal, lampColors, signalShapes } from "./signal-post.ts";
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
    const owners = ownersOf(o),
      kept: (Prop | null)[] = [];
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
        kept.push(owners?.[k] ?? null);
        keep++;
      }
    }
    o.count = keep;
    ownInstances(o, kept);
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
  const map = finished(new T.CanvasTexture(canvas));
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  return new T.MeshStandardMaterial({
    map,
    roughness: 0.46,
    metalness: 0.17,
  });
}

export { signalAspect };

const avenues = AVENUES.slice(1),
  streets = STREETS;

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
  const shapes = signalShapes(),
    { pole, box, lamp } = shapes;
  const plane = new T.PlaneGeometry();
  const iron = new T.MeshStandardMaterial({ roughness: 0.48, metalness: 0.63 });
  const enamel = new T.MeshStandardMaterial({
    roughness: 0.44,
    metalness: 0.22,
  });
  seeThrough(iron, POLE);
  seeThrough(enamel, POLE);
  const bands = new T.MeshStandardMaterial({ roughness: 0.72 });
  const lenses = [0, 1].map((axis) => {
    const m = animate
      ? new T.MeshBasicMaterial()
      : new T.MeshStandardMaterial({ roughness: 0.19 });
    m.name = axis ? "SignalEast" : "SignalNorth";
    return seeThrough<T.Material>(m, POLE) as typeof m;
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
          const finishes = { iron, enamel, lens: lenses[axis] };
          drawSignal((shape, finish, tint, ...at) =>
            put(shapes[shape], finishes[finish], tint, ...at),
          );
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
        put(box, bands, 0xe2d9bd, 4.49, 0.013, 0.05, 6.92, 0.016, 0.232);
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
  const bright = lampColors.map((c) => new T.Color(c).multiplyScalar(1.4));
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
