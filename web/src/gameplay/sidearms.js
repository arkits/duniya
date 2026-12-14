import * as T from "three";
import { aimPose } from "../player/aim-pose.js";
import { sidearmModel } from "../player/sidearms.js";
import { shotAudio, shotEffects } from "../render/shot-effects.js";
import { damageVehicle } from "../vehicles/damage.js";
import { advance, createLoadout, launch, loadout } from "./shooting.js";
import { createCityCast } from "./shot-world.js";

export function createSidearms({
  scene,
  camera,
  atlas,
  objects,
  ground,
  cars,
  movers,
  walkers,
  crowd,
  physics,
  wanted,
  hud,
  targets,
  pop = () => false,
}) {
  const cast = createCityCast({
    objects,
    ground,
    cars,
    movers,
    walkers,
    agents: crowd.agents,
    targets,
  });
  const gear = createLoadout(),
    fx = shotEffects(scene),
    audio = shotAudio();
  const poses = new WeakMap(),
    models = {},
    shots = [];
  atlas.colorSpace = T.SRGBColorSpace;
  atlas.anisotropy = 8;
  for (const slot of Object.keys(loadout)) {
    const model = sidearmModel(slot, atlas);
    models[slot] = model;
    model.root.visible = false;
    scene.add(model.root);
  }
  const panel = document.createElement("div");
  panel.id = "sidearms";
  panel.hidden = true;
  panel.innerHTML =
    '<div id="reticle"><i></i><i></i><i></i><i></i></div><div id="ammo"><div class="silhouette"></div><div><strong></strong><small></small></div><b></b><div class="charge"></div></div>';
  hud.append(panel);
  const label = panel.querySelector("strong"),
    status = panel.querySelector("small"),
    count = panel.querySelector("b");
  let pose,
    focus = 0,
    kick = 0,
    marker = 0,
    heat = 0,
    alarm = 0,
    aiming = false;
  const center = new T.Vector2(),
    sight = new T.Raycaster(),
    view = new T.Quaternion();
  const basis = new T.Matrix4(),
    zero = new T.Vector3();
  function setText(el, text) {
    if (el.textContent !== text) el.textContent = text;
  }
  function cancel() {
    gear.cancel();
    aiming = false;
  }
  function holster() {
    cancel();
    gear.holster();
    focus = kick = heat = marker = 0;
    panel.hidden = true;
    for (const model of Object.values(models)) model.root.visible = false;
  }
  function clear() {
    holster();
    shots.length = 0;
    alarm = 0;
    fx.clear();
  }
  function impact(hit, shot) {
    const spec = loadout[shot.slot];
    const { kind, ref, point } = hit;
    if (kind === "balloon") {
      if (pop(ref)) {
        fx.burst(point, hit.target.color);
        fx.burst(point, hit.target.color);
        audio.pop();
        marker = 0.16;
      }
      return;
    }
    fx.burst(point, spec.color);
    if (!ref) return;
    const dir = shot.velocity.clone().setY(0).normalize();
    const force = shot.slot === "pistol" ? 5.4 : 3.25;
    if (kind === "vehicle")
      damageVehicle(ref, force + 1.1, dir.x, dir.z, point.x, point.z);
    if (kind === "agent") crowd.impact(ref, dir.x, dir.z, force);
    if (kind === "walker") physics.knocks.hit(ref, dir.x, dir.z, force, true);
    marker = 0.16;
    if (alarm <= 0) {
      wanted.raise();
      alarm = 2;
    }
  }
  function fire(model, shoulder, spec) {
    // Aim through the displayed pixel (the chase view is off-axis). Test
    // shoulder to emitter separately so a close wall cannot be bypassed.
    const origin = model.tip.getWorldPosition(new T.Vector3());
    const ray = sight.ray;
    const start = ray.at(
      Math.max(0, shoulder.clone().sub(ray.origin).dot(ray.direction)),
      new T.Vector3(),
    );
    const far = ray.at(145, new T.Vector3());
    const target = cast(start, far)?.point ?? far;
    const spread = (spec.spread + heat * 0.016) * (1 - 0.55 * focus);
    const shot = launch(gear.slot, origin, target, spread);
    const block = cast(shoulder, origin);
    if (block) impact(block, shot);
    else {
      shots.push(shot);
      fx.burst(origin, spec.color, true);
    }
    kick = spec.kick;
    heat = Math.min(1, heat + 0.27);
    audio.play(gear.slot);
  }
  function update(dt, root, blocked, firstPerson) {
    alarm -= dt;
    marker -= dt;
    heat = Math.max(0, heat - dt * 1.6);
    kick *= Math.exp(-dt * 15);
    if (blocked) cancel();
    const firing = gear.step(dt);
    const slot = gear.slot;
    if (!slot && !shots.length && !fx.active) return;
    if (panel.hidden !== (!slot || blocked)) panel.hidden = !slot || blocked;
    for (const [key, model] of Object.entries(models))
      model.root.visible = key === slot && !blocked;
    if (slot && !blocked) {
      const spec = loadout[slot],
        model = models[slot];
      focus = T.MathUtils.damp(focus, aiming ? 1 : 0, 16, dt);
      camera.zoom *= 1 + 0.32 * focus;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      sight.setFromCamera(center, camera);
      view.setFromRotationMatrix(
        basis.lookAt(zero, sight.ray.direction, camera.up),
      );
      if (!poses.has(root)) poses.set(root, aimPose(root));
      pose = poses.get(root);
      const progress = gear.reloadLeft / spec.reload;
      const shoulder = pose.apply(
        model.root,
        slot,
        view,
        kick,
        Math.sin(Math.PI * progress),
        focus,
        camera.position,
        firstPerson,
      );
      if (firing) fire(model, shoulder, spec);
      if (panel.dataset.slot !== slot) panel.dataset.slot = slot;
      panel.classList.toggle("sights", focus * firstPerson > 0.6);
      panel.style.setProperty(
        "--gap",
        (6 + 8 * heat + kick * 4 - 2 * focus).toFixed(2) + "px",
      );
      panel.style.setProperty(
        "--charge",
        100 * (progress ? 1 - progress : gear.rounds / spec.capacity) + "%",
      );
      setText(label, spec.name + " · " + slot);
      setText(
        status,
        progress
          ? "Reloading"
          : !gear.rounds
            ? "R · Reload"
            : slot === "smg"
              ? "Auto"
              : "Single",
      );
      setText(count, String(gear.rounds).padStart(2, "0"));
    }
    panel.classList.toggle("hit", marker > 0);
    if (!shots.length && !fx.active) return;
    fx.begin();
    for (let i = shots.length - 1; i >= 0; i--) {
      const shot = shots[i],
        start = shot.position.clone();
      const hit = advance(shot, dt, cast);
      fx.trace(start, shot.position, loadout[shot.slot].color);
      if (hit) impact(hit, shot);
      if (!shot.life) shots.splice(i, 1);
    }
    fx.finish(dt);
  }
  return {
    get equipped() {
      return !!gear.slot;
    },
    get slot() {
      return gear.slot;
    },
    ammo: gear.ammo,
    /** Weapon wheel pick: a slot name, or null to put the gun away. */
    equip(slot) {
      if (slot === gear.slot) return;
      if (!slot) return holster();
      gear.equip(slot);
      kick = heat = 0;
    },
    get focusing() {
      return aiming;
    },
    switch() {
      gear.switch();
      kick = heat = 0;
    },
    focus(on) {
      aiming = on && !!gear.slot;
    },
    press() {
      if (gear.slot) {
        audio.unlock();
        gear.press();
      }
    },
    release: gear.release,
    reload: gear.reload,
    clear,
    holster,
    cancel,
    update,
    reset() {
      clear();
      gear.reset();
    },
    restore() {
      pose?.restore();
      pose = null;
    },
  };
}
