# threejs-next-game-component

A monorepo starter for building a Three.js game as a reusable Next.js-friendly component that can later be embedded into another website.

## Structure

- `apps/demo` — Next.js demo host app
- `packages/game-component` — reusable React/Three.js game component

## Goals

- Build the game once as a reusable component
- Test it inside a local Next.js app
- Later export/embed it into another site
- Avoid browser localStorage / IndexedDB by default to keep disk usage near-zero on the Mac mini

## Getting started

```bash
npm install
npm run dev
```

Open `http://localhost:3000`

## Next steps

- Add your actual game loop and mechanics in `packages/game-component`
- Decide your embed strategy:
  - npm package consumed by another Next.js app
  - iframe embed
  - custom element/web component wrapper

## Suggested stack

- Next.js
- React Three Fiber
- Drei
- Zustand (in-memory only for game state)
- Tailwind optional for host UI

## Storage policy

This starter intentionally avoids persistent browser storage by default:

- no `localStorage`
- no `sessionStorage`
- no IndexedDB
- no filesystem caching logic

State should stay in memory unless you explicitly choose a remote backend or a user-export flow.

If we later need saves, preferred options are:
- remote database / API
- explicit JSON export/import
- URL-state for tiny sharable configs
