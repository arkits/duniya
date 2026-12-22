// Local metres, +Y up, -Z forward. Parts sharing a finish are welded into
// one draw. The hardware uses the same packed PBR channels as the Omni.
import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  mergeGeometries,
  mergeVertices,
} from "three/addons/utils/BufferGeometryUtils.js";
import { atlas, uvRect } from "./signs.mjs";

export const sides = [-1, 1],
  pi = Math.PI,
  mix = T.MathUtils.lerp;
export const rubber = [0x151619, 0.02, 0.78],
  vinyl = [0x2b2c2e, 0.07, 0.5],
  chrome = [0xeee9de, 0.87, 0.16],
  steel = [0x969696, 0.74, 0.32],
  amber = [0xff7b14, 0.18, 0.25],
  lens = [0xf7f2dd, 0.35, 0.16],
  gold = [0xffbd2a, 0.38, 0.35],
  cream = [0xffefc7, 0.18, 0.4];
const material = (name, options) =>
  new T.MeshStandardMaterial({ name, side: T.DoubleSide, ...options });
const shared = {
  trim: material("FleetTrim", {
    vertexColors: true,
    roughness: 0.43,
    metalness: 0.22,
  }),
  glass: material("FleetGlass", {
    color: 0x415462,
    transparent: true,
    opacity: 0.57,
    metalness: 0.42,
    roughness: 0.09,
    depthWrite: false,
  }),
  brake: material("a71512", { color: 0xd81912, roughness: 0.24 }),
  print: material("FleetSigns", { map: atlas, roughness: 0.46 }),
};

function tinted(geometry, [hex, m, r]) {
  const { position, uv } = geometry.attributes;
  const rgb = new T.Color(hex);
  const color = new T.Uint8BufferAttribute(
    new Uint8Array(position.count * 3),
    3,
    true,
  );
  for (let i = 0; i < position.count; i++) {
    color.setXYZ(i, rgb.r, rgb.g, rgb.b);
    uv.setXY(i, m, r);
  }
  geometry.setAttribute("color", color);
  return geometry;
}
function weld(parts) {
  return mergeVertices(
    mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g))),
    0.00001,
  );
}

