# AGENTS.md — Merge Images Web

## Project structure
- `/engine` — Rust/WASM merge engine for direct concatenation and encoding
- `/app` — SvelteKit frontend
  - `/src/lib/components` — UI components
  - `/src/lib/utils` — Utilities
  - `/src/lib/workers` — Web Worker orchestration for WASM and ONNX Runtime
  - `/src/lib/mergerState.svelte.ts` — Global state management using Svelte 5 Runes
  - `/src/routes/preview` — Full-page preview route
  - `/tests` — Playwright browser/application E2E tests
  - `/scripts` — Build, ONNX preparation, and coding-standard scripts

## Prerequisites
- Rust toolchain (`rustup`)
- wasm-pack: `cargo install wasm-pack`
- Node.js 22+

## Build commands

### Engine (Rust/WASM)
```bash
cd engine
cargo check
cargo fmt
cargo fmt --check
cargo clippy --all-targets -- -D warnings
wasm-pack build --target web --out-dir ../app/static/wasm
```

### App (SvelteKit)
```bash
cd app
npm ci
npm run prepare:onnx
npm run dev
npm run build
npm run preview
npm run check
npm run lint
npm run test
npm run check:standards
```

### Full local build
```bash
cd engine && wasm-pack build --target web --out-dir ../app/static/wasm
cd ../app && npm run build
```

## Testing and coding standards
- Browser/application E2E tests under `app/tests` are the required automated coverage.
- Do not add unit tests.
- Do not add comments in source files.
- Run `npm run check:standards`; CI enforces the no-comment and no-unit-test policy.
- Rust unit tests and WASM test-only dependencies are intentionally not part of this repository.
- Keep builds warning-free:
  - Rust: `cargo fmt --check` and `cargo clippy --all-targets -- -D warnings`
  - App: `npm run lint`

## Scroll Stitch
- User-facing mode name is Scroll Stitch.
- Direct mode is ordinary concatenation.
- Scroll Stitch uses the shared ONNX model copied into `app/static/models`.
- Vertical inference is native. Horizontal Scroll Stitch rotates inputs, performs vertical inference/composition, and rotates the result back.
- Inputs that do not pass the confidence threshold must fall back to exact direct concatenation without cropping, repair, or normalization.
- Generated ONNX Runtime Web assets under `app/static/onnx` are build artifacts produced by `npm run prepare:onnx`; do not edit them manually.
- The ONNX model artifact under `app/static/models` is intentionally bundled.
- Read `ARCHITECTURE.md` and `REQUIREMENTS.md` before changing behavior.
- Do not add Service Workers or a Web App Manifest.
- Project management must use CLI commands (`cargo`, `npm`, `wasm-pack`, etc.) rather than manually editing `Cargo.toml`, `package.json`, or other config files.
