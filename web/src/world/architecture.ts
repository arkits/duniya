import { paintDish } from "../districts/chowpatty-vendors.ts";
import { finished } from "../render/texture-budget.ts";
import { patchShader } from "../render/patch-shader.ts";
import { displayMaterial, shopDisplays } from "./shop-displays.ts";
import { createFortDetails } from "./fort-detail.ts";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import type { BufferGeometry, Material } from "three";
import type { Face, Put } from "../types/dressing.ts";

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
        const parts: [BufferGeometry, Material][] = [];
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
  return (
    put: Put,
    name: string,
    x: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rotation: number,
    tint: T.ColorRepresentation,
  ) => {
    if (!started) {
      dress(put);
      started = true;
    }
    for (const [geo, mat] of models[name])
      put(geo, mat, tint, x, 3.72, z, w, h, d, rotation);
  };
}

// Kind (which interior photo), Marathi, English, board colour and lettering (index into letterings).
type Board = [
  trade: string,
  local: string,
  english: string,
  color: string,
  look: number,
];
const teaBoard: Board = [
  "chai",
  "साईकृपा चहा आणि वडा पाव",
  "CHAI & VADA PAV",
  "#d89b51",
  0,
];
const trades: Board[] = [
  ["chai", "इराणी चहा", "IRANI TEA HOUSE", "#86372a", 0],
  ["chai", "सागर उपाहारगृह", "CAFE SAGAR", "#16463e", 4],
  ["chai", "अन्नपूर्णा उपाहारगृह", "ANNAPURNA LUNCH HOME", "#5b2a4a", 11],
  ["chai", "मामा वडापाव", "MAMA VADA PAV", "#b2361c", 8],
  ["chai", "गुरुकृपा चहा केंद्र", "GURUKRUPA TEA STALL", "#2f4a33", 9],
  ["fruit", "ताजी फळे", "KONKAN FRUITS", "#586f32", 1],
  ["fruit", "वरळी फळ भांडार", "WORLI FRUIT MART", "#985422", 5],
  ["fruit", "हापूस आंबा केंद्र", "HAPUS MANGO CENTRE", "#1d5a3a", 10],
  ["fruit", "हरी ओम फ्रूट्स", "HARI OM FRUITS", "#7a2340", 3],
  ["fruit", "साई फळ विक्रेते", "SAI FRUIT STALL", "#24577a", 9],
  ["chemist", "आरोग्य औषधालय", "AAROGYA CHEMIST", "#147575", 2],
  ["chemist", "जीवन मेडिकल", "JEEVAN MEDICAL", "#324e71", 6],
  ["chemist", "संजीवनी मेडिकल", "SANJEEVANI MEDICAL", "#1f6b4f", 7],
  ["chemist", "श्री गणेश केमिस्ट", "SHREE GANESH CHEMIST", "#8c2f2f", 11],
  ["chemist", "आधार औषधालय", "AADHAR PHARMACY", "#2a2f6e", 4],
  ["repair", "मोबाईल सेवा", "MEHTA MOBILE", "#254267", 3],
  ["repair", "नवीन इलेक्ट्रॉनिक्स", "NAVEEN ELECTRONICS", "#813932", 7],
  ["repair", "पाटील रेडिओ हाऊस", "PATIL RADIO HOUSE", "#4a3a2a", 0],
  ["repair", "जय मल्हार मोबाईल", "JAI MALHAR MOBILE", "#6a1f63", 8],
  ["repair", "देसाई घड्याळ दुरुस्ती", "DESAI WATCH REPAIR", "#1e4f5f", 6],
];
// Shop kinds in the order the layout numbers them, each with the boards painted for it.
const kinds = ["chai", "fruit", "chemist", "repair"].map((kind) =>
  trades.flatMap((t, i) => (t[0] === kind ? [i] : [])),
);
// Hand-painted looks: a Devanagari face, a Latin face, ink, frame and layout.
const face = (family: string, weight = 400, style = "normal", spacing = 0) => ({
  family,
  weight,
  style,
  spacing,
});
/** How a board is painted. */
interface Lettering {
  local: ReturnType<typeof face>;
  en: ReturnType<typeof face>;
  board?: string; // the trade's own colour without it
  ink: string;
  frame?: string;
  layout?: string;
  titleCase?: boolean;
  split?: number; // px from the left
}
const letterings: Lettering[] = [
  {
    local: face("Rozha One"),
    en: face("Abril Fatface", 400, "normal", 2),
    board: "#f3e1bb",
    ink: "#812c20",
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
    board: "#e6ecd8",
    ink: "#095745",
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
    board: "#eddfc1",
    ink: "#19403c",
    frame: "none",
    split: 820,
  },
  {
    local: face("Modak"),
    en: face("Modak", 400, "normal", 2),
    board: "#f6d797",
    ink: "#872917",
    frame: "rule",
  },
  {
    local: face("Kalam", 700),
    en: face("Kalam", 700),
    ink: "#ffffff",
    frame: "none",
  },
  {
    local: face("Khand", 600),
    en: face("Bebas Neue", 400, "normal", 5),
    ink: "#ffe9a8",
    frame: "inset",
    layout: "english-first",
  },
  {
    local: face("Amita", 700),
    en: face("Cinzel", 700, "normal", 2),
    board: "#eddbb5",
    ink: "#70232a",
    frame: "double",
  },
];
const fontSheet =
  "https://fonts.googleapis.com/css2?family=Rozha+One&family=Abril+Fatface&family=Yatra+One&family=Lobster&family=Mukta:wght@800&family=Montserrat:wght@700&family=Teko:wght@600&family=Eczar:wght@700&family=Playfair+Display:ital,wght@1,700&family=Baloo+2:wght@800&family=Martel:wght@800&family=Roboto+Slab:wght@700&family=Sarpanch:wght@700&family=Modak&family=Kalam:wght@700&family=Khand:wght@600&family=Bebas+Neue&family=Amita:wght@700&family=Cinzel:wght@700&display=block";
