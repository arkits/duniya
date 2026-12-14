import { Matrix4, Vector3 } from "three";

// Damage belongs to the physical vehicle, not the driving session. Geometry
// stays shared across the fleet until the first dent in a particular panel.
const originals = new WeakMap();
export function repair(root) {
  const saved = originals.get(root);
  if (saved)
    for (const [mesh, geometry] of saved) {
      mesh.geometry.dispose();
      mesh.geometry = geometry;
    }
  originals.delete(root);
  delete root.userData.damage;
}

// Loss of speed normal to the contact in m/s. nx,nz point INTO the vehicle.
// For wall contacts, locate the strike at the support point of its capsule.
export function damageVehicle(root, loss, nx, nz, cx, cz) {
  if (!(loss > 2.6)) return;
  const data = root.userData,
    previous = data.damage ?? 0;
  const amount = Math.min(1 - previous, (loss - 2.6) ** 1.35 / 65);
  if (amount <= 0) return;
  data.damage = previous + amount;
  if (!root.traverse) return;
  const c = Math.cos(root.rotation.y),
    s = Math.sin(root.rotation.y);
  const dx = c * nx - s * nz,
    dz = s * nx + c * nz;
  const half = data.half ?? 1.19,
    radius = data.halfWidth ?? (half < 1 ? 0.69 : 0.94);
  const x =
    cx == null
      ? -dx * radius
      : c * (cx - root.position.x) - s * (cz - root.position.z);
  const z =
    cz == null
      ? -dz * radius - Math.sign(dz) * half
      : s * (cx - root.position.x) + c * (cz - root.position.z);
  const reach = data.bike ? 0.72 : half < 1 ? 1.03 : 1.45;
  const saved = originals.get(root) ?? new Map();
  originals.set(root, saved);
  root.updateWorldMatrix(true, true);
  const local = root.matrixWorld.clone().invert(),
    p = new Vector3();
  function dent(mesh) {
    if (
      mesh.name.startsWith("Wheel") ||
      mesh.name === "Rider" ||
      mesh.isSkinnedMesh
    )
      return;
    if (mesh.isMesh && mesh.material.isMeshStandardMaterial) {
      const toBody = new Matrix4().multiplyMatrices(local, mesh.matrixWorld);
      const back = toBody.clone().invert();
      let attr = mesh.geometry.attributes.position,
        changed = false;
      for (let i = 0; i < attr.count; i++) {
        p.fromBufferAttribute(attr, i).applyMatrix4(toBody);
        const d =
          ((p.x - x) ** 2 + (p.z - z) ** 2 + (p.y - 0.68) ** 2) / reach ** 2;
        if (d >= 1 || p.y < 0.13) continue;
        if (!saved.has(mesh)) {
          saved.set(mesh, mesh.geometry);
          mesh.geometry = mesh.geometry.clone();
          attr = mesh.geometry.attributes.position;
        }
        // Shared coordinates at UV seams must receive identical displacements.
        const crush = reach * 0.34 * amount * (1 - d) ** 2;
        p.y += crush * (0.23 + 0.18 * Math.sin(23 * p.y + 6 * p.z));
        p.x += dx * crush;
        p.z += dz * crush;
        p.applyMatrix4(back);
        attr.setXYZ(i, p.x, p.y, p.z);
        changed = true;
      }
      if (changed) {
        attr.needsUpdate = true;
        mesh.geometry.computeVertexNormals();
        mesh.geometry.computeBoundingSphere();
        mesh.geometry.computeBoundingBox();
      }
    }
    for (const child of mesh.children) dent(child);
  }
  dent(root);
}
