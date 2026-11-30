# Merge Images Web — Architecture

## 1. Overview

The application is a static SvelteKit frontend plus a Rust/WebAssembly concatenation engine. A Web Worker orchestrates image preparation, learned Scroll Stitch inference, WASM merging, and result transfer. No backend exists.

## 2. Components

### SvelteKit UI
- Svelte 5 runes hold session state across the home and preview routes.
- Components implement import, drag-and-drop ordering, direction/mode/background controls, progress, preview, download, and error display.
- Static adapter output is deployed to GitHub Pages.

### Rust/WASM engine
- Decodes PNG, JPEG, GIF, WebP, and TIFF inputs.
- Applies best-effort EXIF orientation normalization.
- Scales inputs deterministically according to vertical or horizontal concatenation rules.
- Composes images onto the output canvas with the configured background.
- Encodes PNG output.
- Contains no learned or heuristic Scroll Stitch logic.

### ONNX Scroll Stitch preparation
- `app/src/lib/workers/scrollStitch.ts` runs the shared `scrollstitch-fp16.onnx` model through ONNX Runtime Web.
- Inputs are resized only for model inference to fixed 256×192 RGB tensors with ImageNet normalization. Original image pixels are used for composition.
- An eight-element geometry tensor supplies logarithmic original dimensions and dimension ratios after any app-side rotation.
- Vertical inputs are used directly.
- Horizontal inputs are first rotated clockwise; inference and composition remain vertical.
- The model returns a scroll probability and normalized bottom/top crop predictions for each adjacent pair.
- Pairs below the sensitivity-derived threshold receive no crops.
- After pairwise predictions, top/bottom crops are combined conservatively for multi-frame sequences.
- Cropped working images are passed to the WASM engine as a vertical direct merge.
- Horizontal output is rotated counterclockwise after merging.

### ONNX Runtime assets
- `app/scripts/prepare-onnx.mjs` copies pinned ONNX Runtime Web artifacts into `app/static/onnx` before build.
- Those generated runtime files are not edited manually.
- The trained model artifact in `app/static/models` is deliberately bundled with the application.

## 3. Runtime flow

1. The UI sends ordered files and options to the worker.
2. In Direct mode, the worker reads input bytes and invokes the WASM engine directly.
3. In Scroll Stitch mode, the worker decodes inputs with browser image APIs, optionally rotates horizontal inputs, performs pairwise ONNX inference, crops working copies, and invokes the WASM engine in vertical direct mode.
4. Horizontal Scroll Stitch output is rotated back.
5. The worker returns output bytes using transferable buffers.
6. The UI navigates to the preview route and exposes download.

## 4. Repository layout

```text
/engine
  src/                  Rust/WASM direct merge engine
/app
  scripts/              build, ONNX, and standards scripts
  src/lib/components/   Svelte UI
  src/lib/utils/        browser utilities
  src/lib/workers/      worker protocol, WASM orchestration, Scroll Stitch inference
  src/routes/           home and preview routes
  static/models/        bundled ONNX model
  static/onnx/          generated ONNX Runtime assets
  tests/                Playwright E2E tests and fixtures
.github/workflows/      build and deployment CI
```

## 5. Coding and testing policy

- No source comments.
- No unit tests.
- Browser/application E2E tests are the required automated coverage.
- `app/scripts/check-standards.mjs` enforces the source policy in CI.
- Rust checks are `cargo fmt --check` and `cargo clippy --all-targets -- -D warnings`.
- Frontend checks are lint, typecheck, build, standards, and Playwright E2E.

## 6. Known limitations

- EXIF orientation support is best-effort.
- Animated inputs are treated as first-frame only.
- Very large merges may exceed browser memory.
- Scroll Stitch quality depends on the trained model; low-confidence pairs intentionally fall back to Direct behavior.
- The browser WASM backend uses CPU inference.
