// Who rides in the trains: people on the seats, and a few on their feet by the
// doors. Like those of a bus they never enter the pedestrian simulation. One
// batch for each pose holds everyone in the coaches near the camera.
import * as T from "three";
import { POSE } from "./crowd-ai.ts";
import { dress, styleResident } from "./crowd-outfits.ts";
import { chooseFace, hairGrey } from "./faces.ts";
import { thinHair } from "./hair.ts";
import { reduceDetail } from "../render/culling.ts";
import { kerbFrames, sitOnKerb } from "./kerb-seat.ts";
import { patchShader } from "../render/patch-shader.ts";
import type { CrowdModel, PersonLook } from "../types/crowd.ts";
import type { Point } from "../types/vehicles.ts";
import type { RiderLook } from "./crowd.ts";
import type { Outfit } from "./crowd-outfits.ts";

/** Someone in a coach, in its own metres. */
export interface Rider {
  x: number;
  y: number;
  z: number;
  /** Which way they look: 0 along +Z of the coach, π/2 to its front. */
  yaw: number;
  stands: boolean;
  /** Always the same person for the same number. */
  who: number;
}
export interface Riders {
  /** Where the coach is, and how it is turned. */
  matrix: T.Matrix4;
  list: Rider[];
}

const SEEN = 36, // m from the camera
  SEATED = 72, // of either sex
  STANDING = 16,
  LOOKS = 64; // different people of a batch

/** On a seat 0.43 m high. The frame goes along with the others when they are
 * simplified. */
export function seatedFrame(
  { frames }: Pick<CrowdModel, "frames">,
  female: boolean,
) {
  return kerbFrames(
    frames[0],
    frames[POSE.lounge],
    frames[POSE.phone],
    female ? "benchFemale" : "bench",
  )[0];
}

