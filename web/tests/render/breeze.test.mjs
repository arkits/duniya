import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { windDepth, windTime } from "../../src/render/breeze.ts";
import { hangingCloth, shopAwnings } from "../../src/world/shop-fabric.ts";
import { awningAt, AWNING_WALL } from "../../src/world/shop-layout.ts";
import { cartCanopy } from "../../src/world/cart-canopy.ts";
import { dressFort } from "../../src/world/fort-frontages.ts";
import { skyAt } from "../../src/gameplay/city-time.ts";
import { setupAtmosphere } from "../../src/render/atmosphere.ts";
import {
  palmFrond,
  treeGeometry,
  treeMaterials,
} from "../../src/world/trees.ts";
import { CHOWPATTY, toMapX, toMapZ } from "../../src/world/sites.ts";

test("the breeze pins spray roots, palm stems and woody branches", () => {
  const { foliage, bark } = treeGeometry("rain", 421);
  assert.equal(bark.attributes.flex, undefined);
  const { flex, position } = foliage.attributes;
  assert.equal(flex.count, position.count);
  assert.ok(flex.count > 0);
  for (let i = 0; i < flex.count; i += 6) {
    assert.equal(flex.getX(i), 0);
    assert.equal(flex.getX(i + 1), 0);
    assert.ok(flex.getX(i + 2) > 0 && flex.getX(i + 2) < flex.getX(i + 4));
  }
  const frond = palmFrond().attributes;
  for (let i = 0; i < frond.position.count; i++) {
    const fraction = frond.position.getZ(i);
    assert.ok(Math.abs(frond.flex.getX(i) - 0.46 * fraction ** 2) < 1e-6);
  }
});

test("foliage and its shadow bend together without losing leaf shading", async () => {
  const { foliage } = await treeMaterials();
  const compile = (mat) => {
    const shader = {
      uniforms: {},
      vertexShader: "#include <begin_vertex>",
      fragmentShader:
        "#include <normal_fragment_maps>\n#include <lights_fragment_end>",
    };
    mat.onBeforeCompile(shader);
    assert.equal(shader.uniforms.windTime, windTime);
    return shader;
  };
  const view = compile(foliage);
  assert.match(view.fragmentShader, /indirectDiffuse/);
  assert.match(view.fragmentShader, /normal \*= faceDirection/);
  assert.match(view.fragmentShader, /directionalLights\[0\]/);
  assert.match(view.vertexShader, /attribute float flex/);
  assert.equal(view.vertexShader, compile(windDepth).vertexShader);
});

test("the city-wide ocean keeps short triangle spans through the shallows", () => {
  const ocean = [-6048, 8632, -16312, 5048];
  const { sea } = setupAtmosphere(new T.Scene(), { ocean }).userData;
  const { width, height, widthSegments, heightSegments } =
    sea.geometry.parameters;
  assert.ok(width / widthSegments <= 200 && height / heightSegments <= 200);
  const bounds = new T.Box3().setFromObject(sea);
  assert.deepEqual(
    [bounds.min.x, bounds.max.x, bounds.min.z, bounds.max.z],
    ocean,
  );
});

test("the shadow key crosses to the promenade while the sunset stays over water", () => {
  const sun = setupAtmosphere(new T.Scene());
  const { lightAt, offset, sky } = sun.userData;
  lightAt({ x: 72, z: 56 });
  const day = offset.clone();
  const color = sun.color.clone();
  const beach = {
    x: toMapX(CHOWPATTY, -24, 132),
    z: toMapZ(CHOWPATTY, -24, 132),
  };
  lightAt(beach);
  assert.deepEqual(offset, day, "visiting the market does not change the time");
  lightAt(beach, null, 0, {}, skyAt(19.25 * 60));
  // From over the city, which is +x on the beach's own axes.
  const inland = (v) => v.x * CHOWPATTY.cos - v.z * CHOWPATTY.sin;
  assert.ok(inland(offset) > 0 && offset.y > 0);
  assert.ok(inland(sky.material.uniforms.SUN.value) < 0);
  assert.ok(sun.color.b < color.b);
  lightAt({ x: 72, z: 56 });
  assert.deepEqual(offset, day);
  assert.deepEqual(sun.color, color);
});

