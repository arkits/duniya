// Original, compressed exteriors for the four map pins. Local +Z faces the
// entrance. Bake the parts into a single vertex-coloured draw per site, with
// a finish number in the unused UV channel.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

const STONE = 1,
  GLASS = 2,
  GOLD = 3,
  MOON = 4,
  SCREEN = 5;
const limestone = 0xe6dcc0,
  basalt = 0x746658,
  slate = 0x343b42,
  blue = 0x244353,
  gilt = 0xf6b338;
const tau = Math.PI * 2;

export const monumentShader = {
  pars: "varying vec3 vLocal, vFace; varying float vFinish;",
  vertex: "vLocal=position; vFace=normal; vFinish=uv.x;",
  color: `
    float finish=floor(vFinish+.5);
    vec2 p=vec2(dot(vLocal.xz,vec2(vFace.z,-vFace.x)),vLocal.y);
    float patina=oNoise(vLocal.xz*1.6+vLocal.y*.47);
    float detail=1.-smoothstep(.08,.38,fwidth(p.x)+fwidth(p.y));
    vec3 paint=vColor.rgb;
    if(finish==${STONE}.){
      vec2 q=p*vec2(1.5,3.4);
      q.x+=.5*mod(floor(q.y),2.);
      vec2 edge=abs(fract(q)-.5);
      float joint=smoothstep(.43,.49,max(edge.x,edge.y));
      paint*=.85+.25*oHash(floor(q))-.23*joint*detail;
    }else if(finish==${GLASS}.){
      paint*=.68+.62*patina+.23*sin(vLocal.y*2.);
    }else if(finish==${GOLD}.){
      float rib=sin(96.*atan(vLocal.x,vLocal.z));
      paint*=.94+.06*rib*detail;
    }else if(finish==${MOON}.){
      // A painted lunar landscape with broad maria and small bright rims.
      vec2 q=vec2(atan(vLocal.x,vLocal.z)*3.1,(vLocal.y-10.48)*.31);
      float sea=oNoise(q*.9)*.64+oNoise(q*3.)*.36;
      vec2 cell=floor(q*3.);
      vec2 shift=vec2(oHash(cell+9.),oHash(cell+20.))-.5;
      float d=length(fract(q*3.)-.5-shift*.39);
      float rim=.045+.22*oHash(cell);
      paint*=.38+.63*sea+.28*patina-.25*(1.-smoothstep(rim-.06,rim,d))
           +.41*(1.-smoothstep(.01,.08,abs(d-rim)));
    }else if(finish==${SCREEN}.){
      vec2 grille=fract(vec2(atan(vLocal.x,vLocal.z)*34.38,vLocal.y*2.9))-.5;
      paint*=.77-.68*(1.-smoothstep(.29,.46,abs(grille.x)+abs(grille.y)));
    }
    diffuseColor.rgb=paint*(.86+.22*patina)*(.68+.32*smoothstep(0.,2.,vLocal.y));`,
  rough: `if(vFinish>1.5&&vFinish<3.5)roughnessFactor=.34;`,
};

function workshop(fine) {
  const parts = [];
  function put(geometry, x, y, z, colour, finish = 0) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    g.translate(x, y, z);
    const { position, uv } = g.attributes;
    const rgb = new Float32Array(position.count * 3),
      tone = new T.Color(colour);
    for (let i = 0; i < position.count; i++) {
      tone.toArray(rgb, i * 3);
      uv.setX(i, finish);
    }
    g.setAttribute("color", new T.BufferAttribute(rgb, 3));
    parts.push(g);
  }
  const box = (x, y, z, w, h, d, colour, finish, angle = 0) =>
    put(new T.BoxGeometry(w, h, d).rotateY(angle), x, y, z, colour, finish);
  // Rings are specified bottom first, optionally tapering to another radius.
  const ring = (
    x,
    y,
    z,
    r,
    h,
    colour,
    top = r,
    finish = 0,
    n = fine ? 48 : 24,
    angle = 0,
  ) =>
    put(
      new T.CylinderGeometry(top, r, h, n).rotateY(angle),
      x,
      y + h / 2,
      z,
      colour,
      finish,
    );
  const panel = (x, y, z, points, colour) =>
    put(
      new T.ShapeGeometry(
        new T.Shape(points.map(([u, v]) => new T.Vector2(u, v))),
      ),
      x,
      y,
      z,
      colour,
    );
  const orbit = (n, fn) => {
    for (let k = 0; k < n; k++) {
      const a = (k * tau) / n;
      fn(Math.sin(a), Math.cos(a), a, k);
    }
  };
  return {
    fine,
    put,
    box,
    ring,
    panel,
    orbit,
    geometry: () => mergeGeometries(parts),
  };
}

