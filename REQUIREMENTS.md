# Merge Images Web — Requirements

Runtime: modern desktop and mobile browsers
Hosting: GitHub Pages project pages
Processing: client-only

## 1. Purpose

Merge Images Web is a static browser application for combining multiple images into one image. It supports ordinary concatenation and learned Scroll Stitch composition for scrolling captures. All image processing must happen locally in the browser.

## 2. Scope

### In scope
- Import multiple PNG, JPEG, GIF, WebP, and TIFF images.
- Reject HEIC/HEIF inputs with a user-visible conversion hint.
- Reorder inputs with drag-and-drop and keyboard-accessible controls.
- Choose vertical or horizontal direction.
- Choose Direct or Scroll Stitch mode.
- Choose background fill.
- Preview and download the result.
- Run the merge in a Web Worker.
- Deploy as a static GitHub Pages application.

### Out of scope
- Server-side processing, uploads, accounts, or cloud storage.
- Persistent project/session saving.
- Grids, margins, captions, or other advanced layout.
- Animated output; animated inputs are first-frame only.
- Service Workers, Web App Manifests, installability, or offline guarantees.

## 3. Functional requirements

### Import and ordering
- Users must be able to add multiple images through a file picker and drag-and-drop.
- Users must be able to reorder images before merging.
- Unsupported or undecodable input must produce a user-visible error.

### Direct mode
- Direct mode is ordinary concatenation after deterministic engine scaling.
- Vertical output uses the maximum input width.
- Horizontal output uses the maximum input height.
- Inputs may be upscaled according to those deterministic dimension rules.

### Scroll Stitch mode
- Scroll Stitch uses the bundled shared ONNX model to decide whether each adjacent ordered pair is a forward scrolling capture.
- Confident vertical scroll pairs crop repeated chrome and duplicated overlap while preserving the first frame's top chrome and final frame's bottom chrome.
- Inputs below the confidence threshold must fall back to ordinary direct concatenation. The app must not repair, rotate, normalize, crop, or otherwise alter their pixels beyond the ordinary merge path.
- Horizontal Scroll Stitch is implemented by rotating inputs 90 degrees clockwise, performing vertical inference and composition, then rotating the result 90 degrees counterclockwise. Invalid horizontal pairs therefore become exact direct horizontal concatenation.
- The sensitivity slider controls the model-confidence threshold. Higher sensitivity accepts more candidate scroll pairs; lower sensitivity is more conservative.
- Multi-frame sequences are evaluated pairwise; predicted crop amounts for a shared frame are combined conservatively.

### Preview and output
- Successful merges navigate to the full-page preview route.
- Large previews must remain scrollable.
- Users must be able to download the result.
- For fixed inputs and options, decoded output pixels must be deterministic; byte-for-byte encoder equality is not required.

## 4. Non-functional requirements

- No image data or metadata may leave the browser.
- Heavy processing must not block the main thread.
- The application must work in current Chromium, Firefox, and WebKit browsers to a reasonable degree.
- The bundled ONNX artifact must remain under 10 MB.
- ONNX Runtime Web assets are generated during the build from the pinned npm package.

## 5. Testing requirements

- Browser/application E2E coverage is required and CI-enforced.
- Unit tests are intentionally not part of this repository.
- Source comments are intentionally not part of this repository and are CI-enforced.
- Playwright coverage must include:
  - importing and reordering,
  - vertical and horizontal Direct merges,
  - Scroll Stitch vertical behavior,
  - Scroll Stitch horizontal rotation behavior,
  - unrelated-input direct fallback,
  - preview and download behavior,
  - unsupported/decode error behavior.
- CI must run Rust formatting/linting, Svelte lint/typecheck, standards checks, production build, and browser E2E tests.

## 6. Acceptance criteria

A release is acceptable when:
1. Users can complete the import/reorder/merge/preview/download workflow.
2. Direct mode produces deterministic concatenation.
3. Scroll Stitch crops confident scroll captures and preserves invalid inputs through direct fallback.
4. Horizontal Scroll Stitch produces correctly oriented horizontal output.
5. GitHub Pages deployment works under the repository base path.
6. All required CI checks pass.
