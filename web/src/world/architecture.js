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
// One hand-painted look per shop: a Devanagari face, a Latin face, ink, frame and layout.
const face = (family, weight = 400, style = "normal", spacing = 0) => ({
  family,
  weight,
  style,
  spacing,
});
const letterings = [
  {
    local: face("Rozha One"),
    en: face("Abril Fatface", 400, "normal", 2),
    ink: "#f6e3b4",
    frame: "double",
  },
  {
    local: face("Yatra One"),
    en: face("Lobster"),
    titleCase: true,
    ink: "#ffe27a",
    frame: "none",
    layout: "stack",
  },
  {
    local: face("Mukta", 800),
    en: face("Montserrat", 700, "normal", 3),
    ink: "#ffffff",
    frame: "rule",
  },
  {
    local: face("Teko", 600),
    en: face("Teko", 600, "normal", 6),
    ink: "#ffd23f",
    frame: "inset",
    layout: "english-first",
  },
  {
    local: face("Eczar", 700),
    en: face("Playfair Display", 700, "italic"),
    ink: "#e9c46a",
    frame: "double",
  },
  {
    local: face("Baloo 2", 800),
    en: face("Baloo 2", 800, "normal", 1),
    ink: "#fff6dd",
    frame: "rule",
  },
  {
    local: face("Martel", 800),
    en: face("Roboto Slab", 700, "normal", 8),
    ink: "#f2f5f8",
    frame: "inset",
    layout: "stack",
  },
  {
    local: face("Sarpanch", 700),
    en: face("Sarpanch", 700),
    ink: "#fff1d6",
    frame: "none",
    split: 820,
  },
];
const fontSheet =
  "https://fonts.googleapis.com/css2?family=Rozha+One&family=Abril+Fatface&family=Yatra+One&family=Lobster&family=Mukta:wght@800&family=Montserrat:wght@700&family=Teko:wght@600&family=Eczar:wght@700&family=Playfair+Display:ital,wght@1,700&family=Baloo+2:wght@800&family=Martel:wght@800&family=Roboto+Slab:wght@700&family=Sarpanch:wght@700&display=block";
const fontSpec = (f, px) =>
  f.style + " " + f.weight + " " + px + 'px "' + f.family + '"';

// Wait for every sign face (and the glyph subsets each sign needs), but never stall the world on a slow network.
async function loadLettering() {
  if (typeof document === "undefined" || !document.fonts) return;
  const ready = new Promise((resolve) => {
    let link = document.querySelector("link[data-shop-fonts]");
    if (!link) {
      link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = fontSheet;
      link.dataset.shopFonts = "";
      document.head.append(link);
    }
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", resolve, { once: true });
  }).then(() =>
    Promise.all(
      trades.flatMap(([, local, en], i) => [
        document.fonts.load(fontSpec(letterings[i].local, 100), local),
        document.fonts.load(fontSpec(letterings[i].en, 100), en),
      ]),
    ),
  );
  await Promise.race([
    ready.catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, 5000)),
  ]);
}

const fallback = {
  local: '"Kohinoor Devanagari","Noto Sans Devanagari",sans-serif',
  en: "Arial,sans-serif",
};
function fascia([, marathi, english, color], look) {
  const W = 1536,
    H = 216;
  const board = document.createElement("canvas");
  board.width = W;
  board.height = H;
  const c = board.getContext("2d");
  c.fillStyle = color;
  c.fillRect(0, 0, W, H);
  // A faint vertical sheen so flat boards read as painted tin.
  const sheen = c.createLinearGradient(0, 0, 0, H);
  sheen.addColorStop(0, "#ffffff14");
  sheen.addColorStop(0.55, "#00000000");
  sheen.addColorStop(1, "#00000026");
  c.fillStyle = sheen;
  c.fillRect(0, 0, W, H);
  c.strokeStyle = look.ink + "aa";
  if (look.frame === "rule" || look.frame === "double") {
    c.lineWidth = 3;
    c.strokeRect(12, 12, W - 24, H - 24);
  }
  if (look.frame === "double") {
    c.lineWidth = 1.5;
    c.strokeRect(22, 22, W - 44, H - 44);
  }
  if (look.frame === "inset") {
    c.fillStyle = "#00000030";
    c.fillRect(18, 18, W - 36, H - 36);
    c.lineWidth = 5;
    c.strokeStyle = look.ink;
    c.strokeRect(18, 18, W - 36, H - 36);
  }
  c.textAlign = "center";
  c.textBaseline = "alphabetic";
  c.fillStyle = look.ink;
  c.shadowColor = "#0000005a";
  c.shadowOffsetX = 3;
  c.shadowOffsetY = 3;
  // Shrink to fit, then centre the drawn glyphs (not the font's nominal box) on cy.
  function write(text, f, fall, cx, cy, width, maxPx) {
    let px = maxPx;
    c.letterSpacing = f.spacing + "px";
    do {
      c.font = fontSpec(f, px--) + "," + fall;
    } while (c.measureText(text).width > width && px > 30);
    const m = c.measureText(text);
    c.fillText(
      text,
      cx,
      cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
    );
  }
  const local = (cx, cy, w, px) =>
    write(marathi, look.local, fallback.local, cx, cy, w, px);
  // Script faces read wrong in capitals, so they get title case.
  const latin = look.titleCase
    ? english.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase())
    : english;
  const en = (cx, cy, w, px) =>
    write(latin, look.en, fallback.en, cx, cy, w, px);
  if (look.layout === "stack") {
    local(W / 2, 76, 1300, 92);
    c.shadowColor = "transparent";
    c.fillRect(W / 2 - 200, 124, 400, 2);
    c.shadowColor = "#0000005a";
    en(W / 2, 164, 1200, 62);
  } else {
    // Split board; english-first swaps the halves.
    const swap = look.layout === "english-first";
    const split = look.split ?? (swap ? 830 : 706);
    c.shadowColor = "transparent";
    c.fillRect(split, 43, 3, 130);
    c.shadowColor = "#0000005a";
    const left = [split / 2 + 4, split - 80];
    const right = [(split + W) / 2, W - split - 80];
    if (swap) {
      en(left[0], 110, left[1], 110);
      local(right[0], 110, right[1], 100);
    } else {
      local(left[0], 110, left[1], 100);
      en(right[0], 110, right[1], 100);
    }
  }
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
  const lettering = loadLettering();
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
  await lettering;
  const signs = trades.map((t, i) => fascia(t, letterings[i]));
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
