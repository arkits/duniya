import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import {
  cullGroup,
  createCulling,
  divide,
  elsewhere,
  poseDue,
  reduceScenery,
  reflects,
  still,
  setDetail,
  splitBatches,
  standInFor,
  worthDrawing,
} from "../../src/render/culling.ts";

function frustumFrom(camera) {
  camera.updateMatrixWorld();
  return new T.Frustum().setFromProjectionMatrix(
    new T.Matrix4().multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    ),
  );
}
function cameraAt(z) {
  const camera = new T.PerspectiveCamera(50, 16 / 9, 0.1, 2000);
  camera.position.set(0, 1, z);
  return camera;
}

test("a puddle shows tall things farther away than short ones", () => {
  assert.ok(reflects(10, 2, 0.05, 1.6));
  assert.ok(!reflects(200, 2, 0.05, 1.6));
  assert.ok(reflects(200, 30, 0.05, 1.6));
});

test("divide keeps every instance exactly once, in compact groups", () => {
  const items = Array.from({ length: 400 }, (_, i) => ({
    i,
    x: (i % 20) * 12,
    z: Math.floor(i / 20) * 12,
  }));
  const parts = divide(items, 100, 1000, 45);
  assert.ok(parts.length > 1);
  assert.deepEqual(
    parts
      .flat()
      .map((p) => p.i)
      .sort((a, b) => a - b),
    items.map((p) => p.i),
  );
});

test("divide copes with instances stacked on one spot", () => {
  const items = Array.from({ length: 64 }, (_, i) => ({ i, x: 3, z: 3 }));
  assert.equal(divide(items, 5000, 1000, 45).flat().length, 64);
});

test("a split batch draws the same instances in the same places", () => {
  const root = new T.Group();
  const mesh = new T.InstancedMesh(
    new T.SphereGeometry(1, 24, 16),
    new T.MeshBasicMaterial(),
    120,
  );
  const at = new T.Matrix4();
  for (let i = 0; i < 120; i++)
    mesh.setMatrixAt(i, at.makeTranslation(i * 5, 0, i % 7));
  root.add(mesh);
  assert.ok(splitBatches([root]) > 1);
  assert.ok(mesh.userData.split);
  const seen = [];
  for (const piece of mesh.children)
    for (let i = 0; i < piece.count; i++) {
      piece.getMatrixAt(i, at);
      seen.push(at.elements[12]);
    }
  assert.deepEqual(
    seen.sort((a, b) => a - b),
    Array.from({ length: 120 }, (_, i) => i * 5),
  );
});

test("batches that change later are left whole", () => {
  const root = new T.Group();
  const mesh = new T.InstancedMesh(
    new T.SphereGeometry(1, 24, 16),
    new T.MeshBasicMaterial(),
    120,
  );
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  root.add(mesh);
  assert.equal(splitBatches([root]), 0);
  assert.ok(!mesh.userData.split);
});

test("only the main pass drops things under a pixel", () => {
  const camera = cameraAt(0),
    culling = createCulling(camera, null),
    speck = new T.Mesh(new T.SphereGeometry(0.05), new T.MeshBasicMaterial());
  new T.Scene().add(speck);
  const look = (z) => {
    speck.position.set(0, 1, z);
    speck.updateMatrixWorld(true);
    culling.begin(720);
    let drawn;
    culling.drawMain(() => {
      drawn = speck.intersectsFrustum(frustumFrom(camera));
    });
    return drawn;
  };
  assert.ok(look(-5));
  assert.ok(!look(-400));
  // What three draws for itself in the middle of a pass is in no scene.
  speck.removeFromParent();
  assert.ok(look(-400));
  assert.ok(speck.intersectsFrustum(frustumFrom(camera)));
});

