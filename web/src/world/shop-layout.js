// Clockwise numbering of bays on a block. Alternate the business and the sign
// independently. Both rendering and collision placement read this layout.
const sequence = [0, 1, 2, 3, 1, 0, 3, 2, 1, 3, 0, 2];
export function shopAt(i, j, k, l, rotation, u) {
  const bay =
    rotation === -Math.PI / 2
      ? l
      : rotation === Math.PI / 2
        ? 4 - l
        : rotation === 0
          ? k
          : 3 - k;
  const block = 3 * (j + 3) + i;
  const offset = ((rotation / Math.PI) * 2 + 2) * 3 + block * 5;
  return sequence[(offset + bay * 2 + (u > 0 ? 1 : 0)) % sequence.length];
}
