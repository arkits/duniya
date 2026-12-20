import test from "node:test";
import assert from "node:assert/strict";
import { searchMap } from "../../src/gameplay/map-search.ts";
import { LANDMARKS } from "../../src/world/open/landmarks.ts";

const here = { x: 0, z: 0 };
const pin = (name, x = 0) => ({ name, x, z: 0, code: name });
const area = (name, x = 0) => ({ name, x, z: 0 });
const names = (query, places) =>
  searchMap(query, places, here).map((p) => p.name);

test("an empty search lists the landmarks, nearest first", () => {
  const places = [pin("Worli", 900), area("Parel", 10), pin("Fort", 50)];
  assert.deepEqual(names("", places), ["Fort", "Worli"]);
  assert.deepEqual(names("  ", places), ["Fort", "Worli"]);
});

test("the closer a name is to what was typed, the higher it comes", () => {
  const places = [
    area("East Bandra", 1),
    area("Bandra West", 5),
    pin("Bandra Railway Station", 80),
    pin("Bandra", 90),
  ];
  assert.deepEqual(names("BANDRA", places), [
    "Bandra",
    "Bandra Railway Station",
    "Bandra West",
    "East Bandra",
  ]);
});

test("words match in any order, without accents, dots or spaces", () => {
  const places = [pin("Mumbai Airport · Terminal 2"), pin("Sea Link")];
  assert.deepEqual(names("terminal 2 airport", places), [places[0].name]);
  assert.deepEqual(names("sealink", places), ["Sea Link"]);
  assert.deepEqual(names("sêa", places), ["Sea Link"]);
});

test("initials and other names find a landmark", () => {
  const terminus = "Chhatrapati Shivaji Maharaj Terminus";
  assert.ok(LANDMARKS.some((l) => l.name === terminus));
  for (const query of ["csmt", "CST", "vt", "victoria terminus"])
    assert.equal(
      names(
        query,
        LANDMARKS.map((l) => pin(l.name)),
      )[0],
      terminus,
      query,
    );
  assert.deepEqual(names("bkc", [area("Bandra Kurla Complex")]), [
    "Bandra Kurla Complex",
  ]);
});

test("a typing mistake is forgiven when nothing else matches", () => {
  const places = [
    pin("Haji Ali Dargah"),
    area("Ghatkopar East", 10),
    area("Ghatkopar", 20),
    area("Mahim"),
  ];
  assert.deepEqual(names("ghatkoper", places), ["Ghatkopar", "Ghatkopar East"]);
  assert.deepEqual(names("hajji ali", places), ["Haji Ali Dargah"]);
  assert.deepEqual(names("xyz", places), []);
  assert.deepEqual(names("eiffel tower", places), []);
});

test("every landmark is found by its own name", () => {
  const places = LANDMARKS.map((l) => pin(l.name));
  for (const { name } of LANDMARKS)
    assert.equal(names(name, places)[0], name, name);
});
