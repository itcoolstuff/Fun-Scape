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

---

## Entry 3 — 2026-12-07T22:35:00-08:00

### User Prompt
> Check latest_prompt.md

---

### 1. Files Inspected
- **Application & 3D Engine**: `src/App.tsx`, `src/main.tsx`, `src/components/TourViewport3D.tsx`, `src/three/tourMaterials.ts`, `src/three/tourProps.ts`, `src/components/BarcodeTourStudio.tsx`, `src/components/NearbyVenuesMap.tsx`, `src/components/EventsDirectory.tsx`, `src/components/ReservationModal.tsx`, `src/components/MyBookingsDrawer.tsx`, `src/components/ErrorBoundary.tsx`, `src/hooks/useAutocompleteSuggestions.ts`, `src/data/tourPresets.ts`, `src/types/venue.ts`, `src/firebase.ts`, `src/index.css`
- **Configuration & Security**: `package.json`, `vite.config.ts`, `tsconfig.json`, `eslint.config.js`, `index.html`, `.gitignore`, `.env.example`, `firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, `security_spec.md`, `firestore.rules.test.ts`

---

### 2. Original Problems & Actual Root Causes
1. **WebGL Context Exhaustion & Unhandled Initialization Failures (`src/components/TourViewport3D.tsx`)**:
   - **Root Cause**: A temporary WebGL2 probe canvas called `WEBGL_lose_context.loseContext()` on every mount; combined with React `StrictMode`, this spun up 4 WebGL2 contexts back-to-back. `new THREE.WebGLRenderer()` had no `try/catch` or availability fallback, crashing the app into `ErrorBoundary` when WebGL2 was blocked. Software-GL fallback `afterDraw()` also called `gl.fenceSync(...)` without checking function support.
2. **Blank White Sphere, Race Conditions & Disposed Texture Glitch (`src/components/TourViewport3D.tsx`, `src/three/tourMaterials.ts`)**:
   - **Root Cause**: `sphereMat` initialized as solid `0xffffff` with `fog: true` and `map: null`. Both the mount `useEffect` and `[activeScene]` `useEffect` invoked `loadSceneMediaAndHotspots`, canceling the first load mid-flight. `cleanupMedia()` disposed `activeTexture` without clearing `sphereMat.map` first, and image loading had no `onerror` handler or CORS origin guard.
3. **Missing `ResizeObserver` & Idle 20Hz React Churn (`src/components/TourViewport3D.tsx`, `src/three/tourProps.ts`)**:
   - **Root Cause**: Viewport dimensions fell back to `320×320` when initial layout width/height was `0` and never adapted without a window resize. `tick()` called React `setState` unconditionally at 20Hz, and the compass pedestal glass dome used `transmission: 0.88`, triggering an expensive extra full-scene render pass every frame.
4. **360° Video & Mobile Touch Failures (`src/components/TourViewport3D.tsx`)**:
   - **Root Cause**: `video.crossOrigin = 'anonymous'` was assigned *after* `video.src` (and applied to `blob:` URLs), lacked `loadeddata`/`error`/`play`/`pause` listeners and autoplay-rejection UI, lacked `touchAction: 'none'` for mobile dragging, and used a 2px drag threshold that swallowed touch taps on hotspots.
5. **Barcode Uploaded Media Discarded on Publish (`src/components/BarcodeTourStudio.tsx`, `src/App.tsx`, `src/firebase.ts`)**:
   - **Root Cause**: Uploading a photo/video only created an in-memory `blob:` URL, while `handlePublishToCloud` hardcoded `mediaUrl: PANORAMA_ASSETS[s.presetKey]` and `buildScenesFromTourRecord` prioritized preset assets ahead of `s.mediaUrl`.
6. **Firestore Rules & Client Security Gaps (`firestore.rules`, client components)**:
   - **Root Cause**: `tour_venues.scenes` only checked `data.scenes[0] is map` (leaving indices `1..7` and `mediaUrl` protocol/size unvalidated); `reservations` lacked `isValidId` on `venueOwnerId`/`venueId` and email pattern validation; external `googleMapsURI` and `mediaUrl` lacked URL protocol sanitization; failed form mutations threw inside async handlers without inline error banners.

---

### 3. Fixes Implemented
- **Created `src/utils/tourSecurity.ts`**: Added `sanitizeMediaUrl`, `sanitizeExternalHttpsUrl`, `sanitizeBarcodeText`, `validateTourMediaFile` (JPEG/PNG/WebP <=15 MB, MP4/WebM/MOV <=100 MB), `validateBarcodeImageFile`, `isCrossOriginHttpUrl`, and `normalizeHeadingDeg`.
- **Repaired `src/components/TourViewport3D.tsx`**:
  - Cached WebGL2 capability probe once per session; wrapped `WebGLRenderer` in `try/catch` with an interactive 2D Panorama Fallback view if WebGL is unavailable.
  - Added clean `webglcontextlost`/`webglcontextrestored` pause/resume lifecycle and full GPU resource disposal.
  - Switched `sphereMat` to dark obsidian (`0x10131a`) with `fog: false`, cleared `sphereMat.map` before disposing textures, eliminated duplicate mount loads, added `img.onerror` + loading/error/retry overlays, and guarded `afterDraw` for WebGL1/software fallback.
  - Fixed 360° video loading (`crossOrigin` set before `src` only for cross-origin HTTP(S) URLs, `loadeddata`/`error` events, `VideoTexture` `generateMipmaps = false`, and interactive autoplay prompt if blocked).
  - Added `ResizeObserver`, `touchAction: 'none'`, `pointercancel`, `5px` tap tolerance, and diff-checked HUD state updates.
- **Updated `src/three/tourMaterials.ts` & `src/three/tourProps.ts`**: Added adaptive texture caps (`1024×512` for low-memory/software WebGL, `2048×1024` for GPU), native 2:1 equirectangular framing support, and single-pass reflective optical glass on the floor compass pedestal.
- **Updated `src/firebase.ts`, `src/components/BarcodeTourStudio.tsx`, `src/App.tsx`**:
  - Added Firebase Storage upload (`uploadBytesResumable` to `tour_media/{uid}/{tourId}/...`) with live per-scene upload progress, format/size checks, `blob:` URL revocation, and strict block against saving `blob:` URLs or overwriting user uploads with stock presets.
  - Updated `buildScenesFromTourRecord` in `src/App.tsx` to load sanitized `s.mediaUrl` first.
- **Hardened Security Across Rules & UI**:
  - Updated `DRAFT_firestore.rules` and `firestore.rules` with `isValidTourScene` across `scenes[0..7]`, `sceneCount == scenes.size()`, email regex validation, and `isValidId` on `venueOwnerId`/`venueId`; deployed updated `firestore.rules`.
  - Created `storage.rules` enforcing owner-only verified uploads and MIME/size limits.
  - Sanitized `googleMapsURI` links in `src/components/NearbyVenuesMap.tsx` and added inline error feedback in `EventsDirectory.tsx`, `ReservationModal.tsx`, and `MyBookingsDrawer.tsx`.
  - Created `src/utils/tourSecurity.test.ts` and `walkthrough.md`.

---

### 4. Security Findings & Credential Audit
- **Secret Scan**: Scanned the workspace (`grep` across source and config files excluding `node_modules`, `dist`, `.gmp_cache`). No private API keys (`sk-*`, `ghp_*`), service-account JSONs, private keys, or database passwords were found. `.env*` is excluded by `.gitignore` and `.env.example` contains placeholders only. `firebase-applet-config.json` contains standard public Firebase web client configuration.
- **Dependency Audit (`bun audit`)**: Reported 2 transitive advisories inside `firebase > @firebase/firestore > @grpc/grpc-js@1.9.16` (1 high, 1 low). `@grpc/grpc-js` is a Node gRPC dependency unused in the browser bundle.
- **Credentials Requiring Rotation**: None found in workspace files. Owner should still verify HTTP referrer and API restrictions on browser-exposed Google Maps and Firebase Web API keys in Google Cloud Console.

---

### 5. Tests & Build Results
- `npx eslint firestore.rules` — **Passed** (0 errors, 0 warnings).
- `npx tsx --test src/utils/tourSecurity.test.ts` — **Passed** (8/8 tests across 3 suites covering URL sanitization, file validation, barcode sanitization, heading normalization, and showcase JPEG asset integrity).
- `npm run lint` (`tsc --noEmit`) — **Passed** (0 errors).
- `npm run build` (`vite build`) — **Passed** (`dist/` production bundle + assets copied cleanly).
- `DeployRules` RPC — **Succeeded** (`firestore.rules` deployed).

---

### 6. Remaining Limitations & Manual Actions Required
- **Unverified in This Container**:
  - No Chromium/Playwright browser or live WebGL2 GPU runtime is available in this container, so interactive WebGL rendering, drag/touch gestures, `VideoTexture` playback, and ResizeObserver transitions remain unverified in a live browser.
  - Firebase Rules Emulator is not running in this container, so `firestore.rules` / `storage.rules` were verified statically via ESLint and schema contract tests rather than live emulator execution.
  - `/app/applet` does not contain a `.git` repository (`fatal: not a git repository`), so historical Git commit secret scanning and Phase 8 Git branching (`fix/wjy-3d-tour-and-security`) could not be executed here.
- **Manual Actions for Repository Owner**:
  1. **Enable Firebase Storage & Deploy `storage.rules`**: Ensure Firebase Storage is activated for project `com-aistudio-phifalog-kp-653e4` and deploy `storage.rules` (via Firebase CLI `firebase deploy --only storage` or Firebase Console) so uploaded photos/videos persist on publish.
  2. **Verify Google Cloud API Key Restrictions**: Confirm HTTP referrer and API restrictions for Maps JavaScript/Places API and Firebase Web keys in Google Cloud Console.
  3. **Git Workflow (if syncing back to GitHub)**: Apply these changes on branch `fix/wjy-3d-tour-and-security`, scan historical Git commits on the cloned repo (`gitleaks` / `trufflehog`) if secrets were ever previously committed, and verify in a real desktop/mobile browser before merging to `main`.

