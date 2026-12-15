import * as T from "three";
import { POSE } from "./crowd-ai.ts";

// A separate right hand pose for the officers. The scan is baked, so
// select the wrist once in the standing frame and follow the same ring
// of vertices through each stride. Keep the rest coordinates for cuffs.
function handPoses(frames: T.BufferGeometry[], arms: Set<number>) {
  const rest = frames[0].attributes.patternPoint;
  const arm: number[] = [],
    wrist: number[] = [];
  for (const i of arms) {
    const y = rest.getY(i);
    if (rest.getX(i) > 0 || y > 1.27) continue;
    arm.push(i);
    if (Math.abs(y - 0.962) < 0.012) wrist.push(i);
  }
  const p = new T.Vector3(),
    q = new T.Vector3();
  const centre = (pos: T.BufferAttribute | T.InterleavedBufferAttribute) => {
    const c = new T.Vector3();
    for (const i of wrist) c.add(p.fromBufferAttribute(pos, i));
    return c.divideScalar(wrist.length);
  };
  const origin = centre(rest);
  const pivot = new T.Vector3(-0.241, 0.962, 0.14);
  const palm = new T.Vector3(0.017, -0.079, 0);
  const local = new T.Matrix4().makeRotationX(0.34);
  const curl = (v: T.Vector3) => {
    // The thumb lies on the front, inside edge of the palm.
    const thumb =
      T.MathUtils.smoothstep(v.z, 0.017, 0.039) *
      T.MathUtils.smoothstep(v.x, 0.001, 0.016);
    const angle = T.MathUtils.clamp((palm.y - v.y) / 0.027, 0, 3.4);
    const r = palm.x - v.x;
    v.x += r * (1 - Math.cos(angle)) * (1 - thumb) + 0.018 * thumb;
    if (angle > 0) v.y += (palm.y - r * Math.sin(angle) - v.y) * (1 - thumb);
    v.z -= 0.009 * thumb;
  };
  return frames.map((frame, pose) => {
    const pos = frame.attributes.position;
    const idle = pose < 3;
    const walking = pose >= POSE.walk && pose < POSE.walk + 8;
    if (!idle && !walking && pose !== POSE.flinch) return null;
    const delta = idle ? new T.Vector3() : centre(pos).sub(origin);
    const lift = pose === 2 ? 0.46 : 0.33;
    const elbow = new T.Vector3(-0.225, 1.22, 0.005).add(delta);
    const bend = new T.Matrix4().makeRotationX(-lift);
    const joint = pivot
      .clone()
      .add(delta)
      .sub(elbow)
      .applyMatrix4(bend)
      .add(elbow);
    const basis = new T.Matrix4()
      .makeRotationZ(-0.16)
      .multiply(new T.Matrix4().makeRotationX(-0.82 - lift))
      .setPosition(joint);
    for (const i of arm) {
      p.fromBufferAttribute(rest, i);
      const y = p.y;
      q.fromBufferAttribute(pos, i);
      // The third conversation key normally gestures across the torso.
      // Keep its free arm expressive and bring the carrying arm down.
      if (idle) q.lerp(p, 1 - T.MathUtils.smoothstep(y, 1.17, 1.26));
      q.sub(elbow).applyMatrix4(bend).add(elbow);
      q.lerp(
        p.fromBufferAttribute(pos, i),
        T.MathUtils.smoothstep(y, 1.16, 1.27),
      );
      if (y < 1.015) {
        p.fromBufferAttribute(rest, i).sub(pivot).applyMatrix4(local);
        curl(p);
        q.lerp(
          p.applyMatrix4(basis),
          1 - T.MathUtils.smoothstep(y, 0.948, 1.015),
        );
      }
      pos.setXYZ(i, q.x, q.y, q.z);
    }
    return basis
      .multiply(new T.Matrix4().makeTranslation(palm))
      .multiply(new T.Matrix4().makeRotationX(Math.PI / 2));
  });
}

// Bake into the existing clothing batch so the prop gets exactly the
// same morph weights, shadows and distance fade as the officer.
export function patrolGear(
  frames: T.BufferGeometry[],
  arms: Set<number>,
  garments: T.BufferGeometry[],
) {
  const poses = handPoses(frames, arms);
  const profile = [
    [-0.864, 0],
    [-0.863, 0.009],
    [-0.86, 0.014],
    [-0.855, 0.016],
    [-0.81, 0.016],
    [-0.808, 0.015],
    [-0.61, 0.0155],
    [-0.39, 0.016],
    [-0.175, 0.0165],
    [-0.147, 0.0165],
    [-0.145, 0.018],
    [-0.14, 0.018],
    [-0.137, 0.017],
    [0.072, 0.017],
    [0.076, 0.019],
    [0.086, 0.019],
    [0.09, 0.016],
    [0.092, 0.01],
    [0.093, 0],
  ];
  const wood = new T.LatheGeometry(
    profile.map(([y, r]) => new T.Vector2(r, y)),
    20,
  );
  const { position, uv } = wood.attributes;
  const { gAttr } = garments[0].attributes;
  const count = gAttr.count;
  const pieces = new T.Float32BufferAttribute(
    new Float32Array((count + position.count) * 4),
    4,
  );
  pieces.array.set(gAttr.array);
  for (let i = 0; i < position.count; i++)
    pieces.setXYZW(count + i, 6, position.getY(i), uv.getX(i), 0);
  const index = new T.Uint16BufferAttribute(
    [...garments[0].index!.array, ...wood.index!.array.map((i) => i + count)],
    1,
  );
  const result = garments.map((source, i) => {
    const g = new T.BufferGeometry();
    if (!poses[i]) {
      g.setIndex(source.index);
      g.attributes = { ...source.attributes };
      return g;
    }
    const pos = new T.BufferAttribute(new Float32Array(pieces.count * 3), 3);
    pos.array.set(source.attributes.position.array);
    pos.array.set(position.clone().applyMatrix4(poses[i]).array, count * 3);
    g.setIndex(index);
    g.setAttribute("position", pos);
    g.setAttribute("gAttr", pieces);
    g.computeVertexNormals();
    return g;
  });
  for (const [i, g] of result.entries())
    if (poses[i]) g.setAttribute("capRest", result[0].attributes.position);
  result[0].userData.handProp = {
    start: count,
    centre: new T.Vector3().setFromMatrixPosition(poses[0]!),
    axis: new T.Vector3(0, 1, 0).transformDirection(poses[0]!),
    bottom: profile[0][0],
    top: profile.at(-1)![0],
    radius: 0.019,
  };
  return result;
}

export const LATHI_COLOUR = `
  // Long irregular fibres, darker end grain and a worn leather wrap.
  float a=6.283185*u;
  float w=a+.06*sin(21.*t+a)+.028*sin(43.*t-2.*a+seed*8.);
  float grain=.09*sin(13.*w)+.055*sin(31.*w+7.*t)+.04*cos(73.*w-16.*t);
  c=mix(vec3(.30,.105,.03),vec3(.56,.283,.079),seed)*(.92+grain+.065*sin(53.*t+2.*w));
  if(t<-.81 || t>-.145){
    float seam=abs(fract(t*63.-u)-.5);
    c=vec3(.056,.027,.015)*(.93+grain-.48*smoothstep(.38,.49,seam));
    if(abs(t+.142)<.003 || abs(t-.075)<.002)c=vec3(.31,.17,.055);
    if(t>.085 || t<-.854)c*=.66;
  }
`;
