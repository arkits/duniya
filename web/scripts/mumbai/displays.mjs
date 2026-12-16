// node web/scripts/mumbai/displays.mjs
// Each pair of boards belongs to the display directly below it. The order
// within each set follows the eight open trades in world/storefronts.ts.
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";

const names = [
  // Old shopping streets
  ["कॅफे गुलशन", "CAFÉ GULSHAN", "रॉयल इराणी", "ROYAL IRANI CAFÉ"],
  ["रसीला फळ भांडार", "RASILA FRUITS", "सुवर्ण आंबा", "SUVARNA MANGOES"],
  ["विश्वास औषधालय", "VISHWAS CHEMIST", "दवाबाजार मेडिकल", "DAWA BAZAAR MEDICAL"],
  ["मॉडर्न रेडिओ", "MODERN RADIO CO.", "भारत रेडिओ हाऊस", "BHARAT RADIO HOUSE"],
  ["पैठणी महाल", "PAITHANI MAHAL", "सोनाली सिल्क्स", "SONALI SILKS"],
  ["जुनी पुस्तके", "OLD BOOK CORNER", "किताब घर", "KITAB GHAR"],
  ["सुगंध मसाले", "SUGANDH SPICES", "कोकण मसाला भांडार", "KONKAN MASALA"],
  ["मोगरा फुलवाले", "MOGRA FLOWERS", "श्री गणेश हारवाले", "GANESH GARLANDS"],
  // Neighbourhood bazaars
  ["राजू कटिंग चहा", "RAJU CUTTING CHAI", "शिवनेरी वडा पाव", "SHIVNERI VADA PAV"],
  ["ताजी भाजी", "TAZI BHAJI", "शेतकरी भाजी केंद्र", "FARM FRESH SABZI"],
  ["जनता मेडिकल", "JANATA MEDICAL", "ममता औषधालय", "MAMTA PHARMACY"],
  [
    "अमन मोबाईल",
    "AMAN MOBILE CARE",
    "मित्र मोबाईल रिपेअर",
    "MITRA MOBILE REPAIR",
  ],
  ["सखी टेलर्स", "SAKHI TAILORS", "राज सिलाई सेंटर", "RAJ TAILORING"],
  ["विद्या स्टेशनरी", "VIDYA STATIONERY", "शारदा बुक सेंटर", "SHARDA BOOKS"],
  ["लक्ष्मी किराणा", "LAXMI KIRANA", "संतोष जनरल स्टोअर्स", "SANTOSH STORES"],
  ["पूजा पुष्प भांडार", "POOJA FLOWERS", "गणेश फुलवाले", "GANESH FLORIST"],
  // Contemporary avenues
  ["लोफ बेकरी", "LOAF BAKERY", "कॅफे मेपल", "CAFÉ MAPLE"],
  ["रसधारा", "RASDHARA JUICE BAR", "सिट्रस ज्यूस", "CITRUS JUICE CO."],
  ["सिटी फार्मसी", "CITY PHARMACY", "हेल्थ प्लस", "HEALTH PLUS"],
  ["स्मार्ट डिजिटल", "SMART DIGITAL", "निऑन इलेक्ट्रॉनिक्स", "NEON ELECTRONICS"],
  ["रेवा स्टुडिओ", "REVA STUDIO", "रंगरेषा", "RANGRESHA"],
  ["वाचनालय", "THE READING ROOM", "शब्द बुक्स", "SHABD BOOKS"],
  ["ग्रीन बास्केट", "GREEN BASKET", "डेली पॅन्ट्री", "DAILY PANTRY"],
  ["फ्लोरा", "FLORA • FLOWERS", "पुष्पगुच्छ", "BOUQUET STUDIO"],
  // Coastal lanes
  ["उडुपी उपाहारगृह", "UDUPI TIFFIN ROOM", "कावेरी कॉफी", "KAVERI COFFEE"],
  ["नारळ पाणी", "COCONUT CORNER", "किनारा फळ भांडार", "KINARA FRUITS"],
  ["सागर मेडिकल", "SAGAR MEDICAL", "आशा केमिस्ट", "ASHA CHEMIST"],
  ["समय घड्याळे", "SAMAY WATCHES", "टाइम हाऊस", "TIME HOUSE"],
  ["नीलम वस्त्रालय", "NEELAM TEXTILES", "मलमल", "MALMAL COTTONS"],
  ["समुद्र बुक स्टॉल", "SAMUDRA BOOK STALL", "वाचक मित्र", "VACHAN BOOKS"],
  ["गोवा स्टोअर्स", "GOA STORES", "महालक्ष्मी धान्य भांडार", "MAHALAXMI GRAINS"],
  ["हिरवळ रोपवाटिका", "HIRWAL NURSERY", "ग्रीन लीफ", "GREEN LEAF PLANTS"],
  // Shutter paintings in pairs by district
  ["क्लासिक टेलर्स", "CLASSIC TAILORS", "मोहन शिंपी", "MOHAN TAILORS"],
  ["राजा सायकल मार्ट", "RAJA CYCLE MART", "न्यू बॉम्बे सायकल", "NEW BOMBAY CYCLES"],
  ["रूपाली साड्या", "RUPALI SAREES", "सुवर्ण कला", "SUVARNA KALA"],
  ["सूर्य टायर्स", "SURYA TYRES", "गती ऑटो", "GATI AUTO WORKS"],
  ["कमळ बुटीक", "KAMAL BOUTIQUE", "पद्म स्टुडिओ", "PADMA STUDIO"],
  ["स्पीड मोटर्स", "SPEED MOTORS", "अपेक्स स्पोर्ट्स", "APEX SPORTS"],
  ["सह्याद्री ट्रॅव्हल्स", "SAHYADRI TRAVELS", "मुंबई टॅक्सी सेवा", "MUMBAI TAXI SERVICE"],
  ["बंदर गोदाम", "HARBOUR DEPOT", "सागर ट्रान्सपोर्ट", "SAGAR TRANSPORT"],
];
const palette = [
  ["#7d2722", "#ffdf92"],
  ["#134c3c", "#ffeabe"],
  ["#233959", "#f6dfa1"],
  ["#efe0bd", "#622621"],
  ["#cc3621", "#fff5bd"],
  ["#f6c526", "#50211d"],
  ["#2752a2", "#faf1d8"],
  ["#892057", "#fff3bc"],
  ["#252833", "#f2d09a"],
  ["#f4e4db", "#722d42"],
  ["#0e766f", "#eff7ed"],
  ["#f7f6e6", "#213953"],
  ["#183e68", "#ffe495"],
  ["#12807d", "#ffefcd"],
  ["#e48236", "#382320"],
  ["#f5dfb4", "#174743"],
];
const sheets = ["arcade", "bazaar", "avenue", "coast", "shutters", "lobbies"];
const W = 384,
  H = 320;
