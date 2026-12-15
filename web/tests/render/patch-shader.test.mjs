import test from "node:test";
import assert from "node:assert/strict";
import { ShaderLib } from "three";
import { patchShader } from "../../src/render/patch-shader.ts";

test("edits are applied in order, each to the first match", () => {
  assert.equal(patchShader("a b a", ["a", "c"], ["c b", "d"]), "d a");
  assert.equal(
    patchShader("x = 1;", [/x = (\d)/, (_, n) => "y = " + n]),
    "y = 1;",
  );
});

test("text that three no longer has is an error, not a silent no-op", () => {
  const { vertexShader } = ShaderLib.standard;
  const begin = "#include <begin_vertex>";
  assert.match(
    patchShader(vertexShader, [begin, begin + "\nmoved();"]),
    /moved\(\);/,
  );
  assert.throws(
    () => patchShader(vertexShader, ["#include <gone_vertex>", ""]),
    /gone_vertex/,
  );
});
