import test from "node:test";
import assert from "node:assert/strict";
import {
  createPhotoStore,
  detailsText,
  photoName,
} from "../../src/gameplay/photos.ts";
import { gridStep } from "../../src/gameplay/gallery.ts";

const photo = (taken, place = "Fort District") => ({
  taken,
  place,
  width: 1600,
  height: 900,
  image: new Blob(["image"]),
  thumb: new Blob(["thumb"]),
  details: [["Heading", "41°"]],
});

test("file names are plain and sort by time", () => {
  const taken = new Date(2026, 0, 5, 7, 8, 9).getTime();
  assert.equal(
    photoName({ place: "Bandra–Worli Sea Link", taken }),
    "duniya-bandra-worli-sea-link-2026-01-05-070809.jpg",
  );
  assert.equal(
    photoName({ place: "मुंबई", taken }),
    "duniya-2026-01-05-070809.jpg",
  );
});

test("details read as one fact a line", () => {
  assert.equal(
    detailsText(photo(0)),
    "Place: Fort District\nTaken: 1970-01-01T00:00:00.000Z\nPicture: 1600 × 900\nHeading: 41°",
  );
});

test("without storage, photos last for the visit, newest first", async (t) => {
  t.mock.method(console, "warn", () => {});
  const blocked = {
    open() {
      throw new Error("SecurityError");
    },
  };
  for (const idb of [undefined, blocked]) {
    const store = createPhotoStore(idb);
    const first = await store.add(photo(1));
    const second = await store.add(photo(2));
    assert.deepEqual(
      (await store.all()).map((p) => p.id),
      [second, first],
    );
    await store.remove(second);
    assert.deepEqual(
      (await store.all()).map((p) => p.id),
      [first],
    );
  }
});

test("arrow keys stay inside the grid", () => {
  // Three columns, seven photos: the last row has one.
  const step = (code, at) => gridStep(code, at, 7, 3);
  assert.equal(step("ArrowRight", 0), 1);
  assert.equal(step("ArrowLeft", 0), 0);
  assert.equal(step("ArrowUp", 1), 1);
  assert.equal(step("ArrowUp", 4), 1);
  assert.equal(step("ArrowDown", 1), 4);
  assert.equal(step("ArrowDown", 5), 6, "down to a short last row");
  assert.equal(step("ArrowDown", 6), 6);
  assert.equal(step("ArrowRight", 6), 6);
});
