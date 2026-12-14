import * as T from "three";

// Each source has three conversation poses, a seated pose and eight stride keys.
async function loadCrowd(id) {
  const path = "/crowd/" + id;
  const [buffer, map] = await Promise.all([
    fetch(path + ".bin").then((r) => r.arrayBuffer()),
    new T.TextureLoader().loadAsync(path + ".jpg"),
  ]);
  map.flipY = false;
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 4;
  const [n, m] = new Uint32Array(buffer, 0, 2);
  const index = new T.BufferAttribute(new Uint16Array(buffer, 8, m), 1);
  const uv = new T.BufferAttribute(
    new Float32Array(buffer, 8 + m * 2, n * 2),
    2,
  );
  const frames = Array.from({ length: 13 }, (_, i) => {
    const g = new T.BufferGeometry();
    g.setIndex(index);
    g.setAttribute("uv", uv);
    g.setAttribute(
      "position",
      new T.BufferAttribute(
        new Float32Array(buffer, 8 + m * 2 + n * (8 + i * 12), n * 3),
        3,
      ),
    );
    g.computeVertexNormals();
    return g;
  });
  // Bind the clothing mask to vertices so it stays on the torso while seated.
  const standing = frames[0].attributes.position;
  const weight = new T.BufferAttribute(
    Float32Array.from({ length: n }, (_, i) => {
      const y = standing.getY(i);
      const fade = T.MathUtils.smoothstep;
      return (
        fade(y, 0.77, 0.93) *
        (1 -
          fade(y, id === "a46bc9" ? 1.48 : 1.34, id === "a46bc9" ? 1.57 : 1.44))
      );
    }),
    1,
  );
  for (const frame of frames) {
    frame.setAttribute("shirt", weight);
    frame.setAttribute("patternPoint", standing);
  }
  const mat = new T.MeshStandardMaterial({ map, roughness: 0.85 });
  // Only dye clothing. Keep the original face, hands and footwear.
  mat.onBeforeCompile = (s) => {
    s.vertexShader =
      "attribute float shirt;attribute vec3 patternPoint;varying vec3 garment;varying float fabric;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n fabric=shirt;garment=patternPoint;",
      );
    s.fragmentShader =
      "varying vec3 garment;varying float fabric;\n" +
      s.fragmentShader.replace(
        "#include <color_fragment>",
        `
 vec3 cloth=diffuseColor.rgb;
 float value=dot(cloth,vec3(.3,.59,.11));
 float skin=smoothstep(.24,.55,(cloth.r-cloth.b)/(cloth.r+.025));
 // Preserve the scanned folds while varying the weave and print between outfits.
 float dye=fract(dot(vColor.rgb,vec3(6.2,3.1,4.9)));
 vec2 clothUV=vec2(garment.x+garment.z*.6,garment.y);
 vec2 tartan=smoothstep(vec2(.49),vec2(.86),cos(clothUV*95.));
 float pattern=mix(1.,.92+.23*tartan.y,step(.32,dye));
 pattern*=mix(1.,1.08-.32*tartan.x-.29*tartan.y,step(.65,dye));
 float finish=mix(.77,.96,step(.26,dye));
 float shading=clamp(finish+.25*log2(sqrt(value)+.16),.23,.9)*pattern;
 diffuseColor.rgb=mix(cloth*vec3(.85,.75,.66),vColor.rgb*shading,fabric*(1.-skin));`,
      );
  };
  const walking = frames[4];
  for (const a of ["position", "normal"])
    walking.morphAttributes[a] = frames
      .slice(5, 12)
      .map((g) => g.attributes[a]);
  // The three idle bakes share joint weights and vertex order. Blend a
  // small amount of the other two gestures while people talk.
  for (let i = 0; i < 3; i++) {
    for (const a of ["position", "normal"])
      frames[i].morphAttributes[a] = [
        frames[(i + 1) % 3].attributes[a],
        frames[(i + 2) % 3].attributes[a],
      ];
  }
  return { frames, mat };
}
export async function populate(scene, sites, shadow, movers) {
  const models = await Promise.all(["a46bc9", "acf520"].map(loadCrowd));
  let seed = 7431;
  const rnd = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const palette = [
    0xced1c1, 0x836350, 0x646658, 0x7594a2, 0xb37658, 0x5b6170, 0x922d31,
    0xd7ac65, 0x395b61, 0x764956, 0xc3b19d,
  ];
  const people = [],
    batches = [];
  const dummy = new T.Object3D();
  function add(site, x, z, yaw, pose, range = 0) {
    const ground = site?.height ?? (() => 0.11);
    if (
      site &&
      (!site.clear(x, z, 0.28) ||
        Math.hypot(x - site.spawn.x, z - site.spawn.z) < 4.3)
    )
      return;
    if (people.some((o) => (x - o.x) ** 2 + (z - o.z) ** 2 < 0.59)) return;
    const model = rnd() < 0.48 ? 1 : 0;
    if (pose == null) pose = Math.floor(rnd() * 3);
    const scale = 0.895 + rnd() * 0.134;
    const p = {
      site,
      x,
      z,
      yaw,
      pose,
      range,
      model,
      ground,
      scale,
      z0: z,
      phase: rnd() * 6.28,
      tint: new T.Color(palette[Math.floor(rnd() * palette.length)]),
    };
    people.push(p);
  }
  const beach = sites.chowpatty,
    jetty = sites.gateway;
  for (const s of [beach, jetty])
    if (s)
      for (const q of s.people) {
        const walking = q.role === "promenade" || q.role === "surf";
        add(
          s,
          q.x,
          q.z,
          q.yaw + Math.PI,
          q.role === "picnic" ? 3 : walking ? 4 : null,
          walking ? 7 : 0,
        );
      }
  if (beach) {
    for (let i = 0; i < 51; i++) {
      const x = -29 - rnd() * 20,
        z = 35 + rnd() * 169;
      for (let j = 0; j < 3; j++) {
        const a = j * 2.094 + i;
        add(
          beach,
          x + Math.sin(a) * 0.89,
          z + Math.cos(a) * 0.89,
          a + Math.PI,
          i % 3 ? 3 : null,
        );
      }
    }
    for (let i = 0; i < 49; i++)
      add(
        beach,
        -22.6 - rnd() * 6.4,
        27 + rnd() * 191,
        i % 2 ? Math.PI : 0,
        4,
        7,
      );
  }
  if (jetty) {
    for (let i = 0; i < 100; i++) {
      const x = -95 + rnd() * 68,
        z = -145 + rnd() * 62;

      const angle = rnd() * Math.PI * 2;
      add(jetty, x, z, angle, i % 3 ? null : 4, i % 3 ? 0 : 5);
      if (i % 3)
        add(
          jetty,
          x + Math.sin(angle) * 1.1,
          z + Math.cos(angle) * 1.1,
          angle + Math.PI,
        );
    }
  }
  for (const sign of [-1, 1])
    for (let i = 0; i < 60; i++) {
      const z = 15 + rnd() * 56;
      add(
        null,
        72 + sign * (9.87 + rnd() * 1.04),
        z,
        -sign * Math.PI * 0.5 + rnd() * 2 - 1,
      );
    }
  for (const [model, { mat, frames }] of models.entries())
    for (let pose = 0; pose <= 4; pose++) {
      const list = people.filter((p) => p.model === model && p.pose === pose);
      if (!list.length) continue;
      const mesh = new T.InstancedMesh(frames[pose], mat, list.length);
      // Allocate the morph texture before the first visibility pass reduces
      // mesh.count. A whole district can be offscreen on the first frame.
      const keys = frames[pose].morphAttributes.position?.length;
      if (keys)
        mesh.setMorphAt(0, { morphTargetInfluences: Array(keys).fill(0) });
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = "Residents";
      scene.add(mesh);
      batches.push({ list, mesh, pose });
    }
  // Share one rider mesh across all moving rickshaws, sedans and motorcycles.
  const drivers = movers
    .map((t) => t.root)
    .filter((o) => o.userData.half < 1 || o.userData.sedan);
  const riders = new T.InstancedMesh(
    models[0].frames[12],
    models[0].mat,
    drivers.length,
  );
  riders.castShadow = riders.receiveShadow = true;
  riders.frustumCulled = false;
  scene.add(riders);
  const seat = new T.Matrix4(),
    ridePose = new T.Matrix4(),
    facing = new T.Quaternion().setFromAxisAngle(
      new T.Vector3(0, 1, 0),
      Math.PI,
    );
  const helmet = new T.InstancedMesh(
    new T.SphereGeometry(1, 24, 16),
    new T.MeshStandardMaterial({
      color: 0x27272b,
      metalness: 0.37,
      roughness: 0.26,
    }),
    drivers.length,
  );
  const visor = new T.InstancedMesh(
    new T.SphereGeometry(1, 24, 14),
    new T.MeshStandardMaterial({
      color: 0x343338,
      metalness: 0.62,
      roughness: 0.13,
    }),
    drivers.length,
  );
  for (const mesh of [helmet, visor]) {
    mesh.frustumCulled = false;
    scene.add(mesh);
  }
  const local = new T.Matrix4(),
    tints = palette.map((c) => new T.Color(c));
  function seatDrivers(pos) {
    let count = 0,
      h = 0;
    for (const [i, root] of drivers.entries()) {
      if (!root.visible || root.position.distanceToSquared(pos) > 65 ** 2)
        continue;
      const bike = root.userData.bike;
      if (root.userData.sedan) {
        dummy.position.set(0.36, 0.211, 0.018);
        dummy.scale.setScalar(0.806);
      } else {
        dummy.position.set(0, bike ? 0.296 : 0.556, bike ? 0.114 : -0.18);
        dummy.scale.setScalar(bike ? 0.985 : 0.813);
      }
      seat.compose(dummy.position, facing, dummy.scale);
      root.updateMatrix();
      ridePose.multiplyMatrices(root.matrix, seat);
      riders.setMatrixAt(count, ridePose);
      riders.setColorAt(count++, tints[(3 * i + 1) % tints.length]);
      if (bike) {
        local.makeScale(0.147, 0.173, 0.158).setPosition(0, 1.336, 0.104);
        helmet.setMatrixAt(h, local.premultiply(ridePose));
        local.makeScale(0.144, 0.068, 0.099).setPosition(0, 1.338, 0.196);
        visor.setMatrixAt(h++, local.premultiply(ridePose));
      }
    }
    for (const m of [riders, helmet, visor]) {
      m.count = m === riders ? count : h;
      m.instanceMatrix.needsUpdate = true;
    }
    if (count) riders.instanceColor.needsUpdate = true;
  }
  const disc = shadow(1, 1);
  const shade = new T.InstancedMesh(
    disc.geometry,
    disc.material,
    people.length,
  );
  shade.frustumCulled = false;
  scene.add(shade);
  const weights = { morphTargetInfluences: Array(7).fill(0) };
  const gesture = { morphTargetInfluences: [0, 0] };
  let elapsed = 0;
  return function updateCrowd(dt, pos, camera) {
    elapsed += dt;
    seatDrivers(pos);
    let cnt = 0;
    for (const { list, mesh, pose } of batches) {
      let n = 0;
      for (const p of list) {
        if (Math.abs(p.x - pos.x) > 85 || Math.abs(p.z - pos.z) > 85) continue;
        let x = p.x,
          z = p.z;
        if (pose === 4) {
          const delta = dt * 1.18 * p.scale;
          const dx = Math.sin(p.yaw) * delta,
            dz = Math.cos(p.yaw) * delta;
          if (
            Math.abs(z + dz - p.z0) > p.range ||
            !p.site.clear(x + dx, z + dz, 0.36)
          )
            p.yaw += Math.PI;
          else if (Math.hypot(x + dx - pos.x, z + dz - pos.z) > 0.65) {
            p.x = x += dx;
            p.z = z += dz;
            p.phase += dt * 6.8;
          }
        }
        const d = (x - pos.x) ** 2 + (z - pos.z) ** 2;
        if (d > 74 ** 2 || d < 0.37) continue;
        if (d < 64) {
          const dx = camera.x - pos.x,
            dz = camera.z - pos.z;
          const t = T.MathUtils.clamp(
            ((x - pos.x) * dx + (z - pos.z) * dz) / (dx * dx + dz * dz + 0.001),
            0,
            1,
          );
          if (
            (x - pos.x - t * dx) ** 2 + (z - pos.z - t * dz) ** 2 <
            0.54 + t * t * 1.25
          )
            continue;
        }
        const y = p.ground(x, z);
        dummy.position.set(x, y + 0.006, z);
        dummy.scale.set(
          p.scale * (0.91 + 0.03 * (p.phase % 6)),
          p.scale,
          p.scale,
        );
        dummy.rotation.set(0, p.yaw, 0);
        dummy.updateMatrix();
        mesh.setMatrixAt(n, dummy.matrix);
        mesh.setColorAt(n, p.tint);
        if (pose === 4) {
          const f = p.phase % 8,
            k = Math.floor(f),
            t = f - k,
            a = weights.morphTargetInfluences;
          a.fill(0);
          if (k > 0) a[k - 1] = 1 - t;
          if (k < 7) a[k] = t;
          mesh.setMorphAt(n, weights);
        } else if (pose < 3) {
          const phase = p.phase + elapsed * (0.98 + 0.09 * p.phase);
          gesture.morphTargetInfluences[0] = 0.04 + 0.04 * Math.sin(phase);
          gesture.morphTargetInfluences[1] =
            0.044 + 0.044 * Math.sin(phase * 1.78 + 0.8);
          mesh.setMorphAt(n, gesture);
        }
        n++;
        if (d < 42 ** 2) {
          dummy.rotation.set(-Math.PI / 2, 0, 0);
          dummy.position.y += 0.014;
          dummy.scale.set(
            pose === 3 ? 1.35 : 0.83,
            pose === 3 ? 1.16 : 0.68,
            1,
          );
          dummy.updateMatrix();
          shade.setMatrixAt(cnt++, dummy.matrix);
        }
      }
      mesh.count = n;
      mesh.visible = n > 0;
      if (n) {
        mesh.instanceMatrix.needsUpdate = true;
        mesh.instanceColor.needsUpdate = true;
        if (mesh.morphTexture) mesh.morphTexture.needsUpdate = true;
      }
    }
    shade.count = cnt;
    shade.instanceMatrix.needsUpdate = true;
  };
}
