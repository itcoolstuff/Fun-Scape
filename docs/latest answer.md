# Latest Answer Log

## Entry 1 — 2026-12-07

### User Prompt
> Dont change anything yet. Why the 3d toirndonesnt work

### Assistant Response
No files were changed. Looking through the 3D tour implementation (`TourViewport3D.tsx`, `tourProps.ts`, `tourMaterials.ts`, and `BarcodeTourStudio.tsx`), here are the specific bugs causing the 3D tour to fail or break depending on what you are seeing:

1. **WebGL crash or context loss on startup (`TourViewport3D.tsx`)**
   - Before creating the Three.js renderer, the component spins up a temporary WebGL2 probe canvas and forces `loseContext()`, and React `StrictMode` runs this setup twice on mount (creating 4 WebGL contexts in quick succession).
   - `new THREE.WebGLRenderer(...)` has **no `try/catch` or fallback**, so if the browser/iframe blocks WebGL2 or hits the active context limit, the whole viewer crashes into the error boundary.
   - If the browser falls back to software WebGL, `afterDraw` throttles the loop with `setTimeout(..., 80)` (~10 FPS) and calls `gl.fenceSync(...)`, which throws if a WebGL2 context isn't available.

2. **Blank white / frozen sphere & broken scene switching (`TourViewport3D.tsx`)**
   - The 360° sphere starts with a solid white `MeshBasicMaterial` (`color: 0xffffff`) and no texture until the image finishes loading into an offscreen 2048×1024 canvas. There is **no `img.onerror` handler**, so if an image fails or hits a CORS issue, the viewport stays stuck white/blank.
   - On initial mount, both the main `useEffect` and the `[activeScene]` `useEffect` fire `loadSceneMediaAndHotspots`, canceling the first load mid-flight.
   - When switching rooms, `cleanupMedia()` disposes the active GPU texture **without clearing `sphereMat.map`**, leaving a disposed texture bound until the next image finishes loading.

3. **Container sizing bug (`TourViewport3D.tsx`)**
   - If the viewport container measures `0` width/height during initial layout, it falls back to `320×320` (`aspect = 1`) and only listens to `window.resize` (there is no `ResizeObserver`), which can distort the 3D view and misalign hotspot labels.

4. **Uploaded barcode photos & 360° videos don't work properly (`BarcodeTourStudio.tsx` & `TourViewport3D.tsx`)**
   - Uploading a local photo or video only creates a temporary `blob:` URL for preview; publishing overwrites `mediaUrl` with one of the built-in static preset photos instead of your uploaded media.
   - For video scenes, `video.crossOrigin = 'anonymous'` is set **after** `video.src` (and applied to `blob:` URLs), with no video load/error handling, which can leave `VideoTexture` black.

What exact behavior are you seeing on screen (e.g., a black/white screen, a "Something went wrong" error, dragging/hotspots not responding, or uploaded barcode photos/videos not appearing)? Once you confirm, I can fix these right away.

---

## Entry 2 — 2026-12-07T21:59:28-08:00

### User Prompt
> No bug catching features yet so here, create docs/latest answer.md and add your previous prompt and your latest for this time
>  Later, after your next reply. You will resume on writing your latest reply there. R

### Assistant Response
Created `docs/latest answer.md` with the previous prompt and response as well as this latest prompt and response, leaving all application and bug-catching code untouched. I will continue updating `docs/latest answer.md` with each subsequent prompt and reply.
