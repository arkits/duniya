import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { createBoss } from "../../../src/arenas/docks/boss.ts";
import { createFight, RULES } from "../../../src/arenas/docks/fight.ts";

test("Simhika holds four crescents, casts from both palms and clears the deck", () => {
  const boss = createBoss(
    Object.fromEntries(
      ["face", "silk", "metal", "regalia"].map((key) => [key, new T.Texture()]),
    ),
  );
  assert.equal(boss.blades.length, 4);
  const pose = (phase, timer) => {
    const f = { ...createFight(), phase, timer };
    boss.update(1 / 60, f, new T.Vector3(0, 0, 6));
    boss.root.updateMatrixWorld(true);
    return boss.palms.map((p) => p.getWorldPosition(new T.Vector3()));
  };
  const [a, b] = pose("idle", 1);
  const bounds = new T.Box3().setFromObject(boss.root, true);
  assert.ok(bounds.max.y > 5.9 && bounds.max.y < 6.25);
  assert.ok(bounds.min.y > 0.21);
  assert.ok(bounds.max.x > 3.35 && bounds.min.x < -3.35);
  assert.ok(a.x < -1.5 && b.x > 1.5);
  const raised = pose("charge", 0);
  const released = pose("recover", RULES.recovery);
  raised.forEach((v, i) => {
    assert.ok(v.y > 5.4);
    assert.ok(v.y - released[i].y > 1.2);
  });
  pose("dead", -2.5);
  assert.equal(boss.root.visible, false);
  pose("idle", 1);
  assert.equal(boss.root.visible, true);
});
