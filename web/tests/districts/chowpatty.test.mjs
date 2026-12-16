import test from "node:test";
import assert from "node:assert/strict";
import { Box3, Group, Matrix4, Vector3 } from "three";
import { createCarouselHorses } from "../../src/districts/chowpatty-horses.ts";
import {
  kerbScatter,
  kerbShopping,
  stallCrates,
} from "../../src/districts/chowpatty-detail.ts";
import {
  COUNTER_HEIGHT,
  createVendorModels,
} from "../../src/districts/chowpatty-vendors.ts";
import {
  BOUNDS,
  GAPS,
  KERB_X,
  MENU,
  SEA_Y,
  SPAWN,
  STEP,
  WALL_X,
  beachClear,
  beachHeight,
  layout,
  sandY,
  shoreX,
} from "../../src/districts/chowpatty.ts";

test("each menu has its own display and repeated carts share buffers", () => {
  const model = createVendorModels();
  const kinds = MENU.map((item) => item[4]);
  assert.equal(new Set(kinds).size, MENU.length);
  for (const kind of [...kinds, "roaster"]) {
    const first = model(kind),
      second = model(kind);
    assert.notEqual(first, second);
    assert.ok(first.children.length > 0 && first.children.length <= 5, kind);
    for (const [i, mesh] of first.children.entries()) {
      assert.equal(mesh.geometry, second.children[i].geometry);
      assert.ok(mesh.geometry.index.count > 0, kind);
      for (const attr of Object.values(mesh.geometry.attributes))
        assert.ok(attr.array.every(Number.isFinite), kind);
    }
    const { min, max } = new Box3().setFromObject(first);
    if (kind === "roaster") {
      assert.ok(
        min.x >= -0.75 && max.x <= 0.75 && min.z >= -0.5 && max.z <= 0.5,
      );
      continue;
    }
    for (const stall of layout.stalls.filter((s) => kinds[s.menu] === kind)) {
      assert.ok(Math.max(-min.x, max.x) < stall.W / 2, kind);
      // Coolers, baskets and cans still reach the ground when the
      // worktop is lowered. Everything else belongs up on the cart.
      assert.equal(
        Math.abs(min.y + COUNTER_HEIGHT) < 0.01,
        stall.stockZ != null,
        kind,
      );
      if (kind === "bhel") assert.ok(max.y + COUNTER_HEIGHT < 1.57);
      if (stall.stockZ != null)
        assert.equal(beachClear(-16.33, stall.stockZ, 0.1), false, kind);
    }
  }
});

test("stall stock stays below wheeled counters and outside the through lane", () => {
  for (const s of layout.stalls) {
    const floor = beachHeight(-15.62, s.z);
    let parts = 0;
    stallCrates(s, floor, (x, y, z, w, h, d) => {
      assert.ok(x - w / 2 >= -15.95 && x + w / 2 <= -14.25);
      assert.ok(Math.abs(z - s.z) + d / 2 < s.W / 2 - 0.25);
      assert.ok(y - h / 2 >= floor - 1e-6 && y + h / 2 < floor + 0.55);
      parts++;
    });
    assert.equal(parts > 0, s.seed <= 0.5);
  }
});

test("promenade shoppers sit above the sand with their bags clear of their feet", () => {
  const shopping = kerbShopping(layout.kerbSeats, sandY);
  const { position, color, normal } = shopping.attributes;
  assert.equal(position.count, color.count);
  assert.ok(position.count > 0 && position.count < 40000);
  assert.ok(normal.array.every(Number.isFinite));
  for (const row of layout.kerbSeats) {
    const bounds = new Box3();
    const z = (row[0].z + row[1].z) / 2;
    for (let i = 0; i < position.count; i++) {
      if (Math.abs(position.getZ(i) - z) > 0.5) continue;
      const v = new Vector3().fromBufferAttribute(position, i);
      v.y -= sandY(v.x, v.z);
      bounds.expandByPoint(v);
    }
    assert.ok(bounds.min.y > -0.025 && bounds.min.y <= 0);
    assert.ok(bounds.max.y > 0.4 && bounds.max.y < 0.5);
    assert.ok(bounds.max.x < KERB_X - 0.8 && bounds.min.x > KERB_X - 1.4);
    for (const seat of row) {
      const drop =
        beachHeight(seat.x, seat.z) + seat.lift - sandY(seat.x - 0.6, seat.z);
      assert.ok(drop > 0.24 && drop < 0.39);
      assert.ok(beachClear(seat.x - 1, seat.z, 0.25));
    }
  }
});

