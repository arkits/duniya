// One 4 x 8 sheet shared by the district meshes. Keep the order in sync
// with the board numbers in the district builders.
import { createCanvas } from "@napi-rs/canvas";
import { writeFileSync } from "node:fs";
const boards = [
  ["बोरिवली पश्चिम", "BORIVALI WEST", "184084", "fff7e1"],
  ["बेस्ट आगार", "BEST DEPOT", "fff5d8", "9c241e"],
  ["संजय गांधी राष्ट्रीय उद्यान", "S. G. NATIONAL PARK", "10624d", "fffbe5"],
  ["आरे दुग्ध वसाहत", "AAREY MILK COLONY", "21566a", "ffffff"],
  ["दूध संकलन केंद्र", "DAIRY UNIT  •  7", "fff6db", "28566a"],
  ["गरम चहा", "IRANI CHAI", "8f2e28", "ffde9c"],
  ["कुंभारवाडा", "KUMBHARWADA", "195957", "f2ead4"],
  ["महालक्ष्मी किराणा", "MAHALAXMI STORES", "ecb044", "752a20"],
  ["ताजा फरसाण", "FRESH FARSAN", "862532", "ffedb5"],
  ["शिवणकाम", "PAREKH TAILORS", "29548b", "fff3c9"],
  ["जुहू चौपाटी", "JUHU CHOWPATTY", "d94925", "fffae0"],
  ["भेळपुरी", "BHEL PURI", "ffd44c", "8c1b14"],
  ["गोळा", "KALA KHATTA", "2b7071", "ffeedb"],
  ["पवई तलाव", "POWAI BOAT HOUSE", "235958", "fff8d7"],
  ["कार्टर रोड", "CARTER ROAD", "184460", "f7eac4"],
  ["वरळी सी फेस", "WORLI SEA FACE", "184460", "f7eac4"],
  ["समुद्र कॅफे", "SAMUDRA CAFE", "3a1524", "ffd9a0"],
  ["ताजा ज्यूस", "JUICE CENTRE", "176f69", "fff0c4"],
  ["बन मस्का", "BUN MASKA", "f4d9a0", "7c2a1c"],
  ["आंबा • मोसंबी", "MANGO  •  MOSAMBI", "f6b436", "7a2314"],
  ["छत्रपती शिवाजी महाराज टर्मिनस", "MUMBAI  CSMT", "174678", "fff7e1"],
  ["उपनगरीय", "SUBURBAN", "154689", "ffffff"],
  ["लांब पल्ला", "MAIN LINE", "154689", "ffffff"],
  ["टॅक्सी थांबा", "TAXI STAND", "ffcb3b", "181e23"],
  ["कान्हेरी लेणी", "KANHERI CAVES", "245241", "ffe9ac"],
  ["तिकीट खिडकी", "TICKETS", "873f29", "fff1c7"],
  ["चैत्यगृह", "CHAITYA HALL", "6e4930", "ffedbc"],
  ["विश्रांती", "REST AREA", "245241", "fff0cd"],
  ["टर्मिनल १", "TERMINAL 1", "123243", "ffffff"],
  ["मुंबई  •  टर्मिनल २", "MUMBAI  •  TERMINAL 2", "102e3a", "ffdd8a"],
  ["आगमन", "ARRIVALS", "132f40", "ffffff"],
  ["प्रस्थान", "DEPARTURES", "ffbf2b", "182b38"],
];
const w = 480,
  h = 144,
  canvas = createCanvas(w * 4, h * (boards.length / 4)),
  ctx = canvas.getContext("2d");
for (const [i, [mr, en, bg, ink]] of boards.entries()) {
  ctx.save();
  ctx.translate((i % 4) * w, Math.floor(i / 4) * h);
  ctx.fillStyle = "#" + bg;
  ctx.fillRect(0, 0, w, h);
  ctx.lineWidth = 3;
  ctx.strokeStyle = ctx.fillStyle = "#" + ink;
  ctx.strokeRect(10, 10, w - 20, h - 20);
  ctx.textAlign = "center";
  ctx.font = 'bold 53px "Noto Sans Devanagari"';
  ctx.fillText(mr, w / 2, 70, w - 58);
  ctx.font = 'bold 36px "DejaVu Sans"';
  ctx.fillText(en, w / 2, 116, w - 48);
  for (const x of [21, w - 21])
    for (const y of [21, h - 21]) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  ctx.restore();
}
writeFileSync(
  new URL("../../public/place-boards.webp", import.meta.url),
  canvas.toBuffer("image/webp", 94),
);
