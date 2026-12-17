import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import * as T from "three";
import { createOpenWorld } from "../../src/world/open/index.ts";
import {
  cutAt,
  deckBlocks,
  deckBoxes,
  wallSpan,
} from "../../src/world/open/decks.ts";
import { CAST, mouldDecks } from "../../src/world/open/deck-mesh.ts";
import {
  FILL,
  HEADROOM,
  PARAPET,
  createStreets,
} from "../../src/world/open/streets.ts";
import {
  createStreetTraffic,
  laneOffset,
} from "../../src/vehicles/street-traffic.ts";

const dir = new URL("../../public/mumbai/", import.meta.url);
const map = JSON.parse(readFileSync(new URL("map.json", dir)));
const streets = createStreets(map);
const { decks } = streets;
/** The highest part of a flyover, and the street there. */
function top(deck) {
  const p = streets.along(deck, deck.length / 2);
  return { ...p, floor: streets.surfaceAt(p.x, p.z).y };
}
const named = (name) => decks.find((d) => d.name === name);

test("the city has side streets between its main roads, and flyovers", () => {
  const all = [...streets.streets, ...decks],
    km = all.reduce((sum, s) => sum + s.length, 0) / 1000;
  assert.ok(km > 270, `${km} km`);
  assert.ok(streets.streets.filter((s) => s.class === 0).length > 700);
  assert.ok(decks.length >= 45, `${decks.length} flyovers`);
  for (const name of ["Eastern Freeway", "Lalbaug Flyover"])
    assert.ok(named(name), name);
  assert.ok(new Set(decks.map((d) => d.name)).size > 40);
});

test("no street has a piece of no length, which cannot be drawn", () => {
  for (const { name, n, s } of [...streets.streets, ...decks])
    for (let k = 1; k < n; k++) assert.ok(s[k] - s[k - 1] > 0.05, name);
});

test("a flyover climbs from its street, clears a lorry and comes down again", () => {
  for (const deck of decks) {
    const mid = top(deck);
    assert.ok(mid.y - mid.floor > HEADROOM + 1, deck.name);
    for (const s of [0.5, deck.length - 0.5]) {
      const p = streets.along(deck, s),
        on = streets.surfaceAt(p.x, p.z);
      assert.ok(on && Math.abs(on.y - p.y) < 0.15, `${deck.name} at ${s}`);
    }
    for (let s = 0; s + 10 <= deck.length; s += 5) {
      const a = streets.along(deck, s),
        b = streets.along(deck, s + 10),
        c = streets.along(deck, Math.min(s + 20, deck.length)),
        turn = Math.abs(
          Math.atan2(a.dx * c.dz - a.dz * c.dx, a.dx * c.dx + a.dz * c.dz),
        );
      assert.ok(Math.abs(b.y - a.y) < 1.05, `${deck.name} is steep at ${s}`);
      assert.ok(turn < 0.5, `${deck.name} has a kink at ${s}`);
      assert.ok(b.y > streets.surfaceAt(b.x, b.z).y - 0.1, deck.name);
    }
  }
});

test("every flyover can be driven onto from the rest of the city", () => {
  const seen = new Set([streets.streets[0].a]);
  for (const node of seen)
    for (const { a, b } of streets.at(node)) seen.add(a).add(b);
  for (const deck of decks)
    for (const node of [deck.a, deck.b]) {
      assert.ok(seen.has(node), deck.name);
      assert.ok(streets.ways(node).includes(deck), deck.name);
      assert.ok(
        !streets.at(node).includes(deck),
        "it is no part of the ground",
      );
    }
});

test("which level a place is on depends on how high the feet are", () => {
  for (const deck of decks) {
    const { x, z, y, floor } = top(deck);
    assert.ok(!streets.surfaceAt(x, z).street.deck, deck.name);
    assert.equal(streets.surfaceAt(x, z, floor).y, floor, deck.name);
    const up = streets.surfaceAt(x, z, y + 0.2);
    assert.equal(up.street, deck);
    assert.ok(Math.abs(up.y - y) < 0.05, deck.name);
  }
});

test("piers hold each flyover up, clear of the lanes, crossings and junctions", () => {
  for (const deck of decks) {
    assert.ok(deck.piers.length > 0, deck.name);
    for (const s of deck.piers) {
      const p = streets.along(deck, s);
      let under = 0;
      streets.query(p.x, p.z, (on, d, y, t) => {
        if (d > on.half) return;
        under++;
        assert.ok(on.core >= 1.2 + d, `${deck.name}: in the lanes`);
        assert.ok(Math.abs(laneOffset(on, true)) - on.core > 1.7);
        assert.ok(Math.abs(laneOffset(on, false)) < on.half - 1.5);
        for (const at of on.crossings)
          assert.ok(Math.abs(at - t) > 4, `${deck.name}: on a zebra`);
      });
      assert.ok(under, `${deck.name}: nothing under a pier`);
    }
  }
});

