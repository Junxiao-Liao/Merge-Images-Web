import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

function normalizeBase(value: string | undefined): string {
	if (!value) return '/';
	const withLeading = value.startsWith('/') ? value : `/${value}`;
	return withLeading.endsWith('/') ? withLeading : `${withLeading}/`;
}

export default defineConfig({
	base: normalizeBase(process.env.BASE_PATH),
	plugins: [react()],
	resolve: {
		conditions: ['onnxruntime-web-use-extern-wasm'],
	},
	publicDir: 'static',
	build: {
		outDir: 'dist',
	},
	worker: {
		format: 'es',
	},
});
