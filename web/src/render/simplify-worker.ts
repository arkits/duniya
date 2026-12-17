import { ladder, simplify } from "./simplify.ts";
import type { Simpler } from "./simplify.ts";

// Strict content security policies can forbid WebAssembly: draw in full.
const run = <T>(work: Promise<T>) => work.catch(() => null);

onmessage = async ({ data }) => {
  const { id, indices, points, options, errors, looks } = data;
  const out = errors
    ? await run(ladder(indices, points, errors, looks))
    : await run(simplify(indices, points, options));
  const lists = errors ? (out as Simpler[] | null)?.map((s) => s.list) : [out];
  postMessage(
    { id, out },
    {
      transfer: (lists ?? []).flatMap((list) =>
        list ? [(list as Uint32Array<ArrayBuffer>).buffer] : [],
      ),
    },
  );
};
