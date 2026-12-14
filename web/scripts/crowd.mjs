// Bake the two Renderpeople rigs into metre-scale key poses. A shared GPU morph
// texture lets each instance play a different part of the stride with no mixer.
//
// Besides the body, every frame carries a small "garment" mesh fitted to the
// pose: a long drape (sari), a knee-length drape (kameez / kurta), a shoulder
// drape (pallu / dupatta), a peaked cap and a phone. The game switches these
// on per person, so two scans can dress a whole Mumbai crowd.
//
// Output public/crowd/<id>.bin (little endian):
//   u32[6]  magic "CRW2", vertices n, indices m, frames F, garment vertices na, garment indices ma
//   u16[m]  body index (padded to 4 bytes)
//   f32[2n] uv
//   f32[4n] zone weights: torso+upper arm, forearm, hip+legs, feet (head and hands are the rest)
//   i16[F*3n] body positions, metres * 2000
//   u16[ma] garment index (padded)
//   f32[4na] garment attributes: piece, t along the piece, u around it, v (phone screen)
//   i16[F*3na] garment positions, metres * 2000
// Frames: 0-2 talking, 3 sitting cross-legged, 4-11 stride, 12 riding,
// 13 photographing, 14 reading a phone, 15 leaning back on both hands (also a
// fall), 16-18 working at a cart counter, 19-20 holding a seller's pole,
// 21-23 posing for a photo (V-sign, hands on hips, arms wide), 24 flinching.
import fs from "node:fs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as T from "three";
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1);
const SCALE = 2000;
const RIDE = 8,
  PHOTO = 9,
  PHONE = 10,
  LOUNGE = 11,
  VEND = 12,
  POLE = 15,
  POSE = 17,
  FLINCH = 20;
