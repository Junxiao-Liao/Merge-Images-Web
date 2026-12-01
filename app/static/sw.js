const CACHE_VERSION = 'merge-images-__BUILD_VERSION__';
const PRECACHE_ASSETS = [];
const CACHE_PREFIX = 'merge-images-';
const APP_SHELL_CACHE = `${CACHE_VERSION}-shell`;
const SHELL_ASSETS = ['./', './index.html'];
const CRITICAL_ASSETS = [
	'./manifest.webmanifest',
	'./favicon.svg',
	'./icons/icon-192.png',
	'./icons/icon-512.png',
	'./icons/icon-maskable-512.png',
	'./models/scrollstitch-fp16.onnx',
	'./onnx/ort-wasm-simd-threaded.mjs',
	'./onnx/ort-wasm-simd-threaded.wasm',
];

function scopedUrl(asset) {
	return new URL(asset, self.registration.scope).href;
}

function scopedPath(asset) {
	return new URL(asset, self.registration.scope).pathname;
}

function isStaticAsset(url) {
	return url.pathname.startsWith(scopedPath('./assets/')) && /\.(?:js|css)$/.test(url.pathname);
}

function isCriticalAsset(url) {
	return CRITICAL_ASSETS.some((asset) => scopedPath(asset) === url.pathname);
}

async function cacheFirst(request) {
	const cache = await caches.open(APP_SHELL_CACHE);
	const cached = await cache.match(request);
	if (cached) return cached;
	const response = await fetch(request);
	if (response.ok) await cache.put(request, response.clone());
	return response;
}

async function networkFirst(request) {
	const cache = await caches.open(APP_SHELL_CACHE);
	try {
		const response = await fetch(request);
		if (response.ok) await cache.put(request, response.clone());
		return response;
	} catch (error) {
		const cached = await cache.match(request);
		if (cached) return cached;
		throw error;
	}
}

async function staleWhileRevalidate(event) {
	const cache = await caches.open(APP_SHELL_CACHE);
	const cached = await cache.match(event.request);
	const networkPromise = fetch(event.request)
		.then(async (response) => {
			if (response.ok) await cache.put(event.request, response.clone());
			return response;
		})
		.catch(() => null);
	if (cached) {
		event.waitUntil(networkPromise);
		return cached;
	}
	const response = await networkPromise;
	if (response) return response;
	throw new Error(`Unable to fetch ${event.request.url}`);
}

async function navigation(request) {
	const cache = await caches.open(APP_SHELL_CACHE);
	try {
		const response = await fetch(request);
		if (response.ok) {
			await cache.put(request, response.clone());
			await cache.put(scopedUrl('./index.html'), response.clone());
		}
		return response;
	} catch (error) {
		const cached =
			(await cache.match(request)) ||
			(await cache.match(scopedUrl('./index.html'))) ||
			(await cache.match(scopedUrl('./')));
		if (cached) return cached;
		throw error;
	}
}

self.addEventListener('install', (event) => {
	event.waitUntil(
		(async () => {
			const cache = await caches.open(APP_SHELL_CACHE);
			const assets = [...SHELL_ASSETS, ...CRITICAL_ASSETS, ...PRECACHE_ASSETS];
			const urls = [...new Set(assets.map(scopedUrl))];
			for (const url of urls) {
				const response = await fetch(new Request(url, { cache: 'reload' }));
				if (!response.ok) throw new Error(`Unable to precache ${url}: ${response.status}`);
				await cache.put(url, response);
			}
		})()
	);
});

self.addEventListener('activate', (event) => {
	event.waitUntil(
		(async () => {
			const keys = await caches.keys();
			await Promise.all(
				keys
					.filter((key) => key.startsWith(CACHE_PREFIX) && key !== APP_SHELL_CACHE)
					.map((key) => caches.delete(key))
			);
			await self.clients.claim();
		})()
	);
});

self.addEventListener('message', (event) => {
	if (event.data?.type !== 'SKIP_WAITING') return;
	event.waitUntil(self.skipWaiting());
});

self.addEventListener('fetch', (event) => {
	if (event.request.method !== 'GET') return;
	const url = new URL(event.request.url);
	if (url.origin !== self.location.origin) return;
	if (event.request.mode === 'navigate') {
		event.respondWith(navigation(event.request));
		return;
	}
	if (isStaticAsset(url)) {
		event.respondWith(cacheFirst(event.request));
		return;
	}
	if (isCriticalAsset(url)) {
		event.respondWith(staleWhileRevalidate(event));
		return;
	}
	event.respondWith(networkFirst(event.request));
});