export function body(name, color, dimensions) {
  const root = new T.Group();
  root.name = name;
  root.userData = dimensions;
  const materials = {
    ...shared,
    paint: material("FleetPaint", { color, metalness: 0.28, roughness: 0.29 }),
  };
  const groups = { paint: [], trim: [], glass: [], brake: [], print: [] };
  function add(mat, g) {
    if (Array.isArray(mat)) groups.trim.push(tinted(g, mat));
    else groups[mat].push(g);
  }
  function box(mat, x, y, z, w, h, d, bevel = 0, tilt = 0) {
    const g = bevel
      ? new RoundedBoxGeometry(w, h, d, 1, bevel)
      : new T.BoxGeometry(w, h, d);
    add(mat, g.rotateX(tilt).translate(x, y, z));
  }
  function rod(mat, a, b, r, n = 6) {
    const v = new T.Vector3(...b).sub(new T.Vector3(...a));
    const center = new T.Vector3(...a).addScaledVector(v, 0.5);
    const g = new T.CylinderGeometry(r, r, v.length(), n, 1, true);
    add(
      mat,
      g
        .applyQuaternion(
          new T.Quaternion().setFromUnitVectors(
            new T.Vector3(0, 1, 0),
            v.normalize(),
          ),
        )
        .translate(...center),
    );
  }
  function line(mat, points, r) {
    // Share rings along a polyline so curved trim has no gaps at bends.
    const path = new T.CurvePath();
    for (let i = 1; i < points.length; i++)
      path.add(
        new T.LineCurve3(
          new T.Vector3(...points[i - 1]),
          new T.Vector3(...points[i]),
        ),
      );
    add(
      mat,
      new T.TubeGeometry(path, points.length - 1, r, r < 0.013 ? 4 : 6, false),
    );
  }
  function ring(mat, x, y, z, r, t, tilt = 0) {
    add(mat, new T.TorusGeometry(r, t, 5, 24).rotateX(tilt).translate(x, y, z));
  }
  function disc(mat, x, y, z, r, depth) {
    add(
      mat,
      new T.CylinderGeometry(r, r, depth, 24)
        .rotateX(pi / 2)
        .translate(x, y, z),
    );
  }
  // Parametric panels. Reverse winding where the opposite flank is mirrored.
  function surface(mat, cols, rows, point, reverse = false) {
    const g = new T.PlaneGeometry(1, 1, cols, rows);
    const { position, uv } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      const u = uv.getX(i);
      position.setXYZ(i, ...point(reverse ? 1 - u : u, uv.getY(i)));
    }
    g.computeVertexNormals();
    add(mat, g);
  }
  function decal(key, g) {
    const uv = g.attributes.uv;
    const [u, v, du, dv] = uvRect(key);
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, u + du * uv.getX(i), v + dv * (1 - uv.getY(i)));
    return g;
  }
  function sign(key, x, y, z, w, h, yaw = 0) {
    add(
      "print",
      decal(key, new T.PlaneGeometry(w, h).rotateY(yaw).translate(x, y, z)),
    );
  }
  function cabin(x, y, front, seat, top, bench, back) {
    const hide = [0x433a32, 0.04, 0.85];
    box(vinyl, 0, y - 0.055, front, x * 3.55, 0.14, 0.27, 0.04);
    for (const s of sides) {
      for (const z of bench ? [seat, back] : [seat]) {
        box(hide, s * x, y - 0.12, z, x * 1.59, 0.5, 0.14, 0.05, 0.15);
        box(vinyl, s * x, y + 0.21, z + 0.046, 0.245, 0.147, 0.118, 0.044);
        for (const dx of sides)
          rod(
            steel,
            [s * x + dx * 0.061, y + 0.08, z + 0.04],
            [s * x + dx * 0.061, y + 0.17, z + 0.04],
            0.009,
          );
      }
    }
    ring(rubber, x, y + 0.04, front + 0.24, 0.158, 0.017, -0.53);
    box(vinyl, x, y + 0.04, front + 0.24, 0.29, 0.051, 0.036);
    rod(vinyl, [x, y + 0.04, front + 0.24], [x, y - 0.12, front], 0.027);
    rod(vinyl, [0, top, front + 0.4], [0, top - 0.12, front + 0.4], 0.008);
    box(rubber, 0, top - 0.12, front + 0.4, 0.21, 0.063, 0.036, 0.012);
  }
  // Weld the hardware in a moving part separately from the fixed body.
  function part(name, draw) {
    const start = groups.trim.length;
    draw();
    const mesh = new T.Mesh(weld(groups.trim.splice(start)), shared.trim);
    mesh.name = name;
    return mesh;
  }
  function finish() {
    for (const [key, parts] of Object.entries(groups)) {
      if (!parts.length) continue;
      const mesh = new T.Mesh(weld(parts), materials[key]);
      mesh.name = name + "_" + key;
      root.add(mesh);
    }
    // Mirror stems extend beyond the body width. Length and roof clearance
    // can be measured directly, including the bumpers, load and roof bars.
    const bounds = new T.Box3().setFromObject(root);
    dimensions.half = (bounds.max.z - bounds.min.z) / 2 - dimensions.halfWidth;
    dimensions.height = bounds.max.y;
    return root;
  }
  return {
    root,
    add,
    box,
    rod,
    line,
    ring,
    disc,
    surface,
    sign,
    decal,
    cabin,
    part,
    finish,
  };
}