const canvas = createCanvas(W * 6, H * 8),
  c = canvas.getContext("2d");
c.imageSmoothingQuality = "high";
function rect(x, y, w, h, colour) {
  c.fillStyle = colour;
  c.fillRect(x, y, w, h);
}
function board(id, variant) {
  const theme = id < 32 ? Math.floor(id / 8) : Math.floor((id - 32) / 2);
  const [local, english] = names[id].slice(variant * 2);
  const [bg, ink] =
    palette[theme * 4 + ((id * 3 + variant * 2 + Math.floor(id / 3)) % 4)];
  const design = (id + variant * 3 + theme) % 4;
  c.save();
  c.translate(0, variant ? 0 : 64);
  rect(0, 0, W, 64, bg);
  const label = (s, x, y, w, size, font) => {
    c.font = "bold " + size + 'px "' + font + '"';
    c.textAlign = "center";
    c.fillStyle = ink;
    c.fillText(s, x, y, w);
  };
  const mr = theme === 0 ? "Noto Serif Devanagari" : "Noto Sans Devanagari";
  const en = design === 0 || theme === 0 ? "DejaVu Serif" : "DejaVu Sans";
  if (design === 0 || design === 2) {
    for (const y of [5, 58]) rect(9, y, W - 18, 1, ink);
    if (design === 0) for (const x of [11, W - 14]) rect(x, 8, 2, 48, ink);
    label(local, 192, 34, 340, 27, mr);
    label(english, 192, 53, 342, 16, en);
  } else {
    const swap = design === 3;
    const left = swap ? english : local,
      right = swap ? local : english;
    rect(191, 10, 2, 44, ink);
    for (const y of [4, 58]) rect(8, y, W - 16, 2, ink);
    label(left, 99, 41, 152, swap ? 21 : 25, swap ? en : mr);
    label(right, 285, 41, 152, swap ? 25 : 21, swap ? mr : en);
  }
  for (const x of [6, W - 8])
    for (const y of [8, 54]) rect(x, y, 2, 2, "#362b25ba");
  rect(0, 0, W, 3, "#23150fc0");
  rect(0, 61, W, 3, "#150e0cb0");
  c.restore();
}
if (names.length !== 40) throw Error("Expected 40 pairs of shop signs");
for (const [index, name] of sheets.entries()) {
  const image = await loadImage(
    new URL(`../source/textures/shops/${name}.webp`, import.meta.url),
  );
  const w = image.width / 2,
    h = image.height / 4;
  for (let j = 0; j < 8; j++) {
    const id = index * 8 + j;
    c.save();
    c.translate((id % 6) * W, Math.floor(id / 6) * H);
    rect(0, 0, W, H, "#231f1d");
    if (id < 40) for (const v of [0, 1]) board(id, v);
    c.drawImage(
      image,
      (j % 2) * w + 4,
      Math.floor(j / 2) * h + 4,
      w - 8,
      h - 8,
      0,
      128,
      W,
      192,
    );
    const shade = c.createLinearGradient(0, 128, 0, 176);
    shade.addColorStop(0, "#130e0bd1");
    shade.addColorStop(1, "#130e0b00");
    rect(0, 128, W, 48, shade);
    for (const x of [0, W - 6]) rect(x, 0, 6, H, "#271c1999");
    rect(0, 316, W, 4, "#463d33");
    c.restore();
  }
}
writeFileSync(
  new URL("../../public/shops/displays.webp", import.meta.url),
  canvas.toBuffer("image/webp", 90),
);
