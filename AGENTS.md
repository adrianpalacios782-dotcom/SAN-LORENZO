# AGENTS.md

## Project
- Single-page Vite 8 + React 19 + TypeScript app (`type: module`): immersive 3D/VR tour of Casa del Moto Méndez ("Huella Chapaca", San Lorenzo, Tarija). UI copy is Spanish — keep new user-facing strings in Spanish.
- No lint, test, or CI config exists. `package.json` scripts are the only command source of truth.

## Commands (repo root)
- Install: `pnpm install` (only `pnpm-lock.yaml` is tracked). `node_modules` is pnpm-managed (`.pnpm/`, `.modules.yaml`); avoid `npm install` (it reshuffles the tree). `npm run <script>` works fine against it.
- Dev: `npm run dev`. Phone/VR testing needs `npm run dev -- --host --open` (what `iniciar-dev.sh` does; `.bat` wrappers for Windows).
- Build (typecheck + bundle): `npm run build` → `tsc -b && vite build` → `dist/`. Preview: `npm run preview -- --host`.
- `iniciar-dev.sh` (Linux, re-opens in a terminal on double-click) and `*.bat` (Windows) are convenience wrappers; the `.sh` installs deps if `node_modules` is missing (pnpm → corepack pnpm → npm), chmods `node_modules/.bin`, then runs `npm run dev -- --host --open`. The `.bat` scripts call `npm install` directly.
- Sharing/public URL: `iniciar-dev.sh`, `iniciar-dev.bat` (dev, port 5173) and `vista-previa-produccion.bat` (preview, port 4173) first launch `scripts/tunel.mjs --port <puerto>` in the background, print the public `https://*.trycloudflare.com` link, then start Vite with `--port <puerto> --strictPort`. The tunnel script downloads/caches `cloudflared` in `node_modules/.cache/huella-tunel` (falls back to `npx localtunnel`), writes the URL to `node_modules/.cache/huella-tunel/url.txt`, and exits when its parent launcher dies or the local server stops responding; the launchers also kill it on exit (`taskkill /T` on Windows). Disable with `TUNEL=0`; change port with `TUNEL_PORT=<puerto>` (also `--port` is passed to Vite).

## Typecheck gotchas (dev server will not catch these)
- `tsconfig.app.json` enables `strict`, `noUnusedLocals`, `noUnusedParameters`, and `verbatimModuleSyntax`: unused vars/params fail `npm run build`, and type-only imports must use `import type { X }`.

