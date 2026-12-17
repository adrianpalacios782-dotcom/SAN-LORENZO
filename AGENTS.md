# AGENTS.md

## Project
- Single-page Vite 8 + React 19 + TypeScript app (`type: module`): immersive 3D/VR tour of Casa del Moto Méndez ("Huella Chapaca", San Lorenzo, Tarija). UI copy is Spanish — keep new user-facing strings in Spanish.
- No lint, test, or CI config exists. `package.json` scripts are the only command source of truth.

## Commands (repo root)
- Install: `pnpm install` (only `pnpm-lock.yaml` is tracked). `node_modules` is pnpm-managed (`.pnpm/`, `.modules.yaml`); avoid `npm install` (it reshuffles the tree). `npm run <script>` works fine against it.
- Dev: `npm run dev`. Phone/VR testing needs `npm run dev -- --host --open` (what `iniciar-dev.sh` does; `.bat` wrappers for Windows).
- Build (typecheck + bundle): `npm run build` → `tsc -b && vite build` → `dist/`. Preview: `npm run preview -- --host`.
- `iniciar-dev.sh` (Linux, re-opens in a terminal on double-click) and `*.bat` (Windows) are convenience wrappers; the `.sh` installs deps with pnpm if `node_modules` is missing, chmods `node_modules/.bin`, then runs `npm run dev -- --host --open`.

## Typecheck gotchas (dev server will not catch these)
- `tsconfig.app.json` enables `strict`, `noUnusedLocals`, `noUnusedParameters`, and `verbatimModuleSyntax`: unused vars/params fail `npm run build`, and type-only imports must use `import type { X }`.

## Architecture
- Entry: `index.html` → `src/main.tsx` → `src/App.tsx` → `src/components/MotoMendezVR.tsx`. All UI state (space, past mode, loading, hotspot modal, gyro, XR, narration) lives in that single component.
- Content source of truth: `src/data/motoMendezSpaces.ts` — `SpaceId` union (7 rooms), nav graph, hotspots, guide cues, panorama config, model candidates. Room/copy/hotspot/asset work starts here.
- 3D engine: `src/components/moto-mendez/engine.ts` is an imperative class, not React, and is loaded via dynamic `import()` from `MotoMendezVR.tsx` (keep that boundary so Three stays out of the initial bundle). It owns renderer, camera, label DOM (written per frame) and listeners; keep per-frame updates out of React state.
- The engine renders **on demand**: `tick()` only draws when there is input/inertia, a past transition, `dirty` is set, or immersive mode is active. Any new scene/camera/material mutation must call `invalidate()` (or it won't redraw). Idle freezes shader grain, past dust and nav-ring pulse by design.
- DPR is capped automatically (1.5 touch/mobile, 2 desktop, 1 cardboard/XR) via `maxDpr`/`applyPixelRatio()`; don't hardcode `setPixelRatio`.
- Narration: `useGuideNarration.ts` HEAD-probes the room MP3 only when `guide.audio` is non-empty (currently empty in all rooms → direct `speechSynthesis` es-ES fallback), and drives subtitles from `guide.cues`. The hook lives inside `GuidePlayer` (always mounted, `forwardRef` handle `play()`); keep it there so the tour doesn't re-render on each narration tick.

## Engine conventions that surprise
- Models are probed at runtime by HEAD `<base>.spz` → `.ply` → `.glb` (cached in `existsCache`) **only when `MODELS_ENABLED` is `true`** in `src/data/motoMendezSpaces.ts` (currently `false`, so there are no `/models/` requests). When uploading models to `public/models/moto-mendez/`, flip the flag.
- Textures are loaded with `new Image()` + `img.decode()` and a plain `THREE.Texture`; anisotropy is capped at 4 on touch devices and 8 on desktop.
- Without a model it builds a photo panorama from the still image: `panorama.hfov/floorRatio/ceilingRatio/radius/initialYaw/initialPitch` control framing. Fix framing there, not by editing the photo.
- Splats from OpenCV-style generators arrive inverted; `SPLAT_DEFAULT` applies `rotation: [Math.PI, 0, 0]`. Per-room overrides go in `modelTransform`.
- Past mode ("Viajar al pasado") tries `*-1820.spz|ply|glb`, otherwise sepia-filters the present scene; `past.lighting` selects candle vs daylight shader.
- Hotspots use normalized photo space (`u`,`v` 0..1, origin top-left); `position3d` overrides them once a real model exists.

## Styling & assets
- Tailwind v4 with no `tailwind.config.js`: design tokens are `@theme` variables in `src/index.css` (e.g. `--color-vino-700`), alongside hand-written `.glass` and animation classes. Add colors and fonts there.
- Assets are absolute web paths under `public/` (`/images/moto-mendez/`, `/models/moto-mendez/`, `/audio/moto-mendez/`). `vite.config.ts` sets `assetsInclude` for `spz/ply/glb` and `chunkSizeWarningLimit: 1500`, which hides large-bundle warnings. Favicon is `public/favicon.png` (64×64). Google Fonts load non-blocking (`media="print"` + `onload`).
- `public/images/moto-mendez/` holds the room and gallery photos as WebP (~1.2 MB total) and is used directly as WebGL textures. Keep new photos as compressed WebP; `OPTIMIZACIONES.md` holds the prioritized perf backlog. `vercel.json` sets cache headers for the Vercel prototype deployment.
- `.env*` is gitignored except `.env.example`; any `VITE_` variable is bundled publicly.
