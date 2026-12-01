const CACHE_VERSION = 'merge-images-__BUILD_VERSION__';
const PRECACHE_ASSETS = [];
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;

self.addEventListener('install', (event) => {
	event.waitUntil(
		caches.open(APP_SHELL_CACHE).then(async (cache) => {
			const base = new URL('./', self.registration.scope).pathname;
			const shellAssets = [
				base,
				`${base}index.html`,
				`${base}manifest.webmanifest`,
				`${base}favicon.svg`,
				`${base}models/scrollstitch-fp16.onnx`,
				`${base}onnx/ort-wasm-simd-threaded.mjs`,
				`${base}onnx/ort-wasm-simd-threaded.wasm`
			];
			await cache.addAll([...shellAssets, ...PRECACHE_ASSETS.map((asset) => new URL(asset, self.registration.scope).pathname)]);
			await self.skipWaiting();
		})
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		caches.keys().then(async (keys) => {
			await Promise.all(keys.filter((key) => !key.startsWith(CACHE_VERSION)).map((key) => caches.delete(key)));
			await self.clients.claim();
		})
	);
});

self.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET') return;
	const url = new URL(event.request.url);
	if (url.origin !== self.location.origin) return;
	if (event.request.mode === 'navigate') {
		event.respondWith(
			fetch(event.request)
				.then((response) => {
					const copy = response.clone();
					caches.open(APP_SHELL_CACHE).then((cache) => cache.put(event.request, copy));
					return response;
				})
				.catch(() => caches.match(event.request).then((cached) => cached || caches.match(new URL('./index.html', self.registration.scope))))
		);
		return;
	}
	event.respondWith(
		caches.match(event.request).then((cached) => {
			if (cached) return cached;
			return fetch(event.request).then((response) => {
				if (response.ok) {
					const copy = response.clone();
					caches.open(APP_SHELL_CACHE).then((cache) => cache.put(event.request, copy));
				}
				return response;
			});
		})
	);
});
