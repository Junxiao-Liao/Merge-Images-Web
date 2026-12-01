import { test, expect } from '@playwright/test';
import path from 'path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');

test.describe('Desktop layout', () => {
	test.use({ viewport: { width: 1366, height: 768 } });

	test('keeps the empty state within the desktop viewport', async ({ page }) => {
		await page.goto('/');
		const metrics = await page.evaluate(() => ({
			scrollHeight: document.documentElement.scrollHeight,
			clientHeight: document.documentElement.clientHeight,
			scrollWidth: document.documentElement.scrollWidth,
			clientWidth: document.documentElement.clientWidth,
		}));
		expect(metrics.scrollHeight).toBeLessThanOrEqual(metrics.clientHeight + 1);
		expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
	});

	test('scrolls long input sequences inside the queue panel', async ({ page }) => {
		await page.goto('/');
		const files = Array.from({ length: 12 }, (_, index) =>
			path.join(fixturesDir, index % 2 === 0 ? 'red.png' : 'blue.png')
		);
		await page.getByTestId('file-input').setInputFiles(files);
		await expect(page.getByTestId('image-item')).toHaveCount(12);
		await expect(page.getByTestId('merge-button')).toBeEnabled();
		const metrics = await page.evaluate(() => {
			const grid = document.querySelector('.image-grid');
			const mergeButton = document.querySelector('[data-testid="merge-button"]');
			if (!grid || !mergeButton) throw new Error('layout elements missing');
			const buttonBounds = mergeButton.getBoundingClientRect();
			return {
				pageScrollHeight: document.documentElement.scrollHeight,
				pageClientHeight: document.documentElement.clientHeight,
				gridScrollHeight: grid.scrollHeight,
				gridClientHeight: grid.clientHeight,
				mergeVisible: buttonBounds.top >= 0 && buttonBounds.bottom <= window.innerHeight,
			};
		});
		expect(metrics.pageScrollHeight).toBeLessThanOrEqual(metrics.pageClientHeight + 1);
		expect(metrics.gridScrollHeight).toBeGreaterThan(metrics.gridClientHeight);
		expect(metrics.mergeVisible).toBe(true);
	});

	test('scrolls large results inside the preview panel', async ({ page }) => {
		await page.goto('/');
		await page
			.getByTestId('file-input')
			.setInputFiles([
				path.join(fixturesDir, 'scroll-first.png'),
				path.join(fixturesDir, 'scroll-second.png'),
			]);
		await expect(page.getByTestId('image-item')).toHaveCount(2);
		await page.getByTestId('merge-button').click();
		await expect(page.getByTestId('preview')).toBeVisible({ timeout: 30000 });
		const metrics = await page.evaluate(() => {
			const surface = document.querySelector('.preview-surface');
			const downloadButton = document.querySelector('[data-testid="download-button"]');
			if (!surface || !downloadButton) throw new Error('result layout elements missing');
			const buttonBounds = downloadButton.getBoundingClientRect();
			return {
				pageScrollHeight: document.documentElement.scrollHeight,
				pageClientHeight: document.documentElement.clientHeight,
				surfaceScrollHeight: surface.scrollHeight,
				surfaceClientHeight: surface.clientHeight,
				downloadVisible: buttonBounds.top >= 0 && buttonBounds.bottom <= window.innerHeight,
			};
		});
		expect(metrics.pageScrollHeight).toBeLessThanOrEqual(metrics.pageClientHeight + 1);
		expect(metrics.surfaceScrollHeight).toBeGreaterThan(metrics.surfaceClientHeight);
		expect(metrics.downloadVisible).toBe(true);
	});
});
