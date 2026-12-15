// White lettering on black. The material supplies the paint for each sign.
// Keep the atlas in map order so the street network needs only a place index.
import { createCanvas } from "@napi-rs/canvas";
import { readFileSync, writeFileSync } from "node:fs";

const marathi = {
  Lalbaug: "लालबाग",
  "Guru Tegh Bahadur Nagar": "गुरु तेग बहादूर नगर",
  "Shivaji Nagar": "शिवाजी नगर",
  "Vidya Vihar East": "विद्याविहार पूर्व",
  Ghatkopar: "घाटकोपर",
  Asalpha: "असल्फा",
  "Pirojsha Godrej Nagar": "पिरोजशा गोदरेज नगर",
  Chandivali: "चांदिवली",
  Sonapur: "सोनापूर",
  "Thakur Village": "ठाकूर व्हिलेज",
  "Kandivali East": "कांदिवली पूर्व",
  Poisar: "पोईसर",
  "Malabar Hill": "मलबार हिल",
  Gamdevi: "गावदेवी",
  Mahalakshmi: "महालक्ष्मी",
  Sewri: "शिवडी",
  "Tulsi Wadi": "तुळशीवाडी",
  "Sion East": "शीव पूर्व",
  "Cumballa Hill": "कंबाला हिल",
  Kalbadevi: "काळबादेवी",
  Mahul: "माहुल",
  "Bandra West": "वांद्रे पश्चिम",
  "Bandra East": "वांद्रे पूर्व",
  Khar: "खार",
  "Santacruz West": "सांताक्रूझ पश्चिम",
  "Anushakti Nagar": "अणुशक्ती नगर",
  "Cheeta Camp": "चिता कॅम्प",
  "Aarey Milk Colony": "आरे दुग्ध वसाहत",
  Mahim: "माहीम",
  "Dadar West": "दादर पश्चिम",
  Chembur: "चेंबूर",
  Prabhadevi: "प्रभादेवी",
  "Lower Parel": "लोअर परळ",
  Worli: "वरळी",
  Wadala: "वडाळा",
  Mazgaon: "माझगाव",
  Darukhana: "दारूखाना",
  Mira: "मीरा",
  "Goregaon West": "गोरेगाव पश्चिम",
  "Andheri East": "अंधेरी पूर्व",
  "Kandivali West": "कांदिवली पश्चिम",
  "Jogeshwari West": "जोगेश्वरी पश्चिम",
  Bhuleshwar: "भुलेश्वर",
  Nagpada: "नागपाडा",
  "Byculla East": "भायखळा पूर्व",
  "Andheri West": "अंधेरी पश्चिम",
  Oshiwara: "ओशिवरा",
  Versova: "वर्सोवा",
  "Matunga East": "माटुंगा पूर्व",
  "Matunga West": "माटुंगा पश्चिम",
  "Kurla West": "कुर्ला पश्चिम",
  Deonar: "देवनार",
  "Govandi East": "गोवंडी पूर्व",
  Charkop: "चारकोप",
  Malwani: "मालवणी",
  Kalina: "कलिना",
  "Dadabhai Naoroji Nagar": "दादाभाई नौरोजी नगर",
  Dindoshi: "दिंडोशी",
  Orlem: "ऑर्लेम",
  "Byculla West": "भायखळा पश्चिम",
  "Chinch Bunder": "चिंचबंदर",
  Colaba: "कुलाबा",
  Girgaon: "गिरगाव",
  "Masjid Bunder": "मशीद बंदर",
  Tardeo: "ताडदेव",
  "Nehru Nagar": "नेहरू नगर",
  "Borivali East": "बोरिवली पूर्व",
  "Malad East": "मालाड पूर्व",
  "Malad West": "मालाड पश्चिम",
  "Dahisar East": "दहिसर पूर्व",
  "Goregaon East": "गोरेगाव पूर्व",
  Juhu: "जुहू",
  "Vile Parle West": "विलेपार्ले पश्चिम",
  Mankhurd: "मानखुर्द",
  "Kurla East": "कुर्ला पूर्व",
  "Vidya Vihar West": "विद्याविहार पश्चिम",
  Parel: "परळ",
  Dongri: "डोंगरी",
  "Cotton Green": "कॉटन ग्रीन",
  "Fertilizer Colony": "फर्टिलायझर कॉलनी",
  "Ghatkopar East": "घाटकोपर पूर्व",
  "Ghatkopar West": "घाटकोपर पश्चिम",
  "Saki Naka": "साकीनाका",
  "Vikhroli East": "विक्रोळी पूर्व",
  "Vikhroli West": "विक्रोळी पश्चिम",
  "Bandra Kurla Complex": "वांद्रे कुर्ला संकुल",
  "Bhandup West": "भांडुप पश्चिम",
  "Bhandup East": "भांडुप पूर्व",
  "Kanjur West": "कांजूर पश्चिम",
  "Govandi West": "गोवंडी पश्चिम",
  Madh: "मढ",
  "Mulund Colony": "मुलुंड कॉलनी",
  "Bangur Nagar": "बांगूर नगर",
  Kashimira: "काशिमीरा",
  MIDC: "एमआयडीसी",
  Marve: "मार्वे",
  Majiwada: "माजिवडा",
  "Shivai Nagar": "शिवाई नगर",
  "Vartak Nagar": "वर्तक नगर",
  "Wagle Industrial Estate": "वागळे औद्योगिक वसाहत",
  Golibar: "गोळीबार",
  "Bhayander Pada": "भाईंदर पाडा",
  Owale: "ओवळा",
  Dharavi: "धारावी",
  Fort: "फोर्ट",
  Yeoor: "येऊर",
  "Antop Hill": "अँटॉप हिल",
  "Mulund East": "मुलुंड पूर्व",
  "Mulund West": "मुलुंड पश्चिम",
  Powai: "पवई",
  "Lal Baug": "लालबाग",
  Kherwadi: "खेरवाडी",
  "Chheda Nagar": "छेडा नगर",
  "Anand Nagar": "आनंद नगर",
  Naupada: "नौपाडा",
  Kopri: "कोपरी",
  "Shree Nagar": "श्री नगर",
  "Lokmanya Nagar": "लोकमान्य नगर",
  "Indira Nagar": "इंदिरा नगर",
  "Vasant Vihar": "वसंत विहार",
  "Pawar Nagar": "पवार नगर",
  Manpada: "मानपाडा",
  Kokanipada: "कोकणीपाडा",
  "Panch Pakadi": "पाचपाखाडी",
  "Jambli Naka": "जांभळी नाका",
  Mogharpada: "मोघरपाडा",
  Dongaripada: "डोंगरीपाडा",
  "Hariom Nagar": "हरिओम नगर",
  Uthalsar: "उथळसर",
  Nahur: "नाहूर",
  "Sai Baba Nagar": "साईबाबा नगर",
  Shimpoli: "शिंपोली",
  "Mahavir Nagar": "महावीर नगर",
  "Dahisar West": "दहिसर पश्चिम",
  Gorai: "गोराई",
  "Lohar Chawl": "लोहार चाळ",
};
const dir = new URL("../../public/", import.meta.url);
const { places } = JSON.parse(readFileSync(new URL("mumbai/map.json", dir)));
const w = 256,
  h = 80,
  cols = 8,
  rows = Math.ceil(places.length / cols);
