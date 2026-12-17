// The gallery (Photos in the pause menu): every photo taken with P, newest
// first. Arrow keys move, Enter opens one, Esc steps back out. An open photo
// can be saved, copied, shared or deleted, and its details copied for a bug
// report.
import { detailsText, photoName } from "./photos.ts";
import type { Photo, PhotoStore } from "./photos.ts";

const when = (taken: number) =>
  new Date(taken).toLocaleString(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  });

/** Clipboards only take PNGs. */
async function toPng(image: Blob) {
  const bitmap = await createImageBitmap(image),
    canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0);
  bitmap.close();
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) =>
      blob ? resolve(blob) : reject(new Error("No picture")),
    ),
  );
}
const fileOf = (photo: Photo) =>
  new File([photo.image], photoName(photo), { type: photo.image.type });

/** Pure: where an arrow key goes in a grid, or the same place at its edge. */
export function gridStep(
  code: string,
  at: number,
  count: number,
  columns: number,
) {
  const step = {
    ArrowLeft: -1,
    ArrowRight: 1,
    ArrowUp: -columns,
    ArrowDown: columns,
  }[code];
  if (!step) return at;
  const next = at + step;
  if (next >= 0 && next < count) return next;
  // Down from above a short last row lands on its last photo.
  const lastRow = Math.floor((count - 1) / columns);
  return code === "ArrowDown" && Math.floor(at / columns) < lastRow
    ? count - 1
    : at;
}