function pagoda({ ring, box, orbit, fine }) {
  // Each bell grows from concentric terraces, with smaller rings at the hti.
  const bell = (x, z, scale) => {
    const band = (y, r, h, top, colour = gilt) =>
      ring(x, y * scale, z, r * scale, h * scale, colour, top * scale, GOLD);
    ring(x, -4, z, 22.6 * scale, 4 + scale, 0xa45425);
    band(1, 22.8, 0.6, 22.8);
    band(1.6, 21.8, 4, 21.8, 0xd98222);
    band(5.6, 22.4, 1, 21.2);
    band(6.6, 21, 3.6, 17.6);
    band(10.2, 18.3, 0.8, 18.2);
    band(11, 18, 3, 14.3);
    band(14, 14.7, 1, 14.5);
    band(15, 14.5, 4, 10.1);
    band(19, 10.1, 5, 7.8);
    band(24, 7.8, 3, 7.2);
    band(27, 7.7, 1.3, 7.4);
    for (let j = 0; j < 8; j++)
      band(
        28.3 + j * 1.33,
        7.3 - j * 0.66,
        1.33,
        6.15 - j * 0.66,
        j % 2 ? 0xf2a425 : 0xfbc457,
      );
    band(38.94, 2.32, 4, 1.2);
    band(42.94, 1.72, 2.2, 0.53);
    band(45.14, 0.55, 5.2, 0);
    if (!fine || scale < 1) return;
    orbit(36, (s, c, a, k) => {
      box(
        21.8 * s,
        3.42,
        21.8 * c,
        2.8,
        3.7,
        0.3,
        k % 3 ? 0x944824 : 0x542619,
        0,
        a,
      );
      box(
        22 * Math.sin(a + 0.0873),
        3.3,
        22 * Math.cos(a + 0.0873),
        0.38,
        4,
        0.42,
        0xffd576,
        0,
        a + 0.0873,
      );
      ring(21 * s, 6.18, 21 * c, 0.57, 1.6, 0xfabd3e, 0.04, GOLD, 8);
    });
    for (let i = 0; i < 4; i++)
      band(43 + i * 0.58, 1.94 - i * 0.35, 0.17, 1.94 - i * 0.35, 0xffdd76);
  };
  bell(0, 0, 1);
  // Stepped portico with a recessed teak door and brass finials.
  box(0, 1.2, 22.3, 7.6, 7.9, 2.8, 0x973719);
  box(0, 2, 23.74, 4.5, 5.8, 0.14, 0x4a1e13);
  for (const side of [-1, 1]) {
    ring(side * 3, -1, 23.86, 0.39, 6.3, 0xe0b252, 0.31, GOLD, 12);
    ring(side * 3, 5.3, 23.86, 0.61, 0.36, 0xffce65, 0.61, GOLD, 12);
  }
  for (let i = 0; i < 3; i++) {
    box(
      0,
      5.58 + i * 0.84,
      22.49,
      9.6 - i * 2,
      0.37,
      4.47 - i * 0.5,
      gilt,
      GOLD,
    );
    box(0, 5.94 + i * 0.84, 22.49, 8 - i * 2, 0.48, 3.84 - i * 0.5, 0xbc551c);
  }
  ring(0, 7.55, 22.8, 0.81, 2.4, gilt, 0, GOLD, 12);
  for (const s of [-1, 1]) bell(s * 26.5, 12, 0.19);
}

