import { test } from "node:test";
import assert from "node:assert/strict";
import {
  deckHeight,
  seaLinkClear,
  DECK,
  LEVEL,
  H,
  CREST,
  TOWERS,
  MEDIAN,
} from "../../src/districts/sealink.ts";

test("the deck meets the causeway level at both ends", () => {
  for (const x of [DECK.x0, DECK.x1, DECK.x0 - 50, DECK.x1 + 50])
    assert.equal(deckHeight(x), LEVEL);
});

test("profile is continuous, smooth and drivable (grade under 11 %)", () => {
  let prev = deckHeight(DECK.x1),
    prevSlope = 0,
    peak = 0;
  for (let x = DECK.x1 - 0.25; x >= DECK.x0; x -= 0.25) {
    const h = deckHeight(x),
      slope = (h - prev) / 0.25;
    assert.ok(Math.abs(h - prev) < 0.03, `jump at x=${x}`);
    assert.ok(Math.abs(slope) < 0.11, `grade ${slope} at x=${x}`);
    assert.ok(Math.abs(slope - prevSlope) < 0.004, `kink at x=${x}`);
    prev = h;
    prevSlope = slope;
    peak = Math.max(peak, h);
  }
  assert.ok(Math.abs(peak - (H + CREST)) < 0.01);
  for (const t of TOWERS) assert.ok(deckHeight(t) > H);
});

test("barriers and median block movement", () => {
  assert.ok(!seaLinkClear(-300, 8.6, 0.5)); // outer barrier face at 9
  assert.ok(seaLinkClear(-300, 8.4, 0.5));
  assert.ok(!seaLinkClear(-300, -9.2, 0));
  assert.ok(!seaLinkClear(-300, 0.3, 0)); // median
  assert.ok(!seaLinkClear(-300, 0.9, 0.5));
  assert.ok(seaLinkClear(-300, 1.1, 0.5));
  // It stops short of the causeways, which have none.
  assert.ok(seaLinkClear(MEDIAN.x1 + 1.2, 0, 1));
  assert.ok(seaLinkClear(MEDIAN.x0 - 1.2, 0, 1));
  assert.ok(!seaLinkClear(MEDIAN.x1 - 0.5, 0, 1));
});

test("both carriageways are clear for a lorry from end to end", () => {
  for (const z of [-6.25, -2.7, 2.7, 6.25])
    for (let x = DECK.x1; x >= DECK.x0; x -= 0.5)
      assert.ok(seaLinkClear(x, z, 1.3), `${z} at ${x}`);
});
