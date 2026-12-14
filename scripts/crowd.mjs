// Bake the two Renderpeople rigs into metre-scale key poses. A shared GPU morph
// texture lets each instance play a different part of the stride with no mixer.
import fs from "node:fs";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as T from "three";
globalThis.self = globalThis;
globalThis.createImageBitmap = async () => ({ width: 1, height: 1 });
const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1);
fs.mkdirSync("public/crowd", { recursive: true });
for (const id of ["a46bc9", "acf520"]) {
  const data = fs.readFileSync("scripts/source/characters/dl/" + id + ".glb");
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
    pos = geo.attributes.position;
  const out = [
    new Uint32Array([pos.count, geo.index.count]),
    new Uint16Array(geo.index.array),
    new Float32Array(geo.attributes.uv.array),
  ];
  const turn = (name, axis, t) => {
    const o = bones[name],
      parent = o.parent.getWorldQuaternion(new T.Quaternion());
    const q = new T.Quaternion().setFromAxisAngle(axis, t);
    o.quaternion.premultiply(
      parent.clone().invert().multiply(q).multiply(parent),
    );
  };
  const temp = new T.Vector3();
  for (let frame = -4; frame < 9; frame++) {
    body.skeleton.pose();
    scene.updateMatrixWorld(true);
    const ride = frame === 8,
      sit = frame === -1,
      walk = frame >= 0 && !ride,
      phase = (frame * Math.PI) / 4;
    turn("spine_02", X, ride ? 0.23 : sit ? 0.28 : 0.04);
    turn("head", Y, walk || ride ? 0 : (frame + 3) * 0.24);
    for (const s of [-1, 1]) {
      const side = s === 1 ? "_l" : "_r";
      const swing = walk ? s * Math.sin(phase) : 0;
      turn("upperarm" + side, Z, -s * (ride ? 0.53 : sit ? 0.55 : 0.65));
      turn("upperarm" + side, X, ride ? -0.56 : sit ? -0.89 : 0.23 * swing);
      turn(
        "lowerarm" + side,
        X,
        ride
          ? -0.57
          : sit
            ? -0.13
            : frame === -3 && s === 1
              ? -1.13
              : frame === -2
                ? -0.68
                : -0.09,
      );
      turn("lowerarm" + side, Z, frame === -2 ? -s * 0.65 : 0);
      turn("upperleg" + side, Z, s * (ride ? 0.125 : sit ? 0.37 : 0.052));
      turn("upperleg" + side, X, ride ? -1.04 : sit ? -1.58 : -0.36 * swing);
      turn(
        "lowerleg" + side,
        X,
        ride
          ? 1.925
          : sit
            ? 0.59
            : walk
              ? 0.08 + 0.75 * Math.max(0, s * Math.cos(phase))
              : 0.03,
      );
      turn("foot" + side, X, ride ? -0.885 : sit ? 0.73 : -0.08);
    }
    scene.updateMatrixWorld(true);
    const vertices = new Float32Array(pos.count * 3);
    let low = Infinity;
    for (let i = 0; i < pos.count; i++) {
      body
        .getVertexPosition(i, temp)
        .applyMatrix4(body.matrixWorld)
        .multiplyScalar(0.01);
      low = Math.min(low, temp.y);
      temp.toArray(vertices, i * 3);
    }
    for (let i = 1; i < vertices.length; i += 3) vertices[i] -= low;
    out.push(vertices);
  }
  fs.writeFileSync(
    "public/crowd/" + id + ".bin",
    Buffer.concat(out.map((a) => Buffer.from(a.buffer))),
  );
}
