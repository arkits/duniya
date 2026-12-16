import { bandra, crossings } from "../../src/world/open/footbridges.ts";
import { districtFolk } from "../../src/crowd/district-folk.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import * as T from "three";
import { populate, POSE } from "../../src/crowd/crowd.ts";
import { station } from "../../src/world/open/station-layout.ts";
import { marketGrip } from "../../src/crowd/shopping.ts";
import * as beach from "../../src/districts/chowpatty.ts";
import {
  shores,
  juhu,
  handcarts,
  cartVisitors,
} from "../../src/world/open/district-layout.ts";
import { fruitCarts } from "../../src/world/market.ts";
import * as plaza from "../../src/districts/gateway.ts";

test("the shipped poses drive visible vendors, mat groups, photos and walking groups in the actual districts", async (t) => {
  t.mock.method(globalThis, "fetch", async (path) => {
    const file = new URL("../../public" + path, import.meta.url);
    return new Response(await readFile(file));
  });
  t.mock.method(
    T.TextureLoader.prototype,
    "loadAsync",
    async () => new T.Texture(),
  );
  const scene = new T.Scene();
  const chowpatty = {
    ...beach.layout,
    height: beach.beachHeight,
    clear: beach.beachClear,
    spawn: beach.SPAWN,
  };
  const landings = [];
  const gateway = {
    feedPigeons: (x, z) => landings.push({ x, z }),
    height: plaza.height,
    clear: plaza.clear,
    people: plaza.PEOPLE,
    spawn: plaza.SPAWN,
  };
  const fort = {
    clear: () => true,
    height: () => 0.11,
    spawn: { x: 76.74, z: 31 },
  };
  // Isolate fixed cart staff from the travelling street crowd.
  const markets = {
    count: 0,
    live: true,
    clear: () => true,
    height: () => 0.6,
    open: { covers: () => false, ready: () => true },
  };
  const update = await populate(
    scene,
    { chowpatty, gateway, fort, street: markets },
    () => new T.Mesh(new T.PlaneGeometry()),
    [],
  );
  assert.equal(typeof update.impact, "function");
  const stalls = update.agents.filter(
    (a) => a.role === "vendor" && a.site === fort,
  );
  assert.equal(stalls.length, 6);
  for (const side of [-1, 1]) {
    for (const bed of fruitCarts(side, 0)) {
      const vendor = stalls.find((a) => Math.abs(a.z - bed.z) < 0.6);
      assert.ok(vendor);
      assert.ok(
        Math.abs(vendor.x - bed.x + Math.sin(vendor.yaw) * 0.84) < 0.001,
      );
      const buyers =
        vendor.group?.members.filter((a) => a.role === "customer") ?? [];
      assert.ok(buyers.length > 0);
      for (const buyer of buyers) {
        assert.ok(Math.abs(buyer.z - bed.z) > 1.4);
        assert.ok(Math.abs(buyer.x - bed.x) < 0.25);
        assert.ok(Math.cos(buyer.yaw) * (bed.z - buyer.z) > 0);
      }
    }
  }
  const street = new T.Vector3(76, 1, 31);
  update(1 / 30, street, street);
  const bags = scene.getObjectByName("Resident market bags");
  const carriers = update.agents.filter(
    (a) => a.shopping && a.site !== markets,
  );
  assert.ok(carriers.length >= 8);
  assert.ok(
    carriers.every((a) => a.group?.members.length === 2 && a.slot === 1),
  );
  function checkHandles() {
    const matrix = new T.Matrix4();
    const handles = Array.from({ length: bags.count }, (_, i) => {
      bags.getMatrixAt(i, matrix);
      return new T.Vector3().setFromMatrixPosition(matrix);
    });
    assert.equal(handles.length, carriers.length);
    const motion = [];
    for (const mesh of scene.children) {
      if (mesh.name !== "Residents" || !mesh.visible) continue;
      const { oPose } = mesh.geometry.attributes;
      for (let i = 0; i < mesh.count; i++) {
        const w = oPose.getW(i);
        if (w >= -2.5) continue;
        const swing = w + 3;
        motion.push(swing);
        mesh.getMatrixAt(i, matrix);
        const match = marketGrip.some((grip) => {
          const hand = grip
            .clone()
            .add(new T.Vector3(0, swing * swing, swing))
            .applyMatrix4(matrix);
          return handles.some((handle) => handle.distanceTo(hand) < 0.0001);
        });
        assert.ok(match, "the loaded hand and the strap share a pivot");
      }
    }
    assert.equal(motion.length, handles.length);
    return motion;
  }
  const cook = update.agents.find((a) => a.role === "cook");
  assert.equal(cook.pose, POSE.vend);
  assert.equal(cook.guest.server, cook);
  assert.ok(cook.guest.x < cook.x && cook.guest.yaw > 0);
  const stir = cook.stir;
  const firstSwing = checkHandles();
  const tea = update.agents.filter(
    (a) => a.role === "chai" && a.pose === POSE.phone,
  );
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      assert.ok(
        tea.some(
          (a) =>
            a.group?.kind === "talk" &&
            Math.abs(a.x - 72 - side * 10) < 1.3 &&
            Math.abs(a.z - end * 10) < 1.3,
        ),
      );
    }
  }
  const cups = () => {
    const poses = [];
    for (const mesh of scene.children) {
      if (mesh.name !== "Resident clothing" || !mesh.visible) continue;
      const { oPose, gAttr } = mesh.geometry.attributes;
      for (let i = 0; i < mesh.count; i++) {
        const w = oPose.getW(i);
        if (w <= 0 || w >= 1) continue;
        assert.equal(gAttr.getX(gAttr.count - 1), 9);
        poses.push(w);
      }
    }
    return poses;
  };
  const held = cups();
  assert.equal(held.length, tea.length);
  const first = stalls.map((a) => a.sort);
  for (let i = 0; i < 14; i++) update(1 / 30, street, street);
  assert.notDeepEqual(checkHandles(), firstSwing);
  assert.ok(cook.stir !== stir && cook.stir >= 0 && cook.stir <= 1);
  assert.ok(cook.serve >= 0 && cook.serve <= 1);
  assert.ok(Number.isFinite(cook.guest.pitch));
  assert.notDeepEqual(cups(), held);
  assert.ok(
    stalls.every(
      (a, i) =>
        Number.isFinite(a.sort) && first[i] !== a.sort && a.pose === POSE.vend,
    ),
  );
  const picnics = update.agents.filter((a) => a.role === "picnic");
  assert.ok(picnics.length >= chowpatty.mats.length);
  for (const p of picnics) {
    assert.ok(p.seated);
    assert.ok(Math.abs(p.y - beach.sandY(p.x, p.z) - 0.025) < 0.01);
    assert.ok(
      chowpatty.mats.some((m) => {
        const x = p.x - m.x,
          z = p.z - m.z,
          c = Math.cos(m.yaw),
          s = Math.sin(m.yaw);
        return (
          Math.abs(c * x - s * z) < m.w / 2 && Math.abs(s * x + c * z) < m.d / 2
        );
      }),
    );
  }
  for (const site of [chowpatty, gateway]) {
    const local = update.agents.filter((a) => a.site?.height === site.height);
    assert.ok(
      local.some(
        (a) =>
          a.group?.kind === "photo" &&
          a.group.members.some((b) => b.role === "poser"),
      ),
    );
    assert.ok(
      local.some((a) => a.group?.kind === "walk" && a.group.members.length > 1),
    );
  }
  const v = update.agents.find(
    (a) => a.site?.height === chowpatty.height && a.pose === POSE.vend,
  );
  const focus = new T.Vector3(v.x - 5, 0, v.z);
  const cam = focus.clone().add(new T.Vector3(-2, 2, 0));
  const sample = (resident = v, dt = 1 / 30) => {
    update(dt, focus, cam);
    const matrix = new T.Matrix4();
    for (const mesh of scene.children) {
      if (mesh.name !== "Residents" || !mesh.visible) continue;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, matrix);
        if (
          Math.hypot(
            matrix.elements[12] - resident.x,
            matrix.elements[14] - resident.z,
          ) > 0.01
        )
          continue;
        assert.equal(
          mesh.geometry.attributes.oPose.getW(i),
          resident === cook ? -1.5 : resident.feed || resident.kick ? -2 : 0,
        );
        const weights = {
          morphTargetInfluences: resident.kick ? [0, 0, 0] : [0, 0],
        };
        mesh.getMorphAt(i, weights);
        return weights.morphTargetInfluences;
      }
    }
    assert.fail("resident omitted from rendered pose batches");
  };
  const start = sample();
  for (let i = 0; i < 15; i++) update(1 / 30, focus, cam);
  assert.notDeepEqual(sample(), start);

  const residents = () =>
    scene.children.reduce(
      (total, mesh) =>
        total + (mesh.name === "Residents" && mesh.visible ? mesh.count : 0),
      0,
    );
  focus.set(beach.SPAWN.x, 0, beach.SPAWN.z);
  cam.copy(focus).add(new T.Vector3(0, 2, 0));
  update(1 / 30, focus, cam);
  const surrounding = residents();
  const view = new T.PerspectiveCamera(50, 1.5, 0.08, 200);
  view.position.copy(cam);
  for (const sign of [-1, 1]) {
    view.lookAt(focus.x, 1, focus.z + sign * 50);
    const behind = update.sim.active.filter(
      (a) =>
        a.moving &&
        (a.z - focus.z) * sign < -14 &&
        Math.hypot(a.x - focus.x, a.z - focus.z) < 70,
    );
    const phases = behind.map((a) => a.phase);
    update(1 / 30, focus, cam, view);
    assert.ok(residents() > 0 && residents() < surrounding);
    assert.ok(
      behind.some((a, i) => a.phase !== phases[i]),
      "offscreen walkers keep moving",
    );
  }

  // The simulation switches to review immediately. The rendered shot
  // stays in the two-handed batch and eases down to the rear display.
  const photographer = update.agents.find(
    (a) => a.site?.height === gateway.height && a.group?.photographer === a,
  );
  focus.set(photographer.x + 6, 0, photographer.z);
  cam.copy(focus).add(new T.Vector3(0, 2, 0));
  const reviewPose = () => {
    update(1 / 30, focus, cam);
    const m = new T.Matrix4();
    for (const mesh of scene.children) {
      if (mesh.name !== "Resident clothing" || !mesh.visible) continue;
      for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, m);
        if (
          Math.hypot(
            m.elements[12] - photographer.x,
            m.elements[14] - photographer.z,
          ) > 0.01
        )
          continue;
        const { gAttr, oPose } = mesh.geometry.attributes;
        assert.equal(gAttr.getX(gAttr.count - 1), 8);
        return oPose.getW(i);
      }
    }
    assert.fail("photographer missing");
  };
  assert.equal(reviewPose(), 2);
  photographer.group.timer = 0;
  const lowering = reviewPose();
  assert.equal(photographer.pose, POSE.phone);
  assert.ok(lowering > 2 && lowering < 2.3);
  for (let i = 0; i < 22; i++) update(1 / 30, focus, cam);
  assert.ok(reviewPose() > 2.98);

  // Follow one full order through the actual vendor pose batch. The
  // plate is steady at full extension before the customer nods.
  focus.copy(street);
  cam.set(cook.x - 3, 1.6, cook.z);
  let offered = false,
    working = false,
    reply = false;
  for (let i = 0; i < 80; i++) {
    const [stir, serve] = sample(cook, 0.1);
    assert.ok(stir >= 0 && serve >= 0 && stir + serve <= 1.000001);
    if (serve === 1 && stir === 0) {
      offered = true;
      if (cook.guest.pitch > 0.12) reply = true;
    }
    if (serve === 0 && stir > 0.55) working = true;
  }
  assert.ok(offered && working && reply);

  // Follow a toss through the actual body morphs and instanced kernels.
  const adult = update.agents.find((a) => a.feed && a.z > -100);
  const child = update.agents.find((a) => a.watching === adult);
  assert.ok(adult && child);
  focus.set(plaza.SPAWN.x, 0, plaza.SPAWN.z);
  cam.copy(focus).add(new T.Vector3(0, 2, 0));
  const seeds = scene.getObjectByName("Scattered grain");
  const packets = scene.getObjectByName("Birdseed packets");
  const kernel = new T.Matrix4();
  landings.length = 0;
  let swing = false,
    release = false,
    airborne = false,
    landed = false,
    lookedUp = false;
  for (let tick = 0; tick < 60; tick++) {
    const [back, forward] = sample(adult, 0.1);
    assert.ok(back >= 0 && forward >= 0 && back + forward <= 1.000001);
    assert.ok(packets.count > 0);
    swing ||= back > 0.95;
    release ||= forward > 0.95;
    lookedUp ||= child.pitch < -0.15;
    for (let i = 0; i < seeds.count; i++) {
      seeds.getMatrixAt(i, kernel);
      const [x, y, z] = kernel.elements.slice(12, 15);
      assert.ok(Number.isFinite(x + y + z));
      if (Math.hypot(x - adult.x, z - adult.z) > 4) continue;
      assert.ok(y >= adult.y);
      airborne ||= y > adult.y + 1;
      landed ||=
        y < adult.y + 0.02 &&
        landings.some((p) => Math.hypot(x - p.x, z - p.z) < 0.7);
    }
  }
  assert.ok(swing && release && airborne && landed && lookedUp);

  // Turn the camera away between release and impact. The already airborne
  // kernels should still reach the same patch, exactly once.
  for (let i = 0; i < 60 && adult.feed.age > 0.1; i++) sample(adult, 0.1);
  assert.ok(adult.feed.age <= 0.1);
  const target = adult.feed.end.clone();
  landings.length = 0;
  focus.set(adult.x, 0, adult.z + 20);
  cam.copy(focus).add(new T.Vector3(0, 2, 0));
  view.position.copy(cam);
  view.lookAt(focus.x, 1, focus.z + 20);
  for (let i = 0; i < 8; i++) update(0.1, focus, cam, view);
  assert.equal(packets.count, 0);
  assert.equal(
    landings.filter((p) => Math.hypot(p.x - target.x, p.z - target.z) < 0.01)
      .length,
    1,
  );

  const players = update.agents.filter((a) => a.kick);
  assert.equal(players.length, 4);
  assert.ok(players.every((a) => a.extra[0] && a.look3.c[1] === 6));
  focus.set(-51, -1, 123);
  cam.copy(focus).add(new T.Vector3(0, 1.5, 0));
  const balls = scene.getObjectByName("Beach footballs");
  const maxima = [0, 0, 0];
  for (let i = 0; i < 90; i++) {
    const weights = sample(players[0], 0.05);
    assert.equal(balls.count, 2);
    weights.forEach((w, j) => (maxima[j] = Math.max(maxima[j], w)));
  }
  assert.ok(maxima.every((w) => w > 0.88));

  const seated = update.agents.filter((a) => a.role === "kerb");
  assert.equal(seated.length, beach.layout.kerbSeats.flat().length);
  const [a, b] = seated;
  assert.equal(a.group, b.group);
  assert.equal(a.group.kind, "talk");
  focus.set(a.x - 3, 0, a.z);
  cam.copy(focus).add(new T.Vector3(0, 1.5, 0));
  let gesture = false,
    glance = false;
  const drinks = new Set();
  for (let i = 0; i < 120; i++) {
    update(0.1, focus, cam);
    for (const friend of [a, b]) {
      assert.equal(friend.pose, POSE.sit);
      assert.ok(friend.kerbDrop > 0 && friend.kerbDrop < 1);
      gesture ||= Math.abs(friend.handLift) * (1 - friend.sip) > 0.2;
      glance ||= Math.abs(friend.extra[3]) > 0.34;
      if (friend.sip > 0.99) {
        assert.ok(Math.abs(friend.extra[3]) < 0.01);
        assert.ok(cups().some((w) => w > 0.89));
        drinks.add(friend);
      }
    }
  }
  assert.equal(drinks.size, 2);
  assert.ok(gesture && glance);

  // Sample the actual uploaded leg morphs. Both shoes should meet the
  // sloping sand even though the friends differ in height and seat level.
  const world = new T.Matrix4();
  const foot = new T.Vector3();
  let fitted = 0;
  for (const batch of scene.children) {
    if (batch.name !== "Residents" || !batch.visible) continue;
    const { oPose, zone, patternPoint } = batch.geometry.attributes;
    for (let i = 0; i < batch.count; i++) {
      const sip = oPose.getW(i);
      if (sip <= 0 || sip >= 1) continue;
      batch.getMatrixAt(i, world);
      if (Math.hypot(world.elements[12] - a.x, world.elements[14] - a.z) > 1.4)
        continue;
      const pose = new T.Mesh(batch.geometry, batch.material);
      batch.getMorphAt(i, pose);
      const soles = [Infinity, Infinity];
      for (let j = 0; j < zone.count; j++) {
        if (zone.getW(j) < 0.9) continue;
        pose.getVertexPosition(j, foot).applyMatrix4(world);
        const side = Number(patternPoint.getX(j) > 0);
        soles[side] = Math.min(
          soles[side],
          foot.y - beach.sandY(foot.x, foot.z),
        );
      }
      assert.ok(soles.every((height) => Math.abs(height) < 0.018));
      fitted++;
    }
  }
  assert.equal(fitted, 2);

  const orders = update.agents.filter(
    (a) => a.role === "ordering" && a.site?.height === chowpatty.height,
  );
  assert.ok(orders.length >= beach.layout.stalls.length / 2);
  for (const customer of orders) {
    const vendor = customer.server;
    assert.equal(vendor.guest, customer);
    assert.equal(vendor.site, customer.site);
    assert.equal(vendor.pose, POSE.vend);
    assert.ok(customer.x < vendor.x && Math.abs(customer.z - vendor.z) < 0.5);
    assert.ok(beach.beachClear(customer.x, customer.z, 0.28));
  }
  const customer = orders.find((a) => a.z > 121 && a.z < 124);
  const vendor = customer.server;
  // Stay outside the approach lane. Jumping the focus to the customer
  // would look like an oncoming car to the avoidance simulation.
  focus.set(customer.x - 6, 0, customer.z + 5);
  cam.copy(focus).add(new T.Vector3(0, 1.6, 0));
  let asked = false,
    received = false,
    acknowledged = false;
  for (let i = 0; i < 110; i++) {
    const [ask, take] = sample(customer, 0.1);
    assert.equal(customer.pose, POSE.talk);
    assert.ok(ask >= 0 && take >= 0 && ask + take <= 1);
    if (vendor.orderTime < 1.5 && ask > 0.56) asked = true;
    if (vendor.serve > 0.98 && take > 0.27) received = true;
    if (
      vendor.orderTime > 4.1 &&
      vendor.orderTime < 4.85 &&
      customer.pitch > 0.14
    )
      acknowledged = true;
  }
  assert.ok(asked && received && acknowledged);

  // Follow the families from the Juhu pin. The middle slot belongs to
  // the child as the group sets off together.
  const families = update.agents.filter(
    (a) =>
      a.site === markets &&
      a.slot === 1 &&
      a.group?.kind === "walk" &&
      Math.hypot(a.x - juhu.x, a.z - juhu.z) < 35,
  );
  assert.equal(families.length, 3);
  focus.set(juhu.sight.x, 0.6, juhu.sight.z);
  cam.copy(focus).add(new T.Vector3(0, 1.6, 0));
  const starts = families.map(({ x, z }) => ({ x, z }));
  for (let i = 0; i < 60; i++) update(1 / 30, focus, cam);
  for (const [i, child] of families.entries()) {
    assert.ok(child.mood.young);
    assert.equal(child.group.members.length, 3);
    assert.ok(Math.hypot(child.x - starts[i].x, child.z - starts[i].z) > 1);
    for (const adult of child.group.members) {
      if (adult === child) continue;
      assert.ok(!adult.mood.young);
      const gap = Math.hypot(child.x - adult.x, child.z - adult.z);
      assert.ok(gap > 0.4 && gap < 1.1, String(gap));
    }
  }
  const shoppers = update.agents.filter(
    (a) => a.role === "shopper" && Math.hypot(a.x - juhu.x, a.z - juhu.z) < 35,
  );
  assert.ok(shoppers.length > 0);
  assert.equal(bags.count, shoppers.length);

  focus.set(station.sight.x, 0.6, station.sight.z);
  cam.copy(focus).add(new T.Vector3(0, 1.6, 0));
  update(1 / 30, focus, cam);
  const queue = update.agents.filter(
    (a) =>
      a.site === markets && Math.hypot(a.x - station.x, a.z - station.z) < 45,
  );
  assert.ok(queue.some((a) => a.role === "passenger"));
  assert.ok(
    queue.some(
      (a) =>
        a.role === "driver" && a.kind === "uniform" && a.group?.kind === "talk",
    ),
  );
  assert.ok(bags.count >= 5);
  const trims = new Set();
  for (let i = 0; i < bags.count; i++) {
    const colour = new T.Color();
    bags.getColorAt(i, colour);
    trims.add(colour.getHex());
  }
  assert.ok(trims.size > 1);
  const { dyeWeight, position } = bags.geometry.attributes;
  assert.equal(dyeWeight.count, position.count);
  assert.ok(
    dyeWeight.array.some((w) => w === 0) &&
      dyeWeight.array.some((w) => w === 1),
  );

  const sellers = update.agents.filter(
    (a) => a.site === markets && a.pose === POSE.vend,
  );
  assert.equal(
    sellers.length,
    handcarts.length + districtFolk().filter((f) => f.role === "vendor").length,
  );
  for (const site of new Set(handcarts.map((c) => c.site))) {
    const cart = handcarts.find((c) => c.site === site);
    const { vendor: v, customer: c } = cartVisitors(cart);
    const seller = sellers.find((a) => a.x === v.x && a.z === v.z);
    const buyer = seller.guest;
    assert.equal(buyer.server, seller);
    assert.equal(buyer.x, c.x);
    assert.equal(buyer.z, c.z);
    focus.set(c.x - 6, 0.6, c.z + 5);
    cam.copy(focus).add(new T.Vector3(0, 1.6, 0));
    const stir = sample(seller),
      ask = sample(buyer);
    for (let i = 0; i < 24; i++) update(0.1, focus, cam);
    assert.notDeepEqual(sample(seller), stir, site.id);
    assert.notDeepEqual(sample(buyer), ask, site.id);
  }
  // Use the uploaded poses, including the seated pelvis rotation. At
  // Worli the shoes on the bench reach the paving, and those above the
  // promenade swing free without pulling the sitter off the wall.
  const { sight } = shores.find((s) => s.id === "worli");
  focus.set(sight.x, 0.6, sight.z);
  cam.copy(focus).add(new T.Vector3(0, 1.6, 0));
  const locals = update.agents.filter(
    (a) => Math.hypot(a.x - focus.x, a.z - focus.z) < 12,
  );
  const pair = locals.filter((a) => a.onWall);
  assert.equal(pair.length, 2);
  assert.equal(pair[0].group, pair[1].group);
  const tourist = locals.find((a) => a.role === "sightseer");
  const review = [];
  const swings = [];
  for (let j = 0; j < 54; j++) {
    update(0.1, focus, cam);
    review.push(tourist.review);
    for (const batch of scene.children) {
      if (
        batch.name !== "Residents" ||
        !batch.visible ||
        batch.geometry.morphAttributes.position?.length !== 3
      )
        continue;
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, world);
        if (
          Math.hypot(
            world.elements[12] - pair[0].x,
            world.elements[14] - pair[0].z,
          ) > 0.5
        )
          continue;
        const pose = new T.Mesh(batch.geometry, batch.material);
        batch.getMorphAt(i, pose);
        swings.push(pose.morphTargetInfluences[2]);
      }
    }
  }
  assert.ok(Math.max(...review) - Math.min(...review) > 0.7);
  assert.ok(Math.max(...swings) - Math.min(...swings) > 0.45);
  let grounded = 0;
  for (const batch of scene.children) {
    if (
      batch.name !== "Residents" ||
      !batch.visible ||
      batch.geometry.morphAttributes.position?.length !== 3
    )
      continue;
    const { zone } = batch.geometry.attributes;
    for (let i = 0; i < batch.count; i++) {
      batch.getMatrixAt(i, world);
      const adult = locals.find(
        (a) =>
          a.role === "bench" &&
          Math.hypot(world.elements[12] - a.x, world.elements[14] - a.z) < 0.5,
      );
      if (!adult) continue;
      const pose = new T.Mesh(batch.geometry, batch.material);
      batch.getMorphAt(i, pose);
      let sole = Infinity;
      for (let j = 0; j < zone.count; j++) {
        if (zone.getW(j) < 0.9) continue;
        pose.getVertexPosition(j, foot).applyMatrix4(world);
        sole = Math.min(sole, foot.y - markets.height());
      }
      if (adult.onWall) assert.ok(sole > 0.04);
      else {
        assert.ok(Math.abs(sole) < 0.025, "bench foot height " + sole);
        grounded++;
      }
    }
  }
  assert.equal(grounded, 2);

  // The bridge crowd must move above the street, using the walk morph
  // targets, and vanish with the streamed station.
  const deck = crossings.find((span) => span.site === bandra);
  focus.set(bandra.x, markets.height(), bandra.z);
  cam.copy(focus).add(new T.Vector3(-28, 2, 0));
  function onDeck() {
    update(0.1, focus, cam);
    const commuters = [];
    for (const batch of scene.children) {
      if (batch.name !== "Residents" || !batch.visible) continue;
      const pose = new T.Mesh(batch.geometry, batch.material);
      for (let i = 0; i < batch.count; i++) {
        batch.getMatrixAt(i, world);
        const at = new T.Vector3().setFromMatrixPosition(world);
        if (Math.abs(at.y - focus.y - deck.height) > 0.02) continue;
        batch.getMorphAt(i, pose);
        commuters.push({ at, weights: pose.morphTargetInfluences.slice() });
      }
    }
    return commuters;
  }
  const before = onDeck(),
    after = onDeck();
  assert.equal(before.length, 2 * deck.count);
  assert.equal(after.length, before.length);
  for (const { weights } of before) assert.equal(weights.length, 7);
  const commuters = update.agents.filter(
    (a) => a.site.deck && Math.hypot(a.x - bandra.x, a.z - bandra.z) < 60,
  );
  assert.equal(commuters.length, 2 * deck.count);
  const from = commuters.map(({ x, z }) => ({ x, z }));
  for (let i = 0; i < 30; i++) update(1 / 30, focus, cam);
  const walked = commuters.filter(
    (a, i) => Math.hypot(a.x - from[i].x, a.z - from[i].z) > 0.8,
  );
  assert.ok(walked.length > 0.8 * commuters.length, String(walked.length));
  markets.open.ready = () => false;
  assert.equal(onDeck().length, 0);
});