function planetarium({ ring, put, box, fine }) {
  ring(0, -3, 0, 13.3, 3.48, basalt);
  ring(0, 0.48, 0, 12.6, 3.2, blue, 12.6, GLASS);
  // A deep octagonal sun screen wrapped around the circular auditorium.
  const belt = (y, r, h, top, finish) =>
    ring(0, y, 0, r, h, 0xf0eee6, top, finish, 8, Math.PI / 8);
  belt(3.68, 14.5, 1.15, 15.4);
  belt(4.83, 15.4, 2.75, 16.25, SCREEN);
  belt(7.58, 16.25, 2.7, 17.3);
  belt(10.28, 17.32, 0.24, 17.32);
  put(
    new T.SphereGeometry(
      10.8,
      fine ? 48 : 24,
      fine ? 24 : 12,
      0,
      tau,
      0,
      Math.PI / 2,
    ).scale(1, 0.83, 1),
    0,
    10.48,
    0,
    0xb9bfc9,
    MOON,
  );
  box(0, 3.27, 13.4, 10, 0.3, 4.6, limestone);
  box(0, 1.67, 13, 8.6, 3.35, 3.8, 0x243236, GLASS);
  if (!fine) return;
  for (let i = -4; i <= 4; i++) box(i, 1.68, 14.94, 0.082, 3.3, 0.1, limestone);
  for (let k = 0; k < 24; k++) {
    const a = (k * tau) / 24;
    ring(
      12.7 * Math.sin(a),
      0.33,
      12.7 * Math.cos(a),
      0.19,
      3.4,
      limestone,
      0.19,
      0,
      8,
    );
  }
  for (let j = 0; j < 8; j++) {
    const a = (j * tau) / 8;
    box(
      Math.sin(a) * 14.55,
      6.25,
      Math.cos(a) * 14.55,
      0.47,
      3,
      1.1,
      limestone,
      0,
      a,
    );
  }
}

function tower({ ring, box, orbit, put, fine }) {
  // A twisting, tapered shaft. Rotate each horizontal section a little
  // further and vary the radius to flare into the glazed lookout.
  ring(0, -3, 0, 14, 3.45, slate);
  ring(0, 0.45, 0, 13.4, 4.64, blue, 13.4, GLASS);
  ring(0, 5.09, 0, 14, 0.5, limestone);
  const shaft = new T.CylinderGeometry(1, 1, 42, 3, 32, true);
  const p = shaft.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / 42 + 0.5;
    const a = Math.atan2(p.getX(i), p.getZ(i)) + t * 1.42;
    const r = 5.35 + 4.4 * (1 - t) ** 3 + 4.9 * t ** 6;
    p.setXYZ(i, Math.sin(a) * r, p.getY(i), Math.cos(a) * r);
  }
  // Split the three corners so each twisted face shades smoothly upwards.
  const skin = shaft.toNonIndexed();
  const v = skin.attributes.position,
    n = skin.attributes.normal;
  for (let i = 0; i < v.count; i++) {
    const t = v.getY(i) / 42 + 0.5;
    const start = i - (i % 3);
    const mid = Math.atan2(
      v.getX(start) + v.getX(start + 1) + v.getX(start + 2),
      v.getZ(start) + v.getZ(start + 1) + v.getZ(start + 2),
    );
    const a =
      ((Math.floor(((mid - t * 1.42) * 3) / tau) + 0.5) * tau) / 3 + t * 1.42;
    const slope = (-13.2 * (1 - t) ** 2 + 29.4 * t ** 5) / 84;
    n.setXYZ(i, Math.sin(a), -slope, Math.cos(a));
  }
  put(skin, 0, 26.45, 0, 0xe6ded0);
  ring(0, 45.6, 0, 7.5, 3.6, limestone, 10.2, 0, 12);
  ring(0, 49.2, 0, 10.2, 4.7, 0x246178, 11.14, GLASS, 12);
  for (const y of [49.2, 50.35, 53.88])
    ring(
      0,
      y,
      0,
      10.5 + (y - 49.2) * 0.21,
      0.29,
      slate,
      10.5 + (y - 49.2) * 0.21,
      0,
      12,
    );
  ring(0, 54.17, 0, 11.45, 0.48, limestone, 11.45, 0, 12);
  ring(0, 54.65, 0, 6.8, 1.2, slate);
  ring(0, 55.85, 0, 0.18, 5.5, 0xb74633, 0.08, 0, 8);
  if (fine)
    orbit(24, (s, c, a, k) => {
      box(13.4 * s, 2.7, 13.4 * c, 0.16, 4.8, 0.14, slate, 0, a);
      const r = k % 2 ? 10.27 : 10.67;
      put(
        new T.BoxGeometry(0.15, 4.72, 0.19).rotateX(0.195).rotateY(a),
        s * r,
        51.6,
        c * r,
        slate,
      );
    });
}

