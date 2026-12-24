import test from "node:test";
import assert from "node:assert/strict";
import {
  BITES,
  DISHES,
  HEAVES,
  createStomach,
} from "../../src/gameplay/stomach.ts";

/** Steps until the stomach settles. Gives what happened and how long it took. */
function digest(stomach, held = () => false) {
  const events = [];
  let time = 0;
  while (stomach.phase !== "idle" && time < 60) {
    const event = stomach.step(1 / 60, held(time));
    if (event) events.push(event);
    time += 1 / 60;
  }
  return { events, time };
}
const bites = Array(BITES).fill("bite"),
  heaves = Array(HEAVES).fill("heave"),
  bad = [...bites, "gurgle", ...heaves, "relief"];

test("the first meal stays down, whatever it is", () => {
  const stomach = createStomach(() => 0);
  assert.ok(stomach.eat(DISHES.puri));
  assert.deepEqual(digest(stomach).events, [...bites, "done"]);
});

test("after that, some come back up", () => {
  const stomach = createStomach(() => 0);
  stomach.eat(DISHES.vadapav);
  digest(stomach);
  stomach.eat(DISHES.vadapav);
  const { events, time } = digest(stomach);
  assert.deepEqual(events, bad);
  assert.ok(time < 14, "over soon enough to laugh about");
});

test("luck and the dish decide how often", () => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const share = (dish) => {
    const stomach = createStomach(random);
    let sick = 0;
    for (let i = 0; i < 1500; i++) {
      stomach.eat(dish);
      sick += digest(stomach).events.includes("heave");
    }
    return sick / 1500;
  };
  for (const name of ["vadapav", "puri", "chai"])
    assert.ok(Math.abs(share(DISHES[name]) - DISHES[name].risk) < 0.04, name);
  for (const { name, risk } of Object.values(DISHES))
    assert.ok(risk > 0 && risk < 0.5, name);
});

test("one thing at a time", () => {
  const stomach = createStomach(() => 0.99);
  assert.ok(stomach.eat(DISHES.chai));
  stomach.step(0.1);
  assert.ok(!stomach.eat(DISHES.vadapav));
  assert.equal(stomach.dish, DISHES.chai);
  stomach.drop();
  assert.ok(stomach.eat(DISHES.vadapav));
});

test("nobody is sick at the wheel: it waits until they are on foot", () => {
  const stomach = createStomach(() => 0);
  stomach.eat(DISHES.puri);
  digest(stomach);
  stomach.eat(DISHES.puri);
  while (stomach.phase !== "queasy") stomach.step(1 / 60);
  for (let i = 0; i < 1200; i++) stomach.step(1 / 60, true);
  assert.equal(stomach.phase, "queasy");
  // Dropping what is in the hand is no way out of it.
  stomach.drop();
  assert.equal(stomach.phase, "queasy");
  stomach.step(1 / 60);
  assert.equal(stomach.phase, "sick");
  stomach.reset();
  assert.equal(stomach.phase, "idle");
});
