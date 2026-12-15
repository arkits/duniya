// Edits to three's built-in shaders, from onBeforeCompile:
//
//   shader.vertexShader = patchShader(
//     shader.vertexShader,
//     ["#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y += 1.;"],
//   );
//
// Plain String.replace does nothing when the text is not there, so after a
// three.js update an effect would quietly vanish. This throws instead, in
// development and tests. In the published game it only logs: the player keeps
// a plainer surface rather than losing the game, and the browser tests, which
// fail on any logged error, still catch it.

/** Text to find, the first occurrence only, and what to put there. */
export type Edit = [
  find: string | RegExp,
  put: string | ((match: string, ...groups: any[]) => string),
];

const published = import.meta.env?.PROD ?? false;

export function patchShader(source: string, ...edits: Edit[]): string {
  for (const [find, put] of edits) {
    const there =
      typeof find === "string"
        ? source.includes(find)
        : source.search(find) >= 0;
    if (!there) {
      const problem = `Shader patch: ${String(find).slice(0, 120)} is not in the shader`;
      if (!published) throw new Error(problem);
      console.error(problem);
      continue;
    }
    // Either form of `put` is fine; the overloads of replace() want one.
    source = source.replace(find, put as string);
  }
  return source;
}
