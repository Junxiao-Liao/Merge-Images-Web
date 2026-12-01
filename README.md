# Merge Images

Merge Images is a private, browser-based tool for combining images and long scrolling screenshots. Drop in your captures, arrange them in order, and save one clean PNG — no upload, account, or server processing required.

**Direct** mode joins images exactly as they are. **Scroll Stitch** mode can recognize confident scrolling screenshot sequences and remove repeated browser or app chrome plus duplicated overlap. If a pair looks uncertain or unrelated, it is simply merged without alteration.

The app works on desktop and mobile browsers, can be installed like an app, and continues working offline after it has been loaded once.

Scroll Stitch is powered by a small open model trained on a public synthetic dataset:

- [Scroll Stitch dataset on Hugging Face](https://huggingface.co/datasets/jxxxll/scrollstitch-pairs)
- [Scroll Stitch model on Hugging Face](https://huggingface.co/jxxxll/scrollstitch-onnx)
