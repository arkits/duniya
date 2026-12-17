import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import {
  CASCADE_FADE,
  cascadeLayout,
  createSunShadows,
  farRefreshDue,
  installSunCascade,
  patchShadowChunks,
  texelSize,
} from "../../src/render/post/shadows.ts";

// three's unrollLoops, so the patched chunk can be checked per light slot.
function unroll(src, count) {
  return src
    .replace(/i < NUM_DIR_LIGHTS/g, `i < ${count}`)
    .replace(
      /#pragma unroll_loop_start\s+for\s*\(\s*int\s+i\s*=\s*(\d+)\s*;\s*i\s*<\s*(\d+)\s*;\s*i\s*\+\+\s*\)\s*{([\s\S]+?)}\s+#pragma unroll_loop_end/g,
      (_, start, end, body) => {
        let out = "";
        for (let i = Number(start); i < Number(end); i++)
          out += body
            .replace(/\[\s*i\s*\]/g, `[ ${i} ]`)
            .replace(/UNROLLED_LOOP_INDEX/g, i);
        return out;
      },
    );
}

test("the cascade patch is installed into three's chunks once", () => {
  assert.equal(installSunCascade(), true);
  const c = T.ShaderChunk;
  assert.match(c.shadowmap_pars_fragment, /getSunCascadeShadow/);
  assert.match(
    c.lights_fragment_begin,
    /getSunCascadeShadow\( directionalLightShadow \)/,
  );
  assert.match(
    c.shadowmask_pars_fragment,
    /getSunCascadeShadow\( directionalLight \)/,
  );
  // Re-patching an already patched set is refused, not applied twice.
  assert.equal(patchShadowChunks(c), null);
  // The cascade helpers sit inside the USE_SHADOWMAP block, after getShadow.
  const pars = c.shadowmap_pars_fragment;
  assert.ok(
    pars.indexOf("getSunCascadeShadow") > pars.lastIndexOf("float getShadow("),
  );
});