const fontSpec = (f: ReturnType<typeof face>, px: number) =>
  f.style + " " + f.weight + " " + px + 'px "' + f.family + '"';

// Wait for every sign face (and the glyph subsets each sign needs), but never stall the world on a slow network.
async function loadLettering() {
  if (typeof document === "undefined" || !document.fonts) return;
  const ready = new Promise((resolve) => {
    let link = document.querySelector<HTMLLinkElement>("link[data-shop-fonts]");
    if (!link) {
      link = document.createElement("link");
      link.rel = "stylesheet";
      // Without this the page cannot see which fonts to keep (offline.ts).
      link.crossOrigin = "anonymous";
      link.href = fontSheet;
      link.dataset.shopFonts = "";
      document.head.append(link);
    }
    link.addEventListener("load", resolve, { once: true });
    link.addEventListener("error", resolve, { once: true });
  }).then(() =>
    Promise.all(
      [...trades, teaBoard].flatMap(([, local, en, , look]) => [
        document.fonts.load(fontSpec(letterings[look].local, 100), local),
        document.fonts.load(fontSpec(letterings[look].en, 100), en),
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
// Rain works its way under the enamel from the rim and screw holes.
// Bake it over the lettering once so all instances share the same wear.
function weatherBoard(
  c: CanvasRenderingContext2D,
  w: number,
  h: number,
  seed: number,
) {
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  c.shadowColor = "transparent";
  const wash = c.createLinearGradient(0, 0, 0, h);
  wash.addColorStop(0, "#311909a6");
  wash.addColorStop(0.061, "#6741212c");
  wash.addColorStop(0.18, "#fff1cb24");
  wash.addColorStop(0.69, "#e5ccb20f");
  wash.addColorStop(0.94, "#54220420");
  wash.addColorStop(1, "#270e037d");
  c.fillStyle = wash;
  c.fillRect(0, 0, w, h);

  function drip(
    x: number,
    y: number,
    width: number,
    length: number,
    strength: string,
  ) {
    const rust = c.createLinearGradient(0, y, 0, y + length);
    rust.addColorStop(0, strength);
    rust.addColorStop(1, "#6e381500");
    c.fillStyle = rust;
    c.fillRect(x - width * 0.5, y, width, length);
  }
  for (let i = 0; i < 51; i++) {
    const x = random() * w;
    drip(x, 0, 6 + random() * 26, 28 + random() * 152, "#3a201331");
    drip(x, 0, 1 + random() * 4, 13 + random() * 109, "#36180843");
  }
  for (let i = 0; i < 250; i++) {
    const x = random() * w;
    const y = (random() < 0.5 ? 0 : h) + (random() - 0.5) * h * random() ** 3;
    c.fillStyle = random() < 0.67 ? "#421f0c96" : "#f0dcc07b";
    for (let j = 0; j < 7; j++)
      c.fillRect(
        x + random() * 15,
        y + random() * 7 - 4,
        1 + random() * 7,
        1 + random() * 3,
      );
  }
  for (const x of [34, w * 0.335, w * 0.665, w - 34]) {
    for (const y of [23, h - 23]) {
      drip(x, y, 14, 46 + random() * 72, "#8c360677");
      drip(x + 1, y, 4, 54 + random() * 95, "#50251396");
      const bolt = c.createRadialGradient(x - 2, y - 2, 0, x, y, 9);
      bolt.addColorStop(0, "#ffe9bd");
      bolt.addColorStop(0.41, "#796552");
      bolt.addColorStop(0.62, "#251808");
      bolt.addColorStop(1, "#89431400");
      c.fillStyle = bolt;
      c.fillRect(x - 9, y - 9, 18, 18);
    }
  }
}

function fascia([, marathi, english, color]: Board, look: Lettering) {
  const W = 1536,
    H = 216;
  const board = document.createElement("canvas");
  board.width = W;
  board.height = H;
  const c = board.getContext("2d")!;
  c.fillStyle = look.board ?? color;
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
  const shadow = look.board ? "#fff3cf96" : "#0000005a";
  c.shadowColor = shadow;
  c.shadowOffsetX = 3;
  c.shadowOffsetY = 3;
  // Shrink to fit, then centre the drawn glyphs (not the font's nominal box) on cy.
  function write(
    text: string,
    f: ReturnType<typeof face>,
    fall: string,
    cx: number,
    cy: number,
    width: number,
    maxPx: number,
  ) {
    let px = maxPx;
    c.letterSpacing = f.spacing + "px";
    do {
      c.font = fontSpec(f, px--) + "," + fall;
    } while (c.measureText(text).width > width && px > 30);
    const m = c.measureText(text);
    const half = (m.actualBoundingBoxAscent + m.actualBoundingBoxDescent) / 2;
    c.fillText(
      text,
      cx,
      cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2,
    );
    return { top: cy - half, bottom: cy + half };
  }
  const local = (cx: number, cy: number, w: number, px: number) =>
    write(marathi, look.local, fallback.local, cx, cy, w, px);
  // Script faces read wrong in capitals, so they get title case.
  const latin = look.titleCase
    ? english.toLowerCase().replace(/\b\w/g, (ch) => ch.toUpperCase())
    : english;
  const en = (cx: number, cy: number, w: number, px: number) =>
    write(latin, look.en, fallback.en, cx, cy, w, px);
  if (look.layout === "tea") {
    c.shadowColor = "transparent";
    paintDish(c, "chai", 149, 108);
    paintDish(c, "vada", W - 149, 108);
    local(W / 2, 83, 1020, 96);
    c.fillStyle = "#45251c";
    en(W / 2, 162, 970, 60);
    for (const side of [-1, 1])
      c.fillRect(W / 2 + side * 409 - 94, 159, 188, 4);
  } else if (look.layout === "stack") {
    const above = local(W / 2, 76, 1300, 92);
    const below = en(W / 2, 164, 1200, 62);
    // Only rule the gap when deep matras leave room for it.
    if (below.top - above.bottom > 12) {
      c.shadowColor = "transparent";
      c.fillRect(W / 2 - 200, (above.bottom + below.top) / 2 - 1, 400, 2);
    }
  } else {
    // Split board; english-first swaps the halves.
    const swap = look.layout === "english-first";
    const split = look.split ?? (swap ? 830 : 706);
    c.shadowColor = "transparent";
    c.fillRect(split, 43, 3, 130);
    c.shadowColor = shadow;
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
  weatherBoard(c, W, H, parseInt(color.slice(1), 16));
  const map = finished(new T.CanvasTexture(board));
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return new T.MeshStandardMaterial({ map, roughness: 0.78 });
}
export async function shops(
  loader: T.TextureLoader,
  evening: T.IUniform<number>,
) {
  const interiors: Record<string, T.MeshStandardMaterial> = {};
  const [sheet, archive] = await Promise.all([
    shopDisplays(),
    loader.loadAsync("/fort.jpg"),
    loadLettering(),
    ...[...new Set(trades.map((t) => t[0]))].map(async (key) => {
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
  ]);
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
  const displays = displayMaterial(sheet);
  const signs = trades.map((t) => fascia(t, letterings[t[4]]));
  const teaSign = fascia(teaBoard, {
    ...letterings[0],
    layout: "tea",
    board: "#edbb73",
    ink: "#8c2416",
  });
  // Backlight the painted boards and display windows with their own
  // lettering and goods. Keep the atlas UV patch on the shared panels.
  for (const m of [displays, ...Object.values(interiors), ...signs, teaSign]) {
    const compile = m.onBeforeCompile;
    m.onBeforeCompile = (shader, renderer) => {
      compile.call(m, shader, renderer);
      shader.uniforms.evening = evening;
      shader.fragmentShader =
        "uniform float evening;\n" +
        patchShader(shader.fragmentShader, [
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
        totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.28,.98,.65)*evening;`,
        ]);
    };
  }
  return (
    face: Face,
    u: number,
    shop: number,
    variant: number,
    heritage = false,
    canvas = false,
    recess = 0,
  ) => {
    if (heritage) {
      face(u, 1.904, 6.036, 6, 3.562, 1, 0xffeedd, archPanels[u > 0 ? 1 : 0]);
      return;
    }
    // Keep Fort's painted boards and the walk-in cafe among the new
    // interiors. A display and its sign always share the same atlas cell.
    const pick = ((variant % 16) + 16) % 16;
    let color: T.ColorRepresentation;
    face(u, 3.207, 6.2, 5.9, 0.865, 0.44, 0x282923);
    if (recess || (shop < kinds.length && pick % 4 === 0)) {
      const boards = kinds[recess ? 0 : shop];
      const id =
        boards[((variant % boards.length) + boards.length) % boards.length];
      const [key, , , frame] = trades[id];
      color = frame;
      face(u, 1.613, 6.006 - recess, 5.5, 2.75, 1, 0xffffff, interiors[key]);
      face(
        u,
        3.207,
        6.428,
        5.82,
        0.819,
        1,
        0xffffff,
        recess ? teaSign : signs[id],
      );
    } else {
      const theme = [0, 1, 0, 3, 0, 2, 1, 3][pick % 8];
      const cell = theme * 8 + shop;
      color = [0x744737, 0x365771, 0x345347, 0x196f78][theme];
      face(u, 1.613, 6.006, 5.5, 2.75, 1, new T.Color(cell, 0, 0), displays);
      face(
        u,
        3.207,
        6.428,
        5.82,
        0.819,
        1,
        new T.Color(cell, 1 + Math.floor(pick / 8), 0),
        displays,
      );
    }
    for (const s of [-1, 1]) {
      face(u + s * 2.81, 1.48, 6.053, 0.15, 2.67, 0.095, color);
      if (!canvas) face(u + s * 2.67, 2.544, 6.52, 0.032, 0.21, 0.96, 0x343537);
    }
    if (canvas) {
      face(u, 2.667, 6.188, 5.81, 0.055, 0.407, 0x544741);
      return;
    }
    face(u, 2.639, 6.55, 5.85, 0.086, 1.11, color);
    face(u, 2.555, 7.088, 5.85, 0.155, 0.047, color);
    face(u, 2.61, 7.117, 5.85, 0.018, 0.014, 0xfff2ce);
  };
}
