import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
mkdirSync(join(root, 'static', 'onnx'), { recursive: true });
for (const name of ['ort-wasm-simd-threaded.mjs', 'ort-wasm-simd-threaded.wasm']) {
	copyFileSync(
		join(root, 'node_modules', 'onnxruntime-web', 'dist', name),
		join(root, 'static', 'onnx', name)
	);
}
