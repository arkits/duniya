// Uniform spatial hash for point-like actors (pedestrians) on the XZ plane.
//
//   const grid = createGrid(4);
//   grid.clear(); grid.insert(item, x, z); ...
//   grid.query(minX, minZ, maxX, maxZ, (item) => { ... });  // return false to stop
//
// Rebuilt every frame from the actors near the player; queries visit each
// item at most once.

export function createGrid<T>(cell = 4) {
  const cells = new Map<number, T[]>();
  const pool: T[][] = [];
  let used = 0;
  // Exact for |i|, |j| < 32768 cells (±131 km at 4 m), so no two cells share a list.
  const key = (i: number, j: number) => (i + 32768) * 65536 + (j + 32768);
  return {
    clear() {
      for (const list of cells.values()) {
        list.length = 0;
        pool.push(list);
      }
      cells.clear();
      used = 0;
    },
    insert(item: T, x: number, z: number) {
      const k = key(Math.floor(x / cell), Math.floor(z / cell));
      let list = cells.get(k);
      if (!list) cells.set(k, (list = pool.pop() ?? []));
      list.push(item);
      used++;
    },
    get size() {
      return used;
    },
    query(
      minX: number,
      minZ: number,
      maxX: number,
      maxZ: number,
      fn: (item: T) => unknown,
    ) {
      const i0 = Math.floor(minX / cell),
        i1 = Math.floor(maxX / cell),
        j0 = Math.floor(minZ / cell),
        j1 = Math.floor(maxZ / cell);
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const list = cells.get(key(i, j));
          if (!list) continue;
          for (const item of list) if (fn(item) === false) return;
        }
    },
  };
}
