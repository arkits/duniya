// node web/scripts/crowd-faces.mjs
// CC BY 4.0 sources and modifications listed in public/credits.txt. Only the
// baked atlas ships. Source GLBs are cached alongside the other character art.
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import fs from "node:fs";
globalThis.self = globalThis;
globalThis.createImageBitmap = async (blob) => {
  let im = await loadImage(Buffer.from(await blob.arrayBuffer()));
  const { width, height } = im,
    c = createCanvas(width, height).getContext("2d");
  c.drawImage(im, 0, 0);
  return { width, height, data: c.getImageData(0, 0, width, height).data };
};
async function load(bucket, uid) {
  const dir = new URL("source/characters/dl/", import.meta.url);
  fs.mkdirSync(dir, { recursive: true });
  const file = new URL(uid.slice(0, 7) + ".glb", dir);
  if (!fs.existsSync(file)) {
    const url =
      "https://huggingface.co/datasets/allenai/objaverse/resolve/main/glbs/000-" +
      bucket +
      "/" +
      uid +
      ".glb";
    const res = await fetch(url);
    if (!res.ok) throw Error(url + " " + res.status);
    const data = Buffer.from(await res.arrayBuffer());
    if (data.toString("ascii", 0, 4) !== "glTF") throw Error(url);
    fs.writeFileSync(file, data);
  }
  return readModel(file);
}
async function readModel(file) {
  const b = fs.readFileSync(file);
  const { scene } = await new GLTFLoader()
    .register((parser) => ({
      name: "KHR_materials_pbrSpecularGlossiness",
      beforeRoot() {
        for (const m of parser.json.materials ?? []) {
          const tex =
            m.extensions?.KHR_materials_pbrSpecularGlossiness?.diffuseTexture;
          if (tex) m.pbrMetallicRoughness = { baseColorTexture: tex };
        }
      },
    }))
    .parseAsync(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), "");
  scene.updateMatrixWorld(true);
  return scene;
}
// Project both material and surface depth into the same eye-aligned frame.
// Landmarks are in a 190-unit front elevation, measured across the largest axis.
function render(scene, ex, ey, gap, ry = 0, rz = 0, stretch = 1) {
  const scale = (190 * 0.063) / (0.18 * gap),
    x = (ex / 190 - 0.5) * scale,
    y = (ey / 190 - 0.5) * scale * stretch + 0.5 - 0.066 / 0.18;
  const rot = new T.Matrix4().makeRotationFromEuler(
    new T.Euler(0, ry, rz, "ZXY"),
  );
  const box = new T.Box3().setFromObject(scene, true),
    dim = box.getSize(new T.Vector3()),
    mid = box.getCenter(new T.Vector3());
  const zoom = (size / Math.max(...dim.toArray())) * scale;
  const m = new T.Matrix4()
    .makeTranslation(size * 0.5 - x * size, size * 0.5 - y * size, 0)
    .multiply(new T.Matrix4().makeScale(zoom, -zoom * stretch, zoom))
    .multiply(rot)
    .multiply(new T.Matrix4().makeTranslation(...mid.negate().toArray()));
  const depths = new Float32Array(size * size).fill(-1e6),
    pixels = new Uint8ClampedArray(size * size * 4);
  scene.traverse((o) => {
    if (!o.isMesh || !o.material.map) return;
    const g = o.geometry,
      idx = g.index?.array,
      tex = o.material.map?.image;
    const p = g.attributes.position
      .clone()
      .applyMatrix4(m.clone().multiply(o.matrixWorld)).array;
    const uv = g.attributes.uv?.array;
    for (let f = 0; f < (idx?.length ?? p.length / 3); f += 3) {
      const a = idx ? idx[f] : f,
        b = idx ? idx[f + 1] : f + 1,
        c = idx ? idx[f + 2] : f + 2;
      const ax = p[a * 3],
        ay = p[a * 3 + 1],
        az = p[a * 3 + 2],
        bx = p[b * 3],
        by = p[b * 3 + 1],
        bz = p[b * 3 + 2],
        cx = p[c * 3],
        cy = p[c * 3 + 1],
        cz = p[c * 3 + 2];
      const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx))),
        x1 = Math.min(size - 1, Math.max(ax, bx, cx)),
        y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))),
        y1 = Math.min(size - 1, Math.max(ay, by, cy));
      if (x1 < x0 || y1 < y0) continue;
      const d = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
      if (!d) continue;
      for (let h = y0; h <= y1; h++)
        for (let w = x0; w <= x1; w++) {
          const u = ((w - ax) * (cy - ay) - (h - ay) * (cx - ax)) / d,
            v = ((h - ay) * (bx - ax) - (w - ax) * (by - ay)) / d,
            t = 1 - u - v;
          if (u < 0 || v < 0 || t < 0) continue;
          const z = az * t + bz * u + cz * v,
            j = h * size + w;
          if (z < depths[j]) continue;
          depths[j] = z;

          const s = uv[a * 2] * t + uv[b * 2] * u + uv[c * 2] * v,
            r = uv[a * 2 + 1] * t + uv[b * 2 + 1] * u + uv[c * 2 + 1] * v;
          const at =
            4 *
            (Math.floor((s - Math.floor(s)) * tex.width) +
              Math.floor((r - Math.floor(r)) * tex.height) * tex.width);
          for (let k = 0; k < 3; k++) pixels[4 * j + k] = tex.data[at + k];
        }
    }
  });
  return { pixels, depths };
}

