# Agent instructions

## Git

- When the task is to commit, commit and push to `main` in the same step.
- Commit only the files and hunks that belong to the task. Leave unrelated
  work in the tree uncommitted.

## JavaScript

- Lint with `npm run lint` (oxlint, `.oxlintrc.json`) and format the files you
  touch with `npx oxfmt <files>` (`.oxfmtrc.json`). Tests use `node:test`:
  `npm run test:unit`.
