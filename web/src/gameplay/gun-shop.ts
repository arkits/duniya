// Browsing and buying in the gun stores (world/open/gun-stores.ts). Whatever
// the player looks at from close by comes off its mount and turns in the air
// above its price card. E buys it with what fares have earned, or takes one
// that is already theirs in hand.
//
//   const shop = createGunShop({ … })
//   shop.update(dt, { at, yaw, camera })   every frame; `at` null when not on foot
//   shop.interact() -> true if E was for the shop
//   shop.offer                          what is looked at, or null
//   shop.inside                         0 in the street .. 1 on the shop floor
import * as T from "three";
import { arsenal, bars, rupees } from "./arsenal.ts";
import { displays, fan as hub } from "../world/open/gun-store-layout.ts";
import { fromStore, gunStores, inStore } from "../world/open/gun-stores.ts";
import { kukriModel } from "../player/kukri.ts";
import { sidearmModel } from "../player/sidearms.ts";
import type { ArsenalModels } from "../player/arsenal-models.ts";
import type { Box } from "../types/open-world.ts";
import type { Weapon } from "../types/shooting.ts";
import type { Point } from "../types/vehicles.ts";

const IN_SIGHT = 70, // m at which the shelves are filled
  REACH = 2.5, // m from the player to what they look at
  GLANCE = 0.85, // rad either side of where they look
  AWAY = 1.5, // m from the camera to the weapon over its card
  SPAN = 0.92, // of the card's width that it takes up
  TALL = 0.56; // of that at most in height

interface Display {
  kind: Weapon;
  /** Turns and lifts it; stands at the mount. */
  mount: T.Group;
  /** What `SPAN` has to hold of it, m. */
  size: number;
  /** 0 on the wall .. 1 over the card. */
  lift: number;
  turn: number;
}

export interface Purse {
  readonly earned: number;
  charge(amount: number): number;
}
interface ShopOptions {
  scene: T.Scene;
  arms: ArsenalModels;
  atlas: T.Texture;
  fan: T.Object3D;
  hud: HTMLElement;
  purse: Purse;
  gear: {
    readonly slot: Weapon | null;
    owns(kind: Weapon): boolean;
    grant(kind: Weapon): void;
    equip(kind: Weapon): void;
  };
  sound(what: "bell" | "buy"): void;
}

// From how a weapon is held (barrel along -Z, blade along +Y) to how it lies
// on the wall: pointing right, its right side to the room.
const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1);
const basis = (x: T.Vector3, y: T.Vector3, z: T.Vector3) =>
  new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z));
const ALONG_BARREL = basis(Z, Y, X.clone().negate()),
  ALONG_BLADE = basis(Z, X, Y),
  COILED = basis(X, Z, Y.clone().negate());