// Archive bucket, Sketchfab ID, eye midpoint, pupil distance, orientation
// and vertical fit. Keep these tile IDs in sync with src/crowd/faces.js.
const sources = [
  ["034", "6d78a7ffafed472683388fc4cb43d848", 97, 70, 60],
  ["015", "87614eaf3cec4daa9353a14fcf228de7", 94.4, 87.3, 26, Math.PI / 2],
  ["096", "90fead28cf694f85800a351ed26f4b03", 96, 60.5, 32, 0, -0.042, 0.96],
  ["099", "6d8050f46e004c52921b74b74f4781e2", 97.4, 89.9, 44, 0, 0, 0.91],
  ["034", "07aa44e2f864476f998e3ada75ccfa45", 95.8, 39.7, 19.6, 0, 0.04],
  ["122", "9da9099962e946a185cbc71d7754f034", 96.93, 14.53, 7.6],
  ["014", "e774147bf2224e6f83ec89f67ec2ecb6", 95, 66.8, 36, 0, 0, 0.92],
  ["059", "ae0156ce7e2648a68ddf13bacdde1cdd", 95, 65.6, 31],
];
// Calibrate the iris and pupil on scans with light eyes or strongly baked
// reflections. The original eyelid contours still define the opening.
function finishMaterial(index, data, offset, x, y) {
  const eyeX = Math.abs(x) - 0.0315;
  const r = Math.hypot(eyeX, y);
  const fade = (t, a, b) => T.MathUtils.smoothstep(t, a, b);
  const eye = 1 - fade(Math.hypot(eyeX / 0.013, y / 0.004), 0.68, 1.14);
  const iris = (1 - fade(r, 0.0049, 0.0064)) * eye;
  const pupil = 1 - fade(r, 0.0021, 0.0034);
  const spec =
    1 -
    fade(Math.hypot(eyeX - Math.sign(x) * 0.0017, y - 0.0017), 0.00055, 0.0014);
  const browLine = 0.016 + 0.005 * Math.cos(eyeX * 96) - eyeX * 0.105;
  const brow =
    (1 - fade(Math.abs(eyeX), 0.014, 0.026)) *
    (1 - fade(Math.abs(y - browLine), 0.0015, 0.005));
  for (let k = 0; k < 3; k++) {
    let v = data[offset + k];
    // Remove the loose strands above the eyes from the two long-haired
    // models. Hair on the rig itself follows the pose and accessories.
    if (index === 5 || index === 7) {
      const start = index === 5 ? 0.008 : 0.015;
      v = T.MathUtils.lerp(v, 144, fade(y, start, start + 0.009));
    }
    if (index === 4) v = 144 + (v - 144) * 0.68;
    if (index === 5 || index === 6 || index === 2 || index === 7)
      v *= 1 - brow * (index === 5 ? 0.47 : index === 7 ? 0.33 : 0.32);
    if (index === 6) v = T.MathUtils.lerp(v, Math.min(v, 145), eye);
    if (index === 2 || index === 3 || index === 4)
      v = T.MathUtils.lerp(v, Math.max(v, 127), eye * 0.83);
    v = T.MathUtils.lerp(
      v,
      (1 - pupil) * [56, 46, 40][k] + pupil * 21,
      iris * 0.94,
    );
    data[offset + k] = T.MathUtils.lerp(v, 168, spec);
  }
}
const tile = 256,
  size = tile * 2;