test("windrows follow the sand in a single bounded strip", () => {
  const g = kerbScatter(KERB_X, sandY, BOUNDS.z0, BOUNDS.z1);
  const { position, color, normal } = g.attributes;
  assert.ok(position.count > 0 && position.count < 40000);
  assert.equal(position.count, color.count);
  assert.ok(normal.array.every(Number.isFinite));
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i),
      z = position.getZ(i);
    const lift = position.getY(i) - sandY(x, z);
    assert.ok(z >= BOUNDS.z0 && z <= BOUNDS.z1);
    assert.ok(x < KERB_X - 0.14 && x > KERB_X - 2.1);
    assert.ok(lift >= -0.02 && lift < 0.2);
  }
});

test("carousel horses stay on their poles and clear the deck as they bob", () => {
  const ride = new Group();
  const update = createCarouselHorses(ride, layout.carousel.r);
  const poles = ride.children.find(
    (m) => m.geometry.type === "CylinderGeometry",
  );
  const mounts = ride.children.filter((m) => m !== poles);
  const matrix = new Matrix4();
  const anchors = Array.from({ length: poles.count }, (_, i) => {
    poles.getMatrixAt(i, matrix);
    return new Vector3().setFromMatrixPosition(matrix).setY(0);
  });
  assert.equal(anchors.length, 12);
  for (const mesh of mounts) mesh.geometry.computeBoundingBox();
  for (let frame = 0; frame < 32; frame++) {
    update(frame * 0.1);
    const remaining = new Set(anchors);
    for (const mesh of mounts) {
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        const center = new Vector3().setFromMatrixPosition(matrix).setY(0);
        const anchor = anchors.find((p) => p.distanceTo(center) < 1e-5);
        assert.ok(remaining.delete(anchor), "one horse per pole");
        const bounds = mesh.geometry.boundingBox.clone().applyMatrix4(matrix);
        assert.ok(bounds.min.y > 0.16 && bounds.max.y < 3.4);
      }
    }
    assert.equal(remaining.size, 0);
  }
});

test("openings meet the road promenade at y = 0.14", () => {
  for (const [a, b] of GAPS)
    for (let z = a; z <= b; z += 0.5)
      assert.ok(Math.abs(beachHeight(-13, z) - 0.14) < 1e-9);
});

test("the seawall blocks everywhere except the two openings", () => {
  for (let z = BOUNDS.z0 + 1; z < BOUNDS.z1 - 1; z += 0.5) {
    const inGap = GAPS.some(([a, b]) => z - 0.3 >= a && z + 0.3 <= b);
    assert.equal(beachClear(-13.2, z, 0.3), inGap, "z=" + z);
  }
  // walk straight through each opening from the road to the paving
  for (const [a, b] of GAPS) {
    const z = (a + b) / 2;
    for (let x = -12.5; x > KERB_X + 0.5; x -= 0.1)
      assert.ok(beachClear(x, z, 0.32), `x=${x} z=${z}`);
  }
});

test("outer boundary is closed", () => {
  assert.equal(beachClear(-40, BOUNDS.z0 + 0.1, 0.3), false);
  assert.equal(beachClear(-40, BOUNDS.z1 - 0.1, 0.3), false);
  assert.equal(beachClear(BOUNDS.x0 + 0.1, 120, 0.3), false);
  assert.equal(beachClear(-40, 5, 0.3), false);
  assert.equal(beachClear(-40, 260, 0.3), false);
});

