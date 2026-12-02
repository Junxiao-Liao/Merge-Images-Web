import { expect, test, type Page } from '@playwright/test';
import {
	cpSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { createServer } from 'node:http';
import os from 'node:os';
import path from 'node:path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');
const distDir = path.join(import.meta.dirname, '..', 'dist');
const configuredBasePath = process.env.BASE_PATH || '';
const basePath = configuredBasePath ? `${configuredBasePath.replace(/\/+$/, '')}/` : '/';

const contentTypes: Record<string, string> = {
	'.css': 'text/css',
	'.html': 'text/html',
	'.js': 'text/javascript',
	'.mjs': 'text/javascript',
	'.onnx': 'application/octet-stream',
	'.png': 'image/png',
	'.svg': 'image/svg+xml',
	'.wasm': 'application/wasm',
	'.webmanifest': 'application/manifest+json',
};

async function waitForActivePwaCache(page: Page) {
	await expect
		.poll(
			async () =>
				page.evaluate(async () => {
					const registrations = await navigator.serviceWorker.getRegistrations();
					if (!registrations.some((registration) => registration.active?.state === 'activated'))
						return false;
					const version = document.querySelector<HTMLMetaElement>(
						'meta[name="merge-images-cache-version"]'
					)?.content;
					if (!version || !navigator.serviceWorker.controller) return false;
					const keys = await caches.keys();
					if (!keys.includes(`${version}-shell`)) return false;
					const cache = await caches.open(`${version}-shell`);
					const urls = (await cache.keys()).map((request) => request.url);
					return [
						'/assets/index-',
						'/assets/merge.worker-',
						'manifest.webmanifest',
						'scrollstitch-fp16.onnx',
						'ort-wasm-simd-threaded.mjs',
						'ort-wasm-simd-threaded.wasm',
					].every((fragment) => urls.some((url) => url.includes(fragment)));
				}),
			{ timeout: 15000 }
		)
		.toBe(true);
}

async function cachedUrls(page: Page): Promise<string[]> {
	return page.evaluate(async () => {
		const version = document.querySelector<HTMLMetaElement>(
			'meta[name="merge-images-cache-version"]'
		)?.content;
		if (!version) return [];
		const cache = await caches.open(`${version}-shell`);
		return (await cache.keys()).map((request) => request.url);
	});
}

async function startIsolatedPwaServer() {
	const parentDir = mkdtempSync(path.join(os.tmpdir(), 'merge-images-pwa-'));
	const rootDir = path.join(parentDir, 'dist');
	cpSync(distDir, rootDir, { recursive: true });
	const server = createServer((request, response) => {
		const requestUrl = new URL(request.url ?? '/', 'http://127.0.0.1');
		let pathname = decodeURIComponent(requestUrl.pathname);
		if (!pathname.startsWith(basePath)) {
			response.writeHead(404);
			response.end();
			return;
		}
		pathname = `/${pathname.slice(basePath.length)}`;
		const relativePath = pathname === '/' ? 'index.html' : pathname.slice(1);
		const filePath = path.normalize(path.join(rootDir, relativePath));
		if (
			!filePath.startsWith(`${rootDir}${path.sep}`) ||
			!existsSync(filePath) ||
			!statSync(filePath).isFile()
		) {
			response.writeHead(404);
			response.end();
			return;
		}
		const body = readFileSync(filePath);
		response.writeHead(200, {
			'Cache-Control': 'no-cache',
			'Content-Length': body.byteLength,
			'Content-Type': contentTypes[path.extname(filePath)] ?? 'application/octet-stream',
		});
		response.end(body);
	});
	await new Promise<void>((resolve, reject) => {
		server.once('error', reject);
		server.listen(0, '127.0.0.1', () => resolve());
	});
	const address = server.address();
	if (!address || typeof address === 'string') throw new Error('isolated PWA server has no port');
	return {
		appUrl: `http://127.0.0.1:${address.port}${basePath}`,
		serviceWorkerPath: path.join(rootDir, 'sw.js'),
		close: async () => {
			const closed = new Promise<void>((resolve, reject) => {
				server.close((error) => (error ? reject(error) : resolve()));
			});
			server.closeAllConnections();
			await closed;
			rmSync(parentDir, { recursive: true, force: true });
		},
	};
}

function mutateCacheVersion(serviceWorkerPath: string, version: string) {
	const originalServiceWorker = readFileSync(serviceWorkerPath, 'utf8');
	const updatedServiceWorker = originalServiceWorker.replace(
		/const CACHE_VERSION = 'merge-images-[^']+';/,
		`const CACHE_VERSION = 'merge-images-${version}';`
	);
	expect(updatedServiceWorker).not.toBe(originalServiceWorker);
	writeFileSync(serviceWorkerPath, updatedServiceWorker);
}

