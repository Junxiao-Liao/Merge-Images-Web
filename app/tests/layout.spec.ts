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

	test('fits large results inside the preview panel and opens a large viewer', async ({ page }) => {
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
			const frame = document.querySelector('[data-testid="seam-preview-frame"]');
			const downloadButton = document.querySelector('[data-testid="download-button"]');
			if (!surface || !frame || !downloadButton) throw new Error('result layout elements missing');
			const frameBounds = frame.getBoundingClientRect();
			const buttonBounds = downloadButton.getBoundingClientRect();
			return {
				pageScrollHeight: document.documentElement.scrollHeight,
				pageClientHeight: document.documentElement.clientHeight,
				surfaceScrollHeight: surface.scrollHeight,
				surfaceClientHeight: surface.clientHeight,
				surfaceScrollWidth: surface.scrollWidth,
				surfaceClientWidth: surface.clientWidth,
				frameHeight: frameBounds.height,
				downloadVisible: buttonBounds.top >= 0 && buttonBounds.bottom <= window.innerHeight,
			};
		});
		expect(metrics.pageScrollHeight).toBeLessThanOrEqual(metrics.pageClientHeight + 1);
		expect(metrics.surfaceScrollHeight).toBeLessThanOrEqual(metrics.surfaceClientHeight + 1);
		expect(metrics.surfaceScrollWidth).toBeLessThanOrEqual(metrics.surfaceClientWidth + 1);
		expect(metrics.frameHeight).toBeLessThanOrEqual(metrics.surfaceClientHeight);
		expect(metrics.downloadVisible).toBe(true);
		await page.getByTestId('seam-preview-frame').click();
		await expect(page.getByTestId('image-lightbox')).toBeVisible();
		await expect(page.locator('.lightbox-meta')).toContainText('merged.png');
		await expect(page.locator('.lightbox-meta')).toContainText('1 of 1');
		await page.getByTestId('lightbox-close').click();
		await expect(page.getByTestId('image-lightbox')).toHaveCount(0);
	});
});

test.describe('Mobile layout', () => {
	test.use({ viewport: { width: 320, height: 568 } });

	test('keeps the file workflow above the fold on narrow screens', async ({ page }) => {
		await page.goto('/');
		const dropZone = page.getByTestId('drop-zone');
		await expect(dropZone).toBeVisible();
		const metrics = await page.evaluate(() => {
			const zone = document.querySelector('[data-testid="drop-zone"]');
			if (!zone) throw new Error('drop zone missing');
			const bounds = zone.getBoundingClientRect();
			return {
				zoneBottom: bounds.bottom,
				viewportHeight: window.innerHeight,
				scrollWidth: document.documentElement.scrollWidth,
				clientWidth: document.documentElement.clientWidth,
			};
		});
		expect(metrics.zoneBottom).toBeLessThanOrEqual(metrics.viewportHeight);
		expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
	});

	test('keeps the merge action and Scroll Stitch visible without scrolling', async ({ page }) => {
		await page.goto('/');
		const files = Array.from({ length: 6 }, (_, index) =>
			path.join(fixturesDir, index % 2 === 0 ? 'red.png' : 'blue.png')
		);
		await page.getByTestId('file-input').setInputFiles(files);
		await expect(page.getByTestId('image-item')).toHaveCount(6);
		const mergeButton = page.getByTestId('merge-button');
		await expect(mergeButton).toBeEnabled();
		const optionsTrigger = page.locator('.options-trigger');
		await expect(optionsTrigger).toBeVisible();
		await expect(optionsTrigger).toContainText('Scroll Stitch');
		const metrics = await page.evaluate(() => {
			const button = document.querySelector('[data-testid="merge-button"]');
			const trigger = document.querySelector('.options-trigger');
			if (!button || !trigger) throw new Error('action bar elements missing');
			const buttonBounds = button.getBoundingClientRect();
			const triggerBounds = trigger.getBoundingClientRect();
			return {
				buttonVisible: buttonBounds.top >= 0 && buttonBounds.bottom <= window.innerHeight,
				triggerVisible: triggerBounds.top >= 0 && triggerBounds.bottom <= window.innerHeight,
				scrollWidth: document.documentElement.scrollWidth,
				clientWidth: document.documentElement.clientWidth,
			};
		});
		expect(metrics.buttonVisible).toBe(true);
		expect(metrics.triggerVisible).toBe(true);
		expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
	});

	test('opens merge options in a bottom sheet on narrow screens', async ({ page }) => {
		await page.goto('/');
		await page
			.getByTestId('file-input')
			.setInputFiles([path.join(fixturesDir, 'red.png'), path.join(fixturesDir, 'blue.png')]);
		await expect(page.getByTestId('image-item')).toHaveCount(2);
		const panel = page.locator('.controls-panel');
		await expect(panel).toBeHidden();
		const trigger = page.locator('.options-trigger');
		await trigger.click();
		await expect(panel).toBeVisible();
		await expect(trigger).toHaveAttribute('aria-expanded', 'true');
		const horizontal = page.getByRole('button', { name: 'Horizontal', exact: true });
		await horizontal.click();
		await expect(horizontal).toHaveAttribute('aria-pressed', 'true');
		await expect(trigger).toContainText('Horizontal');
		await page.keyboard.press('Escape');
		await expect(panel).toBeHidden();
		await expect(trigger).toHaveAttribute('aria-expanded', 'false');
		await trigger.click();
		await expect(panel).toBeVisible();
		await page.getByRole('button', { name: 'Done' }).click();
		await expect(panel).toBeHidden();
	});
});

