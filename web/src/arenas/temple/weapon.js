// The grip sits in the right palm. Resolve the arm after the gait mixer
// for both player rigs and restore the fingers on exit or character swap.
import * as T from "three";
import { aim, at, limb, rotate } from "../../player/limb.js";
import { ball, batch, mesh, metalwork, patch, ring } from "./sculpt.js";

const V = T.Vector3,
  Q = T.Quaternion;
export function createAxe(maps) {
  const axe = new T.Group();
  axe.name = "temple-axe";
  const { gold, steel, chased, bronze, gem } = metalwork(maps.metal);
  const leather = new T.MeshStandardMaterial({
    color: 0x47221a,
    roughness: 0.69,
  });
  const edge = steel.clone();
  edge.emissive.set(0xff460e);
  const wood = new T.MeshStandardMaterial({ color: 0x713622, roughness: 0.6 });
  mesh(axe, wood, new T.CylinderGeometry(0.018, 0.023, 0.73, 20), 0, 0.163, 0);
  mesh(
    axe,
    leather,
    new T.CylinderGeometry(0.024, 0.026, 0.279, 18),
    0,
    -0.038,
    0,
  );
  for (let i = 0; i < 13; i++)
    ring(
      axe,
      i % 6 === 0 ? gold : leather,
      0,
      -0.173 + i * 0.022,
      0,
      0.025,
      0.0038,
    ).rotation.x -= 0.19;
  for (const y of [-0.2, 0.141, 0.406, 0.505]) {
    mesh(axe, bronze, new T.CylinderGeometry(0.03, 0.027, 0.046, 18), 0, y, 0);
    ring(axe, gold, 0, y - 0.022, 0, 0.029, 0.003);
  }
  const outline = new T.Shape();
  outline.moveTo(-0.046, 0.034);
  outline.quadraticCurveTo(-0.101, 0.018, -0.131, 0.064);
  outline.quadraticCurveTo(-0.15, 0, -0.135, -0.069);
  outline.quadraticCurveTo(-0.096, -0.017, -0.039, -0.03);
  outline.lineTo(0.022, -0.062);
  outline.bezierCurveTo(0.121, -0.025, 0.15, -0.122, 0.096, -0.174);
  outline.quadraticCurveTo(0.229, -0.145, 0.24, 0.128);
  outline.quadraticCurveTo(0.12, 0.044, 0.015, 0.059);
  outline.closePath();
  const head = new T.ExtrudeGeometry(outline, {
    depth: 0.024,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 3,
  }).translate(0, 0, -0.012);
  const uv = head.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setXY(i, uv.getX(i) * 2.7 + 0.4, uv.getY(i) * 3 + 0.55);
  mesh(axe, chased, head, 0, 0.458, 0);
  edge.side = steel.side = T.DoubleSide;
  for (const s of [-1, 1]) {
    // Polished bevel follows the cheek and flares out to a glowing edge.
    for (const [material, a, b] of [
      [steel, 0, 0.82],
      [edge, 0.82, 1],
    ]) {
      mesh(
        axe,
        material,
        patch(4, 36, (u, v) => {
          const f = a + (b - a) * u;
          return [
            0.24 * (1 - v) ** 2 +
              2 * (1 - v) * v * 0.229 +
              v * v * 0.096 +
              f * 0.036 -
              0.01,
            0.128 * (1 - v) ** 2 -
              2 * (1 - v) * v * 0.145 -
              v * v * 0.174 +
              f * (0.025 - 0.057 * v),
            s * (0.022 - 0.019 * f),
          ];
        }),
        0,
        0.458,
        0,
      );
    }
    ring(axe, gold, 0, 0.461, s * 0.028, 0.032, 0.006, true);
    ball(axe, bronze, 0, 0.461, s * 0.026, 0.032, 0.032, 0.014);
    ball(axe, gem, 0, 0.461, s * 0.039, 0.012);
  }
  batch(axe);
  return { axe, edge };
}