## Architecture
- Entry: `index.html` → `src/main.tsx` → `src/App.tsx` → `src/components/MotoMendezVR.tsx`. All UI state (space, past mode, loading, hotspot modal, gyro, XR, narration) lives in that single component. The on-screen movement stick (`Joystick`) is temporarily disabled via `JOYSTICK_ENABLED = false` in that file.
- Content source of truth: `src/data/motoMendezSpaces.ts` — `SpaceId` union (7 rooms), nav graph, hotspots, guide cues, panorama config, model candidates. Room/copy/hotspot/asset work starts here.
- 3D engine: `src/components/moto-mendez/engine.ts` is an imperative class, not React, and is loaded via dynamic `import()` from `MotoMendezVR.tsx` (keep that boundary so Three stays out of the initial bundle). It owns renderer, camera, label DOM (written per frame) and listeners; keep per-frame updates out of React state.
- The engine renders **on demand**: `tick()` only draws when there is input/inertia, a past transition, `dirty` is set, or immersive mode is active. Any new scene/camera/material mutation must call `invalidate()` (or it won't redraw). Idle freezes shader grain, past dust and nav-ring pulse by design.
- DPR is capped automatically (1.5 touch/mobile, 2 desktop, 1 cardboard/XR) via `maxDpr`/`applyPixelRatio()`; don't hardcode `setPixelRatio`.
- Touch/low-RAM detection (`isTouch`, `isLowMem`) also picks lower geometry segment counts, `imageMobile`, disabled MSAA (`antialias: !isLowMem`) and a 2048px texture cap (4096px desktop). `loadSpace()` is progressive: it paints `imageMobile` first and then calls `upgradePanoTexture()` to swap the main material's `map` to `space.image` (skipped when both URLs are equal). Neighbor preloading waits for `setPreloadEnabled(true)` and only fetches the light `imageMobile` previews.
- Textures load via `createImageBitmap` off the main thread (`fetch` → blob → optional `resizeWidth/Height`); `imageOrientation: 'flipY'` is required because Three ignores `texture.flipY` for ImageBitmap. Fallback is `Image()` + `decode()`. `sceneUrls` protects textures used by the active `spaceGroup` from LRU eviction (evicting them before `clearSpace()` caused a disposed-texture flash during room changes); cache cap is 2 (low-mem) / 3 desktop, and the replaced preview texture is dropped after the high-res swap.
- Narration: `useGuideNarration.ts` HEAD-probes the room MP3 only when `guide.audio` is non-empty (currently empty in all rooms → direct `speechSynthesis` es-ES fallback), and drives subtitles from `guide.cues` (cues without `start` are spread proportionally over audio duration; `start` gives exact sync). The hook lives inside `GuidePlayer` (always mounted, `forwardRef` handle `play()`); keep it there so the tour doesn't re-render on each narration tick.

## Engine conventions that surprise
- Models are probed at runtime by HEAD `<base>.spz` → `.ply` → `.glb` (cached in `existsCache`) **only when `MODELS_ENABLED` is `true`** in `src/data/motoMendezSpaces.ts` (currently `false`, so there are no `/models/` requests). Expected filenames per room are documented in `public/models/moto-mendez/README.md`; when uploading models, flip the flag.
- Anisotropy is capped at 4 on touch devices and 8 on desktop. The past/sepia shader block is skipped while `uPast == 0`; for cylindrical loops (`hfov >= 359.5`) the blurred backdrop sphere is omitted.
- Without a model the engine builds a photo-based backdrop from `space.image` (or `imageMobile`), with three modes selected in `panorama`:
  - `cylindrical: true` — curved cylindrical wall at `radius` (most rooms use `radius: 20`, `hfov` 175–270°; `hfov >= 359.5` becomes a seamless 360° loop). `initialYaw/initialPitch` set the starting view; `isLoop`/`hfov` also drive camera yaw/pitch clamping and FOV limits.
  - classic photo dome — `hfov/floorRatio/ceilingRatio/radius/initialYaw/initialPitch` (used by zaguán and balcón; projection code near the top of `engine.ts`).
  - `equirectangular: true` — true 2:1 equirectangular sphere.
  Fix framing in `panorama`, not by editing the photo.
- Splats from OpenCV-style generators arrive inverted; `SPLAT_DEFAULT` (defined in `motoMendezSpaces.ts`) applies `rotation: [Math.PI, 0, 0]`. Per-room overrides go in `modelTransform`.
- Past mode ("Viajar al pasado") tries `*-1820.spz|ply|glb`, otherwise sepia-filters the present scene; `past.lighting` selects candle vs daylight shader.
- Hotspots use normalized photo space (`u`,`v` 0..1, origin top-left); `position3d` overrides them once a real model exists.

## Styling & assets
- Tailwind v4 with no `tailwind.config.js`: design tokens are `@theme` variables in `src/index.css` (e.g. `--color-vino-700`), alongside hand-written `.glass` and animation classes. Add colors and fonts there.
- Assets are absolute web paths under `public/` (`/images/moto-mendez/`, `/models/moto-mendez/`, `/audio/moto-mendez/`). `vite.config.ts` sets `assetsInclude` for `spz/ply/glb` and `chunkSizeWarningLimit: 1500`, which hides large-bundle warnings. Favicon is `public/favicon.png` (64×64). Google Fonts load non-blocking (`media="print"` + `onload`).
- `public/images/moto-mendez/` (~5.7 MB total): all photos are WebP. Room backdrops are `*-360.webp` (≤4096px wide) with a lighter `*-360-m.webp` mobile variant (≤2048px, referenced via `imageMobile`); square map thumbnails remain small JPGs in `thumbs/`; hotspot/gallery photos are WebP capped at 900px (q75) since they render in a `max-w-md` card. The intro uses responsive `intro-fachada-s/m.webp` + `intro-fachada.webp` (960/1280/1920w) with matching `imagesrcset` preload in `index.html`. Keep masters outside `public/` — never ship 6K JPGs; add both variants when adding a room. `public/models/moto-mendez/` and `public/audio/moto-mendez/` only ship READMEs today.
- `vercel.json` (Vercel prototype deploy) caches `/assets` immutable and `/images`, `/models`, `/fonts`, `/audio` for 30 days, and rewrites unknown paths to `index.html` (excluding those asset prefixes and `/favicon*`).
- `.env*` is gitignored except `.env.example`; any `VITE_` variable is bundled publicly.