test("parasol ribs stay pinned and adjoining hems flutter without gaps", () => {
  const { panel } = cartCanopy();
  const { position, flex } = panel.attributes;
  const edge = [];
  for (let i = 0; i < position.count; i++) {
    if (Math.abs(position.getX(i)) < 1e-6) edge.push(i);
  }
  const p = new T.Vector3(),
    q = new T.Vector3(),
    axis = new T.Vector3(0, 1, 0);
  for (const [j, i] of edge.entries()) {
    const next = (edge[j + 1] ?? position.count) - 1;
    p.fromBufferAttribute(position, i).applyAxisAngle(axis, Math.PI / 6);
    q.fromBufferAttribute(position, next);
    assert.ok(p.distanceTo(q) < 1e-6);
    assert.ok(Math.abs(flex.getX(i) - flex.getX(next)) < 1e-6);
    if (p.y >= 0) assert.ok(flex.getX(i) < 1e-6);
  }
  assert.ok(flex.getX(edge.at(-1)) > 0.03);
});

test("Fort cloth hangs from fixed lines and the free awning hems meet their roof", () => {
  const wash = hangingCloth().attributes;
  assert.equal(wash.flex.getX(0), 0);
  assert.ok(wash.flex.getX(wash.flex.count - 1) > 0.12);
  const parts = [];
  const hang = shopAwnings((geo, mat, c, x, y, z, w, h, d, rot) => {
    const q =
      typeof rot === "number"
        ? new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), rot)
        : rot;
    const m = new T.Matrix4().compose(
      new T.Vector3(x, y, z),
      q,
      new T.Vector3(w, h, d),
    );
    parts.push({
      geo,
      at: (i) =>
        new T.Vector3()
          .fromBufferAttribute(geo.attributes.position, i)
          .applyMatrix4(m),
    });
  });
  for (const yaw of [-Math.PI / 2, Math.PI / 2, 0, Math.PI]) {
    const sheet = awningAt(12);
    hang(90, 22, yaw, 3, sheet);
    for (const [i, { drop }] of sheet.strips.entries()) {
      const roof = parts.shift();
      const wall = roof
        .at(0)
        .sub(new T.Vector3(90, 0, 22))
        .applyAxisAngle(new T.Vector3(0, 1, 0), -yaw);
      assert.ok(
        Math.abs(wall.x - (3 + (i - sheet.strips.length / 2) * 0.32)) < 1e-6,
      );
      assert.ok(Math.abs(wall.z - AWNING_WALL.offset) < 1e-6);
      assert.ok(Math.abs(wall.y - AWNING_WALL.height) < 1e-6);
      if (!drop) continue;
      const hem = parts.shift();
      const edge = roof.geo.attributes.position.count - 1;
      assert.ok(hem.at(6).distanceTo(roof.at(edge)) < 1e-6);
      assert.ok(
        hem.geo.attributes.flex.getX(hem.geo.attributes.flex.count - 4) > 0.04,
      );
    }
    assert.equal(parts.length, 0);
  }
});

test("upper shopfronts share one wind-driven laundry batch with moving shadows", () => {
  const scene = new T.Scene();
  const image = {};
  const panels = new T.InstancedMesh(
    new T.PlaneGeometry(),
    new T.MeshStandardMaterial({ map: new T.Texture(image) }),
    12, // washing hangs from about one row in six
  );
  for (let i = 0; i < panels.count; i++)
    panels.setMatrixAt(
      i,
      new T.Matrix4()
        .makeRotationY(Math.PI / 2)
        .scale(new T.Vector3(12, 9, 1))
        .setPosition(60, 8.15, 12 * i - 42),
    );
  scene.add(panels);
  dressFort(scene, new Map([[image, "/market.jpg"]]));
  const batches = scene.children.filter((m) => m.geometry.attributes.flex);
  assert.equal(batches.length, 1);
  const [wash] = batches;
  assert.ok(wash.count > 1);
  assert.equal(wash.customDepthMaterial, windDepth);
  const corners = [new T.Vector3(), new T.Vector3()];
  const frame = new T.Matrix4();
  for (let i = 0; i < wash.count; i++) {
    wash.getMatrixAt(i, frame);
    for (const [j, p] of corners.entries())
      p.fromBufferAttribute(
        wash.geometry.attributes.position,
        j * 22,
      ).applyMatrix4(frame);
    assert.ok(corners[0].distanceTo(corners[1]) > 0.59);
    assert.ok(Math.abs(corners[0].y - corners[1].y) < 0.12);
    assert.ok(corners.every((p) => p.y > 4 && Math.abs(p.x - 60.84) < 0.02));
  }
});
