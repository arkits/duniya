// Small surface builders shared by Taraka and the axe. Author in the
// armature's bind space (+Y up, +Z facing the player), in metres.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export function mesh(parent, material, geometry, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geometry, material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

export function ball(parent, material, x, y, z, rx, ry = rx, rz = rx) {
  return mesh(
    parent,
    material,
    new T.SphereGeometry(1, 16, 12).scale(rx, ry, rz),
    x,
    y,
    z,
  );
}

// Parametric patch. The optional projection is in the original artwork's
// coordinate system (1254 units square, origin top left).
export function patch(cols, rows, point, projection) {
  const g = new T.PlaneGeometry(1, 1, cols, rows);
  const { position, uv } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const u = uv.getX(i),
      v = 1 - uv.getY(i);
    const p = point(u, v);
    position.setXYZ(i, ...p);
    if (projection) {
      const [x, y] = projection(u, v, p);
      uv.setXY(i, x / 1254, 1 - y / 1254);
    }
  }
  g.computeVertexNormals();
  return g;
}

export function sweep(parent, mat, points, radius, segments = 32, sides = 10) {
  const curve = new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p)));
  const g = new T.TubeGeometry(curve, segments, 1, sides, false);
  const { position, normal } = g.attributes;
  for (let i = 0; i <= segments; i++) {
    const t = i / segments,
      p = curve.getPointAt(t),
      r = radius(t);
    for (let k = 0; k <= sides; k++) {
      const j = i * (sides + 1) + k;
      position.setXYZ(
        j,
        p.x + r * normal.getX(j),
        p.y + r * normal.getY(j),
        p.z + r * normal.getZ(j),
      );
    }
  }
  g.computeVertexNormals();
  return mesh(parent, mat, g);
}

// Batch rigid parts together without merging across a joint.
export function batch(group) {
  const parts = new Map();
  for (const o of group.children) {
    if (!o.isMesh || o.isSkinnedMesh) continue;
    const list = parts.get(o.material) ?? [];
    list.push(o);
    parts.set(o.material, list);
  }
  for (const [mat, list] of parts) {
    if (list.length < 2) continue;
    const geometries = list.map((o) => {
      o.updateMatrix();
      group.remove(o);
      const g = o.geometry.index ? o.geometry : o.geometry.clone();
      if (!g.index)
        g.setIndex(
          Array.from({ length: g.attributes.position.count }, (_, i) => i),
        );
      return g.applyMatrix4(o.matrix);
    });
    mesh(group, mat, mergeGeometries(geometries));
  }
}

export function ring(parent, mat, x, y, z, r, tube, vertical = false) {
  const g = new T.TorusGeometry(r, tube, 6, 24);
  if (!vertical) g.rotateX(Math.PI / 2);
  return mesh(parent, mat, g, x, y, z);
}

export function metalwork(metal) {
  const alloy = (color, roughness, metalness) =>
    new T.MeshStandardMaterial({ color, roughness, metalness });
  const gold = alloy(0xeab679, 0.34, 0.68);
  const steel = alloy(0xcbd2df, 0.28, 0.7);
  const chased = alloy(0xf1ebeb, 0.42, 0.38);
  chased.map = chased.bumpMap = metal;
  chased.bumpScale = 0.002;
  const bronze = chased.clone();
  bronze.color.set(0xffbe77);
  const gem = alloy(0x900416, 0.18, 0.42);
  gem.emissive.set(0x740212);
  return { gold, steel, chased, bronze, gem };
}