test("bullets and wrecks meet the deck that is drawn", () => {
  for (const name of ["Eastern Freeway", "Lalbaug Flyover"]) {
    const { x, y, z } = top(named(name));
    const blocks = deckBlocks(streets, x - 4, z - 4, 8);
    assert.ok(blocks.length >= 3, "a road and two parapets");
    const road = blocks.find((b) => {
      const ys = b.filter((_, i) => i % 3 === 1);
      return Math.max(...ys) - Math.min(...ys) < 1.5 && ys.some((h) => h < y);
    });
    assert.ok(road);
    const key = Math.floor(x / 512) + "_" + Math.floor(z / 512);
    assert.ok(deckBoxes(streets, key).some((b) => b.overhead));
  }
});

test("people and cars pass under a flyover, and stay on when they are over it", async (t) => {
  t.mock.method(
    T.TextureLoader.prototype,
    "loadAsync",
    async () => new T.Texture(),
  );
  t.mock.method(T.ImageLoader.prototype, "loadAsync", async () => ({}));
  t.mock.method(
    globalThis,
    "fetch",
    async (url) =>
      new Response(readFileSync(new URL(url.slice("/mumbai/".length), dir))),
  );
  const open = await createOpenWorld(new T.Scene(), {
    quality: "low",
    seaMaterial: new T.MeshBasicMaterial(),
  });
  const deck = named("Lalbaug Flyover");
  // Between two piers.
  const s = (deck.piers[2] + deck.piers[3]) / 2,
    p = streets.along(deck, s),
    floor = streets.surfaceAt(p.x, p.z).y;
  await open.prime(p.x, p.z);
  open.update(p.x, p.z, 0, 0);
  const beside = (off, y) => ({ x: p.x - p.dz * off, y, z: p.z + p.dx * off });
  assert.ok(open.clear(beside(0, p.y), 0.4));
  assert.ok(open.clear(beside(0, floor), 0.4));
  assert.ok(Math.abs(open.height(p.x, p.z, p.y) - p.y) < 0.05);
  assert.ok(Math.abs(open.height(p.x, p.z, floor) - floor) < 0.05);
  for (const side of [-1, 1]) {
    const wall = (deck.half + PARAPET - 0.1) * side;
    assert.ok(!open.clear(beside(wall, p.y), 0.4), "the parapet stops them");
    assert.ok(open.clear(beside(wall, floor), 0.4), "but nobody below");
  }
  const pier = streets.along(deck, deck.piers[3]);
  const low = streets.surfaceAt(pier.x, pier.z).y;
  assert.ok(!open.clear({ x: pier.x, y: low, z: pier.z }, 0.4));
  assert.ok(open.clear({ x: pier.x, y: pier.y, z: pier.z }, 0.4));
});

test("traffic uses both levels and keeps to its lanes on each", () => {
  const open = {
    streets,
    covers: () => true,
    streamer: { tileAt: () => ({ ready: true }) },
    height: (x, z, feet) => streets.surfaceAt(x, z, feet)?.y ?? 0,
    clear: () => true,
  };
  const make = () => ({
    position: new T.Vector3(),
    rotation: new T.Euler(),
    userData: { half: 2 },
    visible: true,
  });
  const t = createStreetTraffic(open, make, { count: 26 }),
    { x, y, z } = top(named("Lalbaug Flyover"));
  let over = 0,
    under = 0,
    off = 0;
  for (let k = 0; k < 3000; k++) {
    t.update(1 / 30, { x, y, z }, [], { x: 0, z: -1 });
    if (k % 30) continue;
    for (const { live, root, street } of t.traffic) {
      if (!live) continue;
      const q = root.position,
        on = streets.surfaceAt(q.x, q.z, q.y + 0.3);
      if (!on || Math.abs(on.y - q.y) > 0.6) off++;
      else if (street.deck) over++;
      else if (street.core) under++;
    }
  }
  assert.ok(over > 50, `${over} on the flyover`);
  assert.ok(under > 100, `${under} below it`);
  assert.ok(off < (over + under) / 100, `${off} at neither level`);
});

