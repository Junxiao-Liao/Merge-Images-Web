# AGENTS.md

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
