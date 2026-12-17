// Stalls under blue tarpaulins, hoardings and the tangle of cables around
// Borivali station. station-layout.ts has the positions.
import * as T from "three";
import type { Workshop } from "./heritage.ts";
import { props, cream, iron, timber, tin } from "./district-props.ts";
import {
  backdrop,
  barrier,
  blocks,
  crossing,
  mast,
  poles,
  ranks,
  marketStalls,
  yard,
  yardLevel,
  STALL,
  type Stall,
} from "./station-layout.ts";

// One continuous surface keeps the marks flush with the sloping yard.
export const YARD = 46;
export const yardColour = `
  vec2 q=vLocal.xz;
  vec2 zebra=q-vec2(${crossing.u},${crossing.v});
  vec2 halfSize=vec2(${crossing.width / 2},${(crossing.depth / 2).toFixed(2)});
  vec2 footprint=fwidth(q);
  float closeUp=1.-smoothstep(.035,.16,max(footprint.x,footprint.y));
  float grit=oNoise(q*32.);
  float dirt=.45*oNoise(q*.67)+.3*patina+.25*grit;

  // Granite slabs with a course of red pavers along the stalls.
  vec2 grid=vec2(zebra.x,zebra.y-halfSize.y)/.64;
  vec2 edge=.5-abs(fract(grid)-.5);
  vec2 joint=1.-smoothstep(vec2(.0),.025+1.6*footprint,edge);
  float border=step(3.2,abs(zebra.x))*step(abs(zebra.x),4.48);
  paint*=mix(vec3(1.),vec3(.91,.53,.41),border);
  paint*=.65+.43*oHash(floor(grid))+.26*dirt;
  paint*=1.-.65*max(joint.x,joint.y)*closeUp;
  paint*=1.-.29*smoothstep(2.9,4.8,abs(zebra.x))*smoothstep(20.,22.,q.y);

  vec2 stall=abs(vec2(abs(q.x+22.5)-5.5,mod(q.y-(q.x<-22.5?32.8:30.6)+2.4,4.8)-2.4));
  float shade=length(max(stall-vec2(.46,1.44),vec2(0.)));
  paint*=1.-.58*(1.-smoothstep(.05,.91,shade))*smoothstep(20.5,22.,q.y);

  // Asphalt branches into the depot behind the crossing.
  float lane=abs(zebra.y)-halfSize.y;
  float depot=max(max(-33.6-q.x,q.x+20.2),max(-36.-q.y,zebra.y));
  float road=1.-smoothstep(-.05,.05,min(lane,depot)+.16*(dirt-.5));
  vec3 tar=mix(vec3(.062,.058,.054),vec3(.14,.126,.113),smoothstep(.38,.61,dirt));
  tar*=.81+.33*oNoise(q*vec2(.46,4.3));
  paint=mix(paint,tar,road);
  float stripe=1.-smoothstep(.19,.24+footprint.y,abs(mod(zebra.y,.86)-.43));
  float bars=stripe*step(abs(zebra.x),halfSize.x)*step(lane,0.);
  vec2 bay=q-vec2(${ranks[0].u},${ranks[0].stops[0].toFixed(2)});
  float slot=abs(mod(bay.y-bay.x*tan(${ranks[0].turn}),3.5)-1.75);
  float yellow=(1.-smoothstep(.025,.06+footprint.y,slot))*step(abs(bay.x),1.85)*step(abs(bay.y+5.25),8.);
  float worn=smoothstep(.25,.5,dirt)*(.53+.42*patina);
  paint=mix(paint,vec3(.77,.48,.06),yellow*worn);
  paint=mix(paint,vec3(.77,.73,.63),bars*worn);
  paint*=.75+.44*patina+.54*(grit-.5)*closeUp;
`;

