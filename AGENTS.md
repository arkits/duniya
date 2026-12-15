# Agent instructions

## Git

- When the task is to commit, commit and push to `main` in the same step.
- Commit only the files and hunks that belong to the task. Leave unrelated
  work in the tree uncommitted.

## JavaScript

- Lint with `npm run lint` (oxlint, `.oxlintrc.json`) and format the files you
  touch with `npx oxfmt <files>` (`.oxfmtrc.json`). Tests use `node:test`:
  `npm run test:unit`.

## TypeScript

- All of `web/src` is TypeScript. Import with the real extension
  (`./grid.ts`). Types are stripped, never compiled, so no enums, namespaces or
  parameter properties.
- `npm run typecheck` checks `web/src` in strict mode and must be clean. Tests,
  labs and scripts are plain JavaScript and are not checked.
- Types shared between modules are in `web/src/types/`, with vehicles and
  traffic in `vehicles.ts`.

## Rendering

- Edit three's shaders with `patchShader` (`web/src/render/patch-shader.ts`),
  not `String.replace`, which does nothing when the text is missing.