test("a group out of view is hidden for the pass and back afterwards", () => {
  const scene = new T.Scene(),
    camera = cameraAt(0),
    root = new T.Group();
  scene.add(root);
  // Casts no shadow into view either.
  const culling = createCulling(camera, { maps: [], casts: () => false });
  cullGroup(root, 4);
  root.position.set(0, 0, 60); // behind the camera
  culling.begin(720);
  culling.drawMain(() => assert.equal(root.visible, false));
  assert.equal(root.visible, true);
  root.position.set(0, 0, -20);
  culling.begin(720);
  culling.drawMain(() => assert.equal(root.visible, true));
  root.visible = false; // the game hid it: the culling must not show it
  culling.begin(720);
  culling.drawMain(() => assert.equal(root.visible, false));
  assert.equal(root.visible, false);
});

/** Frames of a scene as film.ts draws them. */
function stage(quality) {
  setDetail(quality);
  const scene = new T.Scene(),
    camera = cameraAt(0);
  scene.matrixAutoUpdate = false;
  const culling = createCulling(camera, { maps: [], casts: () => false });
  return {
    scene,
    camera,
    frame(look = () => {}) {
      culling.begin(720);
      scene.updateMatrixWorld();
      culling.drawMain(look);
    },
  };
}

test("a group out of view keeps its old matrices until it is seen again", () => {
  const { scene, frame } = stage("high"),
    root = new T.Group(),
    part = new T.Group();
  scene.add(root.add(part));
  cullGroup(root, 4);
  const at = () => part.matrixWorld.elements[12];
  root.position.set(1, 0, -20);
  frame();
  assert.equal(at(), 1);
  root.position.set(2, 0, 60);
  frame();
  assert.equal(at(), 1);
  root.position.set(3, 0, -20);
  frame();
  assert.equal(at(), 3);
});

test("a stand-in takes over from afar, while it still looks the part", () => {
  const { scene, frame } = stage("high"),
    root = new T.Group(),
    mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial());
  scene.add(root);
  let whole = true;
  standInFor(
    cullGroup(root, 4),
    { mesh, repaint() {} },
    { fine: 24, whole: () => whole },
  );
  const drawn = (z) => {
    root.position.z = z;
    let out;
    frame(() => (out = [root.visible, mesh.visible]));
    assert.deepEqual([root.visible, mesh.visible], [true, false]);
    return out;
  };
  assert.deepEqual(drawn(-10), [true, false]);
  assert.deepEqual(drawn(-100), [false, true]);
  assert.equal(mesh.matrixWorld.elements[14], -100);
  whole = false; // dented
  assert.deepEqual(drawn(-100), [true, false]);
});

test("the smaller a figure the longer it glides, near ones never wait", () => {
  for (const quality of ["low", "high"]) {
    const { scene, frame } = stage(quality),
      root = new T.Group(),
      bone = new T.Bone(),
      geometry = new T.BoxGeometry();
    for (const name of ["skinIndex", "skinWeight"])
      geometry.setAttribute(
        name,
        new T.BufferAttribute(new Float32Array(24 * 4), 4),
      );
    const mesh = new T.SkinnedMesh(geometry, new T.MeshBasicMaterial());
    mesh.updateMatrixWorld = T.Object3D.prototype.updateMatrixWorld;
    scene.add(root.add(bone));
    root.position.set(0, 0, -60);
    const group = cullGroup(root, 4);
    mesh.bind(new T.Skeleton([bone]), new T.Matrix4());
    standInFor(group, { mesh, repaint() {} }, { fine: 48 });
    let posed = 0;
    const run = (frames) => {
      posed = 0;
      for (let i = 0; i < frames; i++) {
        posed += poseDue(group);
        root.position.x += 0.02;
        frame();
        // Wherever its bones are, it is drawn where it walks.
        const x = bone.matrixWorld.elements[12] + mesh.matrixWorld.elements[12];
        if (group.far) assert.ok(Math.abs(x - root.position.x) < 1e-6);
      }
      return posed;
    };
    run(4);
    assert.equal(run(12), quality === "low" ? 4 : 6);
    assert.equal(poseDue(group, true), true);
    root.position.z = -20;
    run(4);
    assert.equal(run(12), quality === "low" ? 6 : 12);
    root.position.z = -6;
    run(4);
    assert.equal(run(12), 12);
  }
  setDetail("high");
});

