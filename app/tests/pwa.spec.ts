import { expect, test, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');
const serviceWorkerPath = path.join(import.meta.dirname, '..', 'dist', 'sw.js');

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
		await page.getByTestId('build-diagnostics-summary').click();
		await expect(page.getByTestId('build-diagnostics')).toContainText(info.buildVersion ?? '');
		await expect(page.getByTestId('build-diagnostics')).toContainText(info.modelSha256 ?? '');
		await expect(page.getByTestId('build-diagnostics')).toContainText(info.onnxRuntimeSha256 ?? '');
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
		const originalServiceWorker = readFileSync(serviceWorkerPath, 'utf8');
		let mutated = false;
		try {
			await page.goto('/');
			await waitForActivePwaCache(page);
			const updatedServiceWorker = originalServiceWorker.replace(
				/const CACHE_VERSION = 'merge-images-[^']+';/,
				"const CACHE_VERSION = 'merge-images-0000000000000001';"
			);
			expect(updatedServiceWorker).not.toBe(originalServiceWorker);
			writeFileSync(serviceWorkerPath, updatedServiceWorker);
			mutated = true;
			const navigation = page.waitForNavigation({ waitUntil: 'load', timeout: 15000 });
			await page.evaluate(() => window.dispatchEvent(new Event('focus')));
			await navigation;
			await expect(page.getByTestId('update-prompt')).toHaveCount(0);
		} finally {
			if (mutated) writeFileSync(serviceWorkerPath, originalServiceWorker);
		}
	});

	test('shows an explicit update action during a session before reloading', async ({ page }) => {
		const originalServiceWorker = readFileSync(serviceWorkerPath, 'utf8');
		let mutated = false;
		try {
			await page.goto('/');
			await waitForActivePwaCache(page);
			await page
				.getByTestId('file-input')
				.setInputFiles([path.join(fixturesDir, 'red.png'), path.join(fixturesDir, 'blue.png')]);
			await expect(page.getByTestId('image-item')).toHaveCount(2);
			const updatedServiceWorker = originalServiceWorker.replace(
				/const CACHE_VERSION = 'merge-images-[^']+';/,
				"const CACHE_VERSION = 'merge-images-0000000000000002';"
			);
			expect(updatedServiceWorker).not.toBe(originalServiceWorker);
			writeFileSync(serviceWorkerPath, updatedServiceWorker);
			mutated = true;
			await page.evaluate(() => window.dispatchEvent(new Event('focus')));
			await expect(page.getByTestId('update-prompt')).toBeVisible({ timeout: 15000 });
			await expect(page.getByTestId('update-reload-button')).toBeEnabled();
			const navigation = page.waitForNavigation({ waitUntil: 'load', timeout: 15000 });
			await page.getByTestId('update-reload-button').click();
			await navigation;
			await expect(page.getByTestId('update-prompt')).toHaveCount(0);
		} finally {
			if (mutated) writeFileSync(serviceWorkerPath, originalServiceWorker);
		}
	});
});