const atlas = createCanvas(tile * 4, tile * 6),
  ctx = atlas.getContext("2d");
for (const [i, [bucket, uid, ...fit]] of sources.entries()) {
  const scene = await load(bucket, uid);
  const { pixels, depths } = render(scene, ...fit);
  const patch = (x, y, r, k) => {
    const samples = [];
    for (let a = Math.round(x * size) - r; a <= x * size + r; a++)
      for (let b = Math.round(y * size) - r; b <= y * size + r; b++) {
        const j = a + b * size;
        samples.push(k === 3 ? depths[j] : pixels[4 * j + k]);
      }
    return samples.sort((a, b) => a - b)[samples.length >> 1];
  };
  // Calibrate to the two cheeks separately to suppress directional light
  // baked into the source. Keep lip pigments, freckles and eye contrast.
  const cheeks = [0.295, 0.705].map((x) =>
    [0, 1, 2].map((k) => patch(x, 0.506, 26, k)),
  );
  const eyes = [0.325, 0.675].map((x) => patch(x, 0.367, 12, 3));
  if (eyes.some((z) => z < -1e5) || cheeks.flat().some((v) => !v))
    throw Error("Missing face data " + uid);
  const img = ctx.createImageData(tile, tile);
  for (let y = 0; y < tile; y++)
    for (let x = 0; x < tile; x++) {
      const t = T.MathUtils.clamp((x / tile - 0.295) / 0.41, 0, 1),
        j = 2 * (y * size + x),
        dst = 4 * (y * tile + x);
      const mean = (arr, step, index) =>
        (arr[index] +
          arr[index + step] +
          arr[index + step * size] +
          arr[index + step * (size + 1)]) *
        0.25;
      for (let k = 0; k < 3; k++) {
        const ref = T.MathUtils.lerp(cheeks[0][k], cheeks[1][k], t);
        img.data[dst + k] = (mean(pixels, 4, j * 4 + k) * 144) / ref;
      }
      finishMaterial(
        i,
        img.data,
        dst,
        (x / tile - 0.5) * 0.18,
        0.066 - (y / tile) * 0.18,
      );
      // Depth relative to the eye plane, biased by 75 mm; keep alpha
      // nonzero to avoid losing colour precision in PNG decoders.
      const z =
        ((mean(depths, 1, j) - T.MathUtils.lerp(...eyes, t)) * 0.18) / size;
      img.data[dst + 3] = 255 * T.MathUtils.clamp((z + 0.075) / 0.125, 0.22, 1);
    }
  ctx.putImageData(img, (i % 4) * tile, Math.floor(i / 4) * tile);
}

// The two Nodeaxis adaptations supply bind-pose geometry only. Cache the
// depth planes so the bake stays stable as the player models change.
// To regenerate them, pass paths to Kabir.glb and the legacy Mira GLB
// from revision b71844b2 after --heads.
const artwork = new URL("source/characters/", import.meta.url);
const templates = new URL("mumbai-depth.png", artwork);
if (process.argv[2] === "--heads") {
  const out = createCanvas(tile * 2, tile),
    surface = out.getContext("2d");
  for (const [i, path] of process.argv.slice(3, 5).entries()) {
    const model = await readModel(path);
    model.traverse((mesh) => {
      if (mesh.isMesh && !mesh.material.name.endsWith("Skin"))
        mesh.material.map = null;
    });
    const { depths } = render(
      model,
      95,
      i ? 13.55 : 15.7,
      i ? 6.75 : 5.91,
      0,
      0,
      i ? 1.07 : 0.91,
    );
    const data = surface.createImageData(tile, tile);
    const eye =
      (depths[Math.round(size * 0.367) * size + Math.round(size * 0.325)] +
        depths[Math.round(size * 0.367) * size + Math.round(size * 0.675)]) *
      0.5;
    for (let y = 0; y < tile; y++)
      for (let x = 0; x < tile; x++) {
        const start = 4 * (x + y * tile);
        const j = 2 * (x + y * size);
        // The mouth opening exposes a few inner mesh vertices. Bridge the
        // slit so it doesn't cast a deep crease across the closed lips.
        const front =
          y > 175 && y < 192 && Math.abs(x - 128) < 45
            ? Math.max(
                depths[j],
                0.5 * (depths[j - 4 * size] + depths[j + 4 * size]),
              )
            : depths[j];
        const z = ((front - eye) * 0.18) / size;
        data.data.fill((255 * (z + 0.075)) / 0.125, start, start + 3);
        data.data[start + 3] = 255;
      }
    surface.putImageData(data, i * tile, 0);
  }
  fs.writeFileSync(templates, out.toBuffer("image/png"));
}