const CLOTH = 27; // stirs in the wind
const tarps = [0x1f5fb0, 0x2a73c4, 0x1c569c, 0x3a82c2, 0x2262a8];
const produce = [
  [0xe8731c, 0xc7361f, 0xf0b42a], // oranges, apples, mangoes
  [0x5f8f2c, 0xc8402a, 0x6d3a68], // okra, tomatoes, aubergines
  [0xf2c230, 0x8fae35, 0xd8582c],
  [0x4b7f2b, 0xe9e0c6, 0xd0442b],
];

function stall(tools: Workshop, s: Stall) {
  const { put, box, ring, ware, fine } = tools,
    { bar } = props(tools);
  const { u, v, side, i } = s,
    y = yardLevel(v);
  const { w, d } = STALL;
  const front = u + (side * d) / 2,
    back = u - (side * d) / 2 - side * 1.15;
  const noise = (k: number) => {
    const n = Math.sin(i * 71.3 + k * 12.99) * 43758.5453;
    return n - Math.floor(n);
  };
  // Sloping tarpaulin, sagging between its poles with a ragged front edge.
  const rows = fine ? 6 : 2;
  const sheet = new T.PlaneGeometry(1, 1, fine ? 18 : 4, rows + 1);
  const { position, uv } = sheet.attributes;
  const span = w + 0.55,
    rail = front + side * 0.83,
    height = 2.3 + 0.19 * noise(112),
    high = 2.65 + 0.23 * noise(113);
  for (let k = 0; k < position.count; k++) {
    const a = position.getX(k),
      row = Math.round(uv.getY(k) * (rows + 1)),
      b = Math.min(1, row / rows),
      lip = row > rows;
    const fold = Math.sin(a * 37 + i) * 0.036 + 0.022 * Math.cos(a * 19);
    const sag = (0.19 * (1 - 4 * a * a) - fold) * Math.sin(b * Math.PI);
    position.setXYZ(
      k,
      back + (rail - back) * b + (lip ? side * (0.14 + fold) : 0),
      high + (height - high) * b - sag - (lip ? 0.145 + fold : 0),
      a * span,
    );
    // The hem moves, the two crossbars stay tied to their poles.
    uv.setY(k, lip ? 0.35 : 1 - 0.17 * Math.sin(b * Math.PI));
  }
  sheet.computeVertexNormals();
  put(sheet, 0, y, v, tarps[i % tarps.length], CLOTH);
  // The weave looks lighter from below; a second skin gives it an underside.
  const under = sheet.clone();
  const order = under.index;
  if (order)
    for (let k = 0; k < order.count; k += 3) {
      const a = order.getX(k);
      order.setX(k, order.getX(k + 1));
      order.setX(k + 1, a);
    }
  under.deleteAttribute("color");
  under.computeVertexNormals();
  put(under, 0, y - 0.012, v, 0x3f86cf, CLOTH);
  for (const [x, h] of [
    [back, high],
    [rail, height],
  ]) {
    box(x, y + h - 0.034, v, 0.067, 0.066, span, timber);
    for (const end of [-1, 1]) {
      const z = v + end * (w / 2 + 0.18);
      ring(x, y, z, 0.038, h - 0.05, 0xa1814b, 0.032, 0, 6);
      if (fine) {
        ring(x, y + h - 0.16, z, 0.048, 0.095, 0x6e4929, 0.048, 0, 6);
        bar(
          [x, y + h - 0.46, z],
          [x, y + h - 0.061, z - end * 0.39],
          0.039,
          timber,
        );
      }
    }
  }
  // Put stock over the counter, out of the way of the shoppers' heads.
  const stock = front - side * 0.13;
  if (fine) {
    box(stock, y + height - 0.12, v, 0.05, 0.065, span - 0.18, timber);
    for (const end of [-1, 1]) {
      const z = v + end * (w / 2 + 0.18);
      bar(
        [back, y + high - 0.144, z],
        [rail, y + height - 0.12, z],
        0.055,
        timber,
      );
    }
    if (backdrop(i))
      box(
        back,
        y + high - 0.69,
        v,
        0.033,
        1.32,
        w + 0.35,
        tarps[(i + 2) % tarps.length],
        CLOTH,
      );
  }
  // A trestle table with sacking down the front.
  box(u, y + 0.74, v, d, 0.06, w, timber);
  box(
    front - side * 0.04,
    y + 0.4,
    v,
    0.04,
    0.68,
    w - 0.1,
    [0x8d7a58, 0x9c3b30, 0x3e6b57, 0xb48b3a][i % 4],
    CLOTH,
  );
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      box(
        u + a * (d / 2 - 0.1),
        y + 0.36,
        v + b * (w / 2 - 0.12),
        0.07,
        0.72,
        0.07,
        timber,
      );
  if (!fine) {
    box(u, y + 0.9, v, d - 0.2, 0.24, w - 0.3, produce[i % 4][0]);
    return;
  }
  // Spoked handcart wheels stand proud of the counter skirt.
  if (i % 3 !== 1) {
    const axle = front + side * 0.032;
    for (const end of [-1, 1]) {
      const z = v + end * 1.04,
        h = yardLevel(z) + 0.365;
      put(
        new T.TorusGeometry(0.317, 0.032, 4, 16).rotateY(Math.PI / 2),
        axle,
        h,
        z,
        iron,
      );
      put(
        new T.CylinderGeometry(0.061, 0.061, 0.19, 8).rotateZ(Math.PI / 2),
        axle,
        h,
        z,
        timber,
      );
      for (let j = 0; j < 7; j++)
        put(
          new T.BoxGeometry(0.018, 0.019, 0.62).rotateX((j * Math.PI) / 7),
          axle,
          h,
          z,
          0xbfa680,
        );
    }
  }
  // Printed wrappers, leaves and handbills catch along the stall edges.
  for (let k = 0; k < 9; k++) {
    const a = front + side * (0.12 + noise(150 + k) ** 2 * 2.55),
      b = v + (noise(160 + k) - 0.5) * w;
    put(
      new T.PlaneGeometry(
        0.05 + 0.096 * noise(170 + k),
        0.044 + 0.05 * noise(180 + k),
        2,
        1,
      )
        .rotateX(-Math.PI / 2)
        .rotateY(6 * noise(190 + k)),
      a,
      yardLevel(b) + 0.023,
      b,
      [0xe5d8bd, 0x918157, 0xb48345, 0x73713e, 0xe7ddd1][(k + i) % 5],
    );
  }
  const kind = i === 3 || i === 13 ? 1 : i % 5;
  if (kind === 3) {
    // Shirts and saris on a stock, folded stock below.
    for (let k = 0; k < 13; k++) {
      const h = 0.72 + 0.34 * noise(k),
        c = [
          0xb8322f, 0x2d6c88, 0xe6b03a, 0x6e3a78, 0x2f7d58, 0xe9ddc9, 0xd0622c,
        ][Math.floor(noise(k + 30) * 7)];
      ware(
        "cloth",
        () =>
          put(
            new T.BoxGeometry(0.42, h, 0.05).rotateY(
              0.2 * (noise(k + 9) - 0.5),
            ),
            stock,
            y + height - 0.128 - h / 2,
            v - w / 2 + 0.2 + (k * (w - 0.4)) / 12,
            c,
            CLOTH,
          ),
        k,
      );
    }

    for (let k = 0; k < 18; k++)
      ware("cloth", () =>
        box(
          u - d / 2 + 0.3 + (k % 3) * 0.46,
          y + 0.82 + 0.08 * noise(k),
          v - w / 2 + 0.36 + Math.floor(k / 3) * 0.56,
          0.38,
          0.12 + 0.16 * noise(k),
          0.44,
          [0xb8322f, 0x2d6c88, 0xe6b03a, 0x6e3a78, 0xe9ddc9][k % 5],
        ),
      );
  } else if (kind === 4) {
    // Packets on strings and jars of farsan along the counter.
    for (let k = 0; k < 15; k++) {
      if (k >= 6 && k <= 8) continue;
      const z = v - w / 2 + 0.25 + (k * (w - 0.5)) / 14;
      const count = 3 + Math.floor(3 * noise(k));
      for (let l = 0; l < count; l++)
        ware(
          "plastic",
          () =>
            box(
              stock + side * 0.037 * Math.sin(k + l),
              y + height - 0.235 - l * 0.206,
              z,
              0.073,
              0.216,
              0.167,
              [0xd9392b, 0xf1b51c, 0x2f7f55, 0x2b5f9c, 0xe36f1e][k % 5],
              31,
              0.26 * Math.sin(l + k),
            ),
          k,
        );
    }
    for (let k = 0; k < 14; k++) {
      const a = u + (k % 2 ? 0.3 : -0.22),
        b = v - w / 2 + 0.3 + (k * (w - 0.6)) / 13;
      ware("plastic", () => {
        ring(
          a,
          y + 0.77,
          b,
          0.105,
          0.25,
          [0xd99c3a, 0xc2612b, 0xead29a][k % 3],
          0.105,
          0,
          9,
        );
        ring(a, y + 1.02, b, 0.11, 0.055, 0xb23227, 0.11, 0, 9);
      });
    }
  } else {
    // Tilted crates of fruit and vegetables, heaped in the middle.
    const colours = produce[i % 4];
    for (let c = 0; c < 4; c++)
      for (let r = 0; r < 2; r++) {
        const a = u + side * (r * 0.66 - 0.34),
          b = v - w / 2 + 0.5 + c * 0.83,
          h = y + 0.83 + (1 - r) * 0.12;
        ware("wood", () => {
          box(a, h - 0.018, b, 0.61, 0.09, 0.78, 0x72492c);
          for (const end of [-1, 1]) {
            box(a + end * 0.29, h + 0.041, b, 0.033, 0.145, 0.78, 0xb18b54);
            box(a, h + 0.041, b + end * 0.37, 0.54, 0.145, 0.032, 0x996a42);
          }
        });
        const colour = colours[(c + r + i) % 3],
          tone = new T.Color(colour);
        for (let k = 0; k < 17; k++) {
          const heap = k > 11,
            q = heap ? k - 12 : k;
          tone.setHex(colour).multiplyScalar(0.84 + 0.3 * noise(k + c * 20));
          const shape = new T.IcosahedronGeometry(
            0.08 + 0.013 * noise(k + c * 5),
            0,
          );
          if (colour === 0x6d3a68 || colour === 0x5f8f2c)
            shape.scale(0.74, 1.55, 0.7);
          shape.rotateZ(noise(12 + k) - 0.5).rotateY(5 * noise(85 + k));
          ware("fruit", () =>
            put(
              shape,
              a + (heap ? ((q % 2) - 0.5) * 0.16 : ((q % 3) - 1) * 0.17),
              h + (heap ? 0.242 : 0.115),
              b +
                (heap
                  ? (Math.floor(q / 2) - 0.8) * 0.17
                  : (Math.floor(q / 3) - 1.5) * 0.175),
              tone.getHex(),
            ),
          );
        }
      }
    // Hang a spring scale and its three-point pan from the crossbar.
    const b = v + w / 2 - 0.57;
    ware(
      "metal",
      () => {
        ring(stock, y + 1.8, b, 0.008, height - 1.9, iron, 0.008, 0, 4);
        ring(stock, y + 1.63, b, 0.066, 0.19, 0x536461, 0.066, 0, 8);
        ring(stock, y + 1.31, b, 0.079, 0.064, 0xa7adaa, 0.193, 0, 12);
        for (let k = 0; k < 3; k++) {
          const angle = (k * 2 * Math.PI) / 3;
          bar(
            [stock, y + 1.63, b],
            [
              stock + 0.18 * Math.sin(angle),
              y + 1.37,
              b + 0.18 * Math.cos(angle),
            ],
            0.009,
            iron,
          );
        }
      },
      100,
    );
    // Two hands of bananas curling up around the cut stem.
    const z = v - w / 2 + 0.57;
    ware(
      "fruit",
      () => {
        ring(stock, y + 1.62, z, 0.019, height - 1.72, 0x635426, 0.009, 0, 5);
        for (let k = 0; k < 14; k++) {
          const angle = (k * 2 * Math.PI) / 7 + 0.45 * Math.floor(k / 7);
          const banana = new T.TorusGeometry(0.12, 0.032, 5, 5, 2.2)
            .rotateZ(-2.79)
            .translate(0.107, 0, 0)
            .rotateY(angle);
          put(
            banana,
            stock,
            y + 1.81 - 0.097 * Math.floor(k / 7) + noise(k) * 0.033,
            z,
            [0xd89e1d, 0xeeba23, 0xd0b531, 0xe6b927][k % 4],
          );
        }
      },
      101,
    );
  }
  for (let k = 0; k < 4; k++)
    ware("wood", () =>
      box(
        back - side * (0.22 + 0.1 * noise(k)),
        y + 0.16 + 0.31 * Math.floor(k / 2),
        v + (k % 2 ? 0.5 : -0.35) * (1 + 0.4 * noise(k + 5)),
        0.44,
        0.3,
        0.62,
        [0xb38a53, 0x2d6aa0, 0xa0764a, 0xbf3b30][(k + i) % 4],
      ),
    );
}

