// The search box of the city map (city-map.ts). With nothing typed it lists the
// landmarks by distance. searchMap() ranks what matches: the start of a name
// first, then initials and other words, then anywhere in it. Only when nothing
// matches does it forgive a typing mistake.

import type { XZ } from "../types/vehicles.ts";
import { fmtDist } from "./map-marks.ts";

export interface Sought extends XZ {
  name: string;
  /** The pin it has on the map. A neighbourhood has none. */
  code?: string;
}

// What else people call them.
const ALIASES: Record<string, string[]> = {
  "Chhatrapati Shivaji Maharaj Terminus": ["CST", "VT", "Victoria Terminus"],
  "Mumbai Airport · Terminal 1": ["T1", "Domestic Airport"],
  "Mumbai Airport · Terminal 2": ["T2", "International Airport"],
  "Kanheri Caves": ["Sanjay Gandhi National Park"],
  Gateway: ["Gateway of India", "Apollo Bunder"],
  Chowpatty: ["Girgaum Chowpatty", "Marine Drive"],
  "Sea Link": ["Bandra Worli Sea Link"],
};

/** Lower case words without accents or punctuation. */
const fold = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();

/** Fewest letters to add, drop or change to make `typed` the start of `word`. */
function slips(typed: string, word: string) {
  let row = Array.from({ length: word.length + 1 }, (_, i) => i);
  for (let i = 1; i <= typed.length; i++) {
    const next = [i];
    for (let j = 1; j <= word.length; j++)
      next[j] = Math.min(
        row[j] + 1,
        next[j - 1] + 1,
        row[j - 1] + (typed[i - 1] === word[j - 1] ? 0 : 1),
      );
    row = next;
  }
  return Math.min(...row);
}

/** How well a folded name answers a folded query, from 0, or null. */
function rank(query: string, name: string) {
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  const words = name.split(" "),
    typed = query.split(" "),
    solid = query.replaceAll(" ", "");
  if (
    solid.length > 1 &&
    words
      .map((w) => w[0])
      .join("")
      .startsWith(solid)
  )
    return 2;
  if (typed.every((t) => words.some((w) => w.startsWith(t)))) return 3;
  // Without the spaces, so that "sealink" finds the Sea Link.
  return name.replaceAll(" ", "").includes(solid) ? 4 : null;
}
function nearly(query: string, name: string) {
  const words = name.split(" "),
    typed = query.split(" ");
  // Of two as close, the one with fewer words left over.
  let total = 0.1 * Math.max(0, words.length - typed.length);
  for (const t of typed) {
    const least = Math.min(...words.map((w) => slips(t, w)));
    if (least > (t.length < 4 ? 0 : t.length < 7 ? 1 : 2)) return null;
    total += least;
  }
  return total;
}

/**
 * The places that answer to `query`, best first. Equal ones go landmarks first,
 * then by distance from `from`.
 */
export function searchMap<P extends Sought>(
  query: string,
  places: readonly P[],
  from: XZ,
): P[] {
  const q = fold(query);
  const metres = (p: P) => Math.hypot(p.x - from.x, p.z - from.z);
  const by = (score: (query: string, name: string) => number | null) =>
    places
      .flatMap((place) => {
        const scores = [place.name, ...(ALIASES[place.name] ?? [])].map(
          (name, i) => {
            const s = score(q, fold(name));
            // Its own name comes before another's alias.
            return s === null ? Infinity : s + (i ? 0.5 : 0);
          },
        );
        const best = Math.min(...scores);
        return best < Infinity ? [{ place, score: best }] : [];
      })
      .sort(
        (a, b) =>
          a.score - b.score ||
          Number(!a.place.code) - Number(!b.place.code) ||
          metres(a.place) - metres(b.place),
      )
      .map(({ place }) => place);
  if (!q) return by(() => 0).filter((p) => p.code);
  const found = by(rank);
  return found.length ? found : by(nearly);
}

