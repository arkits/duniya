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

- Write new modules in `.ts`, and convert a `.js` file when you change much of
  it. Import with the real extension (`./grid.ts`). Types are stripped, never
  compiled, so no enums, namespaces or parameter properties.
- `npm run typecheck` runs twice: loosely over all of `web/src`, reading JSDoc
  in `.js` files, and strictly over the `.ts` files. Both must be clean.
- Shared types for vehicles and traffic are in `web/src/types/vehicles.ts`.

## Rendering

- Edit three's shaders with `patchShader` (`web/src/render/patch-shader.ts`),
  not `String.replace`, which does nothing when the text is missing.
