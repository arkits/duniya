import { simplify } from "./simplify.ts";

onmessage = async ({ data: { id, indices, points, options } }) => {
  let out = null;
  try {
    out = await simplify(indices, points, options);
  } catch {
    // Strict content security policies can forbid WebAssembly: draw in full.
  }
  postMessage({ id, out }, { transfer: out ? [out.buffer] : [] });
};
