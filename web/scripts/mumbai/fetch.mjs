// Download the open map data for the Mumbai bake. Run from web/:
//   node scripts/mumbai/fetch.mjs [cache directory]
// Elevation: Terrain Tiles on AWS (SRTM). Everything else: OpenStreetMap,
// through the public Overpass servers, which are often busy; the script waits
// and retries. Files already in the cache are kept.
import fs from "node:fs";
import path from "node:path";

const out = process.argv[2] ?? "scripts/source/mumbai";
const BOX = { south: 18.87, west: 72.74, north: 19.31, east: 73.02 };
const ZOOM = 13;
const SERVERS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];
const wait = (s) => new Promise((done) => setTimeout(done, s * 1000));
const headers = { "User-Agent": "terrain-bake/1.0" };
fs.mkdirSync(path.join(out, "dem"), { recursive: true });

const b = `(${BOX.south},${BOX.west},${BOX.north},${BOX.east})`;
const areas = (filter) => `way${filter}${b};relation${filter}${b};`;
const QUERIES = {
  coast: `way[natural=coastline]${b};out geom;`,
  roads: `way[highway~"^(motorway|trunk|primary|secondary)$"]${b};out geom;`,
  // The old city round the Fort has too few larger streets to read as one.
  tertiary: `way[highway=tertiary](18.895,72.805,18.958,72.86);out geom;`,
  places: `node[place~"^(suburb|town|city|quarter|neighbourhood)$"]${b};out;`,
  rail: `(way[railway~"^(rail|subway|monorail)$"][!service]${b};way[aeroway=runway]${b};);out geom;`,
  green:
    "(" +
    areas("[landuse=forest]") +
    areas('[natural~"^(wood|water|wetland|beach)$"]') +
    areas('[leisure~"^(park|nature_reserve|golf_course)$"]') +
    `relation[boundary=national_park]${b};);out geom;`,
};

async function overpass(name, query) {
  const file = path.join(out, name + ".json");
  if (fs.existsSync(file)) return;
  for (let attempt = 0; attempt < 8; attempt++) {
    const res = await fetch(SERVERS[attempt % SERVERS.length], {
      method: "POST",
      headers,
      body: new URLSearchParams({
        data: `[out:json][timeout:180];${query}`,
      }),
    }).catch(() => null);
    const data = res?.ok ? await res.json().catch(() => null) : null;
    // Overpass reports a timeout as a remark on a 200 response.
    if (data?.elements && !data.remark) {
      fs.writeFileSync(file, JSON.stringify(data));
      console.log(name, data.elements.length);
      return;
    }
    console.log(name, "busy, retrying");
    await wait(Math.min(120, 10 * 2 ** attempt));
  }
  throw new Error("Could not fetch " + name);
}

const n = 2 ** ZOOM;
const column = (lon) => Math.floor(((lon + 180) / 360) * n);
const row = (lat) => {
  const r = (lat * Math.PI) / 180;
  return Math.floor(((1 - Math.asinh(Math.tan(r)) / Math.PI) / 2) * n);
};
for (let x = column(BOX.west); x <= column(BOX.east); x++)
  for (let y = row(BOX.north); y <= row(BOX.south); y++) {
    const file = path.join(out, "dem", `${ZOOM}_${x}_${y}.png`);
    if (fs.existsSync(file)) continue;
    const res = await fetch(
      `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${ZOOM}/${x}/${y}.png`,
      { headers },
    );
    if (!res.ok) throw new Error(`Elevation tile ${x},${y}: ${res.status}`);
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
for (const [name, query] of Object.entries(QUERIES))
  await overpass(name, query);