test.describe('PWA', () => {
	test('registers a service worker, precaches correctness-critical files, and exposes diagnostics', async ({
		page,
	}) => {
		await page.goto('/');
		await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
			'href',
			/manifest\.webmanifest/
		);
		await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
			'href',
			/icon-192\.png/
		);
		await waitForActivePwaCache(page);
		const info = await page.evaluate(() => ({
			buildVersion: document.querySelector<HTMLMetaElement>(
				'meta[name="merge-images-build-version"]'
			)?.content,
			cacheVersion: document.querySelector<HTMLMetaElement>(
				'meta[name="merge-images-cache-version"]'
			)?.content,
			modelSha256: document.querySelector<HTMLMetaElement>('meta[name="merge-images-model-sha256"]')
				?.content,
			onnxRuntimeSha256: document.querySelector<HTMLMetaElement>(
				'meta[name="merge-images-onnx-runtime-sha256"]'
			)?.content,
		}));
		expect(info.buildVersion).toMatch(/^[a-f0-9]{16}$/);
		expect(info.cacheVersion).toBe(`merge-images-${info.buildVersion}`);
		expect(info.modelSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(info.onnxRuntimeSha256).toMatch(/^[a-f0-9]{64}$/);
		const urls = await cachedUrls(page);
		for (const fragment of [
			'/assets/index-',
			'/assets/merge.worker-',
			'manifest.webmanifest',
			'scrollstitch-fp16.onnx',
			'ort-wasm-simd-threaded.mjs',
			'ort-wasm-simd-threaded.wasm',
		]) {
			expect(
				urls.some((url) => url.includes(fragment)),
				`missing ${fragment}: ${urls.join(', ')}`
			).toBe(true);
		}
		const diagnostics = page.getByTestId('build-diagnostics');
		await page.getByTestId('build-diagnostics-summary').click();
		await expect(diagnostics).toContainText(info.buildVersion ?? '');
		await expect(diagnostics).toContainText(info.modelSha256 ?? '');
		await expect(diagnostics).toContainText(info.onnxRuntimeSha256 ?? '');
		await expect(diagnostics).toHaveJSProperty('open', true);
		await page.locator('.app-main').click({ position: { x: 24, y: 24 } });
		await expect(diagnostics).toHaveJSProperty('open', false);
		await page.getByTestId('build-diagnostics-summary').click();
		await expect(diagnostics).toHaveJSProperty('open', true);
		await page.keyboard.press('Escape');
		await expect(diagnostics).toHaveJSProperty('open', false);
	});

	test('serves correctness-critical assets from the active cache while offline', async ({
		page,
		context,
	}) => {
		await page.goto('/');
		await waitForActivePwaCache(page);
		await context.setOffline(true);
		const responses = await page.evaluate(async () => {
			const paths = [
				'manifest.webmanifest',
				'models/scrollstitch-fp16.onnx',
				'onnx/ort-wasm-simd-threaded.mjs',
			];
			return Promise.all(
				paths.map(async (path) => {
					const response = await fetch(path);
					return { path, ok: response.ok, size: (await response.arrayBuffer()).byteLength };
				})
			);
		});
		for (const response of responses) {
			expect(response.ok, response.path).toBe(true);
			expect(response.size, response.path).toBeGreaterThan(0);
		}
		await context.setOffline(false);
	});

	test('uses versioned cache strategies in the production service worker', async ({ page }) => {
		await page.goto('/');
		const serviceWorker = await page.evaluate(async () => {
			const response = await fetch('sw.js', { cache: 'no-cache' });
			return response.text();
		});
		expect(serviceWorker).not.toContain('__BUILD_VERSION__');
		expect(serviceWorker).toMatch(/const CACHE_VERSION = 'merge-images-[a-f0-9]{16}';/);
		expect(serviceWorker).toContain('cacheFirst');
		expect(serviceWorker).toContain('networkFirst');
		expect(serviceWorker).toContain('staleWhileRevalidate');
		expect(serviceWorker).toContain('SKIP_WAITING');
		expect(serviceWorker).not.toContain('caches.match(');
	});

	test('reloads automatically when an update arrives outside a session', async ({ page }) => {
		const server = await startIsolatedPwaServer();
		try {
			await page.goto(server.appUrl);
			await waitForActivePwaCache(page);
			mutateCacheVersion(server.serviceWorkerPath, '0000000000000001');
			const navigation = page.waitForNavigation({ waitUntil: 'load', timeout: 15000 });
			await page.evaluate(() => window.dispatchEvent(new Event('focus')));
			await navigation;
			await expect(page.getByTestId('update-prompt')).toHaveCount(0);
		} finally {
			await server.close();
		}
	});

	test('shows an explicit update action during a session before reloading', async ({ page }) => {
		const server = await startIsolatedPwaServer();
		try {
			await page.goto(server.appUrl);
			await waitForActivePwaCache(page);
			await page
				.getByTestId('file-input')
				.setInputFiles([path.join(fixturesDir, 'red.png'), path.join(fixturesDir, 'blue.png')]);
			await expect(page.getByTestId('image-item')).toHaveCount(2);
			mutateCacheVersion(server.serviceWorkerPath, '0000000000000002');
			await page.evaluate(() => window.dispatchEvent(new Event('focus')));
			await expect(page.getByTestId('update-prompt')).toBeVisible({ timeout: 15000 });
			await expect(page.getByTestId('update-reload-button')).toBeEnabled();
			const navigation = page.waitForNavigation({ waitUntil: 'load', timeout: 15000 });
			await page.getByTestId('update-reload-button').click();
			await navigation;
			await expect(page.getByTestId('update-prompt')).toHaveCount(0);
		} finally {
			await server.close();
		}
	});
});