export function createMapSearch({
  parent,
  places,
  from,
  onPick,
}: {
  parent: HTMLElement;
  places: () => Sought[];
  /** Where distances are measured from. */
  from: () => XZ;
  onPick: (place: Sought) => void;
}) {
  const root = document.createElement("div");
  root.className = "search";
  root.setAttribute("role", "search");
  root.innerHTML = `
    <label>
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="8.5" cy="8.5" r="5.5"/><path d="M13 13l5 5"/>
      </svg>
      <input type="text" role="combobox" placeholder="Search landmarks"
        aria-label="Search landmarks and neighbourhoods"
        aria-autocomplete="list" aria-expanded="false"
        aria-controls="map-found" autocomplete="off" autocapitalize="off"
        autocorrect="off" spellcheck="false" enterkeyhint="search" />
      <kbd>/</kbd>
    </label>
    <div class="found" hidden>
      <ul id="map-found" role="listbox" aria-label="Places"></ul>
      <p role="status"></p>
    </div>`;
  parent.append(root);
  const input = root.querySelector("input")!,
    panel = root.querySelector<HTMLElement>(".found")!,
    list = root.querySelector("ul")!,
    none = root.querySelector("p")!;
  let found: Sought[] = [],
    at = 0;

  /** Move the highlight, round from either end to the other. */
  function mark(i: number) {
    at = found.length ? (i + found.length) % found.length : 0;
    for (const [j, item] of [...list.children].entries())
      item.setAttribute("aria-selected", String(j === at));
    const item = list.children[at];
    item?.scrollIntoView({ block: "nearest" });
    if (item) input.setAttribute("aria-activedescendant", item.id);
    else input.removeAttribute("aria-activedescendant");
  }
  function search() {
    const here = from();
    found = searchMap(input.value, places(), here);
    list.replaceChildren(
      ...found.map((place, i) => {
        const item = document.createElement("li"),
          name = document.createElement("span"),
          far = document.createElement("small");
        item.id = "map-found-" + i;
        item.setAttribute("role", "option");
        item.classList.toggle("area", !place.code);
        name.textContent = place.name;
        far.textContent = fmtDist(
          Math.hypot(place.x - here.x, place.z - here.z),
        );
        item.append(document.createElement("i"), name, far);
        return item;
      }),
    );
    none.textContent = found.length
      ? ""
      : `Nothing called “${input.value.trim()}” on the map`;
    list.scrollTop = 0;
    mark(0);
  }
  function unfold(on: boolean) {
    panel.hidden = !on;
    input.setAttribute("aria-expanded", String(on));
    if (on) search();
  }
  function pick(place: Sought | undefined) {
    if (!place) return;
    reset();
    onPick(place);
  }
  function reset() {
    input.value = "";
    input.blur();
    unfold(false);
  }

  input.addEventListener("focus", () => unfold(true));
  input.addEventListener("blur", () => unfold(false));
  input.addEventListener("input", search);
  input.addEventListener("keydown", (e) => {
    // Letters are typed here, and mean nothing to the map or the game.
    e.stopPropagation();
    if (e.isComposing) return;
    if (e.key === "ArrowDown") mark(at + 1);
    else if (e.key === "ArrowUp") mark(at - 1);
    else if (e.key === "Enter") pick(found[at]);
    else if (e.key === "Escape") {
      // The first clears what was typed, the next leaves the box.
      if (input.value) {
        input.value = "";
        search();
      } else input.blur();
    } else return;
    e.preventDefault();
  });
  // The game cancels every press that reaches the window, and with it the focus.
  root.addEventListener("pointerdown", (e) => e.stopPropagation());
  // Pressing the list must not take the focus, which would fold it away before
  // the click lands.
  panel.addEventListener("mousedown", (e) => e.preventDefault());
  list.addEventListener("click", (e) => {
    const item = (e.target as Element).closest("li");
    if (item) pick(found[[...list.children].indexOf(item)]);
  });
  list.addEventListener("pointermove", (e) => {
    const item = (e.target as Element).closest("li");
    const i = item ? [...list.children].indexOf(item) : at;
    if (i !== at) mark(i);
  });

  // What a phone's own keyboard leaves of the screen, for the length of the list.
  visualViewport?.addEventListener("resize", () =>
    root.style.setProperty("--seen", visualViewport!.height + "px"),
  );

  return {
    /** True while it has the keyboard. */
    get open() {
      return !panel.hidden;
    },
    focus: () => input.focus(),
    leave: () => input.blur(),
    reset,
  };
}
