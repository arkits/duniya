// Draws the trains that run, the gates of the level crossings, the signals and
// what stands on the platforms. train-sim.ts and level-crossings.ts move them.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { patchShader } from "../../render/patch-shader.ts";
import type { Lantern } from "../../vehicles/headlights.ts";
import type { Riders } from "../../crowd/train-passengers.ts";
import { FLOOR, fromCoach, isMotor, ridersOf } from "./coach.ts";
import { TRAIN, type Leg } from "./train-routes.ts";
import { MARATHI, aspectOf, type Fitting } from "./station-fittings.ts";
import type { Crossings } from "./level-crossings.ts";
import type { LineSignal } from "./station-fittings.ts";
import type { Train, Trains } from "./train-sim.ts";
import type { Point, XZ } from "../../types/vehicles.ts";

const FINE = 170, // m to a coach that is drawn in full
  SEEN = 1500,
  FITTED = 260, // m to what stands on a platform
  GATES = 420,
  POSTS = 700;
const WHEEL = 0.43,
  AXLES = [-7.57, -5.73, 5.73, 7.57],
  UP = 1.45; // rad that an open boom leans back from the road
const AMBER = "#ffb02e";

type Surface = T.MeshStandardMaterial;
interface Rig {
  root: T.Group;
  fine: T.Object3D;
  far: T.Object3D;
  wheels: T.Object3D[];
  pantograph: T.Object3D | null;
  signs: T.Mesh[];
  code: T.Mesh | null;
  heads: T.Mesh | null;
  tails: T.Mesh | null;
  levers: [throttle: T.Object3D, brake: T.Object3D] | null;
}

/** Nodes keep the name they were given only in here, if two share it. */
const named = (root: T.Object3D, name: string) => {
  let found: T.Object3D | undefined;
  root.traverse((o) => {
    if (!found && (o.name === name || o.userData.name === name)) found = o;
  });
  return found!;
};
function painted(
  wide: number,
  high: number,
  draw: (c: CanvasRenderingContext2D) => void,
) {
  const canvas = document.createElement("canvas");
  canvas.width = wide;
  canvas.height = high;
  const c = canvas.getContext("2d")!;
  draw(c);
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  map.flipY = false;
  map.anisotropy = 8;
  return { map, c };
}
/** Largest size at which a line fits. */
function fit(
  c: CanvasRenderingContext2D,
  text: string,
  size: number,
  wide: number,
  font: string,
) {
  c.font = `700 ${size}px ${font}`;
  const w = c.measureText(text).width;
  if (w > wide) c.font = `700 ${Math.floor((size * wide) / w)}px ${font}`;
}

export async function loadTrainModels() {
  const loader = new GLTFLoader(),
    [train, rail] = await Promise.all([
      loader.loadAsync("/models/local-train.glb"),
      loader.loadAsync("/models/railway.glb"),
    ]);
  return { train: train.scene, rail: rail.scene };
}
export type TrainModels = Awaited<ReturnType<typeof loadTrainModels>>;

