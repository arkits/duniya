// Rapier (https://rapier.rs), the rigid-body engine behind crashes, falls and
// loose objects. It is WebAssembly and as big as a car model, so the game
// fetches it along with the models: main.ts waits for `ready` before it makes
// anything physical. Outside the browser, importing this module waits for it.
import type Rapier from "@dimforge/rapier3d-compat";

let RAPIER = null as unknown as typeof Rapier;

export const ready = import("@dimforge/rapier3d-compat").then(async (m) => {
  RAPIER = m.default;
  await RAPIER.init();
  if (import.meta.env) warmUp();
});
if (!import.meta.env) await ready;

export { RAPIER as default };

export const identity = Object.freeze({ x: 0, y: 0, z: 0, w: 1 });

// Who collides with whom: 16 bits of membership, 16 bits of filter.
export const GROUND = 1,
  WALL = 2,
  VEHICLE = 4,
  PART = 8, // bumpers and doors torn off a car
  FRUIT = 16,
  PARKED = 64, // vehicles at rest or keeping to a lane
  FALLEN = 128, // two-wheelers on their side
  CART = 32; // cart beds and the fruit still stacked on them
export const groups = (is: number, hits: number) => ((is << 16) | hits) >>> 0;

// Browsers compile WebAssembly functions the first time they run, which would
// freeze the first crash for some 70 ms. Have that over with while loading:
// a car-like hull and a jointed pair of capsules dropped by a wall.
function warmUp() {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }),
    { ColliderDesc, JointData, RigidBodyDesc } = RAPIER;
  world.createCollider(
    ColliderDesc.heightfield(
      2,
      2,
      new Float32Array(9),
      { x: 20, y: 1, z: 20 },
      RAPIER.HeightFieldFlags.FIX_INTERNAL_EDGES,
    ),
  );
  world.createCollider(
    ColliderDesc.trimesh(
      new Float32Array([1, -1, -9, 1, 4, -9, 1, -1, 9, 1, 4, 9]),
      new Uint32Array([0, 2, 1, 2, 3, 1]),
      RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES,
    ),
  );
  const drop = (
    shape: Rapier.ColliderDesc,
    x: number,
    y: number,
    z: number,
  ): [Rapier.RigidBody, Rapier.Collider] => {
    const body = world.createRigidBody(
      RigidBodyDesc.dynamic()
        .setTranslation(x, y, z)
        .setLinvel(3, 0, 1)
        .setAngvel({ x: 1, y: 2, z: 3 })
        .setCcdEnabled(true),
    );
    return [body, world.createCollider(shape, body)];
  };
  const corners: number[] = [];
  for (const x of [-0.8, 0.8])
    for (const y of [0, 1.4]) for (const z of [-2, 2]) corners.push(x, y, z);
  const hull = new Float32Array(corners);
  const [, car] = drop(ColliderDesc.convexHull(hull)!, 0, 0.1, 0);
  drop(ColliderDesc.convexHull(hull)!, 0, 0.5, 3);
  drop(ColliderDesc.cuboid(0.5, 0.1, 0.2), 0, 1.6, 0);
  drop(ColliderDesc.ball(0.1), 0.4, 1.7, 0.5);
  drop(ColliderDesc.roundCuboid(0.2, 0.3, 0.04, 0.06), -2, 0.3, 0);
  const pin = { x: 0, y: 0.3, z: 0 },
    [a] = drop(ColliderDesc.capsule(0.2, 0.1), -2, 0.5, 1),
    [b] = drop(ColliderDesc.capsule(0.2, 0.1), -2, 1, 1),
    [c] = drop(ColliderDesc.capsule(0.2, 0.1), -2, 1.5, 1);
  const hinge = JointData.revolute(pin, identity, { x: 1, y: 0, z: 0 });
  hinge.limitsEnabled = true;
  hinge.limits = [-1, 1];
  world.createImpulseJoint(hinge, a, b, true);
  world.createImpulseJoint(JointData.spherical(pin, identity), b, c, true);
  world.createImpulseJoint(JointData.rope(0.4, pin, pin), b, c, true);
  for (let i = 0; i < 40; i++) {
    world.step();
    world.contactPairsWith(car, (other) =>
      world.contactPair(car, other, (m) => {
        if (m.numContacts()) m.contactImpulse(0);
        if (m.numSolverContacts()) m.solverContactPoint(0);
      }),
    );
  }
  world.free();
}