export function createGallery({
  hud,
  store,
  onClose,
}: {
  hud: HTMLElement;
  store: PhotoStore;
  onClose: () => void;
}) {
  const root = document.createElement("div");
  root.id = "gallery";
  root.setAttribute("role", "dialog");
  root.setAttribute("aria-modal", "true");
  root.setAttribute("aria-label", "Photos");
  root.setAttribute("aria-hidden", "true");
  root.innerHTML = `
    <section class="all">
      <header>
        <h2>Photos</h2>
        <small></small>
        <button type="button" class="close" aria-label="Back">×</button>
      </header>
      <p class="empty" hidden></p>
      <div class="grid"></div>
    </section>
    <section class="one" hidden>
      <div class="picture">
        <img alt="" />
        <button type="button" data-do="newer" aria-label="Newer photo">‹</button>
        <button type="button" data-do="older" aria-label="Older photo">›</button>
      </div>
      <aside>
        <button type="button" class="close" data-do="back" aria-label="All photos">×</button>
        <h3></h3>
        <small></small>
        <nav>
          <button type="button" data-do="save">Save</button>
          <button type="button" data-do="share">Share</button>
          <button type="button" data-do="copy">Copy picture</button>
          <button type="button" data-do="details">Copy details</button>
          <button type="button" data-do="delete">Delete</button>
        </nav>
        <dl></dl>
      </aside>
    </section>`;
  hud.append(root);

  const find = <E extends HTMLElement = HTMLElement>(selector: string) =>
      root.querySelector(selector) as E,
    all = find(".all"),
    grid = find(".grid"),
    empty = find(".empty"),
    count = find(".all small"),
    one = find(".one"),
    picture = find<HTMLImageElement>(".picture img"),
    facts = find("dl"),
    action = (name: string) => find<HTMLButtonElement>(`[data-do="${name}"]`),
    remove = action("delete");
  const labels = new Map(
    Array.from(root.querySelectorAll<HTMLButtonElement>("nav button"), (b) => [
      b,
      b.textContent!,
    ]),
  );
  let open = false,
    photos: Photo[] = [],
    at = -1, // the open photo, or -1 for the grid
    urls: string[] = [], // of the thumbnails
    pictureUrl = "",
    visit = 0, // tells a late answer from the store that it is too late
    armed = false; // Delete was pressed once
  const timers = new Map<HTMLElement, ReturnType<typeof setTimeout>>();

  /** Show another label on a button for a while. */
  function say(button: HTMLButtonElement, text: string, ms: number) {
    button.textContent = text;
    clearTimeout(timers.get(button));
    timers.set(
      button,
      setTimeout(() => reset(button), ms),
    );
  }
  function reset(button: HTMLButtonElement) {
    clearTimeout(timers.get(button));
    button.textContent = labels.get(button)!;
    if (button === remove) {
      armed = false;
      remove.classList.remove("armed");
    }
  }

  const tiles = () => Array.from(grid.children) as HTMLElement[];
  function fill() {
    for (const url of urls) URL.revokeObjectURL(url);
    urls = photos.map((photo) => URL.createObjectURL(photo.thumb));
    grid.replaceChildren(
      ...photos.map((photo, i) => {
        const tile = document.createElement("button"),
          image = document.createElement("img"),
          label = document.createElement("span");
        tile.type = "button";
        image.src = urls[i];
        image.alt = "";
        label.textContent = photo.place;
        tile.title = when(photo.taken);
        tile.append(image, label);
        tile.addEventListener("click", () => view(i));
        return tile;
      }),
    );
    count.textContent = photos.length ? String(photos.length) : "";
    empty.hidden = photos.length > 0;
    empty.textContent = document.body.classList.contains("touch")
      ? "Nothing here yet. Tap Photo while you play."
      : "Nothing here yet. Press P while you play.";
  }
  function dropPicture() {
    if (pictureUrl) URL.revokeObjectURL(pictureUrl);
    pictureUrl = "";
    picture.removeAttribute("src");
  }
  function view(index: number) {
    const photo = photos[index];
    if (!photo) return;
    const entering = at < 0;
    at = index;
    dropPicture();
    for (const button of labels.keys()) reset(button);
    picture.src = pictureUrl = URL.createObjectURL(photo.image);
    picture.alt = "Photo of " + photo.place;
    find(".one h3").textContent = photo.place;
    find(".one small").textContent = when(photo.taken);
    facts.replaceChildren(
      ...[
        ["Picture", photo.width + " × " + photo.height],
        ...photo.details,
      ].map(([label, value]) => {
        const row = document.createElement("div"),
          term = document.createElement("dt"),
          fact = document.createElement("dd");
        term.textContent = label;
        fact.textContent = value;
        row.append(term, fact);
        return row;
      }),
    );
    action("newer").disabled = index === 0;
    action("older").disabled = index === photos.length - 1;
    action("share").hidden = !navigator.canShare?.({ files: [fileOf(photo)] });
    action("copy").hidden = !(
      globalThis.ClipboardItem && navigator.clipboard?.write
    );
    action("details").hidden = !navigator.clipboard;
    one.hidden = false;
    all.inert = true;
    if (entering) action("save").focus({ preventScroll: true });
  }
  function back() {
    const from = at;
    at = -1;
    for (const button of labels.keys()) reset(button);
    one.hidden = true;
    all.inert = false;
    dropPicture();
    (tiles()[from] ?? find(".all .close")).focus();
  }

  async function copy(button: HTMLButtonElement, write: () => Promise<void>) {
    try {
      await write();
      say(button, "Copied", 1600);
    } catch (e) {
      console.warn("Could not copy", e);
      say(button, "Couldn’t copy", 2400);
    }
  }
  async function act(name?: string) {
    const photo = photos[at];
    if (!photo) return;
    if (name === "back") back();
    else if (name === "newer") view(at - 1);
    else if (name === "older") view(at + 1);
    else if (name === "save") {
      const link = document.createElement("a");
      link.href = pictureUrl;
      link.download = photoName(photo);
      link.click();
    } else if (name === "share") {
      try {
        await navigator.share({ files: [fileOf(photo)] });
      } catch (e) {
        if ((e as Error).name === "AbortError") return; // thought better of it
        console.warn("Could not share", e);
        say(action("share"), "Couldn’t share", 2400);
      }
    } else if (name === "copy")
      // Safari wants the write to start in the click, so it gets a promise.
      await copy(action("copy"), () =>
        navigator.clipboard.write([
          new ClipboardItem({ "image/png": toPng(photo.image) }),
        ]),
      );
    else if (name === "details")
      await copy(action("details"), () =>
        navigator.clipboard.writeText(detailsText(photo)),
      );
    else if (name === "delete") await discard(photo);
  }
  async function discard(photo: Photo) {
    if (!armed) {
      armed = true;
      remove.classList.add("armed");
      return say(remove, "Press again to delete", 3000);
    }
    reset(remove);
    const now = visit;
    try {
      await store.remove(photo.id);
    } catch (e) {
      console.warn("Could not delete", e);
      return say(remove, "Couldn’t delete", 2400);
    }
    if (now !== visit) return;
    const gone = photos.indexOf(photo),
      shown = at;
    photos = photos.filter((p) => p !== photo);
    fill();
    if (shown < 0) return;
    // Move on to the next older one, if any are left.
    const next = shown > gone ? shown - 1 : shown;
    if (photos.length) view(Math.min(next, photos.length - 1));
    else back();
  }

  root.addEventListener("click", (e) => {
    const name = (e.target as Element).closest<HTMLElement>("[data-do]")
      ?.dataset.do;
    if (name) void act(name);
  });
  find(".all .close").addEventListener("click", hide);
  // Nothing in here may reach the game behind it.
  for (const type of ["pointerdown", "mousedown"])
    root.addEventListener(type, (e) => e.stopPropagation());

  async function show() {
    if (open) return;
    open = true;
    const now = ++visit;
    root.classList.add("open");
    root.setAttribute("aria-hidden", "false");
    find(".all .close").focus({ preventScroll: true });
    let found: Photo[] = [],
      failed = false;
    try {
      found = await store.all();
    } catch (e) {
      console.warn("Could not read the photos", e);
      failed = true;
    }
    if (now !== visit) return;
    photos = found;
    fill();
    if (failed) empty.textContent = "The browser could not open your photos.";
    grid.scrollTop = 0;
    tiles()[0]?.focus({ preventScroll: true });
  }
  function hide() {
    if (!open) return;
    open = false;
    visit++;
    at = -1;
    for (const button of labels.keys()) reset(button);
    one.hidden = true;
    all.inert = false;
    dropPicture();
    for (const url of urls) URL.revokeObjectURL(url);
    urls = [];
    photos = [];
    grid.replaceChildren();
    root.classList.remove("open");
    root.setAttribute("aria-hidden", "true");
    onClose();
  }

  return {
    get open() {
      return open;
    },
    show,
    hide,
    /** Keyboard while it is up. Enter and Tab are the browser's. */
    key(e: KeyboardEvent) {
      if (e.code === "Escape" || (e.code === "KeyP" && !e.repeat)) {
        e.preventDefault();
        if (at >= 0) back();
        else hide();
      } else if (at >= 0) {
        if (e.code === "ArrowLeft") view(at - 1);
        else if (e.code === "ArrowRight") view(at + 1);
        else if (e.code === "Delete" || e.code === "Backspace") {
          e.preventDefault();
          if (!e.repeat) void act("delete");
        }
      } else if (e.code.startsWith("Arrow") && photos.length) {
        e.preventDefault();
        const all = tiles(),
          from = all.indexOf(document.activeElement as HTMLElement),
          columns = all.filter(
            (tile) => tile.offsetTop === all[0].offsetTop,
          ).length;
        all[from < 0 ? 0 : gridStep(e.code, from, all.length, columns)].focus();
      }
    },
  };
}