export function createTrainMeshes(
  parent: T.Object3D,
  { train: coaches, rail }: TrainModels,
  {
    trains,
    crossings,
    fittings,
    signals,
    evening,
    low,
  }: {
    trains: Trains;
    crossings: Crossings;
    fittings: Fitting[];
    signals: LineSignal[];
    /** 0 by day, 1 at night. */
    evening: { value: number };
    /** Whether something hangs too low for a raised pantograph. */
    low: (x: number, z: number) => boolean;
  },
) {
  const root = new T.Group();
  root.name = "Railway in service";
  parent.add(root);

  // --- What they are made of -------------------------------------------------
  const finish = (o: T.Object3D) =>
    o.traverse((m) => {
      if (!m.isMesh) return;
      const { name } = m.material as Surface;
      m.castShadow = name === "Enamel";
      m.receiveShadow = name === "Enamel";
      if (name === "Glass") m.renderOrder = 2;
    });
  finish(coaches);
  finish(rail);
  const materialOf = (scene: T.Object3D, name: string) => {
    let found: Surface | undefined;
    scene.traverse((m) => {
      if (m.isMesh && (m.material as Surface).name === name)
        found ??= m.material as Surface;
    });
    return found!;
  };
  const tubes = materialOf(coaches, "TubeLights"),
    // Lit and unlit lamps are two materials, and the meshes change over.
    lamp = (scene: T.Object3D, name: string, colour: number, power: number) => {
      const on = materialOf(scene, name).clone(),
        off = on.clone();
      on.emissive.set(colour);
      on.emissiveIntensity = power;
      off.emissive.set(0);
      off.emissiveIntensity = 0;
      off.color.multiplyScalar(0.28);
      return { on, off };
    },
    heads = lamp(coaches, "Headlights", 0xfff2d0, 5),
    tails = lamp(coaches, "Taillights", 0xff2a18, 3),
    flash = lamp(rail, "CrossingLamp_A", 0xff2a18, 5),
    aspects = (
      [
        ["Signal_red", 0xff2a18],
        ["Signal_yellow", 0xffb020],
        ["Signal_green", 0x2cff8a],
      ] as const
    ).map(([name, colour]) => lamp(rail, name, colour, 6));
  tubes.emissive.set(0xf4f8ff);

  /**
   * What the tubes light: all that is inside the walls of a coach drawn in
   * full, and from further off its windows, which are only painted on.
   */
  const paint = materialOf(coaches, "Enamel");
  function lightInside(where: string, colour: string) {
    const m = paint.clone();
    m.onBeforeCompile = (shader) => {
      shader.uniforms.evening = evening;
      shader.vertexShader =
        "varying vec3 coachAt;\n" +
        patchShader(shader.vertexShader, [
          "#include <begin_vertex>",
          "#include <begin_vertex>\ncoachAt = position;",
        ]);
      shader.fragmentShader =
        "varying vec3 coachAt;\nuniform float evening;\n" +
        patchShader(shader.fragmentShader, [
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          if ( ${where} ) totalEmissiveRadiance += evening * ${colour};`,
        ]);
    };
    m.customProgramCacheKey = () => "coach " + where;
    return m;
  }
  const inside = lightInside(
      `abs( coachAt.z ) < 1.585 && coachAt.y > ${FLOOR - 0.03} && coachAt.y < 3.3 && coachAt.x < 6.3`,
      "diffuseColor.rgb * vec3( .42, .45, .47 ) * ( .55 + .2 * coachAt.y )",
    ),
    windows = lightInside(
      "abs( coachAt.z ) > 1.5 && coachAt.y > 1.75 && coachAt.y < 2.8 && dot( diffuseColor.rgb, vec3( .333 ) ) < .06",
      "vec3( .62, .66, .62 )",
    );
  const repaint = (o: T.Object3D, material: Surface) =>
    o.traverse((m) => {
      if (m.isMesh && m.material === paint) m.material = material;
    });

  // --- Signs -----------------------------------------------------------------
  const lit = (map: T.Texture, power: number) => {
    const m = new T.MeshStandardMaterial({
      map,
      emissiveMap: map,
      emissive: 0xffffff,
      emissiveIntensity: power,
      roughness: 0.6,
    });
    return m;
  };
  const codes = new Map<string, Surface>();
  /** Amber on black, as on the front and the sides of a train. */
  function display(text: string, wide: number, high: number) {
    const key = text + wide;
    if (!codes.has(key))
      codes.set(
        key,
        lit(
          painted(wide, high, (c) => {
            c.fillStyle = "#0b0c0d";
            c.fillRect(0, 0, wide, high);
            c.fillStyle = AMBER;
            c.textAlign = "center";
            c.textBaseline = "middle";
            fit(c, text, high * 0.72, wide * 0.92, "Rajdhani, sans-serif");
            c.fillText(text, wide / 2, high * 0.54);
          }).map,
          1.1,
        ),
      );
    return codes.get(key)!;
  }
  const names = new Map<string, Surface>();
  /** Black on yellow, as every station has them. */
  function nameBoard(station: string) {
    if (!names.has(station)) {
      const { map } = painted(768, 244, (c) => {
        c.fillStyle = "#f0b81d";
        c.fillRect(0, 0, 768, 244);
        c.fillStyle = "#15130c";
        c.textAlign = "center";
        c.textBaseline = "middle";
        fit(
          c,
          MARATHI[station] ?? "",
          104,
          700,
          "'Noto Sans Devanagari', sans-serif",
        );
        c.fillText(MARATHI[station] ?? "", 384, 74);
        const latin = station.toUpperCase();
        fit(c, latin, 104, 700, "Arial, sans-serif");
        c.fillText(latin, 384, 180);
      });
      names.set(station, lit(map, 0));
    }
    return names.get(station)!;
  }

  // --- Coaches ---------------------------------------------------------------
  const models = {
    motor: named(coaches, "MotorCoach"),
    trailer: named(coaches, "TrailerCoach"),
    motorFar: named(coaches, "MotorCoach_far"),
    trailerFar: named(coaches, "TrailerCoach_far"),
    wheels: named(coaches, "Wheelset"),
    pantograph: named(coaches, "Pantograph"),
  };
  repaint(models.motor, inside);
  repaint(models.trailer, inside);
  repaint(models.motorFar, windows);
  repaint(models.trailerFar, windows);
  // From afar the lamps are all that is left of the front.
  const far = (model: T.Object3D) => {
    const o = model.clone();
    o.traverse((m) => {
      if (m.isMesh) m.castShadow = false;
    });
    return o;
  };
  const headed = new Map<Rig, string>();
  function makeRig(i: number): Rig {
    const motor = isMotor(i),
      group = new T.Group(),
      fine = (motor ? models.motor : models.trailer).clone(),
      rough = far(motor ? models.motorFar : models.trailerFar),
      wheels = AXLES.map((x) => {
        const w = models.wheels.clone();
        w.position.set(x, WHEEL, 0);
        fine.add(w);
        return w;
      }),
      find = (name: string) => (motor ? named(fine, name) : null);
    group.rotation.order = "YZX";
    let pantograph: T.Object3D | null = null;
    if (motor) {
      pantograph = models.pantograph.clone();
      group.add(pantograph);
    }
    group.add(fine, rough);
    group.visible = false;
    root.add(group);
    return {
      root: group,
      fine,
      far: rough,
      wheels,
      pantograph,
      signs: ["SideSign_L", "SideSign_R"].map((n) => named(fine, n) as T.Mesh),
      code: find("HeadcodeSign") as T.Mesh | null,
      heads: find("Headlights") as T.Mesh | null,
      tails: find("Taillights") as T.Mesh | null,
      levers: motor
        ? [named(fine, "ThrottleHandle"), named(fine, "BrakeHandle")]
        : null,
    };
  }
  const rigs = new Map<Train, Rig[]>();
  const handles = new Map<Train, number>();

  function label(rig: Rig, train: Train) {
    const to = train.leg.stops.at(-1)!.name;
    if (headed.get(rig) === to) return;
    headed.set(rig, to);
    for (const sign of rig.signs) sign.material = display(to, 320, 62);
    if (rig.code) rig.code.material = display(to, 512, 93);
  }
  function moveCoaches(eye: XZ, dt: number) {
    for (const train of trains.trains) {
      const gap = Math.hypot(
        train.coaches[1].x - eye.x,
        train.coaches[1].z - eye.z,
      );
      let set = rigs.get(train);
      if (gap > SEEN + TRAIN) {
        for (const rig of set ?? []) rig.root.visible = false;
        continue;
      }
      if (!set) {
        set = train.coaches.map((_, i) => makeRig(i));
        rigs.set(train, set);
      }
      for (const [i, c] of train.coaches.entries()) {
        const rig = set[i],
          d = Math.hypot(c.x - eye.x, c.z - eye.z);
        rig.root.visible = d < SEEN;
        if (!rig.root.visible) continue;
        rig.root.position.set(c.x, c.y, c.z);
        rig.root.rotation.set(c.roll, c.yaw, c.pitch);
        rig.fine.visible = d < FINE;
        rig.far.visible = !rig.fine.visible;
        if (rig.pantograph) {
          rig.pantograph.visible = d < 2.5 * FINE;
          const up = low(c.x, c.z) ? 0.25 : 1,
            now = T.MathUtils.damp(rig.pantograph.scale.y, up, 4, dt);
          rig.pantograph.scale.y = now;
          rig.pantograph.position.y = 3.95 * (1 - now);
        }
        if (!rig.fine.visible) continue;
        label(rig, train);
        // The last coach stands the other way round.
        const turn =
          (-train.rolled / WHEEL) * (i === train.coaches.length - 1 ? -1 : 1);
        for (const w of rig.wheels) w.rotation.z = turn % (2 * Math.PI);
        if (rig.heads) rig.heads.material = c.leads ? heads.on : heads.off;
        if (rig.tails) rig.tails.material = c.leads ? tails.off : tails.on;
        if (rig.levers && c.leads) {
          const at = T.MathUtils.damp(
            handles.get(train) ?? 0,
            train.driven ? train.lever : Math.sign(Math.round(train.a * 4)),
            9,
            dt,
          );
          handles.set(train, at);
          rig.levers[0].rotation.z = 0.35 - 0.8 * Math.max(0, at);
          rig.levers[1].rotation.z = 0.35 - 0.8 * Math.max(0, -at);
        }
      }
    }
  }

  // --- Crossings -------------------------------------------------------------
  const gates = crossings.crossings.flatMap((crossing) =>
    crossing.gates.map((gate) => ({
      gate,
      crossing,
      o: null as null | {
        root: T.Object3D;
        boom: T.Object3D;
        lamps: T.Mesh[];
      },
    })),
  );
  let clock = 0;
  function moveGates(eye: XZ) {
    for (const entry of gates) {
      const { gate, crossing } = entry,
        near = Math.hypot(gate.x - eye.x, gate.z - eye.z) < GATES;
      if (!entry.o) {
        if (!near) continue;
        const post = named(rail, "CrossingGate").clone(),
          boom = named(rail, "CrossingBoom").clone();
        post.position.set(gate.x, gate.y, gate.z);
        // Its +Z reaches across the road, and its lamps look back along it.
        post.rotation.y = Math.atan2(-gate.dz, gate.dx);
        boom.position.y = 1.05;
        boom.scale.z = gate.reach / 5;
        post.add(boom);
        root.add(post);
        entry.o = {
          root: post,
          boom,
          lamps: ["CrossingLamp_A", "CrossingLamp_B"].map(
            (n) => named(post, n) as T.Mesh,
          ),
        };
      }
      const { o } = entry;
      o.root.visible = near;
      if (!near) continue;
      const k = crossing.boom,
        down = k * k * (3 - 2 * k);
      o.boom.rotation.x = -UP * (1 - down);
      o.boom.visible = gate.broken <= 0;
      const beat = Math.floor(clock * 1.9) % 2;
      o.lamps.forEach((l, i) => {
        l.material = crossing.closed && beat === i ? flash.on : flash.off;
      });
    }
  }

  // --- Signals and platforms -------------------------------------------------
  const posts = signals.map(() => null as null | T.Object3D);
  let due = 0;
  function moveSignals(eye: XZ) {
    for (const [i, s] of signals.entries()) {
      const near = Math.hypot(s.x - eye.x, s.z - eye.z) < POSTS;
      let post = posts[i];
      if (!post) {
        if (!near) continue;
        post = posts[i] = named(rail, "SignalPost").clone();
        post.position.set(s.x, s.y, s.z);
        post.rotation.y = s.yaw;
        root.add(post);
      }
      post.visible = near;
      if (!near) continue;
      const aspect = aspectOf(signals, i, trains.trains);
      ["Signal_red", "Signal_yellow", "Signal_green"].forEach((n, j) => {
        (named(post, n) as T.Mesh).material =
          j === aspect ? aspects[j].on : aspects[j].off;
      });
    }
  }
  const boards = new Map<
    string,
    {
      map: T.CanvasTexture;
      c: CanvasRenderingContext2D;
      material: Surface;
      said: string;
    }
  >();
  /** The next two trains, as the boards over a platform have them. */
  function announce(leg: Leg, stop: number) {
    const key = leg.id + ":" + stop;
    let board = boards.get(key);
    if (!board) {
      const { map, c } = painted(512, 115, () => {});
      boards.set(key, (board = { map, c, material: lit(map, 1.3), said: "" }));
    }
    const rows = trains.arrivals(leg, stop).slice(0, 2),
      text = rows
        .map(
          ({ to, seconds, train }) =>
            to +
            "|" +
            (train.leg === leg && train.next === stop && train.dwell > 0
              ? "NOW"
              : Math.max(1, Math.round(seconds / 60)) + " min"),
        )
        .join("\n");
    if (text !== board.said) {
      board.said = text;
      const { c } = board;
      c.fillStyle = "#0b0c0d";
      c.fillRect(0, 0, 512, 115);
      c.fillStyle = AMBER;
      c.textBaseline = "middle";
      for (const [i, row] of text.split("\n").entries()) {
        const [to, when] = row.split("|"),
          y = 32 + i * 52;
        c.textAlign = "left";
        fit(c, to, 46, 330, "Rajdhani, sans-serif");
        c.fillText(to, 18, y);
        c.textAlign = "right";
        fit(c, when ?? "", 46, 150, "Rajdhani, sans-serif");
        c.fillText(when ?? "", 494, y);
      }
      board.map.needsUpdate = true;
    }
    return board.material;
  }
  const placed = fittings.map(() => null as null | T.Object3D);
  const MODELS = {
    sign: "StationSign",
    bench: "PlatformBench",
    machine: "TicketMachine",
    indicator: "Indicator",
  };
  function fitOut(eye: XZ) {
    for (const [i, f] of fittings.entries()) {
      const near = Math.hypot(f.x - eye.x, f.z - eye.z) < FITTED;
      let o = placed[i];
      if (!o) {
        if (!near) continue;
        o = placed[i] = named(rail, MODELS[f.kind]).clone();
        o.position.set(f.x, f.y, f.z);
        o.rotation.y = f.yaw;
        if (f.kind === "sign")
          for (const n of ["SignFace_A", "SignFace_B"])
            (named(o, n) as T.Mesh).material = nameBoard(f.station);
        root.add(o);
      }
      o.visible = near;
      if (near && f.kind === "indicator") {
        const material = announce(f.leg, f.stop);
        for (const n of ["IndicatorFace_A", "IndicatorFace_B"])
          (named(o, n) as T.Mesh).material = material;
      }
    }
  }

  const lanterns: Lantern[] = [],
    near: Riders[] = [];
  const NOSE = { x: 9.8, y: 1.36, z: 0 },
    AHEAD = { x: 10.8, y: 1.3, z: 0 };
  /** Headlamps, and over whoever rides in a coach one of its tubes. */
  function lamps(
    at: Point,
    eye: XZ,
    ride: { train: Train; coach: number; cab: boolean } | null,
  ) {
    lanterns.length = 0;
    const aimed = (from: Point, to: Point, more: Omit<Lantern, "at" | "aim">) =>
      lanterns.push({
        at: from,
        aim: { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z },
        ...more,
      });
    if (ride && !ride.cab)
      aimed(
        { x: at.x, y: at.y + 2.15, z: at.z },
        { x: at.x, y: at.y + 1.15, z: at.z },
        { power: 9, reach: 4, angle: 1.25, spread: null },
      );
    let best = 75,
      nearest: Lantern | null = null;
    for (const train of trains.trains) {
      const c = train.coaches.find((q) => q.leads);
      if (!c || Math.hypot(c.x - eye.x, c.z - eye.z) > 420) continue;
      const from = fromCoach(c, NOSE, { x: 0, y: 0, z: 0 });
      aimed(from, fromCoach(c, AHEAD, { x: 0, y: 0, z: 0 }), {
        power: 0,
        reach: 70,
        angle: 0.36,
        spread: 0.95,
      });
      const far =
        ride?.train === train ? 0 : Math.hypot(from.x - at.x, from.z - at.z);
      if (far < best) [best, nearest] = [far, lanterns.at(-1)!];
    }
    if (nearest)
      nearest.power = 420 * (1 - T.MathUtils.smoothstep(best, 60, 75));
    return lanterns;
  }

  return {
    root,
    lamps,
    update(dt: number, eye: Point) {
      clock += dt;
      tubes.emissiveIntensity = 1.6 + 1.6 * evening.value;
      heads.on.emissiveIntensity = 3 + 5 * evening.value;
      for (const m of names.values()) m.emissiveIntensity = 0.5 * evening.value;
      moveCoaches(eye, dt);
      moveGates(eye);
      if ((due -= dt) > 0) return;
      due = 0.4;
      moveSignals(eye);
      fitOut(eye);
    },
    /** Who sits and stands in the coaches near a point. */
    riders(eye: XZ) {
      near.length = 0;
      for (const [train, set] of rigs)
        for (const [i, c] of train.coaches.entries()) {
          if (Math.hypot(c.x - eye.x, c.z - eye.z) > 56) continue;
          const { root } = set[i];
          root.updateMatrix();
          near.push({ matrix: root.matrix, list: ridersOf(train.id, i) });
        }
      return near;
    },
  };
}
export type TrainMeshes = ReturnType<typeof createTrainMeshes>;