test("a batch is simplified by its nearest instance, not by its box", () => {
  const { scene, camera, frame } = stage("high");
  const lamps = new T.InstancedMesh(
    new T.SphereGeometry(0.5, 16, 12),
    new T.MeshStandardMaterial(),
    2,
  );
  // The camera stands in the middle of the row, 20 m from either lamp.
  lamps.setMatrixAt(0, new T.Matrix4().setPosition(-12, 1, -16));
  lamps.setMatrixAt(1, new T.Matrix4().setPosition(12, 1, 16));
  scene.add(lamps);
  still(lamps);
  reduceScenery(lamps);
  const shiftOf = () => {
    frame(() => lamps.intersectsFrustum(frustumFrom(camera)));
    return lamps.userData.shift;
  };
  const metre = 720 / (2 * Math.tan((25 * Math.PI) / 180));
  assert.ok(Math.abs(shiftOf() - (0.35 * 19.5) / metre) < 1e-4);
  // Props fall over and roll away, so nobody knows how near they are.
  lamps.userData.prop = true;
  assert.equal(shiftOf(), 0);
});

test("strings and lamps too far off to see are not drawn", () => {
  const scene = new T.Scene();
  const at = (object, z) => {
    object.position.z = z;
    scene.add(object);
    return object;
  };
  const line = () =>
    new T.BufferGeometry().setFromPoints([
      new T.Vector3(0, -1, 0),
      new T.Vector3(0, 1, 0),
    ]);
  const near = at(new T.Line(line()), -20),
    far = at(new T.Line(line()), -900),
    faint = at(new T.Points(line()), -900),
    bright = at(new T.Points(line()), -900);
  faint.userData.sight = 400;
  bright.userData.sight = Infinity;
  const { camera, frame, scene: city } = stage("high");
  city.add(scene);
  const seen = () =>
    [near, far, faint, bright].map((o) =>
      o.intersectsFrustum(frustumFrom(camera)),
    );
  let during;
  frame(() => (during = seen()));
  assert.deepEqual(during, [true, false, false, true]);
  // Outside a pass of the city, as in an arena, three alone decides.
  assert.deepEqual(seen(), [true, true, true, true]);
});

test("the two halves of the mirror add up to the whole, without road marks", () => {
  setDetail("high");
  const culling = createCulling(cameraAt(0), {
    maps: [],
    casts: () => false,
  });
  culling.begin(720);
  const make = (material, data = {}, culled = false) => {
    const mesh = new T.Mesh(new T.PlaneGeometry(), material);
    mesh.frustumCulled = culled;
    Object.assign(mesh.userData, data);
    return mesh;
  };
  const sky = make(new T.MeshBasicMaterial({ depthTest: false })),
    rain = make(new T.MeshBasicMaterial({ transparent: true })),
    footprint = make(new T.MeshBasicMaterial(), { underfoot: true });
  const drawn = (part) => {
    culling.prepareMirror(part, 0, 40, 500);
    let out;
    culling.drawMirror(() => {
      out = [sky, rain, footprint].map((m) => !elsewhere(m, m.material));
    });
    return out;
  };
  assert.deepEqual(drawn("all"), [true, true, false]);
  assert.deepEqual(drawn("still"), [true, false, false]);
  assert.deepEqual(drawn("moving"), [false, true, false]);
  // And in the picture itself they are all there.
  culling.drawMain(() => {
    assert.ok([sky, rain, footprint].every((m) => !elsewhere(m, m.material)));
  });
});

test("a dented car casts its own shadow nearby and a plain one far away", () => {
  const mesh = new T.Mesh(new T.BoxGeometry(), new T.MeshBasicMaterial()),
    camera = cameraAt(0);
  mesh.position.z = -10;
  mesh.updateMatrixWorld();
  const casts = (coarse) =>
    worthDrawing(
      mesh,
      { shadow: true, coarse, smallest: 0, eye: camera.position, scale: 500 },
      frustumFrom(camera),
    );
  assert.deepEqual([casts(false), casts(true)], [true, true]);
  mesh.userData.nearOnly = true;
  assert.deepEqual([casts(false), casts(true)], [true, false]);
  mesh.userData.nearOnly = false;
  mesh.userData.farOnly = true;
  assert.deepEqual([casts(false), casts(true)], [false, true]);
});