const canvas = createCanvas(cols * w, rows * h + 320),
  ctx = canvas.getContext("2d");
ctx.fillStyle = "black";
ctx.fillRect(0, 0, canvas.width, canvas.height);
ctx.fillStyle = "white";
ctx.textAlign = "center";
for (const [i, { name }] of places.entries()) {
  if (!marathi[name]) throw Error("Missing Marathi name for " + name);
  ctx.save();
  ctx.translate(((i % cols) + 0.5) * w, Math.floor(i / cols) * h);
  ctx.font = 'bold 32px "Noto Sans Devanagari"';
  ctx.fillText(marathi[name], 0, 38, w - 21);
  ctx.font = 'bold 23px "DejaVu Sans"';
  ctx.fillText(name.toUpperCase(), 0, 67, w - 21);
  ctx.restore();
}
// Four landscape prints share the bottom strip of the sheet. Keep the
// composition above seat height so the title reads past the bench.
const cream = "#fff2cf",
  ink = "#133438",
  sun = "#ffb542";
const rect = (x, y, w, h, c) => {
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w, h);
};
function oval(x, y, rx, ry, c, angle = 0) {
  ctx.fillStyle = c;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI);
  ctx.fill();
}
function stroke(c, w, ...xy) {
  ctx.beginPath();
  ctx.moveTo(xy[0], xy[1]);
  for (let i = 2; i < xy.length; i += 2) ctx.lineTo(xy[i], xy[i + 1]);
  ctx.strokeStyle = c;
  ctx.lineWidth = w;
  ctx.stroke();
}
function sea(y, colour) {
  rect(0, y, 512, 320 - y, colour);
  for (let i = 0; i < 120; i++)
    rect(
      (i * 181) % 512,
      y + 3 + ((i * 37) % (317 - y)),
      4 + (i % 33),
      2,
      i % 2 ? "#ffffff46" : "#102e392c",
    );
}
function birds(x, y) {
  for (let j = 0; j < 5; j++) {
    const u = x + j * 22,
      v = y + Math.sin(5 * j) * 11;
    stroke(ink, 2, u - 8, v - 3, u, v, u + 6, v - 5);
  }
}
function sunset() {
  rect(0, 0, 512, 320, "#fa9671");
  oval(398, 103, 71, 71, cream);
  for (let j = 0; j < 45; j++) {
    const h = 17 + ((37 * j) % 55);
    rect(12 * j, 219 - h, 11, h, "#c76258");
  }
  sea(214, "#316876");
  for (const x of [181, 373]) {
    for (let j = -6; j <= 6; j++) stroke(cream, 1.6, x, 107, x + j * 15, 183);
    stroke(ink, 8, x - 12, 231, x, 94, x + 12, 231);
  }
  rect(0, 182, 512, 9, ink);
  for (let x = 8; x < 512; x += 72) rect(x, 191, 6, 32, ink);
  birds(262, 70);
}
function creek() {
  rect(0, 0, 512, 320, "#95d4cb");
  oval(383, 125, 101, 101, "#ffdeb1");
  sea(173, "#257e83");
  birds(76, 126);
  for (const [x, y, s] of [
    [196, 177, 0.66],
    [315, 138, 1.05],
    [409, 168, 0.81],
  ]) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    stroke(ink, 4, 0, 18, 0, 117);
    stroke(ink, 4, -9, 16, -4, 61, -35, 94);
    oval(0, 0, 56, 26, "#f25d5c", 0.12);
    oval(-14, 7, 44, 15, "#992f4c", 0.19);
    ctx.strokeStyle = "#ff8875";
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(39, 6);
    ctx.bezierCurveTo(88, -45, 5, -34, 47, -81);
    ctx.stroke();
    oval(54, -83, 18, 13, "#ff8875");
    oval(58, -87, 3, 3, ink);
    stroke(ink, 10, 68, -81, 80, -78, 82, -67);
    ctx.restore();
  }
}
function hills() {
  rect(0, 0, 512, 320, "#ffc76c");
  oval(399, 105, 64, 64, cream);
  for (let i = 0; i < 4; i++) {
    const col = ["#d49a56", "#7a9556", "#357260", ink][i];
    for (let x = 0; x < 512; x++) {
      const y =
        141 +
        46 * i +
        25 * Math.sin(0.015 * x + 3 * i) +
        17 * Math.sin(0.023 * x + 7 * i);
      rect(x, y, 1, 320 - y, col);
      if (x % 12 === 0 && i > 0) oval(x, y, 10, 7 + (x % 9), col);
    }
  }
  birds(280, 105);
  for (const x of [27, 467]) {
    stroke(ink, 8, x, 317, x + 16, 169);
    for (let k = -3; k <= 3; k++)
      oval(x + 16 + 16 * k, 158 + 6 * Math.abs(k), 40, 11, ink, k * 0.24);
  }
}
function beach() {
  rect(0, 0, 512, 320, "#80bbd4");
  oval(343, 124, 64, 64, sun);
  sea(173, "#21778a");
  for (let i = 0; i < 8; i++) oval(342, 177 + i * 6, 51 - i * 5, 1.9, cream);
  oval(112, 352, 510, 105, "#f1ae6b");
  birds(204, 114);
  for (const x of [434, 480]) {
    stroke(ink, 13, x, 281, x - 25, 152, x - 20, 81);
    for (let k = -3; k <= 3; k++) {
      const a = 0.37 * k;
      oval(x - 20 + 21 * k, 75 + 6 * Math.abs(k), 52, 11, ink, a);
    }
  }
  for (const x of [112, 272]) {
    stroke(ink, 5, x, 276, x, 210);
    oval(x, 211, 63, 18, "#e44b39");
    oval(x, 211, 36, 18, cream);
    oval(x, 211, 15, 18, "#e44b39");
    rect(x - 63, 211, 126, 5, "#9f3233");
  }
}
const titles = [
  ["SEA LINK", "वांद्रे • वरळी"],
  ["THANE CREEK", "ठाणे खाडी"],
  ["AAREY", "आरे"],
  ["JUHU", "जुहू"],
];
for (const [i, draw] of [sunset, creek, hills, beach].entries()) {
  ctx.save();
  ctx.translate(i * 512, rows * h);
  ctx.beginPath();
  ctx.rect(0, 0, 512, 320);
  ctx.clip();
  draw();
  ctx.fillStyle = ink;
  ctx.textAlign = "left";
  ctx.font = 'bold 24px "Noto Sans Devanagari"';
  ctx.fillText(titles[i][1], 27, 41);
  ctx.font = 'bold 54px "DejaVu Sans"';
  ctx.fillText(titles[i][0], 23, 91, 263);
  ctx.strokeStyle = cream;
  ctx.lineWidth = 9;
  ctx.strokeRect(4, 4, 504, 312);
  ctx.restore();
}
writeFileSync(
  new URL("districts.webp", dir),
  canvas.toBuffer("image/webp", 93),
);