const FRAMES = [-4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
for (let f = LOUNGE; f <= FLINCH; f++) FRAMES.push(f);
// Right hand on a seller's pole, metres in the scan's own frame (x left, z ahead).
// crowd.js places balloon sellers with the same offset.
const POLE_HAND = [-0.22, 0.24];
const PIECE = { long: 0, short: 1, shawl: 2, cap: 3, phone: 4, dish: 5 };
const groupOf = (name) =>
  /^(spine|shoulder|upperarm)/.test(name)
    ? 0
    : /^lowerarm/.test(name)
      ? 1
      : /^(hip|upperleg|lowerleg)/.test(name)
        ? 2
        : /^(foot|ball)/.test(name)
          ? 3
          : -1;
fs.mkdirSync("public/crowd", { recursive: true });
// CROWD_SOURCE overrides the folder holding the two source GLBs.
const source = process.env.CROWD_SOURCE ?? "scripts/source/characters/dl/";

for (const id of ["a46bc9", "acf520"]) {
  const data = fs.readFileSync(source + id + ".glb");
  const { scene } = await new GLTFLoader().parseAsync(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    "",
  );
  const desc = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
  const img = desc.bufferViews[desc.images[desc.textures[0].source].bufferView],
    off = 28 + data.readUInt32LE(12) + img.byteOffset;
  fs.writeFileSync(
    "public/crowd/" + id + ".jpg",
    data.subarray(off, off + img.byteLength),
  );
  let body;
  const bones = {};
  scene.traverse((o) => {
    if (o.isSkinnedMesh) body = o;
    if (o.isBone) bones[o.name.replace(/_0\d+$/, "")] = o;
  });
  const geo = body.geometry,
    pos = geo.attributes.position,
    n = pos.count;
  // Zone weights from the skin weights.
  const zone = new Float32Array(n * 4);
  const si = geo.attributes.skinIndex,
    sw = geo.attributes.skinWeight;
  const boneGroup = body.skeleton.bones.map((b) =>
    groupOf(b.name.replace(/_0\d+$/, "")),
  );
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 4; k++) {
      const g = boneGroup[si.getComponent(i, k)];
      if (g >= 0) zone[i * 4 + g] += sw.getComponent(i, k);
    }
  const turn = (name, axis, t) => {
    const o = bones[name],
      parent = o.parent.getWorldQuaternion(new T.Quaternion());
    const q = new T.Quaternion().setFromAxisAngle(axis, t);
    o.quaternion.premultiply(
      parent.clone().invert().multiply(q).multiply(parent),
    );
  };
  // Rotate a bone (world-space) so its child moves from one point to another.
  const aim = (o, from, to) => {
    const p = o.getWorldPosition(new T.Vector3());
    const q = new T.Quaternion().setFromUnitVectors(
      from.clone().sub(p).normalize(),
      to.clone().sub(p).normalize(),
    );
    const parent = o.parent.getWorldQuaternion(new T.Quaternion());
    o.quaternion.premultiply(
      parent.clone().invert().multiply(q).multiply(parent),
    );
    o.updateMatrixWorld(true);
  };
  // Two-bone IK: end joint to target, middle joint bent towards the pole.
  const limb = (ua, la, ha, target, pole) => {
    const w = (o) => o.getWorldPosition(new T.Vector3());
    const S = w(ua),
      a = S.distanceTo(w(la)),
      b = w(la).distanceTo(w(ha));
    const d = target.clone().sub(S);
    const len = Math.min(d.length(), a + b - 0.01);
    d.normalize();
    const x = (a * a - b * b + len * len) / (2 * len),
      h = Math.sqrt(Math.max(0, a * a - x * x));
    const pl = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const elbow = S.clone().addScaledVector(d, x).addScaledVector(pl, h);
    aim(ua, w(la), elbow);
    aim(la, w(ha), S.clone().addScaledVector(d, len));
  };
  const reach = (side, target, pole) =>
    limb(
      bones["upperarm" + side],
      bones["lowerarm" + side],
      bones["hand" + side],
      target,
      pole,
    );
  const temp = new T.Vector3();
  const w = (o) => o.getWorldPosition(new T.Vector3());
  // Two-bone IK for a leg, as reach() does for an arm.
  const stride = (side, target, pole) =>
    limb(
      bones["upperleg" + side],
      bones["lowerleg" + side],
      bones["foot" + side],
      target,
      pole,
    );
  // Turn a bone so its child lies along a world direction.
  const point = (o, child, dir) => {
    const p = w(o);
    aim(
      o,
      w(child),
      p
        .clone()
        .addScaledVector(dir.clone().normalize(), w(child).distanceTo(p)),
    );
  };
  const frames = [],
    rigs = [],
    seats = [];
  for (const frame of FRAMES) {
    body.skeleton.pose();
    scene.updateMatrixWorld(true);
    const ride = frame === RIDE,
      photo = frame === PHOTO,
      phone = frame === PHONE,
      sit = frame === -1,
      lounge = frame === LOUNGE,
      seated = sit || lounge,
      vend = frame >= VEND && frame < VEND + 3,
      pole = frame === POLE || frame === POLE + 1,
      posing = frame >= POSE && frame < POSE + 3,
      flinch = frame === FLINCH,
      walk = frame >= 0 && frame < RIDE,
      phase = (frame * Math.PI) / 4;
    // Lean back on both hands: tilt the pelvis, the legs are re-aimed below.
    if (lounge) turn("hip", X, -0.5);
    turn(
      "spine_02",
      X,
      ride
        ? 0.23
        : sit
          ? 0.14
          : lounge
            ? 0.12
            : phone
              ? 0.08
              : vend
                ? 0.22
                : flinch
                  ? -0.16
                  : posing
                    ? 0
                    : 0.04,
    );
    const talking = frame < -1;
    turn(
      "head",
      Y,
      talking
        ? (frame + 3) * 0.24
        : sit
          ? 0.3
          : pole
            ? -0.4
            : flinch
              ? 0.45
              : frame === POSE + 1
                ? 0.18
                : 0,
    );
    if (phone) turn("head", X, 0.42);
    if (photo) turn("head", X, 0.08);
    if (vend) turn("head", X, 0.25);
    if (lounge) turn("head", X, 0.3);
    if (flinch) turn("head", X, 0.14);
    if (posing) turn("head", X, -0.05);
    if (frame === POSE + 1) turn("head", Z, 0.12);
    // Arms placed by IK after the rest of the pose.
    const ikArm = (s) =>
      photo ||
      seated ||
      vend ||
      posing ||
      flinch ||
      ((phone || pole) && s === -1) ||
      (frame === POLE + 1 && s === 1);
    for (const s of [-1, 1]) {
      const side = s === 1 ? "_l" : "_r";
      const swing = walk ? s * Math.sin(phase) : 0;
      if (!ikArm(s)) {
        turn("upperarm" + side, Z, -s * (ride ? 0.53 : 0.65));
        turn("upperarm" + side, X, ride ? -0.56 : 0.23 * swing);
        turn(
          "lowerarm" + side,
          X,
          ride
            ? -0.57
            : frame === -3 && s === 1
              ? -1.13
              : frame === -2
                ? -0.68
                : phone
                  ? -0.25
                  : -0.09,
        );
        turn("lowerarm" + side, Z, frame === -2 ? -s * 0.65 : 0);
      }
      if (seated) continue;
      turn("upperleg" + side, Z, s * (ride ? 0.125 : posing ? 0.075 : 0.052));
      turn("upperleg" + side, X, ride ? -1.04 : -0.36 * swing);
      turn(
        "lowerleg" + side,
        X,
        ride
          ? 1.925
          : walk
            ? 0.08 + 0.75 * Math.max(0, s * Math.cos(phase))
            : 0.03,
      );
      turn("foot" + side, X, ride ? -0.885 : -0.08);
    }
    scene.updateMatrixWorld(true);
    const hip = w(bones.hip);
    // Floor under a seated pose: the bottom of the pelvis.
    const G = hip.y - (lounge ? 9 : 12);
    if (seated) {
      for (const s of [-1, 1]) {
        const side = s === 1 ? "_l" : "_r";
        // Cross-legged: each foot tucked under the other knee, left shin in
        // front. Lounging: knees up, feet flat on the sand.
        stride(
          side,
          sit
            ? new T.Vector3(-s * 13, G + 16, s === 1 ? 29 : 17)
            : new T.Vector3(s * 14, G + (id === "a46bc9" ? 15.4 : 17.8), 50),
          sit ? new T.Vector3(s, -0.08, 0.5) : new T.Vector3(s * 0.2, 1, 0.1),
        );
        scene.updateMatrixWorld(true);
        point(
          bones["foot" + side],
          bones["ball" + side],
          sit ? new T.Vector3(-s, -0.25, 0.25) : new T.Vector3(0, -0.68, 1),
        );
      }
      scene.updateMatrixWorld(true);
    }
    const head = w(bones.head),
      chest = w(bones.spine_03);
    const arm = (s, target, pole) => reach(s === 1 ? "_l" : "_r", target, pole);
    for (const s of [-1, 1]) {
      if (photo)
        arm(
          s,
          head.clone().add(new T.Vector3(s * 8.5, -5, 36)),
          new T.Vector3(s, -1.2, -0.2),
        );
      if (sit) {
        // Hands resting on the knees.
        const knee = w(bones["lowerleg" + (s === 1 ? "_l" : "_r")]);
        arm(
          s,
          knee.add(new T.Vector3(-s * 4, 12, -3)),
          new T.Vector3(s, -0.2, -1),
        );
        const side = s === 1 ? "_l" : "_r";
        point(
          bones["hand" + side],
          bones["middle_01" + side],
          new T.Vector3(-s, -0.22, 0.28),
        );
      }
      if (lounge) {
        arm(
          s,
          new T.Vector3(s * 29, G + 12, -35),
          new T.Vector3(s * 0.5, 0.2, -1),
        );
        const side = s === 1 ? "_l" : "_r";
        point(
          bones["hand" + side],
          bones["middle_01" + side],
          new T.Vector3(s, -0.42, -0.5),
        );
      }
      if (vend) {
        // Hands on a cart counter 35-45 cm ahead: the second key stirs
        // forward, the third pulls back and lifts a plate with the left hand.
        const k = frame - VEND,
          t =
            s === -1
              ? [
                  [-14, 16, 40],
                  [-3, 22, 47],
                  [-25, 18, 33],
                ][k]
              : [
                  [16, 17, 37],
                  [17, 18, 38],
                  [23, 30, 43],
                ][k];
        arm(
          s,
          // Allow room for the 1.115 m counter after scaling both scans.
          new T.Vector3(t[0], hip.y + t[1] + 12, t[2]),
          new T.Vector3(s, -1, -0.5),
        );
      }
      if (pole && s === -1)
        // Gripping a vertical pole ahead of the right hip.
        arm(
          s,
          new T.Vector3(POLE_HAND[0] * 100, hip.y + 24, POLE_HAND[1] * 100),
          new T.Vector3(-1, -1, -0.3),
        );
      if (frame === POLE + 1 && s === 1)
        // Beckoning a passer-by with the free hand.
        arm(s, new T.Vector3(30, hip.y + 22, 30), new T.Vector3(1, -1, -0.4));
      if (posing) {
        const k = frame - POSE;
        if (k === 0 && s === -1)
          // V-sign beside the face.
          arm(
            s,
            head.clone().add(new T.Vector3(-25, 5, 9)),
            new T.Vector3(-1, -0.7, -0.3),
          );
        else if (k < 2)
          // Hand on the hip, elbow out.
          arm(
            s,
            new T.Vector3(s * 19, hip.y + 7, 3),
            new T.Vector3(s, 0.1, -0.6),
          );
        else
          // Arms flung wide.
          arm(
            s,
            chest.clone().add(new T.Vector3(s * 80, 45, 55)),
            new T.Vector3(0, -1, 0),
          );
      }
      if (flinch)
        arm(
          s,
          head.clone().add(new T.Vector3(s * 17, -30, 30)),
          new T.Vector3(s * 0.6, -1, -0.2),
        );
    }
    if (phone)
      reach(
        "_r",
        chest.clone().add(new T.Vector3(-7, -17, 25)),
        new T.Vector3(-1, -1, -0.3),
      );
    scene.updateMatrixWorld(true);
    const vertices = new Float32Array(n * 3);
    let low = Infinity,
      seat = Infinity;
    for (let i = 0; i < n; i++) {
      body
        .getVertexPosition(i, temp)
        .applyMatrix4(body.matrixWorld)
        .multiplyScalar(0.01);
      low = Math.min(low, temp.y);
      // Buttocks: hip-weighted vertices behind the hip joint.
      if (
        zone[i * 4 + 2] > 0.6 &&
        Math.abs(temp.x - hip.x / 100) < 0.13 &&
        temp.z < hip.z / 100 + 0.02
      )
        seat = Math.min(seat, temp.y);
      temp.toArray(vertices, i * 3);
    }
    // Flatten contact patches on the sand. Keep the pelvis as the anchor and
    // reject a pose if more than 15 mm of soft tissue would need correcting.
    const floor = seated ? seat : low;
    if (seated) seats.push([frame, +(floor - low).toFixed(3)]);
    if (floor - low > 0.015)
      throw new Error(
        id + " seated pose intersects mat: " + frame + " " + (floor - low),
      );
    for (let i = 1; i < vertices.length; i += 3)
      vertices[i] = Math.max(0, vertices[i] - floor);
    const rig = {};
    for (const [k, b] of Object.entries(bones)) {
      const m = b.matrixWorld.clone();
      m.premultiply(new T.Matrix4().makeScale(0.01, 0.01, 0.01));
      m.premultiply(new T.Matrix4().makeTranslation(0, -floor, 0));
      rig[k] = m;
    }
    frames.push(vertices);
    rigs.push(rig);
  }
  console.log(
    id,
    "seat clearance (seat - lowest point)",
    JSON.stringify(seats),
  );
  const garment = buildGarments(frames, rigs, zone, n);
  const pad = (a) =>
    a.length % 2 ? Uint16Array.from([...a, 0]) : Uint16Array.from(a);
  const quant = (f) =>
    Int16Array.from(f, (v) =>
      Math.max(-32767, Math.min(32767, Math.round(v * SCALE))),
    );
  const out = [
    new Uint32Array([
      0x32575243,
      n,
      geo.index.count,
      frames.length,
      garment.count,
      garment.index.length,
    ]),
    pad(geo.index.array),
    new Float32Array(geo.attributes.uv.array),
    zone,
    ...frames.map(quant),
    pad(garment.index),
    garment.attr,
    ...garment.frames.map(quant),
  ];
  // Keep every Int16 block 4-byte aligned for the Float32 views that follow.
  const chunks = [];
  for (const a of out) {
    chunks.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
    if (a.byteLength % 4) chunks.push(Buffer.alloc(4 - (a.byteLength % 4)));
  }
  fs.writeFileSync("public/crowd/" + id + ".bin", Buffer.concat(chunks));
  console.log(
    id,
    "vertices",
    n,
    "garment vertices",
    garment.count,
    "height",
    Math.max(...frames[0].filter((_, i) => i % 3 === 1)).toFixed(3),
  );
}