// Record the two ends of the cutting edge in player space. Replaying the
// previous 110 ms gives each of the three swings its own swept arc.
function slashTrail(weapon, { base, tip, tint }) {
  const g = new T.PlaneGeometry(1, 1, 1, 12);
  const positions = g.attributes.position.setUsage(T.DynamicDrawUsage);
  const trail = new T.Mesh(
    g,
    new T.ShaderMaterial({
      uniforms: { tint: { value: tint } },
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      vertexShader: `varying vec2 v;
      void main(){v=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v; uniform vec3 tint;
      void main(){
        float fade=pow(clamp(v.y,0.,1.),2.);
        float rim=exp(-abs(v.x-.95)*90.);
        gl_FragColor=vec4(tint*fade*(rim+.27*max(0.,sin(v.x*3.14159))),1.);
      }`,
    }),
  );
  trail.frustumCulled = false;
  trail.visible = false;
  const p = new V();
  function sample(v, i) {
    trail.parent.worldToLocal(weapon.localToWorld(v));
    positions.setXYZ(i, v.x, v.y, v.z);
  }
  function update(dt, swing) {
    const steps = Math.min(12, (dt * 12) / 0.11);
    const wasVisible = trail.visible;
    trail.visible = swing > 0.25 && swing < 0.8;
    if (!trail.visible) return;
    const a = positions.array;
    for (let row = 12; row >= 1; row--) {
      const from = Math.max(0, row - steps);
      const lo = Math.floor(from),
        hi = Math.ceil(from);
      for (let i = 0; i < 6; i++)
        a[row * 6 + i] = T.MathUtils.lerp(
          a[lo * 6 + i],
          a[hi * 6 + i],
          from - lo,
        );
    }
    sample(p.copy(base), 0);
    sample(p.copy(tip), 1);
    if (!wasVisible) for (let i = 6; i < a.length; i++) a[i] = a[i % 6];
    positions.needsUpdate = true;
  }
  return { trail, update };
}

// Close one finger around the grip axis. Every joint lands on a circle about
// the axis, so the chain hugs a handle of any radius, turning towards `toward`
// from the knuckle and drifting `lift` along the axis at each joint.
function curl([a, b, c], tip, center, along, radius, toward, lift) {
  const base = at(a);
  const hub = center
    .clone()
    .addScaledVector(along, base.clone().sub(center).dot(along));
  const out = base.clone().sub(hub);
  const d = out.length();
  out.normalize();
  const side = along.clone().cross(out);
  if (side.dot(toward) < 0) side.negate();
  const lengths = [at(b).distanceTo(base), at(c).distanceTo(at(b))];
  lengths.push(0.85 * lengths[1]);
  let angle = Math.acos(
    T.MathUtils.clamp(
      (d * d + radius * radius - lengths[0] ** 2) / (2 * d * radius),
      -1,
      1,
    ),
  );
  const point = (k) =>
    hub
      .clone()
      .addScaledVector(out, radius * Math.cos(angle))
      .addScaledVector(side, radius * Math.sin(angle))
      .addScaledVector(along, lift * k);
  const chord = (l) => 2 * Math.asin(Math.min(1, l / (2 * radius)));
  aim(a, b, point(1));
  angle += chord(lengths[1]);
  aim(b, c, point(2));
  angle += chord(lengths[2]);
  rotate(
    c,
    new Q().setFromUnitVectors(
      tip.clone().applyQuaternion(c.getWorldQuaternion(new Q())),
      point(3).sub(at(c)).normalize(),
    ),
  );
}