test("no car drives through a ramp or a parapet, or circles at a junction", () => {
  const open = {
    streets,
    covers: () => true,
    streamer: { tileAt: () => ({ ready: true }) },
    height: (x, z, feet) => streets.surfaceAt(x, z, feet)?.y ?? 0,
  };
  const make = () => ({
    position: new T.Vector3(),
    rotation: new T.Euler(),
    userData: { half: 2 },
    visible: true,
  });
  let seen = 0,
    through = 0,
    circles = 0;
  for (const deck of decks)
    for (const s of [25, deck.length - 25]) {
      const t = createStreetTraffic(open, make, { count: 26 }),
        c = streets.along(deck, s, {}),
        first = streets.along(deck, 0, {}),
        last = streets.along(deck, deck.length, {}),
        pos = new T.Vector3(c.x, c.y, c.z),
        turns = new Map(); // by car, over the last 5 s
      for (let k = 0; k < 1200; k++) {
        t.update(1 / 30, pos, [], { x: 0, z: -1 });
        if (k % 10) continue;
        for (const { live, root } of t.traffic) {
          const { x, y, z } = root.position,
            was = turns.get(root),
            yaw = root.rotation.y;
          // One that moved further than it could was put there anew.
          if (!live || !was || Math.hypot(x - was.x, z - was.z) > 15)
            turns.set(root, { x, z, yaw, by: [] });
          else {
            const by = yaw - was.yaw;
            was.by.push(Math.atan2(Math.sin(by), Math.cos(by)));
            if (was.by.length > 15) was.by.shift();
            Object.assign(was, { x, z, yaw });
            if (Math.abs(was.by.reduce((a, b) => a + b, 0)) > 6) {
              circles++;
              was.by = [];
            }
          }
          if (!live || Math.hypot(x - pos.x, z - pos.z) > 120) continue;
          seen++;
          const fx = -Math.sin(root.rotation.y),
            fz = -Math.cos(root.rotation.y);
          let out = false,
            high = 0,
            over = 0;
          for (const a of [-1.9, 0, 1.9])
            for (const b of [-0.8, 0.8]) {
              const px = x + fx * a - fz * b,
                pz = z + fz * a + fx * b,
                up = streets.deckAt(px, pz);
              if (up?.street === deck) {
                out ||= up.d > deck.half + 0.1;
                over = Math.max(over, up.y - y);
                high = Math.max(
                  high,
                  up.y - (streets.surfaceAt(px, pz)?.y ?? up.y),
                );
              } else
                out ||=
                  (px - first.x) * first.dx + (pz - first.z) * first.dz >
                    0.05 &&
                  (px - last.x) * last.dx + (pz - last.z) * last.dz < -0.05;
            }
          if (over > 0.6 ? high < FILL : high > 0.2 && out) through++;
        }
      }
    }
  assert.ok(seen > 50000, `${seen} looks`);
  // One may still graze the foot of a ramp that a street crosses, for a blink.
  assert.ok(through < seen / 20000, `${through} of ${seen} in the concrete`);
  assert.equal(circles, 0, `${circles} went round in circles`);
});

test("a flyover is closed all round, ends included", () => {
  for (const name of ["Senapati Bapat Flyover", "Lalbaug Flyover"]) {
    const deck = named(name),
      span = wallSpan(streets, deck);
    assert.ok(span.from < span.rise && span.rise < span.fall);
    assert.ok(span.fall < span.to);
    for (const fine of [true, false]) {
      const meshes = new Map(),
        none = new Float32Array(0),
        nothing = { position: none, normal: none, mould: none, index: [] };
      const meshAt = (p) => {
        const key = Math.floor(p.x / 512) + "_" + Math.floor(p.z / 512);
        if (!meshes.has(key)) {
          const m = mouldDecks(streets, key, 0, 0, fine) ?? nothing,
            g = new T.BufferGeometry();
          assert.ok([...m.position, ...m.normal].every(Number.isFinite));
          g.setAttribute("position", new T.BufferAttribute(m.position, 3));
          g.setIndex(m.index);
          meshes.set(key, [new T.Mesh(g, new T.MeshBasicMaterial()), m]);
        }
        return meshes.get(key);
      };
      // Looking along each parapet from in front of its end, and at its sides.
      for (const [s, way] of [
        [span.from, 1],
        [span.to, -1],
      ]) {
        const c = cutAt(streets, deck, s);
        const [mesh, { mould, index }] = meshAt(c);
        for (const side of [-1, 1]) {
          const off = (deck.half + 0.4) * side;
          const ray = new T.Raycaster(
            new T.Vector3(
              c.x - c.dz * off - c.dx * way * 0.4,
              c.y + 0.2,
              c.z + c.dx * off - c.dz * way * 0.4,
            ),
            new T.Vector3(c.dx * way, 0, c.dz * way),
            0,
            3,
          );
          // Only faces turned this way are drawn, and hit.
          const [hit] = ray.intersectObject(mesh);
          assert.ok(hit && hit.distance < 0.5, `${name}: an open end`);
          assert.equal(mould[index[hit.faceIndex * 3] * 3 + 2], CAST.hazard);
        }
      }
      for (let s = span.from + 1; s < span.to - 1; s += 7) {
        const c = cutAt(streets, deck, s),
          // A piece over the edge of a tile is in the one that it begins in.
          near = [-9, 9].flatMap((d) => [
            meshAt({ x: c.x + d, z: c.z - 9 })[0],
            meshAt({ x: c.x + d, z: c.z + 9 })[0],
          ]);
        for (const side of [-1, 1])
          for (const [from, way] of [
            [deck.half + 2, -1],
            [0, 1],
          ]) {
            const off = from * side,
              turn = way * side;
            const ray = new T.Raycaster(
              new T.Vector3(c.x - c.dz * off, c.y + 0.25, c.z + c.dx * off),
              new T.Vector3(-c.dz * turn, 0, c.dx * turn),
            );
            const [hit] = ray.intersectObjects(near);
            assert.ok(hit?.distance < deck.half + 1, `${name}: a gap at ${s}`);
          }
      }
    }
  }
});