// Portrait sheet order. Left/right pupils, eye level and closed lip line
// in source pixels, then female-template blend, nose breadth and projection.
const residents = [
  [112, 215, 114, 222, 0.3, 0.97, 1],
  [422, 530, 114, 210, 0.16, 1.12, 1.08],
  [734, 842, 116, 221, 0.06, 1.08, 1.04],
  [1047, 1154, 117, 228, 0.28, 1.16, 1.14],
  [111, 216, 436, 539, 0.85, 1.07, 0.92],
  [422, 526, 427, 536, 0.72, 1.05, 1.06],
  [737, 845, 431, 540, 0.97, 0.93, 1],
  [1057, 1169, 432, 535, 0.8, 1.13, 1.09],
  [111, 221, 736, 843, 0.13, 0.95, 1.16],
  [422, 529, 742, 846, 0.34, 1.03, 1.02],
  [737, 843, 747, 852, 0.9, 1.02, 0.96],
  [1051, 1163, 740, 854, 0.78, 0.93, 1.05],
  [115, 217, 1072, 1166, 0.78, 1.06, 0.75],
  [427, 535, 1061, 1169, 0.63, 0.95, 0.81],
  [736, 837, 1074, 1178, 0.94, 1.03, 0.72],
  [1054, 1152, 1074, 1184, 0.88, 0.94, 0.84],
];
const texture = await loadImage(
  fs.readFileSync(new URL("mumbai.png", artwork)),
);
const relief = await loadImage(fs.readFileSync(templates));
const plane = createCanvas(tile * 2, tile).getContext("2d");
plane.drawImage(relief, 0, 0);
const depth = plane.getImageData(0, 0, tile * 2, tile).data;
const clip = T.MathUtils.clamp;
function heightAt(index, x, y) {
  const xx = clip(x, 0, tile - 2),
    yy = clip(y, 0, tile - 2);
  const u = Math.floor(xx),
    v = Math.floor(yy);
  const pos = 4 * (u + index * tile + v * tile * 2);
  const sample = (row) => T.MathUtils.lerp(depth[row], depth[row + 4], xx - u);
  return T.MathUtils.lerp(sample(pos), sample(pos + tile * 8), yy - v);
}
const face = createCanvas(tile, tile).getContext("2d");
for (const [
  i,
  [left, right, eyesY, lipsY, blend, width, projection],
] of residents.entries()) {
  // Register the pupils with the rigs and the mouth with the lip crease.
  const sx = (right - left) / 63,
    sy = (lipsY - eyesY) / 65;
  face.drawImage(
    texture,
    (left + right) * 0.5 - 90 * sx,
    eyesY - 66 * sy,
    sx * 180,
    sy * 180,
    0,
    0,
    tile,
    tile,
  );
  const img = face.getImageData(0, 0, tile, tile);
  const a = img.data;
  const reference = [0, 1, 2].map((k) => {
    const values = [];
    for (let y = 114; y < 138; y++)
      for (let x = 68; x < 94; x++) {
        for (const col of [x, tile - x])
          values.push(a[4 * (y * tile + col) + k]);
      }
    return values.sort((a, b) => a - b)[values.length >> 1];
  });
  for (let y = 0; y < tile; y++)
    for (let x = 0; x < tile; x++) {
      const p = 4 * (y * tile + x),
        dx = x - tile * 0.5,
        dy = y - 141;
      for (let k = 0; k < 3; k++) a[p + k] = (144 * a[p + k]) / reference[k];
      // Adapt the bridge and alae independently of the orbit and mouth.
      const nose = Math.exp(-((dx / 32) ** 2 + (dy / 39) ** 2));
      const u = x + dx * (1 / width - 1) * nose;
      const z = T.MathUtils.lerp(heightAt(0, u, y), heightAt(1, u, y), blend);
      a[p + 3] = clip(z + (projection - 1) * nose * 68, 56, 255);
    }
  ctx.putImageData(img, (i % 4) * tile, (2 + Math.floor(i / 4)) * tile);
}

fs.writeFileSync(
  new URL("../public/crowd/faces.webp", import.meta.url),
  // WebP stores the geometry channel losslessly, even at lossy RGB quality.
  atlas.toBuffer("image/webp", 95),
);