// ───────────────────────────── garments ─────────────────────────────
function buildGarments(frames, rigs, zone, n) {
  const pieces = [];
  const S = 24; // segments around a drape
  const V = (a) => new T.Vector3().fromArray(a);
  const at = (rig, name) => new T.Vector3().setFromMatrixPosition(rig[name]);
  const legW = (i) => zone[i * 4 + 2] + zone[i * 4 + 3] * 0.5;

  // Drapes: a tube of rings along a path from the waist to the knees or feet.
  // Each ring is an ellipse fitted around the leg vertices near its plane.
  function drape(piece, rings, reach) {
    const perFrame = frames.map((f, fi) => {
      const rig = rigs[fi];
      const hip = at(rig, "hip");
      const kl = at(rig, "lowerleg_l"),
        kr = at(rig, "lowerleg_r"),
        al = at(rig, "foot_l"),
        ar = at(rig, "foot_r"),
        hl = at(rig, "upperleg_l"),
        hr = at(rig, "upperleg_r");
      const waist = hip.clone().add(new T.Vector3(0, 0.07, 0));
      const knee = kl.clone().add(kr).multiplyScalar(0.5);
      const ankle = al.clone().add(ar).multiplyScalar(0.5);
      // Down to 4 cm above the ground under the ankles.
      const hem = ankle.clone().add(
        ankle
          .clone()
          .sub(knee)
          .normalize()
          .multiplyScalar(Math.max(0, ankle.y - 0.05)),
      );
      const path = (t) => {
        // Quadratic through waist, knee, hem; t = 0.5 at the knee.
        const a = waist,
          b = knee,
          c = hem;
        const u = t;
        return a
          .clone()
          .multiplyScalar(2 * (u - 0.5) * (u - 1))
          .add(b.clone().multiplyScalar(-4 * u * (u - 1)))
          .add(c.clone().multiplyScalar(2 * u * (u - 0.5)));
      };
      const side = (t) => {
        const l =
          t < 0.5
            ? hl.clone().lerp(kl, t * 2)
            : kl.clone().lerp(al, (t - 0.5) * 2);
        const r =
          t < 0.5
            ? hr.clone().lerp(kr, t * 2)
            : kr.clone().lerp(ar, (t - 0.5) * 2);
        return l.sub(r);
      };
      const ringsOut = [];
      for (let k = 0; k < rings; k++) {
        const t = (k / (rings - 1)) * reach;
        const p = path(t);
        const tan = path(Math.min(1, t + 0.02))
          .sub(path(Math.max(0, t - 0.02)))
          .normalize();
        const lat = side(t);
        lat.addScaledVector(tan, -lat.dot(tan)).normalize();
        const fwd = new T.Vector3().crossVectors(tan, lat).normalize();
        const band = (0.5 * reach) / (rings - 1) + 0.03;
        let a0 = Infinity,
          a1 = -Infinity,
          b0 = Infinity,
          b1 = -Infinity;
        for (let i = 0; i < n; i++) {
          if (legW(i) < 0.5) continue;
          const d = V(f.subarray(i * 3, i * 3 + 3)).sub(p);
          if (Math.abs(d.dot(tan)) > band) continue;
          const a = d.dot(lat),
            b = d.dot(fwd);
          if (a * a + b * b > 0.45 * 0.45) continue;
          a0 = Math.min(a0, a);
          a1 = Math.max(a1, a);
          b0 = Math.min(b0, b);
          b1 = Math.max(b1, b);
        }
        if (a0 === Infinity) ((a0 = b0 = -0.12), (a1 = b1 = 0.12));
        ringsOut.push({ p, lat, fwd, tan, a0, a1, b0, b1, t });
      }
      // Smooth and flare: a sari hangs as an A-line from the hips. Leaning
      // back on the hands the cloth wraps the raised thighs instead.
      for (let k = 1; k < rings && fi !== FRAMES.indexOf(LOUNGE); k++) {
        const q = ringsOut[k],
          prev = ringsOut[k - 1];
        const ra = Math.max(
          (q.a1 - q.a0) / 2,
          ((prev.a1 - prev.a0) / 2) * 0.97,
        );
        const rb = Math.max(
          (q.b1 - q.b0) / 2,
          ((prev.b1 - prev.b0) / 2) * 0.97,
        );
        const ca = (q.a1 + q.a0) / 2,
          cb = (q.b1 + q.b0) / 2;
        q.a0 = ca - ra;
        q.a1 = ca + ra;
        q.b0 = cb - rb;
        q.b1 = cb + rb;
      }
      const verts = [];
      for (const [k, q] of ringsOut.entries()) {
        const grow = k === 0 ? 1.02 : 1.13,
          extra = k === 0 ? 0.004 : 0.012 + 0.03 * (q.t / reach) ** 2;
        const ra = ((q.a1 - q.a0) / 2) * grow + extra,
          rb = ((q.b1 - q.b0) / 2) * grow + extra;
        const c = q.p
          .clone()
          .addScaledVector(q.lat, (q.a1 + q.a0) / 2)
          .addScaledVector(q.fwd, (q.b1 + q.b0) / 2);
        for (let s = 0; s <= S; s++) {
          const th = (s / S) * Math.PI * 2;
          // Soft pleats down the front of a drape.
          const pleat =
            1 +
            0.025 *
              Math.sin(th * 9) *
              Math.max(0, Math.sin(th)) *
              (q.t / reach);
          verts.push(
            c
              .clone()
              .addScaledVector(q.lat, Math.cos(th) * ra * pleat)
              .addScaledVector(q.fwd, Math.sin(th) * rb * pleat),
          );
        }
      }
      return verts;
    });
    const index = [];
    for (let k = 0; k < rings - 1; k++)
      for (let s = 0; s < S; s++) {
        const a = k * (S + 1) + s,
          b = a + S + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    const attr = [];
    for (let k = 0; k < rings; k++)
      for (let s = 0; s <= S; s++) attr.push(piece, k / (rings - 1), s / S, 0);
    pieces.push({ perFrame, index, attr });
  }

  // Standing-frame surface probe: the outermost body point at height y in
  // horizontal direction dir, searched over the torso.
  const stand = frames[0];
  function surface(y, dir, zoneMin = 0) {
    let best = null,
      bd = -Infinity;
    const c = new T.Vector3(0, y, 0.0);
    for (let i = 0; i < n; i++) {
      if (zone[i * 4] + zone[i * 4 + 2] < 0.4) continue;
      const vy = stand[i * 3 + 1];
      if (Math.abs(vy - y) > 0.03) continue;
      const x = stand[i * 3],
        z = stand[i * 3 + 2];
      const len = Math.hypot(x - c.x, z - c.z) || 1;
      const cos = ((x - c.x) * dir.x + (z - c.z) * dir.z) / len;
      if (cos < 0.97) continue;
      const d = (x - c.x) * dir.x + (z - c.z) * dir.z;
      if (d > bd) ((bd = d), (best = new T.Vector3(x, vy, z)));
    }
    return best ?? c.clone().addScaledVector(dir, 0.15);
  }

  // Shoulder drape: from the left breast over the shoulder and down the back.
  // Each control point rides on the chest or the hip bone, blended by height.
  {
    const rows = 16,
      cols = 5,
      width = 0.26;
    // Centre line in the standing frame.
    const r0 = rigs[0];
    const neck = at(r0, "neck"),
      shL = at(r0, "upperarm_l");
    const midX = (neck.x + shL.x) * 0.5;
    const line = [];
    const front = [1.24, 1.32, 1.39],
      back = [1.39, 1.3, 1.18, 1.05, 0.93, 0.82];
    for (const y of front) {
      const p = surface(y, new T.Vector3(0.25, 0, 1).normalize());
      line.push(p.add(new T.Vector3(0, 0, 0.02)));
    }
    const topY = Math.max(neck.y, shL.y) + 0.07;
    line.push(new T.Vector3(midX, topY, 0.0));
    for (const [j, y] of back.entries()) {
      const p = surface(y, new T.Vector3(0.3, 0, -1).normalize());
      line.push(p.add(new T.Vector3(0, 0, -0.025 - j * 0.01)));
    }
    const shoulderY = shL.y;
    const snap = (p, dir, gap) => {
      let best = -Infinity;
      const v = new T.Vector3();
      for (let i = 0; i < n; i++) {
        if (zone[i * 4] + zone[i * 4 + 2] < 0.3) continue;
        v.fromArray(stand, i * 3).sub(p);
        const along = v.dot(dir);
        if (v.lengthSq() - along * along > 0.025 * 0.025) continue;
        best = Math.max(best, along);
      }
      if (best > -Infinity) p.addScaledVector(dir, best + gap);
    };
    // Resample to `rows` points.
    const curve = new T.CatmullRomCurve3(line);
    const centres = curve.getSpacedPoints(rows - 1);
    // Bind each point to chest (spine_03) or hip by height.
    const chest = r0.spine_03,
      hipM = r0.hip;
    const inv = (m) => m.clone().invert();
    const iChest = inv(chest),
      iHip = inv(hipM);
    // Push each point out from the shoulder axis until it clears the scan,
    // then dilate and blur the offsets so the cloth does not follow every bump.
    const base = [],
      dirs = [],
      dist = [];
    for (const [r, c] of centres.entries()) {
      const tan = curve.getTangentAt(r / (rows - 1));
      const w = width * (0.75 + 0.5 * (r / (rows - 1)));
      for (let k = 0; k < cols; k++) {
        const p = c
          .clone()
          .add(new T.Vector3((k / (cols - 1) - 0.5) * w, 0, 0));
        const out = p.clone().sub(new T.Vector3(p.x, shoulderY - 0.12, 0));
        out.addScaledVector(tan, -out.dot(tan)).normalize();
        const q = p.clone();
        snap(q, out, 0);
        base.push(p);
        dirs.push(out);
        dist.push(q.sub(p).dot(out));
      }
    }
    const idx = (r, k) =>
      Math.min(rows - 1, Math.max(0, r)) * cols +
      Math.min(cols - 1, Math.max(0, k));
    let D = dist.map((_, i) => {
      const r = Math.floor(i / cols),
        k = i % cols;
      let m = -Infinity;
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) m = Math.max(m, dist[idx(r + a, k + b)]);
      return m;
    });
    for (let it = 0; it < 3; it++)
      D = D.map((_, i) => {
        const r = Math.floor(i / cols),
          k = i % cols;
        let sum = 0;
        for (let a = -1; a <= 1; a++)
          for (let b = -1; b <= 1; b++) sum += D[idx(r + a, k + b)];
        return Math.max(D[i], sum / 9);
      });
    const grid = base.map((p, i) => {
      const r = Math.floor(i / cols);
      const q = p
        .clone()
        .addScaledVector(dirs[i], D[i] + 0.014 + 0.02 * (r / rows) ** 2);
      return {
        chest: q.clone().applyMatrix4(iChest),
        hip: q.clone().applyMatrix4(iHip),
        wHip: 1 - T.MathUtils.smoothstep(q.y, 0.95, 1.25),
      };
    });
    const perFrame = rigs.map((rig) =>
      grid.map((g) =>
        g.chest
          .clone()
          .applyMatrix4(rig.spine_03)
          .lerp(g.hip.clone().applyMatrix4(rig.hip), g.wHip),
      ),
    );
    const index = [];
    for (let r = 0; r < rows - 1; r++)
      for (let k = 0; k < cols - 1; k++) {
        const a = r * cols + k,
          b = a + cols;
        // Double sided: both windings.
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    const attr = [];
    for (let r = 0; r < rows; r++)
      for (let k = 0; k < cols; k++)
        attr.push(PIECE.shawl, r / (rows - 1), k / (cols - 1), 0);
    pieces.push({ perFrame, index, attr });
  }

  // Peaked cap fitted to the head in the standing frame, carried by the head bone.
  {
    const r0 = rigs[0];
    let top = 0,
      cx = 0,
      cz = 0,
      cnt = 0,
      rad = 0;
    for (let i = 0; i < n; i++) {
      const w =
        1 - zone[i * 4] - zone[i * 4 + 1] - zone[i * 4 + 2] - zone[i * 4 + 3];
      if (w < 0.9) continue;
      const y = stand[i * 3 + 1];
      if (y > 1.3) top = Math.max(top, y);
    }
    const band = top - 0.085;
    let x0 = Infinity,
      x1 = -Infinity,
      z0 = Infinity,
      z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      const y = stand[i * 3 + 1];
      if (Math.abs(y - band) > 0.012) continue;
      const w =
        1 - zone[i * 4] - zone[i * 4 + 1] - zone[i * 4 + 2] - zone[i * 4 + 3];
      if (w < 0.9) continue;
      x0 = Math.min(x0, stand[i * 3]);
      x1 = Math.max(x1, stand[i * 3]);
      z0 = Math.min(z0, stand[i * 3 + 2]);
      z1 = Math.max(z1, stand[i * 3 + 2]);
    }
    cx = (x0 + x1) / 2;
    cz = (z0 + z1) / 2;
    rad = Math.max(x1 - x0, z1 - z0) / 2;
    const pts = [],
      attr = [],
      index = [];
    const C = 20;
    // Rings: band bottom, band top, crown edge, crown centre; plus a visor.
    const ringDefs = [
      [band - 0.01, rad + 0.004],
      [top - 0.025, rad + 0.008],
      [top + 0.004, rad + 0.024],
      [top + 0.016, rad * 0.85],
      [top + 0.019, 0.001],
    ];
    for (const [ri, [y, r]] of ringDefs.entries())
      for (let s = 0; s <= C; s++) {
        const th = (s / C) * Math.PI * 2;
        pts.push(
          new T.Vector3(cx + Math.sin(th) * r, y, cz + Math.cos(th) * r),
        );
        attr.push(PIECE.cap, ri / (ringDefs.length - 1), s / C, 0);
      }
    for (let k = 0; k < ringDefs.length - 1; k++)
      for (let s = 0; s < C; s++) {
        const a = k * (C + 1) + s,
          b = a + C + 1;
        index.push(a, b, a + 1, a + 1, b, b + 1);
      }
    // Visor: a curved shelf at the front of the band.
    const base = pts.length;
    for (let j = 0; j < 2; j++)
      for (let s = 0; s <= 8; s++) {
        const th = -0.9 + (s / 8) * 1.8;
        const r = rad + 0.004 + j * 0.05;
        pts.push(
          new T.Vector3(
            cx + Math.sin(th) * r,
            band - 0.006 - j * 0.018,
            cz + Math.cos(th) * r,
          ),
        );
        attr.push(PIECE.cap, 1, s / 8, 0);
      }
    for (let s = 0; s < 8; s++) {
      const a = base + s,
        b = a + 9;
      index.push(a, a + 1, b, a + 1, b + 1, b, a, b, a + 1, a + 1, b, b + 1);
    }
    const iHead = r0.head.clone().invert();
    const local = pts.map((p) => p.clone().applyMatrix4(iHead));
    const perFrame = rigs.map((rig) =>
      local.map((p) => p.clone().applyMatrix4(rig.head)),
    );
    pieces.push({ perFrame, index, attr });
  }

  // Phone: a thin slab between the hands when photographing, else in the right palm.
  {
    const box = new T.BoxGeometry(0.162, 0.078, 0.012).toNonIndexed();
    const bp = box.attributes.position;
    const corners = [];
    for (let i = 0; i < bp.count; i++)
      corners.push(new T.Vector3().fromBufferAttribute(bp, i));
    const index = corners.map((_, i) => i);
    // t: 1 on the screen (+z, towards the eye), 0.5 on the back, 0 round the
    // edge; u, v across the screen.
    const attr = corners.flatMap((c, i) => [
      PIECE.phone,
      i >= 24 && i < 30 ? 1 : i >= 30 ? 0.5 : 0,
      c.x / 0.162 + 0.5,
      c.y / 0.078 + 0.5,
    ]);
    const perFrame = rigs.map((rig, fi) => {
      const hl = at(rig, "hand_l"),
        hr = at(rig, "hand_r"),
        head = at(rig, "head");
      const ml = at(rig, "middle_01_l"),
        mr = at(rig, "middle_01_r");
      let centre, up;
      if (fi === 13) {
        centre = ml.clone().add(mr).multiplyScalar(0.5);
        centre.y += 0.03;
        up = new T.Vector3(0, 1, 0);
      } else {
        centre = mr.clone().lerp(hr, 0.2);
        up = mr.clone().sub(hr).normalize();
      }
      const eye = head.clone().add(new T.Vector3(0, 0.08, 0.08));
      const normal = eye.sub(centre).normalize();
      const right = new T.Vector3().crossVectors(up, normal).normalize();
      up.crossVectors(normal, right);
      const m = new T.Matrix4()
        .makeBasis(right, up, normal)
        .setPosition(centre);
      // Landscape while photographing, portrait in the hand.
      const swap =
        fi === 13
          ? new T.Matrix4()
          : new T.Matrix4().makeRotationZ(Math.PI / 2);
      return corners.map((c) => c.clone().applyMatrix4(swap).applyMatrix4(m));
    });
    pieces.push({ perFrame, index, attr });
  }

  // A shallow steel dish with a serving of bhaji. Following the palm in
  // each baked key keeps the dish level through the continuous serve blend.
  {
    const dish = new T.LatheGeometry(
      [
        [0, 0],
        [0.088, 0],
        [0.123, 0.027],
        [0.124, 0.032],
        [0.115, 0.032],
        [0.089, 0.011],
        [0, 0.011],
      ].map(([x, y]) => new T.Vector2(x, y)),
      16,
    );
    const food = new T.SphereGeometry(1, 10, 6)
      .scale(0.079, 0.023, 0.076)
      .translate(0, 0.024, 0);
    const points = [],
      index = [],
      attr = [];
    for (const g of [dish, food]) {
      const p = g.attributes.position;
      for (const i of g.index.array) index.push(i + points.length);
      for (let i = 0; i < p.count; i++) {
        points.push(new T.Vector3().fromBufferAttribute(p, i));
        attr.push(PIECE.dish, Number(g === food), 0, 0);
      }
    }
    const perFrame = rigs.map((rig, fi) => {
      if (FRAMES[fi] < VEND || FRAMES[fi] >= VEND + 3)
        return points.map(() => new T.Vector3());
      const palm = at(rig, "middle_01_l").add(new T.Vector3(0, 0.018, 0.088));
      return points.map((p) => p.clone().add(palm));
    });
    pieces.push({ perFrame, index, attr });
  }

  drape(PIECE.long, 14, 1);
  drape(PIECE.short, 8, 0.62);
  pieces.sort((a, b) => a.attr[0] - b.attr[0]);

  // Concatenate.
  let count = 0;
  const index = [],
    attr = [];
  const out = frames.map(() => []);
  for (const p of pieces) {
    for (const i of p.index) index.push(i + count);
    attr.push(...p.attr);
    p.perFrame.forEach((verts, fi) => {
      for (const v of verts) out[fi].push(v.x, v.y, v.z);
    });
    count += p.perFrame[0].length;
  }
  return {
    count,
    index,
    attr: new Float32Array(attr),
    frames: out.map((a) => new Float32Array(a)),
  };
}