test("deep water is not walkable but the swash zone is", () => {
  const z = 150,
    xs = shoreX(z);
  assert.ok(beachClear(xs + 2, z, 0.3), "dry sand by the water");
  assert.ok(beachClear(xs - 2, z, 0.3), "ankle deep");
  assert.equal(beachClear(xs - 15, z, 0.3), false, "deep water");
  assert.ok(Math.abs(beachHeight(xs, z) - SEA_Y) < 0.08);
});

test("heights are continuous apart from the walkable kerb", () => {
  for (let z = 20; z < 232; z += 1.7)
    for (let x = -79; x < -13.4; x += 0.1) {
      if (!beachClear(x, z, 0.3) || !beachClear(x + 0.1, z, 0.3)) continue;
      const d = Math.abs(beachHeight(x + 0.1, z) - beachHeight(x, z));
      assert.ok(d <= STEP, `step ${d.toFixed(3)} at x=${x.toFixed(1)} z=${z}`);
    }
});

test("the beach is mostly dry sand above the sea", () => {
  for (let z = 50; z < 200; z += 10) {
    assert.ok(beachHeight(-30, z) > SEA_Y + 0.6);
    assert.ok(shoreX(z) < -50 && shoreX(z) > -64);
  }
});

test("spawn and every person stand somewhere clear and reachable", () => {
  assert.ok(beachClear(SPAWN.x, SPAWN.z, 0.35));
  assert.ok(layout.people.length >= 60, "people " + layout.people.length);
  for (const p of layout.people) {
    assert.ok(beachClear(p.x, p.z, 0.3), JSON.stringify(p));
    assert.ok(Number.isFinite(p.yaw));
    assert.ok(p.x < WALL_X && p.x > BOUNDS.x0);
  }
});

test("nothing is placed on the road side or in the openings", () => {
  for (const [, x1, z0, z1] of layout.boxes) {
    assert.ok(x1 <= WALL_X + 0.05, "box crosses the seawall");
    for (const [a, b] of GAPS)
      assert.ok(
        z1 <= a || z0 >= b || x1 < KERB_X,
        `box in opening ${z0}..${z1}`,
      );
  }
  for (const [x] of layout.circles)
    assert.ok(x < -13.3, "circle crosses the seawall");
});

test("stalls are real obstacles", () => {
  assert.ok(layout.stalls.length >= 20);
  for (const s of layout.stalls)
    assert.equal(beachClear(-15.1, s.z, 0.3), false);
});

test("every clear cell can be reached from the spawn", () => {
  // flood fill on a 0.5 m grid with step limits; anything isolated is a trap
  const h = 0.5,
    key = (i, j) => i * 10000 + j;
  const ix = (x) => Math.round((x - BOUNDS.x0) / h),
    jz = (z) => Math.round((z - BOUNDS.z0) / h);
  const X = (i) => BOUNDS.x0 + i * h,
    Z = (j) => BOUNDS.z0 + j * h;
  const seen = new Set([key(ix(SPAWN.x), jz(SPAWN.z))]),
    stack = [[ix(SPAWN.x), jz(SPAWN.z)]];
  while (stack.length) {
    const [i, j] = stack.pop();
    for (const [di, dj] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const a = i + di,
        b = j + dj,
        k = key(a, b);
      if (seen.has(k) || X(a) > -13.4) continue;
      if (!beachClear(X(a), Z(b), 0.3)) continue;
      if (Math.abs(beachHeight(X(a), Z(b)) - beachHeight(X(i), Z(j))) > STEP)
        continue;
      seen.add(k);
      stack.push([a, b]);
    }
  }
  let total = 0,
    lost = [];
  for (let i = 0; X(i) < -13.4; i++)
    for (let j = 0; Z(j) <= BOUNDS.z1; j++)
      if (beachClear(X(i), Z(j), 0.3)) {
        total++;
        if (!seen.has(key(i, j))) lost.push([X(i), Z(j)]);
      }
  assert.ok(
    lost.length < total * 0.003,
    `${lost.length}/${total} unreachable e.g. ${JSON.stringify(lost.slice(0, 5))}`,
  );
  // both openings reach the spawn
  for (const [a, b] of GAPS)
    assert.ok(seen.has(key(ix(-13.6), jz((a + b) / 2))));
});
