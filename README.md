# Duniya

Duniya is a third-person game set in a fictional Mumbai. The repository holds two versions of it.

| Folder | What it is |
| --- | --- |
| [`web/`](web/README.md) | The main game, built with Three.js and Vite and playable in the browser. It includes driving, fares, traffic, both playable characters and the boss arenas. |
| [`unreal/`](unreal/README.md) | An Unreal Engine 5.9 port of the city for Windows. Its map is baked from the web game's world generators. |

## Quick start

```sh
npm ci          # installs both workspaces
npm run dev     # web game on http://localhost:5173
npm run test:unit
```

Run `npm run build` to build the static site into `web/dist`, which is what Vercel deploys. The Unreal port starts with `unreal/Play.cmd`. See its README for the requirements.

`npm ci` also turns on a pre-commit hook (`.githooks/pre-commit`) that lints, runs the unit tests and builds the staged files. Skip it once with `git commit --no-verify`.

The two folders are npm workspaces, so they share a single `node_modules` and one copy of three.js.