// Revolved cross sections form the tyre shoulder, rim lip and dished centre.
// The lorries have a second tyre inboard of each rear hub.
const rims = new Map();
const graphite = [0x767779, 0.61, 0.284];
export function wheel(style, dual) {
  const key = style + dual;
  if (rims.has(key)) return rims.get(key);
  const pieces = [];
  const lorry = style === "truck" || style === "tanker";
  function spin(mat, points) {
    pieces.push(
      tinted(
        new T.LatheGeometry(
          points.map(([r, z]) => new T.Vector2(r, z)),
          28,
        ).rotateZ(-pi / 2),
        mat,
      ),
    );
  }
  for (const offset of dual ? [0, -0.63] : [0]) {
    spin(
      [0x252425, 0.03, 0.84],
      [
        [0, -0.27],
        [0.87, -0.27],
        [0.97, -0.23],
        [1, -0.16],
        [1, 0.16],
        [0.97, 0.24],
        [0.84, 0.3],
        [0.72, 0.3],
        [0.64, 0.26],
      ].map(([r, z]) => [r, z + offset]),
    );
  }
  if (style === "trail") {
    // Shoulder blocks are part of the shared tyre, including the tailgate spare.
    for (let j = 0; j < 40; j++)
      for (const s of sides)
        pieces.push(
          tinted(
            new T.BoxGeometry(0.161, 0.063, 0.097)
              .rotateY(s * 0.36)
              .translate(s * 0.139, 0.971, 0)
              .rotateX(((j + (s > 0 ? 0.5 : 0)) * pi) / 20),
            [0x222324, 0.03, 0.89],
          ),
        );
    spin(rubber, [
      [0.835, 0.299],
      [0.824, 0.313],
      [0.796, 0.313],
      [0.783, 0.298],
    ]);
  }
  spin(steel, [
    [0.68, 0.27],
    [0.67, 0.32],
    [0.61, 0.32],
    [0.59, 0.24],
    [0.45, 0.22],
    [0.34, 0.29],
    [0, 0.29],
  ]);
  if (style === "tanker")
    spin(
      [0x069ed0, 0.3, 0.31],
      [
        [0.673, 0.305],
        [0.667, 0.325],
        [0.608, 0.325],
        [0.602, 0.314],
      ],
    );
  const split = style === "split" || style === "trail";
  if (style === "nano") {
    // Three-lug wheel covers with a scalloped ring of cooling slots.
    spin(
      [0xc9c9bf, 0.5, 0.37],
      [
        [0.63, 0.33],
        [0.56, 0.354],
        [0.39, 0.35],
        [0.29, 0.38],
        [0, 0.39],
      ],
    );
    for (let i = 0; i < 9; i++)
      pieces.push(
        tinted(
          new T.CircleGeometry(0.082, 10)
            .scale(1, 0.53, 1)
            .rotateY(pi / 2)
            .translate(0.358, 0.503, 0)
            .rotateX((i * 2 * pi) / 9),
          vinyl,
        ),
      );
  } else if (style === "rally") {
    spin(graphite, [
      [0.58, 0.257],
      [0, 0.257],
    ]);
    pieces.push(
      tinted(
        new T.BoxGeometry(0.062, 0.44, 0.161).translate(0.289, 0, 0.381),
        [0xc92a17, 0.22, 0.33],
      ),
    );
    for (let i = 0; i < 7; i++)
      pieces.push(
        tinted(
          new T.BoxGeometry(0.075, 0.461, 0.079)
            .translate(0.325, 0.387, 0)
            .rotateX((i * 2 * pi) / 7),
          [0xd6bb81, 0.71, 0.29],
        ),
      );
  } else if (style === "alloy" || split) {
    spin(rubber, [
      [0.58, 0.255],
      [0, 0.255],
    ]);
    if (split) {
      const heavy = style === "trail";
      for (let k = 0; k < 5; k++)
        for (const s of sides) {
          pieces.push(
            tinted(
              new T.BoxGeometry(0.072, 0.46, heavy ? 0.122 : 0.064)
                .rotateX(s * (heavy ? 0.157 : 0.274))
                .translate(0.307, 0.377, s * 0.084)
                .rotateX((k * 2 * pi) / 5),
              heavy ? graphite : chrome,
            ),
          );
        }
    } else
      for (let k = 0; k < 6; k++) {
        pieces.push(
          tinted(
            new T.BoxGeometry(0.064, 0.49, 0.107)
              .translate(0.294, 0.35, 0)
              .rotateX((k * pi) / 3),
            chrome,
          ),
        );
      }
  } else {
    for (let k = 0; k < 10; k++) {
      pieces.push(
        tinted(
          new T.CircleGeometry(0.068, 8)
            .rotateY(pi / 2)
            .translate(0.252, 0.5, 0)
            .rotateX((k * pi) / 5),
          rubber,
        ),
      );
    }
  }
  if (style === "classic")
    spin(chrome, [
      [0.42, 0.245],
      [0.42, 0.338],
      [0.36, 0.38],
      [0.2, 0.418],
      [0, 0.426],
    ]);
  else {
    if (style !== "nano")
      spin(lorry ? vinyl : steel, [
        [0.32, 0.285],
        [0.32, 0.32],
        [0.19, 0.33],
        [0.17, 0.39],
        [0, 0.39],
      ]);
    const n = lorry
      ? 8
      : style === "nano"
        ? 3
        : style === "trail" || style === "rally"
          ? 5
          : 4;
    for (let i = 0; i < n; i++)
      pieces.push(
        tinted(
          new T.CylinderGeometry(0.037, 0.037, 0.066, 6)
            .rotateZ(pi / 2)
            .translate(style === "nano" ? 0.384 : 0.35, 0.249, 0)
            .rotateX((i * 2 * pi) / n),
          style === "nano" ? graphite : chrome,
        ),
      );
  }
  const g = weld(pieces);
  rims.set(key, g);
  return g;
}
export function wheels(root, style, track, r, axles) {
  for (const z of axles)
    for (const s of sides) {
      const mesh = new T.Mesh(
        wheel(style, (style === "truck" || style === "tanker") && z > 0),
        shared.trim,
      );
      mesh.scale.set(s * r, r, r);
      mesh.position.set(s * track, r, z);
      mesh.name =
        "Wheel" + (z < 0 ? "F" : "R") + (s < 0 ? "L" : "R") + "_" + root.name;
      root.add(mesh);
    }
}
