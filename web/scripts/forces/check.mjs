// Local-only asset inspection. Playwright intercepts every request in memory.
import { chromium } from "playwright";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
const out = process.argv[2];
await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage();
  page.on("console", (msg) => console.log(msg.text()));
  page.on("pageerror", (err) => console.error(err));
  await page.route("**/*", async (route) => {
    const path = new URL(route.request().url()).pathname;
    if (path === "/")
      return route.fulfill({
        contentType: "text/html",
        body: '<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/addons/":"/node_modules/three/examples/jsm/"}}</script>',
      });
    if (!/^\/(node_modules\/three|web\/(public|src))\//.test(path))
      return route.abort();
    const file = fileURLToPath(new URL("../../.." + path, import.meta.url));
    const body = await readFile(file);
    return route.fulfill({
      contentType: path.endsWith(".glb")
        ? "model/gltf-binary"
        : "text/javascript",
      body: path.endsWith(".ts") ? stripTypeScriptTypes(body.toString()) : body,
    });
  });
  await page.exposeFunction("saveFrame", async (name, url) =>
    writeFile(
      join(out, name + ".png"),
      Buffer.from(url.split(",")[1], "base64"),
    ),
  );
  await page.goto("http://forces.local/");
  await page.evaluate(async (mode) => {
    const T = await import("three");
    const { GLTFLoader } = await import("three/addons/loaders/GLTFLoader.js");
    const { RoomEnvironment } =
      await import("three/addons/environments/RoomEnvironment.js");
    const { retargetClip } = await import("/web/src/player/retarget.ts");
    const { createArmRig } = await import("/web/src/player/arm-rig.ts");
    const load = (name) =>
      new GLTFLoader().loadAsync("/web/public/" + name + ".glb");
    const renderer = new T.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
    });
    renderer.shadowMap.enabled = true;
    const scene = new T.Scene();
    scene.background = new T.Color(0xc1d3df);
    scene.environment = new T.PMREMGenerator(renderer).fromScene(
      new RoomEnvironment(),
    ).texture;
    scene.environmentIntensity = 0.5;
    const sun = new T.DirectionalLight(0xfff0d6, 2.55);
    sun.position.set(4, 7, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.normalBias = 0.005;
    sun.shadow.bias = -0.00015;
    Object.assign(sun.shadow.camera, {
      left: -4,
      right: 4,
      top: 4,
      bottom: -4,
    });
    scene.add(sun, new T.HemisphereLight(0xdfefff, 0xffe8d1, 1.46));
    const floor = new T.Mesh(
      new T.PlaneGeometry(80, 80),
      new T.MeshStandardMaterial({ color: 0x99958d }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -0.024;
    floor.receiveShadow = true;
    scene.add(floor);
    const V = T.Vector3;
    async function picture(name, angle, span, y, ratio = 0.61) {
      const h = 920,
        w = Math.round(h * ratio);
      const cam = new T.OrthographicCamera(
        (-span * ratio) / 2,
        (span * ratio) / 2,
        span / 2,
        -span / 2,
        0.01,
        80,
      );
      cam.position.set(
        10 * Math.sin(angle),
        y + (ratio > 1 ? 2.3 : 1.1),
        10 * Math.cos(angle),
      );
      cam.lookAt(0, y, 0);
      renderer.setSize(w, h);
      renderer.render(scene, cam);
      await globalThis.saveFrame(name, renderer.domElement.toDataURL());
    }
    function report(root) {
      let triangles = 0;
      const meshes = [];
      root.traverse((o) => {
        if (o.isMesh) {
          o.castShadow = !o.material.transparent;
          o.receiveShadow = true;
          triangles +=
            (o.geometry.index ?? o.geometry.attributes.position).count / 3;
          meshes.push(o.name + "/" + o.material.name);
        }
      });
      console.log(
        root.name,
        triangles,
        JSON.stringify(
          new T.Box3().setFromObject(root, true).getSize(new V()).toArray(),
        ),
        meshes.join(" "),
      );
    }
    if (mode !== "vehicles") {
      const bot = await load("Xbot"),
        base = await load("commuter"),
        props = await load("models/rifles");
      console.log(bot.animations.map((a) => a.name).join(","));
      for (const name of ["cid-commando", "army-soldier"]) {
        const gltf = await load("models/" + name),
          model = gltf.scene;
        const skel = gltf.parser.json;
        const original = base.parser.json;
        if (
          JSON.stringify(skel.nodes.slice(0, 67)) !==
          JSON.stringify(original.nodes.slice(0, 67))
        )
          throw Error("joint transforms");
        const [a, b] = await Promise.all(
          [gltf, base].map((item) => item.parser.getDependency("skin", 0)),
        );
        if (
          a.bones.length !== 67 ||
          a.bones.some(
            (bone, k) =>
              bone.name !== b.bones[k].name ||
              !a.boneInverses[k].equals(b.boneInverses[k]),
          )
        )
          throw Error("bind pose");
        model.updateMatrixWorld(true);
        report(model);
        const prop = props.scene.getObjectByName(
          name === "cid-commando" ? "RifleCID" : "RifleArmy",
        );
        report(prop);
        console.log(
          prop.children.map((o) => [o.name, o.userData.name]).join("/"),
        );
        const rig = createArmRig(model);
        const clips = ["idle", "walk", "run"].map((n) =>
          retargetClip(
            bot.animations.find((c) => c.name === n),
            bot.scene,
            model,
          ),
        );
        const mixer = new T.AnimationMixer(model);
        scene.add(model, prop);
        for (const clip of clips) {
          const action = mixer.clipAction(clip);
          action.play();
          for (let k = 0; k < 12; k++) {
            mixer.update(clip.duration / 12);
            model.updateMatrixWorld(true);
            if (
              a.bones.some(
                (o) => !o.matrixWorld.elements.every(Number.isFinite),
              )
            )
              throw Error("pose");
            if (k !== 2) continue;
            const grip = new T.Object3D();
            grip.rotation.set(0.21, Math.PI + 0.56, 0, "YXZ");
            rig.begin();
            rig.reach(
              "Right",
              new V(-0.177, 1.259, 0.234),
              new V(-0.54, -1, -0.3),
              { grip },
            );
            prop.position.copy(grip.position);
            prop.rotation.set(0.23, 0.56, 0, "YXZ");
            const support = prop.children
              .find((o) => o.name.startsWith("Support"))
              .getWorldPosition(new V());
            rig.reach(
              "Left",
              support.add(new V(0.021, -0.012, -0.058)),
              new V(0.6, -1, 0.04),
              { fist: true, palm: new V(0, 1, 0) },
            );
            rig.end();
            await picture(
              name + "-" + clip.name,
              clip.name === "idle" ? 0 : clip.name === "walk" ? 1.57 : 3.14,
              2.18,
              0.96,
              0.79,
            );
            if (clip.name === "idle") {
              await picture(name + "-detail", 0.57, 0.82, 1.496, 1);
              await picture(name + "-rear", -2.66, 2.18, 0.96, 0.79);
            }
            rig.restore();
          }
          action.stop();
        }
        scene.remove(model, prop);
      }
    }
    if (mode !== "people")
      for (const name of ["cid-suv", "army-truck"]) {
        const root = (await load("models/" + name)).scene.children[0];
        report(root);
        for (const s of ["FL", "FR", "RL", "RR"]) {
          const wheel = root.getObjectByName("Wheel" + s);
          const hub = new T.Box3()
            .setFromObject(wheel, true)
            .getCenter(new V());
          if (
            Math.hypot(hub.y - wheel.position.y, hub.z - wheel.position.z) >
            0.004
          )
            throw Error("wheel centre");
        }
        scene.add(root);
        for (const [label, angle] of [
          ["front", 2.66],
          ["side", 1.57],
          ["rear", -0.42],
        ])
          await picture(name + "-" + label, angle, 3.98, 1.16, 1.55);
        scene.remove(root);
      }
  }, process.argv[3]);
} finally {
  await browser.close();
}
