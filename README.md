# Merge Images

Merge Images is a browser application for combining images and scrolling screenshots into one PNG.

Open the app at [junxiao-liao.github.io/Merge-Images-Web](https://junxiao-liao.github.io/Merge-Images-Web/).

## Features

- Import PNG, JPEG, GIF, WebP, and TIFF images
- Reorder images before merging
- Preview uploaded images with navigation, keyboard, touch, and zoom controls
- Merge vertically or horizontally
- Direct mode for ordinary concatenation
- Scroll Stitch mode for scrolling screenshot sequences with repeated interface chrome or overlapping content
- Transparent, white, or black background fill, with transparent selected by default
- PNG output
- Desktop and mobile browser layouts
- Installable PWA with offline access after the first load

Scroll Stitch is the default mode. Its confidence is available as Low, Medium, and High; High is the default and applies stitching to more pairs.

The merge pipeline uses Canvas, Web Workers, ONNX Runtime Web, and a bundled ONNX model.

## Scroll Stitch model

Scroll Stitch uses a small open model trained on a public synthetic dataset:

- [Scroll Stitch dataset on Hugging Face](https://huggingface.co/datasets/jxxxll/scrollstitch-pairs)
- [Scroll Stitch model on Hugging Face](https://huggingface.co/jxxxll/scrollstitch-onnx)

## Development

Requirements: Node.js 22 or newer

```bash
cd app
npm ci
npm run dev
```

Verification:

```bash
cd app
npm run check:standards
npm run lint
npm run check
npm run build
npx playwright test --project=chromium
```

A desktop version is maintained at [Junxiao-Liao/Merge-Images](https://github.com/Junxiao-Liao/Merge-Images).