test("patched lighting loop: slot 0 blends cascades, slot 1 never lights", () => {
  const dir =
    /#if \( NUM_DIR_LIGHTS > 0 \)[\s\S]*?#pragma unroll_loop_end\s*#endif/.exec(
      T.ShaderChunk.lights_fragment_begin,
    )[0];
  const src = unroll(dir, 3);
  assert.doesNotMatch(src, /unroll_loop/);
  const slots = src.split("directionalLight = directionalLights[").slice(1);
  assert.equal(slots.length, 3);
  assert.match(
    slots[0],
    /\( 0 == 0 \)\s*directLight\.color \*= [^\n]*getSunCascadeShadow/,
  );
  assert.match(slots[1], /\( 1 == 1 \)\s*if \( ! sunCascadeLinked\(\) \) \{/);
  // Each slot opens exactly one scope (either branch of the #if) and closes
  // it, so the unrolled loop stays valid GLSL whichever branch compiles.
  for (const slot of slots) {
    const kept = slot.replace(
      /if \( ! sunCascadeLinked\(\) \) \{\s*#else\s*\{/,
      "{",
    );
    assert.equal(
      (kept.match(/{/g) ?? []).length,
      (kept.match(/}/g) ?? []).length,
    );
  }
});

test("a chunk set three changed underneath is left alone", () => {
  const chunks = {
    lights_fragment_begin: "void main(){}",
    shadowmask_pars_fragment: "",
    shadowmap_pars_fragment: "#endif",
  };
  assert.equal(patchShadowChunks(chunks), null);
});

test("cascade layout: crisp near box inside a coarse far box", () => {
  const { near, far } = cascadeLayout("high");
  assert.ok(far, "high quality has a far cascade");
  assert.ok(texelSize(near) < 0.03, `near texel ${texelSize(near)}`);
  assert.ok(texelSize(far) < 0.2, `far texel ${texelSize(far)}`);
  // Along the view: the near box (including its fade band) lies inside far.
  const reach = (c) => [c.half * c.ahead - c.half, c.half * c.ahead + c.half];
  const [n0, n1] = reach(near),
    [f0, f1] = reach(far);
  assert.ok(f0 < n0 && f1 > n1);
  assert.ok(f1 > 220, `far cascade reaches ${f1} m ahead`);
  assert.ok(CASCADE_FADE > 0 && CASCADE_FADE < 0.2);
  // Fallbacks keep a single, wider map.
  assert.equal(cascadeLayout("low").far, null);
  const single = cascadeLayout("high", { cascade: false });
  assert.equal(single.far, null);
  assert.ok(single.near.half > near.half);
});

function rig() {
  const scene = new T.Scene();
  const sun = new T.DirectionalLight(0xffffff, 4);
  sun.castShadow = true;
  scene.add(sun, sun.target);
  const camera = new T.PerspectiveCamera(50, 1, 0.1, 2000);
  camera.position.set(0, 2, 6);
  camera.lookAt(0, 2, 0);
  camera.updateMatrixWorld();
  const place = (x, z) => {
    sun.target.position.set(x, 0, z);
    sun.position.set(x - 10, 43, z - 61);
  };
  return { scene, sun, camera, place };
}

test("far cascade refreshes when its box slides, the sun turns or idles", () => {
  const c = cascadeLayout("high").far;
  const t = texelSize(c);
  assert.equal(farRefreshDue(0, 0, 1, c), false);
  assert.equal(farRefreshDue(c.slack * t * 0.9, 0, 1, c), false);
  assert.equal(farRefreshDue(c.slack * t * 1.1, 0, 1, c), true);
  assert.equal(farRefreshDue(0, 1e-3, 1, c), true);
  assert.equal(farRefreshDue(0, 0, c.every, c), true);
});

test("far cascade: black shadow-only light, snapped, refreshed on demand", () => {
  const { scene, sun, camera, place } = rig();
  const s = createSunShadows(sun, camera, { quality: "high" });
  assert.equal(s.cascades, 2);
  const far = s.farLight;
  assert.ok(far.parent === scene && far.castShadow);
  assert.equal(far.intensity * (far.color.r + far.color.g + far.color.b), 0);
  // Shadow casters sort first in scene order: the sun stays in slot 0.
  const lights = scene.children.filter((o) => o.isDirectionalLight);
  assert.deepEqual(lights, [sun, far]);

  const c = cascadeLayout("high").far;
  const texel = texelSize(c);
  const dirOf = (l) => l.position.clone().sub(l.target.position).normalize();
  // The game re-places the sun at the player every frame.
  let at = [0.17, 0];
  const step = () => {
    place(...at);
    far.shadow.needsUpdate = false;
    s.update();
    return far.shadow.needsUpdate;
  };
  assert.equal(step(), true, "first frame renders");
  // Standing still: only the idle refresh.
  const still = [step(), step(), step(), step()];
  assert.deepEqual(still, [false, false, false, true]);
  // Driving: a metre a frame stays well inside the map, so it keeps its pace.
  const driving = [1, 2, 3, 4].map((f) => {
    at = [0.17 + f, 0];
    return step();
  });
  assert.deepEqual(driving, [false, false, false, true]);
  // Travelling further than the slack every frame.
  for (let f = 1; f <= 3; f++) {
    at = [4.17 + f * 13.2, -8.4 * f];
    assert.equal(step(), true, `moving frame ${f}`);
    assert.ok(dirOf(far).distanceTo(dirOf(sun)) < 1e-9);
    // Target on the far texel grid in the light basis.
    const d = dirOf(sun);
    const right = new T.Vector3()
      .crossVectors(new T.Vector3(0, 1, 0), d)
      .normalize();
    const up = new T.Vector3().crossVectors(d, right).normalize();
    for (const axis of [right, up]) {
      const k = far.target.position.dot(axis) / texel;
      assert.ok(Math.abs(k - Math.round(k)) < 1e-6);
    }
  }
});

test("low quality keeps one map and adds no light", () => {
  const { scene, sun, camera, place } = rig();
  const s = createSunShadows(sun, camera, { quality: "low" });
  place(0, 0);
  s.update();
  assert.equal(s.cascades, 1);
  assert.equal(s.farLight, null);
  assert.equal(scene.children.filter((o) => o.isLight).length, 1);
  // Drawn every other frame.
  const drawn = [];
  for (let x = 0.1; x < 0.7; x += 0.1) {
    sun.shadow.needsUpdate = false;
    place(x, 0);
    s.update();
    drawn.push(sun.shadow.needsUpdate);
  }
  assert.equal(sun.shadow.autoUpdate, false);
  assert.deepEqual(drawn, [false, true, false, true, false, true]);
  // A leap cannot wait.
  sun.shadow.needsUpdate = false;
  place(500, 0);
  s.update();
  assert.equal(sun.shadow.needsUpdate, true);
});