export function createWielder({
  axe,
  weapon = axe,
  edge,
  trail = {
    base: new V(0.121, 0.268, 0),
    tip: new V(0.26, 0.604, 0),
    tint: new T.Color(2.2, 0.48, 0.07),
  },
  gripAngle = 0.58,
  grip = 0.026,
  droop = 0,
}) {
  const slash = slashTrail(weapon, trail);
  let owner,
    arm,
    fore,
    hand,
    fingers,
    tips,
    rest = [],
    swing = 1,
    combo = 0;
  return {
    attach(player) {
      if (owner === player.root) return;
      this.detach();
      owner = player.root;
      const joint = (n) => owner.getObjectByName("Right" + n);
      arm = joint("Arm");
      fore = joint("ForeArm");
      hand = joint("Hand");
      fingers = ["Index", "Middle", "Ring", "Pinky", "Thumb"].map((f) =>
        [1, 2, 3].map((n) => joint("Hand" + f + n)),
      );
      rest = [arm, fore, hand, ...fingers.flat()].map((b) => [
        b,
        b.quaternion.clone(),
      ]);
      // The rigs have no fingertip bones. Take each distal bone's axis from
      // the straight rest pose, in its own frame.
      tips = fingers.map(([, b, c]) =>
        at(c)
          .sub(at(b))
          .normalize()
          .applyQuaternion(c.getWorldQuaternion(new Q()).invert()),
      );
      hand.add(weapon);
      owner.add(slash.trail);
      weapon.scale.setScalar(1 / hand.getWorldScale(new V()).x);
    },
    detach() {
      for (const [bone, q] of rest) bone.quaternion.copy(q);
      rest = [];
      weapon.removeFromParent();
      slash.trail.removeFromParent();
      slash.trail.visible = false;
      owner = null;
      swing = 1;
    },
    swing(step) {
      swing = 0;
      combo = step;
    },
    update(dt, t) {
      swing = Math.min(1, swing + dt / 0.46);
      const wind =
        T.MathUtils.smootherstep(swing, 0, 0.32) -
        T.MathUtils.smootherstep(swing, 0.32, 0.61);
      const cut =
        T.MathUtils.smootherstep(swing, 0.32, 0.61) -
        T.MathUtils.smootherstep(swing, 0.61, 1);
      const dir = combo === 1 ? -1 : 1;
      const local = (x, y, z) =>
        new V(x, y, z).applyQuaternion(owner.quaternion);
      const target = at(arm).add(
        local(
          -0.168 - 0.125 * wind + 0.31 * dir * cut,
          -0.452 + 0.555 * wind + 0.17 * cut + 0.01 * Math.sin(t * 2.6),
          0.248 + 0.21 * cut,
        ),
      );
      limb(arm, fore, hand, target, local(-0.73, -1, -0.6));
      // At rest the tip hangs forward and down. The droop eases out over
      // the wind-up and returns after the follow-through.
      const rest = Math.max(0, 1 - wind - cut);
      const rotation = owner.quaternion
        .clone()
        .multiply(new Q().setFromAxisAngle(new V(1, 0, 0), droop * rest))
        .multiply(
          new Q().setFromEuler(
            new T.Euler(
              0.475 - 0.91 * wind + 1.27 * cut,
              Math.PI - 0.36,
              gripAngle + dir * (0.39 * wind - 0.97 * cut),
              "ZXY",
            ),
          ),
        );
      const axis = (x, y, z) => new V(x, y, z).applyQuaternion(rotation);
      const wrist = at(hand);
      const forward = axis(0.6, -0.09, -0.8).normalize();
      aim(hand, fingers[1][0], wrist.clone().add(forward));
      const across = at(fingers[0][0])
        .sub(at(fingers[3][0]))
        .projectOnPlane(forward)
        .normalize();
      const up = axis(0, 1, 0).projectOnPlane(forward).normalize();
      rotate(
        hand,
        new Q().setFromAxisAngle(
          forward,
          Math.atan2(across.clone().cross(up).dot(forward), across.dot(up)),
        ),
      );
      // The handle crosses the palm at the base of the fingers. Each finger
      // closes around it, and the thumb wraps the other way over the index.
      const along = axis(0, 1, 0);
      const palm = forward.clone().cross(along).normalize();
      const center = at(fingers[1][0])
        .lerp(at(fingers[2][0]), 0.5)
        .addScaledVector(palm, grip + 0.011);
      for (const [i, chain] of fingers.entries()) {
        const thumb = i === 4;
        curl(
          chain,
          tips[i],
          center,
          along,
          grip + (thumb ? 0.019 : 0.009),
          thumb ? forward.clone().negate() : forward,
          thumb ? -0.007 : 0,
        );
      }
      weapon.position.copy(hand.worldToLocal(center));
      weapon.quaternion.copy(
        hand.getWorldQuaternion(new Q()).invert().multiply(rotation),
      );
      edge.emissiveIntensity =
        0.83 + 0.14 * Math.sin(t * 5) + 3.5 * wind + 2 * cut;
      slash.update(dt, swing);
    },
  };
}