function hoarding(
  w: Workshop,
  v: number,
  top: number,
  id: number,
  size: number,
) {
  const { box } = w,
    { bar, board } = props(w);
  const u = -42.4,
    y = yardLevel(v) + top;
  const h = size * 0.3;
  for (const k of [-1, 0, 1]) {
    box(u, y + 0.8 + h / 2, v + k * size * 0.42, 0.14, h + 1.7, 0.14, iron);
    bar(
      [u - 2.2, y, v + k * size * 0.42],
      [u, y + h + 0.7, v + k * size * 0.42],
      0.09,
      iron,
    );
  }
  board(id, u + 0.14, y + 1.5 + h / 2, v, size, Math.PI / 2);
}

export function stationYard(w: Workshop) {
  const { put, box, ring, fine } = w,
    { bar, board, cable } = props(w);
  const { left, right, back, front } = yard;
  const depth = front - back,
    mid = (front + back) / 2;
  const floor = new T.BoxGeometry(right - left, 0.3, depth);
  const p = floor.attributes.position;
  for (let i = 0; i < p.count; i++)
    p.setY(i, p.getY(i) + yardLevel(mid + p.getZ(i)));
  floor.computeVertexNormals();
  put(floor, (left + right) / 2, -0.135, mid, 0x928678, YARD);
  for (const s of marketStalls) w.stall(() => stall(w, s));

  // Awnings and bilingual boards over the shops behind the stalls.
  const stripes = [0xb63a2d, 0x2f6b8c, 0xd99a2b, 0x3f7a4d];
  for (const [i, b] of blocks.entries()) {
    const y = yardLevel(b.v),
      face = b.u + b.d / 2;
    for (let k = 0; k < 3; k++) {
      const v = b.v + (k - 1) * 4.9;
      const awning = new T.BoxGeometry(1.7, 0.07, 4.3).rotateZ(-0.3);
      put(awning, face + 0.92, y + 3.1, v, stripes[(i + k) % 4], tin);
      for (let j = 0; j < (fine ? 8 : 0); j++)
        box(
          face + 1.71,
          y + 2.72,
          v - 1.88 + j * 0.537,
          0.035,
          0.24,
          0.27,
          cream,
          CLOTH,
        );
      if ((i + k) % 3 !== 2)
        board(
          [5, 7, 8, 9, 6][(i * 3 + k) % 5],
          face + 0.2,
          y + 4.2,
          v,
          3.9,
          Math.PI / 2,
        );
    }
    if (!fine) continue;
    // Window units and their drips, scattered over the upper floors.
    for (let k = 0; k < 7; k++) {
      const v = b.v - 6 + ((k * 5.3 + i * 2.1) % 12),
        h = y + 6 + ((k * 2) % Math.max(1, Math.floor((b.h - 7) / 3.1))) * 3.1;
      if (h > y + b.h - 1) continue;
      box(face + 0.3, h, v, 0.56, 0.58, 0.88, 0xcfc8b8);
      box(face + 0.59, h, v, 0.03, 0.44, 0.5, 0x4a4c49);
    }
  }
  hoarding(w, -15, 21, 2, 11);
  hoarding(w, 1, 12, 8, 10);
  hoarding(w, 33, 17, 5, 10);

  // Poles with transformer cans and far too many cables.
  for (const v of poles) {
    const y = yardLevel(v);
    ring(-31.6, y - 0.5, v, 0.15, 9.4, 0x77746c, 0.1, 0, 8);
    box(-31.6, y + 8.2, v, 0.12, 0.12, 2.1, 0x5f5c54);
    box(-31.6, y + 7.2, v, 0.12, 0.12, 1.5, 0x5f5c54);
    if (fine) {
      ring(-31.3, y + 5.2, v + 0.12, 0.27, 0.8, 0x8c9390, 0.27, 0, 10);
      for (let k = 0; k < 5; k++)
        put(
          new T.TorusGeometry(0.3 + 0.05 * k, 0.014, 4, 14).rotateY(0.3 * k),
          -31.6,
          y + 6.5 - 0.05 * k,
          v + 0.1,
          iron,
        );
    }
  }
  // The junction pole on the opposite curb also carries a street light.
  const { u: post, v: corner } = mast,
    ground = yardLevel(corner);
  ring(post, ground, corner, 0.13, 8.9, 0x646565, 0.085, 0, 8);
  bar(
    [post, ground + 7.9, corner],
    [post + 2.4, ground + 8.5, corner],
    0.083,
    iron,
  );
  box(post + 2.56, ground + 8.47, corner, 1.02, 0.17, 0.4, iron);
  box(post + 2.56, ground + 8.38, corner, 0.87, 0.055, 0.33, cream);
  if (!fine) return;
  for (const [i, v] of poles.entries()) {
    for (let k = 0; k < 4; k++)
      cable(
        [-31.6, yardLevel(v) + 7.4 - 0.2 * k, v],
        [-41.2, yardLevel(v) + 5.2 + k * 0.9, v - 7 + k * 4.4],
        0.35 + 0.1 * k,
      );
    // End each run at the bridge fascia so wires never cut through the deck.
    const next = poles[i + 1];
    if (next === undefined) continue;
    for (let k = 0; k < 5; k++) {
      const h = k % 2 ? 7.2 : 8.2,
        x = -31.6 + 0.041 * (k - 2);
      if (v > 0 && next < 0) {
        for (const end of [v, next])
          cable(
            [x, yardLevel(end) + h, end],
            [x, 6.35 + k * 0.09, Math.sign(end) * 1.91],
            0.34 + 0.08 * k,
          );
      } else
        cable(
          [x, yardLevel(v) + h, v],
          [x, yardLevel(next) + h, next],
          0.5 + 0.22 * k,
        );
    }
  }
  for (const v of poles.slice(0, 2))
    for (let k = 0; k < 4; k++)
      cable(
        [-31.6, yardLevel(v) + 8.2 - k * 0.29, v],
        [post, ground + 8.33 - k * 0.34, corner],
        0.82 + 0.23 * k,
        iron,
        0,
        k === 2 ? 0.038 : 0.018,
      );
  // Queue barrier behind the second rank of autos.
  const { u, from, to, bays } = barrier,
    bay = (to - from) / bays;
  for (let i = 0; i <= bays; i++) {
    const v = from + i * bay;
    ring(u, yardLevel(v), v, 0.035, 0.98, 0xd4ab2a, 0.035, 0, 7);
    if (i < bays)
      for (const h of [0.55, 0.95])
        bar(
          [u, yardLevel(v) + h, v],
          [u, yardLevel(v + bay) + h, v + bay],
          0.045,
          0xd4ab2a,
        );
  }
}
