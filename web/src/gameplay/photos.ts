// Photos of the game (P): the picture as drawn, without the HUD, and where and
// how it was taken. They are kept in IndexedDB, in this browser only. The
// gallery (gallery.ts) shows them.

/** Labels and values, such as ["Heading", "41°"]. */
export type PhotoDetails = [label: string, value: string][];
export interface Photo {
  id: number;
  taken: number; // ms since 1970
  place: string;
  width: number; // px
  height: number;
  image: Blob;
  thumb: Blob;
  details: PhotoDetails;
}
export type NewPhoto = Omit<Photo, "id">;

const TYPE = "image/jpeg";
const QUALITY = 0.95; // no visible artefacts, at a third of the size of a PNG
const THUMB = 480; // px wide
const NAME = "duniya",
  STORE = "photos";

const encode = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("No picture"))),
      TYPE,
      quality,
    ),
  );

/**
 * Copy what is on the canvas. Call it in the same task that drew the frame:
 * the browser clears a WebGL canvas afterwards.
 */
export async function takePhoto(
  canvas: HTMLCanvasElement,
  place: string,
  details: PhotoDetails,
): Promise<NewPhoto> {
  const { width, height } = canvas,
    small = document.createElement("canvas"),
    taken = Date.now();
  small.width = Math.min(THUMB, width);
  small.height = Math.max(1, Math.round((small.width * height) / width));
  small.getContext("2d")!.drawImage(canvas, 0, 0, small.width, small.height);
  // Both copies are made before the first await.
  const [image, thumb] = await Promise.all([
    encode(canvas, QUALITY),
    encode(small, 0.8),
  ]);
  return { taken, place, width, height, image, thumb, details };
}

/** Pure: a file name that sorts by time, such as duniya-fort-2026-12-17-065236.jpg */
export function photoName({ place, taken }: Pick<Photo, "place" | "taken">) {
  const slug = place
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const d = new Date(taken),
    two = (n: number) => String(n).padStart(2, "0"),
    date = [d.getFullYear(), two(d.getMonth() + 1), two(d.getDate())],
    time = two(d.getHours()) + two(d.getMinutes()) + two(d.getSeconds());
  return ["duniya", slug, ...date, time].filter(Boolean).join("-") + ".jpg";
}

/** Pure: the details as text, to paste into a bug report. */
export function detailsText(photo: Omit<Photo, "id" | "image" | "thumb">) {
  return [
    ["Place", photo.place],
    ["Taken", new Date(photo.taken).toISOString()],
    ["Picture", photo.width + " × " + photo.height],
    ...photo.details,
  ]
    .map(([label, value]) => label + ": " + value)
    .join("\n");
}

const settle = <R>(request: IDBRequest<R>) =>
  new Promise<R>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

/**
 * The photos taken so far. Where the browser blocks storage they last for this
 * visit. `add` rejects when the disk is full.
 */
export function createPhotoStore(
  idb: IDBFactory | undefined = globalThis.indexedDB,
) {
  const memory = new Map<number, Photo>();
  let nextId = 1,
    opened: Promise<IDBDatabase | null> | undefined;

  async function connect() {
    if (!idb) return null;
    try {
      const request = idb.open(NAME, 1);
      request.onupgradeneeded = () =>
        request.result.createObjectStore(STORE, {
          keyPath: "id",
          autoIncrement: true,
        });
      const db = await settle(request);
      // Safari drops connections of pages that were in the background.
      db.onclose = () => (opened = undefined);
      // Another tab is upgrading to a newer version of the game.
      db.onversionchange = () => {
        db.close();
        opened = undefined;
      };
      return db;
    } catch (e) {
      console.warn("Photos last for this visit only", e);
      return null;
    }
  }
  /** Resolves once the change is on disk. */
  async function change<R>(
    db: IDBDatabase,
    ask: (photos: IDBObjectStore) => IDBRequest<R>,
  ) {
    const work = db.transaction(STORE, "readwrite"),
      done = new Promise<void>((resolve, reject) => {
        work.oncomplete = () => resolve();
        work.onabort = () => reject(work.error);
      });
    const [result] = await Promise.all([
      settle(ask(work.objectStore(STORE))),
      done,
    ]);
    return result;
  }
  const open = () => (opened ??= connect());

  return {
    /** @returns the photo's id */
    async add(photo: NewPhoto): Promise<number> {
      const db = await open();
      if (db) return Number(await change(db, (photos) => photos.add(photo)));
      const id = nextId++;
      memory.set(id, { ...photo, id });
      return id;
    },
    /** Newest first. */
    async all(): Promise<Photo[]> {
      const db = await open();
      const photos: Photo[] = db
        ? await settle(db.transaction(STORE).objectStore(STORE).getAll())
        : [...memory.values()];
      return photos.sort((a, b) => b.taken - a.taken || b.id - a.id);
    },
    async remove(id: number) {
      const db = await open();
      if (db) await change(db, (photos) => photos.delete(id));
      else memory.delete(id);
    },
  };
}
export type PhotoStore = ReturnType<typeof createPhotoStore>;

/** The flash and the small print that slides in after a photo. */
export function createPhotoNotice(hud: HTMLElement) {
  const root = document.createElement("div");
  root.id = "photo";
  root.innerHTML = `<div class="flash"></div>
    <figure>
      <img alt="" hidden />
      <figcaption role="status"><b></b><span></span></figcaption>
    </figure>`;
  hud.append(root);
  const flash = root.querySelector<HTMLElement>(".flash")!,
    print = root.querySelector("figure")!,
    image = root.querySelector("img")!,
    title = root.querySelector("b")!,
    note = root.querySelector("span")!;
  let url = "",
    timer: ReturnType<typeof setTimeout> | undefined;
  return {
    flash() {
      flash.getAnimations().forEach((a) => a.cancel());
      flash.animate([{ opacity: 0.75 }, { opacity: 0 }], {
        duration: matchMedia("(prefers-reduced-motion: reduce)").matches
          ? 0
          : 320,
        easing: "ease-out",
      });
    },
    show(heading: string, text: string, thumb?: Blob) {
      if (url) URL.revokeObjectURL(url);
      url = thumb ? URL.createObjectURL(thumb) : "";
      image.hidden = !url;
      if (url) image.src = url;
      title.textContent = heading;
      note.textContent = text;
      print.classList.add("on");
      clearTimeout(timer);
      timer = setTimeout(() => print.classList.remove("on"), 2600);
    },
  };
}