function basilica({ box, ring, panel, put, orbit, fine }) {
  const cross = (x, y, z) => {
    box(x, y, z, 0.135, 1.97, 0.135, limestone);
    box(x, y + 0.34, z, 1.01, 0.14, 0.135, limestone);
  };
  // Layer pointed lancets and their alternating stone surrounds.
  function lancet(x, y, z, w, h) {
    const pane = (width, height, offset, colour) => {
      const r = width / 2;
      panel(
        x,
        y,
        z + offset,
        [
          [-r, 0],
          [r, 0],
          [r, height - r * 1.35],
          [0.78 * r, height - r * 0.72],
          [0, height],
          [-0.78 * r, height - r * 0.72],
          [-r, height - r * 1.35],
        ],
        colour,
      );
    };
    pane(w + 0.43, h + 0.27, 0, limestone);
    pane(w, h, 0.024, 0x352e2c);
    if (!fine) return;
    pane(w * 0.78, h - 0.2, 0.046, blue);
    for (const side of [-1, 1]) {
      box(
        x + side * w * 0.54,
        y + h * 0.28,
        z + 0.085,
        0.16,
        h * 0.58,
        0.2,
        limestone,
      );
      for (let i = 0; i < 4; i++)
        box(
          x + side * w * 0.54,
          y + 0.5 + i * 0.69,
          z + 0.192,
          0.23,
          0.22,
          0.016,
          basalt,
        );
    }
    box(x, y + h * 0.45, z + 0.073, 0.11, h * 0.88, 0.085, limestone);
    box(x, y + 0.05, z + 0.074, w + 0.6, 0.17, 0.31, limestone);
    box(x, y + h * 0.58, z + 0.074, w, 0.11, 0.1, basalt);
  }
  box(0, 5.15, 0, 16, 15.8, 32, basalt, STONE);
  for (const side of [-1, 1]) {
    put(
      new T.BoxGeometry(9.84, 0.35, 32.5).rotateZ(-side * 0.54),
      side * 4.1,
      15.44,
      0,
      0x90432d,
    );
    for (let z = -14; z <= 8; z += 4) {
      box(side * 8.03, 6, z, 0.64, 14, 0.57, limestone, STONE);
      box(side * 8.05, 7.42, z + 1.92, 0.18, 7.82, 2.42, blue, GLASS);
      if (fine) box(side * 8.17, 7.42, z + 1.92, 0.15, 7.85, 0.12, limestone);
    }
  }
  for (const z of [-16.02, 16.02])
    panel(
      0,
      12.8,
      z,
      [
        [-8.3, 0],
        [8.3, 0],
        [0, 5.26],
      ],
      basalt,
    );
  box(0, 7.4, 16.19, 14.9, 18.5, 1, basalt, STONE);
  panel(
    0,
    16.4,
    16.7,
    [
      [-7, 0],
      [7, 0],
      [0, 5.75],
    ],
    basalt,
  );
  for (const side of [-1, 1]) {
    const x = side * 8.13;
    box(x, 9.45, 13.6, 5.65, 23, 7.28, basalt, STONE);
    for (const y of [0.48, 6.57, 12.48, 19.74, 21.05])
      box(x, y, 13.6, 6.01, 0.39, 7.65, limestone);
    for (const y of [1, 7.18, 13.24])
      lancet(x, y, 17.29, 2.6, y > 12 ? 5.7 : 4.9);
    for (const sign of [-1, 1]) {
      const edge = x + sign * 2.54;
      box(edge, 10.24, 17.31, 0.49, 21.5, 0.58, limestone, STONE);
      ring(edge, 21.1, 17.31, 0.48, 3.6, limestone, 0.03, 0, 8);
      if (fine)
        for (let i = 0; i < 19; i++)
          box(edge, 1.42 + i, 17.61, 0.74, 0.26, 0.17, 0xb4a389);
    }
    ring(x, 21.05, 13.6, 3.01, 9.95, limestone, 0.08, 0, 8);
    cross(x, 31.75, 13.6);
    put(
      new T.BoxGeometry(8, 0.35, 0.48).rotateZ(-side * 0.68),
      side * 3.04,
      19.54,
      16.9,
      limestone,
    );
    lancet(side * 3.45, 0.5, 16.77, 1.7, 4.7);
    lancet(side * 3.25, 7.65, 16.77, 2.01, 5.69);
  }
  lancet(0, 0.05, 16.77, 3.9, 6.7);
  for (const side of [-1, 1]) {
    box(side * 0.94, 1.79, 16.93, 1.82, 4.67, 0.18, 0x5f3521);
    for (let k = 0; k < 4; k++)
      box(side * (0.23 + 0.46 * k), 1.83, 17.04, 0.365, 4.55, 0.07, 0x844e2b);
    for (const y of [0.52, 2.36, 4.03])
      box(side * 0.94, y, 17.1, 1.84, 0.16, 0.08, 0x492e22);
  }
  lancet(0, 7.65, 16.77, 2.23, 5.69);
  box(0, 6.98, 16.77, 10.8, 0.32, 0.67, limestone);
  box(0, 14.02, 16.77, 10.8, 0.34, 0.61, limestone);
  // Rose window and tracery under the central gable.
  put(new T.CircleGeometry(1.68, 32), 0, 16.76, 16.86, blue);
  put(new T.TorusGeometry(1.65, 0.18, 6, 32), 0, 16.76, 16.91, limestone);
  orbit(8, (s, c) =>
    put(
      new T.TorusGeometry(0.4, 0.085, 5, 12),
      s * 1.03,
      16.76 + c * 1.03,
      16.93,
      limestone,
    ),
  );
  cross(0, 22.78, 16.82);
}

const builders = { pagoda, planetarium, basilica, tower };
export function createMonuments(material) {
  const geometries = new Map();
  return (tile, fine) =>
    (tile.landmarks ?? [])
      .filter((s) => !s.wetland)
      .map((s) => {
        const key = s.id + fine;
        if (!geometries.has(key)) {
          const tools = workshop(fine);
          builders[s.id](tools);
          geometries.set(key, tools.geometry());
        }
        const mesh = new T.Mesh(geometries.get(key), material);
        mesh.position.set(s.x - tile.ox, s.y, s.z - tile.oz);
        mesh.rotation.y = s.yaw;
        mesh.name = s.name;
        mesh.receiveShadow = true;
        mesh.castShadow = fine;
        return mesh;
      });
}
