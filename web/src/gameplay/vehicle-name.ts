import type { Vehicle, VehicleData } from "../types/vehicles.ts";

// The name of the vehicle the player has just got into, shown for a moment
// in the bottom right. Each kind of vehicle is lettered like its own badge.

/** How a badge is lettered (vehicle-name.css). */
type Lettering = "heritage" | "modern" | "rugged" | "painted";
interface Badge {
  maker: string;
  name: string;
  face: Lettering;
}

const BADGES: Record<string, Badge> = {
  Ambassador: { maker: "Hindustan", name: "Ambassador", face: "heritage" },
  Padmini: { maker: "Premier", name: "Padmini", face: "heritage" },
  Maruti800: { maker: "Maruti", name: "800", face: "modern" },
  Esteem: { maker: "Maruti", name: "Esteem", face: "modern" },
  Swift: { maker: "Maruti Suzuki", name: "Swift", face: "modern" },
  WagonR: { maker: "Maruti Suzuki", name: "Wagon R", face: "modern" },
  MarutiOmni: { maker: "Maruti", name: "Omni", face: "modern" },
  EvoIX: { maker: "Mitsubishi", name: "Lancer Evo IX", face: "modern" },
  Santro: { maker: "Hyundai", name: "Santro Xing", face: "modern" },
  Indica: { maker: "Tata", name: "Indica V2", face: "modern" },
  Octavia: { maker: "Škoda", name: "Octavia", face: "modern" },
  Corolla: { maker: "Toyota", name: "Corolla", face: "modern" },
  Nano: { maker: "Tata", name: "Nano", face: "modern" },
  Innova: { maker: "Toyota", name: "Innova", face: "modern" },
  City: { maker: "Honda", name: "City", face: "modern" },
  Creta: { maker: "Hyundai", name: "Creta", face: "modern" },
  Ambulance: { maker: "Emergency", name: "Ambulance", face: "modern" },
  Thar: { maker: "Mahindra", name: "Thar", face: "rugged" },
  Scorpio: { maker: "Mahindra", name: "Scorpio", face: "rugged" },
  Bolero: { maker: "Mahindra", name: "Bolero", face: "rugged" },
  PatrolSUV: { maker: "Mumbai Police", name: "Patrol", face: "rugged" },
  CIDSUV: { maker: "Crime Branch", name: "CID", face: "rugged" },
  ArmyALSV: { maker: "Indian Army", name: "Light Truck", face: "rugged" },
  Tractor: { maker: "Kisan", name: "Tractor", face: "rugged" },
  Loader: { maker: "Sahyadri", name: "Backhoe Loader", face: "rugged" },
  Avenger: { maker: "Bajaj", name: "Avenger", face: "heritage" },
  Bullet: { maker: "Royal Enfield", name: "Bullet", face: "heritage" },
  Punjab: { maker: "Goods carrier", name: "Punjab Roadways", face: "painted" },
  WaterTanker: { maker: "Jaldhara", name: "Water Tanker", face: "painted" },
  Konkan: { maker: "Goods carrier", name: "Konkan Express", face: "painted" },
  Ace: { maker: "Tata", name: "Ace", face: "painted" },
  Traveller: { maker: "Sahyadri Tours", name: "Traveller", face: "painted" },
  BESTBus: { maker: "B.E.S.T.", name: "Route 124", face: "painted" },
  FireEngine: { maker: "Mumbai", name: "Fire Brigade", face: "rugged" },
  BullockCart: { maker: "Bail gaadi", name: "Bullock Cart", face: "painted" },
};

export function badgeOf(u: VehicleData): Badge {
  const known = u.model && BADGES[u.model];
  if (known) return known;
  if (u.bicycle)
    return { maker: "Roadster", name: "Bicycle", face: "heritage" };
  if (u.scooter)
    return { maker: "Step-through", name: "Scooter", face: "heritage" };
  if (u.bike)
    return { maker: "Parallel twin", name: "Roadster", face: "heritage" };
  if (u.auto) return { maker: "Auto", name: "Rickshaw", face: "painted" };
  if (u.cabin === "Omni") return BADGES.MarutiOmni;
  if (u.cabin === "Tempo")
    return { maker: "Goods", name: "Tempo", face: "painted" };
  // Padminis in black and yellow are cabs; the repainted ones are private.
  if (u.cabin === "Taxi")
    return u.bodyColor
      ? BADGES.Padmini
      : { maker: "Kaali-peeli", name: "Padmini", face: "heritage" };
  return { maker: "Mumbai", name: u.model ?? "Car", face: "modern" };
}

// Lettering faces, as vehicle-name.css sets them; loaded with the page.
const FACES: Record<Lettering, string> = {
  heritage: '400 48px "Yesteryear"',
  modern: '400 30px "Michroma"',
  rugged: '400 44px "Saira Stencil One"',
  painted: '400 40px "Yatra One"',
};
const KICKER = '400 10px "Michroma"';
const SHOWN = 3.2; // s before it fades out

export function createVehicleName(element: HTMLElement) {
  const maker = document.createElement("small"),
    name = document.createElement("strong");
  element.append(maker, name);
  element.setAttribute("aria-hidden", "true");
  let shown: Vehicle | null = null,
    request = 0,
    timer = 0;
  // Fetch the faces now, so the first badge does not appear in a fallback.
  const ready = Promise.all(
    [KICKER, ...Object.values(FACES)].map((f) =>
      document.fonts.load(f).catch(() => []),
    ),
  );

  function hide() {
    clearTimeout(timer);
    element.classList.remove("on");
  }
  async function show(car: Vehicle) {
    const badge = badgeOf(car.userData),
      ticket = ++request;
    hide();
    // A face that is slow to arrive should not hold the badge back for long.
    await Promise.race([ready, new Promise((r) => setTimeout(r, 400))]);
    if (ticket !== request) return;
    maker.textContent = badge.maker;
    name.textContent = badge.name;
    element.dataset.face = badge.face;
    // Restart the entrance even if the last badge is still fading.
    void element.offsetWidth;
    element.classList.add("on");
    timer = window.setTimeout(hide, SHOWN * 1000);
  }

  /** Call every frame with the vehicle the player is in, or null. */
  return (active: Vehicle | null) => {
    if (active === shown) return;
    shown = active;
    if (active) void show(active);
    else {
      request++;
      hide();
    }
  };
}