export function createTrainPassengers(
  scene: T.Scene,
  models: CrowdModel[],
  /** Of men and women, seated and standing. */
  bodies: { seated: T.BufferGeometry; standing: T.BufferGeometry }[],
  {
    instanced,
    write,
    outfit,
    panels,
    evening,
  }: {
    instanced: (geometry: T.BufferGeometry, count: number) => PersonLook;
    write: (
      attrs: PersonLook,
      mesh: T.InstancedMesh<any, T.MeshStandardMaterial>,
      i: number,
      p: RiderLook,
    ) => void;
    outfit: (o: Outfit) => {
      top: T.Color;
      a: number[];
      b: number[];
      c: number[];
    };
    /** A geometry that shares the vertices of another. */
    panels: (g: T.BufferGeometry) => T.BufferGeometry;
    /** 0 by day, 1 at night. */
    evening: { value: number };
  },
) {
  let state = 4057;
  const rnd = () => (state = Math.imul(16807, state) >>> 0) / 4294967296;

  /** The same cloth and skin under the tubes of a coach. */
  function indoors(base: T.MeshStandardMaterial) {
    const m = base.clone();
    m.onBeforeCompile = (shader, renderer) => {
      base.onBeforeCompile(shader, renderer);
      shader.uniforms.tubes = evening;
      shader.fragmentShader =
        "uniform float tubes;\n" +
        patchShader(shader.fragmentShader, [
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += tubes * diffuseColor.rgb * vec3( .36, .38, .4 );`,
        ]);
    };
    m.customProgramCacheKey = () =>
      base.customProgramCacheKey() + " in a train";
    return m;
  }

  const batches = bodies.flatMap((shapes, sex) => {
    const female = !!sex,
      model = models[sex],
      skin = indoors(model.mat),
      cloths = indoors(model.gMat);
    return ([false, true] as const).map((stands) => {
      const size = stands ? STANDING : SEATED,
        body = panels(stands ? shapes.standing : shapes.seated),
        mesh = new T.InstancedMesh(body, skin, size),
        attrs = instanced(body, size),
        garment = panels(model.garments[stands ? 0 : POSE.phone]);
      // Everyone keeps to the first key of their pose.
      body.morphAttributes = {};
      garment.morphAttributes = {};
      for (const [key, a] of Object.entries(attrs))
        garment.setAttribute(key, a);
      mesh.setColorAt(0, new T.Color());
      const cloth = new T.InstancedMesh(garment, cloths, size);
      cloth.instanceMatrix = mesh.instanceMatrix;
      cloth.instanceColor = mesh.instanceColor;
      // Seen past the backs of the seats, the folds hardly show.
      reduceDetail(cloth, {
        distance: -1,
        ratio: 0.3,
        error: 0.008,
        skip: thinHair(garment.attributes.gAttr, 3),
      });
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.name = "Train passengers";
      cloth.name = "Train passengers' clothing";
      for (const m of [mesh, cloth]) {
        m.receiveShadow = true;
        m.frustumCulled = false;
        m.visible = false;
        m.count = 0;
        scene.add(m);
      }
      const looks = Array.from({ length: LOOKS }, () => {
        const seed = rnd(),
          portraitId = chooseFace(female, false, seed),
          clothes = dress(rnd, { female });
        // The seated scans bend at the hips and knees: no standing skirt.
        if (!stands) {
          Object.assign(clothes, {
            kind: female ? "western" : "shirt",
            mask: 0,
          });
          if (female) clothes.bottom = rnd() < 0.5 ? 0x26334b : 0x38353b;
        }
        return {
          seed,
          scale: (female ? 0.9 : 0.93) + 0.07 * rnd(),
          look: {
            pose: stands ? Math.floor(3 * rnd()) : POSE.talk,
            portraitId,
            extra: [0, hairGrey(portraitId, clothes.hair), seed, 0],
            build: styleResident(clothes, seed, {
              female,
              child: false,
              seated: !stands,
            }),
            look3: outfit(clothes),
          } as RiderLook,
        };
      });
      return { female, stands, size, mesh, cloth, attrs, looks, n: 0 };
    });
  });

  const local = new T.Object3D(),
    matrix = new T.Matrix4(),
    at = new T.Vector3(),
    frustum = new T.Frustum(),
    // Around someone on their feet, or on a seat.
    sphere = new T.Sphere(new T.Vector3(), 1.1);
  return {
    update(
      time: number,
      camera: Point,
      view: T.Camera | null,
      coaches: Iterable<Riders>,
    ) {
      if (view) {
        view.updateMatrixWorld();
        frustum.setFromProjectionMatrix(
          matrix.multiplyMatrices(
            view.projectionMatrix,
            view.matrixWorldInverse,
          ),
        );
      }
      for (const b of batches) b.n = 0;
      for (const coach of coaches)
        for (const rider of coach.list) {
          const female = rider.who % 7 < 3,
            batch = batches[2 * +female + +rider.stands];
          at.set(rider.x, rider.y + 0.9, rider.z).applyMatrix4(coach.matrix);
          const d = at.distanceTo(camera as T.Vector3);
          if (d > SEEN) continue;
          sphere.center.copy(at);
          if (view && !frustum.intersectsSphere(sphere)) continue;
          if (batch.n >= batch.size) continue;
          const { look, seed, scale } =
              batch.looks[Math.floor(rider.who / 7) % LOOKS],
            i = batch.n++;
          local.position.set(rider.x, rider.y, rider.z);
          local.rotation.set(0, rider.yaw, 0);
          local.scale.setScalar(scale);
          if (!rider.stands) sitOnKerb(local, { scale }, female);
          local.updateMatrix();
          batch.mesh.setMatrixAt(
            i,
            matrix.multiplyMatrices(coach.matrix, local.matrix),
          );
          // They look out, turn back into the aisle, or nod off.
          const t = time * (0.5 + 0.35 * seed) + seed * 41,
            glance = T.MathUtils.smoothstep(Math.sin(t), 0.12, 0.78);
          look.extra[3] =
            0.11 * Math.sin(1.48 * t) + glance * 0.6 * (seed < 0.5 ? 1 : -1);
          look.pitch =
            // The scan bends forward from the hips: the head comes up again.
            (rider.stands ? 0 : -0.2) +
            0.032 * Math.sin(2.14 * t) +
            0.2 * Math.max(0, Math.sin(0.67 * t)) ** 4;
          write(batch.attrs, batch.mesh, i, look);
          // Nobody fills the lens of whoever sits next to them.
          batch.attrs.oDrape.setW(
            i,
            Math.max(
              T.MathUtils.smoothstep(d, SEEN - 8, SEEN),
              1 - T.MathUtils.smoothstep(d, 0.35, 0.8),
            ),
          );
        }
      for (const { mesh, cloth, attrs, n } of batches) {
        mesh.count = cloth.count = n;
        mesh.visible = cloth.visible = n > 0;
        if (!n) continue;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor!.needsUpdate = true;
        const { data } = attrs.oPose;
        data.clearUpdateRanges();
        data.addUpdateRange(0, n * data.stride);
        data.needsUpdate = true;
      }
    },
  };
}
