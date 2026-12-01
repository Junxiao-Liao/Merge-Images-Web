import { expect, test } from '@playwright/test';

test.describe('PWA', () => {
	test('registers a service worker and precaches the offline app shell', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
			'href',
			/manifest\.webmanifest/
		);
		await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute(
			'href',
			/icon-192\.png/
		);
		await page.waitForFunction(async () => {
			const registrations = await navigator.serviceWorker.getRegistrations();
			return registrations.some((registration) => registration.active?.state === 'activated');
		});
		await page.waitForFunction(async () => {
			const keys = await caches.keys();
			for (const key of keys) {
				const cache = await caches.open(key);
				const urls = (await cache.keys()).map((request) => request.url);
				if (
					urls.some((url) => url.includes('/assets/index-')) &&
					urls.some((url) => url.includes('/assets/merge.worker-')) &&
					urls.some((url) => url.includes('scrollstitch-fp16.onnx'))
				) {
					return true;
				}
			}
			return false;
		});
	});
});
