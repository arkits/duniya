import { createFortDetails } from "./fort-detail.js";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Bake the source origin and scale once, then instance each material across the city.
export async function architecture() {
  const loader = new GLTFLoader();
  const [dress, entries] = await Promise.all([
    createFortDetails(),
    Promise.all(
      ["residency", "chawl", "hospital"].map(async (name) => {
        const { scene } = await loader.loadAsync("/models/" + name + ".glb");
        const bounds = new T.Box3().setFromObject(scene, true);
        const center = bounds.getCenter(new T.Vector3()),
          size = bounds.getSize(new T.Vector3());
        const parts = [];
        scene.traverse((o) => {
          if (!o.isMesh) return;
          const geo = o.geometry.clone().applyMatrix4(o.matrixWorld);
          geo.translate(-center.x, -bounds.min.y, -center.z);
          geo.scale(1 / size.x, 1 / size.y, 1 / size.z);
          if (o.material.map) o.material.map.anisotropy = 8;
          parts.push([geo, o.material]);
        });
        return [name, parts];
      }),
    ),
  ]);
  const models = Object.fromEntries(entries);
  let started = false;
  return (put, name, x, z, w, h, d, rotation, tint) => {
    if (!started) {
      dress(put);
      started = true;
    }
    for (const [geo, mat] of models[name])
      put(geo, mat, tint, x, 3.72, z, w, h, d, rotation);
  };
}

const trades = [
  ["chai", "इराणी चहा", "IRANI TEA HOUSE", "#86372a"],
  ["fruit", "ताजी फळे", "KONKAN FRUITS", "#586f32"],
  ["chemist", "आरोग्य औषधालय", "AAROGYA CHEMIST", "#147575"],
  ["repair", "मोबाईल सेवा", "MEHTA MOBILE", "#254267"],
  ["chai", "सागर उपाहारगृह", "CAFE SAGAR", "#16463e"],
  ["fruit", "वरळी फळ भांडार", "WORLI FRUIT MART", "#985422"],
  ["chemist", "जीवन मेडिकल", "JEEVAN MEDICAL", "#324e71"],
  ["repair", "नवीन इलेक्ट्रॉनिक्स", "NAVEEN ELECTRONICS", "#813932"],
];
function fascia(marathi, english, color) {
  const board = document.createElement("canvas");
  board.width = 1536;
  board.height = 216;
  const c = board.getContext("2d");
  c.fillStyle = color;
  c.fillRect(0, 0, 1536, 216);
  c.strokeStyle = "#fff3cfaa";
  c.lineWidth = 3;
  c.strokeRect(12, 12, 1512, 192);
  c.fillStyle = "#fff6dd";
  c.fillRect(706, 43, 3, 130);
  c.textAlign = "center";
  c.textBaseline = "middle";
  function write(text, x, width, font) {
    let px = 103;
    do {
      c.font = "700 " + px-- + "px " + font;
    } while (c.measureText(text).width > width && px > 35);
    c.fillText(text, x, 116);
  }
  write(
    marathi,
    358,
    625,
    '"Kohinoor Devanagari","Noto Sans Devanagari",sans-serif',
  );
  write(english, 1118, 733, "Arial,sans-serif");
  const map = new T.CanvasTexture(board);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return new T.MeshStandardMaterial({ map, roughness: 0.78 });
}
export async function shops(loader) {
  const interiors = {};
  await Promise.all(
    [...new Set(trades.map((t) => t[0]))].map(async (key) => {
      const map = await loader.loadAsync("/shops/" + key + ".jpg");
      map.colorSpace = T.SRGBColorSpace;
      map.anisotropy = 8;
      interiors[key] = new T.MeshStandardMaterial({
        map,
        emissiveMap: map,
        emissive: 0x66615b,
        roughness: 0.85,
      });
    }),
  );
  const archive = await loader.loadAsync("/fort.jpg");
  archive.anisotropy = 8;
  archive.colorSpace = T.SRGBColorSpace;
  const archPanels = [0, 0.5].map((x) => {
    const map = archive.clone();
    map.offset.set(x, 0.105);
    map.repeat.set(0.5, 0.395);
    map.needsUpdate = true;
    return new T.MeshStandardMaterial({
      map,
      bumpMap: map,
      bumpScale: 0.016,
      roughness: 0.87,
    });
  });
  const signs = trades.map(([, local, en, c]) => fascia(local, en, c));
  return (face, u, shop, variant, heritage = false) => {
    if (heritage) {
      face(u, 1.904, 6.036, 6, 3.562, 1, 0xffeedd, archPanels[u > 0 ? 1 : 0]);
      return;
    }
    const id = shop + variant * 4;
    const [key, , , color] = trades[id];
    // The opening matches the full 2:1 interior photo. An independent 7:1 sign sits proud of the wall.
    face(u, 1.613, 6.006, 5.5, 2.75, 1, 0xffffff, interiors[key]);
    face(u, 3.207, 6.2, 5.9, 0.865, 0.44, 0x282923);
    face(u, 3.207, 6.428, 5.82, 0.819, 1, 0xffffff, signs[id]);
    for (const s of [-1, 1]) {
      face(u + s * 2.81, 1.48, 6.053, 0.15, 2.67, 0.095, color);
      face(u + s * 2.67, 2.544, 6.52, 0.032, 0.21, 0.96, 0x343537);
    }
    face(u, 2.639, 6.55, 5.85, 0.086, 1.11, color);
    face(u, 2.555, 7.088, 5.85, 0.155, 0.047, color);
    face(u, 2.61, 7.117, 5.85, 0.018, 0.014, 0xfff2ce);
  };
}