export function createGunShop({
  scene,
  arms,
  atlas,
  fan,
  hud,
  purse,
  gear,
  sound,
}: ShopOptions) {
  const root = new T.Group();
  root.name = "Gun store shelves";
  root.visible = false;
  root.add(fan);
  fan.position.set(hub.x, hub.y, hub.z);
  const shining = new Map<T.Material, T.Material>();
  /** Under tube lights whatever the time of day. */
  function shine(o: T.Object3D) {
    if (!(o instanceof T.Mesh)) return;
    const { material } = o as T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>;
    let lit = shining.get(material) as T.MeshStandardMaterial | undefined;
    if (!lit) {
      shining.set(material, (lit = material.clone()));
      lit.emissive.setScalar(0.75);
      lit.emissiveMap = lit.map;
    }
    o.material = lit;
    o.castShadow = o.receiveShadow = false;
  }
  function modelOf(kind: Weapon) {
    const held = new T.Group();
    if (kind === "claws")
      // The pair, one for each fist.
      for (const side of [-1, 1]) {
        const claw = arms.copy("claws")!.root;
        claw.scale.x = -side;
        claw.position.x = 0.05 * side;
        held.add(claw);
      }
    else if (kind === "kukri") held.add(kukriModel(atlas));
    else if (kind === "pistol" || kind === "smg")
      held.add(sidearmModel(kind, atlas).root);
    else held.add(arms.copy(kind === "whip" ? "whip_coil" : kind)!.root);
    held.quaternion.copy(
      kind === "whip"
        ? COILED
        : kind === "talwar" || kind === "kukri"
          ? ALONG_BLADE
          : ALONG_BARREL,
    );
    held.traverse(shine);
    // Turn about the middle of it.
    held.updateMatrixWorld(true);
    const box = new T.Box3().setFromObject(held),
      size = box.getSize(new T.Vector3());
    held.position.sub(box.getCenter(new T.Vector3()));
    return { held, size: Math.max(size.x, size.z, size.y / TALL) };
  }
  const shelf = (Object.keys(displays) as Weapon[]).map((kind): Display => {
    const { x, y, z, yaw } = displays[kind],
      stand = new T.Group(),
      mount = new T.Group(),
      { held, size } = modelOf(kind);
    stand.position.set(x, y, z);
    stand.rotation.y = yaw;
    mount.add(held);
    stand.add(mount);
    root.add(stand);
    return { kind, mount, size, lift: 0, turn: 0 };
  });
  scene.add(root);

  const card = document.createElement("div");
  card.id = "shop-card";
  card.setAttribute("aria-live", "polite");
  card.innerHTML = `<header><small></small><strong></strong></header>
    <p></p>
    <dl></dl>
    <footer><b></b><span></span></footer>`;
  hud.append(card);
  const [type, name, pitch, stats, price, action] = [
    "small",
    "strong",
    "p",
    "dl",
    "b",
    "span",
  ].map((tag) => card.querySelector(tag) as HTMLElement);
  let shown = "";
  function show(kind: Weapon | null) {
    const { earned } = purse,
      owned = !!kind && gear.owns(kind),
      state = kind ? [kind, owned, gear.slot === kind, earned].join() : "";
    if (state === shown) return;
    const fresh = !shown || !state || shown.split(",")[0] !== kind;
    shown = state;
    card.classList.toggle("on", !!kind);
    if (!kind) return;
    const item = arsenal[kind],
      short = item.price - earned;
    type.textContent = item.type;
    name.textContent = item.name;
    pitch.textContent = item.pitch;
    price.textContent = owned ? "Yours" : rupees(item.price);
    card.classList.toggle("owned", owned);
    card.classList.toggle("dear", !owned && short > 0);
    action.innerHTML = owned
      ? gear.slot === kind
        ? "In your hand"
        : "<kbd>E</kbd> Take it in hand"
      : short > 0
        ? `${rupees(short)} short. Taxi fares pay.`
        : "<kbd>E</kbd> Buy";
    if (!fresh) return;
    card.style.setProperty("--accent", item.accent);
    stats.innerHTML = bars(kind)
      .map(
        ([label, share]) =>
          `<dt>${label}</dt><dd style="--share:${Math.round(100 * share)}%"></dd>`,
      )
      .join("");
  }

  let store: Box | null = null,
    looked: Display | null = null,
    inside = 0,
    indoors = false;
  const spot = new T.Vector3();
  let span = 0;
  /** Puts `spot` over the card, and `span` to the width of it there. */
  function overCard(camera: T.PerspectiveCamera) {
    const { clientWidth: w, clientHeight: h } = hud,
      half = T.MathUtils.degToRad(camera.fov / 2),
      tall = (2 * AWAY * Math.tan(half)) / camera.zoom,
      px = tall / h;
    // On a phone there is no room above it, only to the left.
    const above = card.offsetTop > card.offsetWidth * 0.5;
    span = card.offsetWidth * px * (above ? SPAN : 0.66);
    spot.set(
      above
        ? (card.offsetLeft + card.offsetWidth / 2 - w / 2) * px
        : (card.offsetLeft - w / 2) * px - 0.56 * span,
      above
        ? (h / 2 - card.offsetTop) * px + 0.34 * span
        : (h / 2 - card.offsetTop) * px - 0.3 * span,
      -AWAY,
    );
    camera.localToWorld(spot);
  }
  function nearest(eye: Point) {
    let best = null,
      least = IN_SIGHT ** 2;
    for (const s of gunStores.values()) {
      const d = (s.x - eye.x) ** 2 + (s.z - eye.z) ** 2;
      if (d < least) [best, least] = [s, d];
    }
    return best;
  }
  /** What the player at `at` is looking at. */
  function regard(at: Point, yaw: number) {
    let best: Display | null = null,
      least = Infinity;
    for (const d of shelf) {
      const { x, y, z } = displays[d.kind],
        p = fromStore(store!, x, y, z),
        dx = p.x - at.x,
        dz = p.z - at.z,
        away = Math.hypot(dx, dz),
        off = Math.abs(
          Math.atan2(
            Math.sin(Math.atan2(-dx, -dz) - yaw),
            Math.cos(Math.atan2(-dx, -dz) - yaw),
          ),
        ),
        // Hold on to it rather than flicker between two.
        cost = away + 1.4 * off - (d === looked ? 0.25 : 0);
      if (away < REACH && off < GLANCE && cost < least)
        [best, least] = [d, cost];
    }
    return best;
  }
  return {
    root,
    get offer() {
      return looked?.kind ?? null;
    },
    get inside() {
      return inside;
    },
    /** The store the player is by, if any. */
    get store() {
      return store;
    },
    interact() {
      if (!looked) return false;
      const { kind } = looked,
        { price: cost } = arsenal[kind];
      if (!gear.owns(kind)) {
        if (purse.earned < cost) return true;
        purse.charge(cost);
        gear.grant(kind);
        sound("buy");
      }
      gear.equip(kind);
      return true;
    },
    update(
      dt: number,
      {
        at,
        yaw,
        camera,
      }: { at: Point | null; yaw: number; camera: T.PerspectiveCamera },
    ) {
      store = nearest(camera.position);
      root.visible = !!store;
      const entered = !!store && !!at && inStore(at.x, at.z, -0.3);
      if (entered && !indoors) sound("bell");
      indoors = entered;
      inside = T.MathUtils.damp(inside, indoors ? 1 : 0, 5, dt);
      looked = entered ? regard(at, yaw) : null;
      show(looked?.kind ?? null);
      if (!store) return;
      root.position.copy(store);
      root.rotation.y = store.yaw;
      fan.rotation.y += 5.2 * dt;
      root.updateMatrixWorld();
      camera.updateMatrixWorld();
      for (const d of shelf) {
        d.lift = T.MathUtils.damp(d.lift, d === looked ? 1 : 0, 7, dt);
        if (d.lift < 0.001) d.lift = 0;
        // Lingering where it shows its side.
        if (d === looked)
          d.turn += (1.9 - 1.35 * Math.cos(d.turn) ** 2) * dt * d.lift;
        // Back to the wall by the shorter way round.
        else {
          d.turn = Math.atan2(Math.sin(d.turn), Math.cos(d.turn));
          d.turn = T.MathUtils.damp(d.turn, 0, 9, dt);
        }
        d.mount.position.setScalar(0);
        d.mount.scale.setScalar(1);
        d.mount.rotation.y = d.turn;
        if (!d.lift) continue;
        overCard(camera);
        d.mount.parent!.worldToLocal(spot);
        d.mount.position.lerp(spot, d.lift);
        d.mount.scale.setScalar(T.MathUtils.lerp(1, span / d.size, d.lift));
      }
    },
  };
}