test.describe('Mobile layout at 390px', () => {
	test.use({ viewport: { width: 390, height: 844 } });

	test('shows compact ordered cards without horizontal overflow', async ({ page }) => {
		await page.goto('/');
		await page
			.getByTestId('file-input')
			.setInputFiles([
				path.join(fixturesDir, 'red.png'),
				path.join(fixturesDir, 'blue.png'),
				path.join(fixturesDir, 'green.png'),
			]);
		await expect(page.getByTestId('image-item')).toHaveCount(3);
		const metrics = await page.evaluate(() => {
			const cards = Array.from(document.querySelectorAll('[data-testid="image-item"]'));
			const bounds = cards.map((card) => {
				const rect = card.getBoundingClientRect();
				return { left: rect.left, width: rect.width, height: rect.height };
			});
			return {
				bounds,
				scrollWidth: document.documentElement.scrollWidth,
				clientWidth: document.documentElement.clientWidth,
			};
		});
		expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.clientWidth + 1);
		expect(metrics.bounds.length).toBe(3);
		for (const cardBounds of metrics.bounds) {
			expect(cardBounds.height).toBeLessThan(130);
			expect(cardBounds.left).toBe(metrics.bounds[0].left);
		}
		await expect(page.getByRole('button', { name: 'Preview red.png' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Clear' })).toBeVisible();
		await expect(page.getByRole('button', { name: 'Add More Images' })).toBeVisible();
	});

	test('keeps tall result previews usable and clear of diagnostics', async ({ page }) => {
		await page.goto('/');
		await page
			.getByTestId('file-input')
			.setInputFiles([
				path.join(fixturesDir, 'mobile-comment-frame-1.png'),
				path.join(fixturesDir, 'mobile-comment-frame-2.png'),
			]);
		await expect(page.getByTestId('image-item')).toHaveCount(2);
		await page.locator('.options-trigger').click();
		await page.getByRole('button', { name: 'Direct', exact: true }).click();
		await page.getByRole('button', { name: 'Done' }).click();
		await page.getByTestId('merge-button').click();
		await expect(page.getByTestId('preview')).toBeVisible({ timeout: 30000 });
		await expect
			.poll(async () =>
				page.evaluate(() => {
					const frame = document.querySelector('[data-testid="seam-preview-frame"]');
					if (!frame) throw new Error('result preview frame missing');
					return frame.getBoundingClientRect().width;
				})
			)
			.toBeGreaterThan(300);
		const metrics = await page.evaluate(() => {
			const surface = document.querySelector('.preview-surface');
			const frame = document.querySelector('[data-testid="seam-preview-frame"]');
			const panel = document.querySelector('[data-testid="preview"]');
			const diagnostics = document.querySelector('[data-testid="build-diagnostics"]');
			if (!surface || !frame || !panel || !diagnostics)
				throw new Error('result layout elements missing');
			const frameBounds = frame.getBoundingClientRect();
			const panelBounds = panel.getBoundingClientRect();
			const diagnosticsBounds = diagnostics.getBoundingClientRect();
			return {
				frameWidth: frameBounds.width,
				frameHeight: frameBounds.height,
				surfaceClientWidth: surface.clientWidth,
				surfaceClientHeight: surface.clientHeight,
				surfaceScrollWidth: surface.scrollWidth,
				surfaceScrollHeight: surface.scrollHeight,
				panelBottom: panelBounds.bottom,
				diagnosticsTop: diagnosticsBounds.top,
			};
		});
		expect(metrics.frameWidth).toBeLessThanOrEqual(metrics.surfaceClientWidth + 1);
		expect(metrics.surfaceScrollWidth).toBeLessThanOrEqual(metrics.surfaceClientWidth + 1);
		expect(metrics.frameHeight).toBeGreaterThan(metrics.surfaceClientHeight);
		expect(metrics.surfaceScrollHeight).toBeGreaterThan(metrics.surfaceClientHeight);
		expect(metrics.diagnosticsTop).toBeGreaterThanOrEqual(metrics.panelBottom - 1);
	});
});
