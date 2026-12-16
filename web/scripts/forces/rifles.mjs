// Fictional silhouette props. Coordinates are relative to the animation hand socket.
import * as T from "three";
import { body, vinyl, rubber, steel, sides } from "../fleet/body.mjs";
import { save } from "./export.mjs";
function prop(army) {
  const name = army ? "RifleArmy" : "RifleCID";
  const { root, box, rod, finish } = body(name, 0, {});
  const slate = [0x44474a, 0.45, 0.48],
    dark = [0x212329, 0.4, 0.47],
    grip = army ? [0x474436, 0.12, 0.69] : vinyl;
  const end = army ? 0.635 : 0.49;
  box(dark, 0, 0.076, 0.038, 0.059, 0.08, 0.292, 0.008);
  box(slate, 0, 0.115, 0.04, 0.056, 0.027, 0.271, 0.009);
  box(grip, 0, 0.002, 0, 0.036, 0.121, 0.056, 0.009, -0.28);
  box(rubber, 0, -0.052, -0.016, 0.04, 0.014, 0.057, 0.004);
  box(dark, 0, 0.084, -0.175, 0.043, 0.045, 0.205, 0.009);
  box(grip, 0, 0.085, -0.233, 0.054, 0.057, 0.15, 0.013);
  box(grip, 0, 0.046, -0.286, 0.053, 0.128, 0.058, 0.008, 0.09);
  box(rubber, 0, 0.045, -0.316, 0.055, 0.133, 0.017, 0.007, 0.09);
  rod(slate, [0, -0.007, -0.271], [0, 0.072, -0.156], 0.013, 8);
  box(vinyl, 0, 0.011, 0.053, 0.016, 0.009, 0.08);
  box(vinyl, 0, 0.025, 0.09, 0.016, 0.04, 0.01);
  for (let i = 0; i < 5; i++) {
    const k = army ? i * i * 0.003 : i * 0.0015;
    box(
      vinyl,
      0,
      0.036 - i * 0.034,
      0.135 + k,
      0.038,
      0.043,
      0.076,
      0.004,
      army ? -i * 0.13 : -0.05,
    );
    for (const s of sides)
      for (let j = -1; j <= 1; j++)
        box(
          slate,
          s * 0.02,
          0.036 - i * 0.034,
          0.135 + k + 0.018 * j,
          0.004,
          0.035,
          0.006,
          0,
          army ? -i * 0.13 : -0.05,
        );
  }
  rod(dark, [0, 0.085, 0.145], [0, 0.085, end], 0.014, 16);
  rod(vinyl, [0, 0.085, end - 0.062], [0, 0.085, end], 0.021, 16);
  box(grip, 0, 0.079, 0.271, 0.061, 0.075, 0.212, 0.011);
  for (let i = 0; i < 12; i++)
    box(rubber, 0, 0.078, 0.191 + i * 0.015, 0.065, 0.071, 0.005);
  for (const s of sides) {
    box(slate, s * 0.03, 0.084, 0.03, 0.005, 0.022, 0.169, 0.002);
    box(rubber, s * 0.033, 0.09, 0.052, 0.004, 0.012, 0.104);
    for (let i = 0; i < 4; i++)
      rod(
        steel,
        [0, 0.066, -0.075 + i * 0.071],
        [s * 0.032, 0.066, -0.075 + i * 0.071],
        0.004,
      );
  }
  for (let i = 0; i < 19; i++)
    box(vinyl, 0, 0.131, -0.077 + i * 0.013, 0.04, 0.008, 0.007);
  if (!army) {
    box(rubber, 0, 0.146, 0.021, 0.052, 0.029, 0.077, 0.005);
    rod(dark, [0, 0.175, -0.02], [0, 0.175, 0.066], 0.029, 16);
  } else box(vinyl, 0, 0.13, 0.14, 0.044, 0.023, 0.078, 0.005);
  box(vinyl, 0, 0.107, end - 0.097, 0.019, 0.064, 0.026, 0.004);
  for (const [label, y, z] of [
    ["Muzzle", 0.085, end],
    ["Support", 0.044, 0.272],
  ]) {
    const socket = new T.Object3D();
    socket.name = label;
    socket.position.set(0, y, z);
    root.add(socket);
  }
  finish();
  root.userData = {};
  const mesh = root.getObjectByName(name + "_trim");
  mesh.material = mesh.material.clone();
  mesh.material.name = "Graphite";
  mesh.material.metalness = 0.34;
  return root;
}
await save("rifles", prop(false), prop(true));
