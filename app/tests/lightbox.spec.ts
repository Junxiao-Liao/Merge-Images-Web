import { test, expect } from '@playwright/test';
import path from 'path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');

test.describe('Image lightbox', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/');
		await page
			.getByTestId('file-input')
			.setInputFiles([
				path.join(fixturesDir, 'red.png'),
				path.join(fixturesDir, 'blue.png'),
				path.join(fixturesDir, 'green.png'),
			]);
		await expect(page.getByTestId('image-item')).toHaveCount(3);
	});

	test('opens an uploaded image and navigates with controls, image clicks, and keyboard', async ({
		page,
	}) => {
		const openButton = page.getByRole('button', { name: 'Preview red.png' });
		await openButton.click();
		await expect(page.getByTestId('image-lightbox')).toBeVisible();
		await expect(page.locator('.lightbox-meta')).toContainText('1 of 3');
		await expect(page.locator('.lightbox-meta')).toContainText('red.png');
		await expect(page.locator('.lightbox-meta')).toContainText('10 x 10 pixels');

		await page.getByRole('button', { name: 'Next image' }).click();
		await expect(page.locator('.lightbox-meta')).toContainText('2 of 3');
		await expect(page.locator('.lightbox-meta')).toContainText('blue.png');

		await page.getByTestId('lightbox-image').click();
		await expect(page.locator('.lightbox-meta')).toContainText('3 of 3');
		await expect(page.locator('.lightbox-meta')).toContainText('green.png');

		await page.keyboard.press('ArrowRight');
		await expect(page.locator('.lightbox-meta')).toContainText('1 of 3');
		await page.keyboard.press('ArrowLeft');
		await expect(page.locator('.lightbox-meta')).toContainText('3 of 3');
		await page.getByRole('button', { name: 'Previous image' }).click();
		await expect(page.locator('.lightbox-meta')).toContainText('2 of 3');

		await page.keyboard.press('Escape');
		await expect(page.getByTestId('image-lightbox')).toHaveCount(0);
		await expect(page.getByRole('button', { name: 'Preview red.png' })).toBeFocused();
	});

	test('closes from the close button and backdrop', async ({ page }) => {
		await page.getByRole('button', { name: 'Preview red.png' }).click();
		await expect(page.getByTestId('image-lightbox')).toBeVisible();
		await page.getByTestId('lightbox-close').click();
		await expect(page.getByTestId('image-lightbox')).toHaveCount(0);

		await page.getByRole('button', { name: 'Preview red.png' }).click();
		await expect(page.getByTestId('image-lightbox')).toBeVisible();
		await page.mouse.click(8, 8);
		await expect(page.getByTestId('image-lightbox')).toHaveCount(0);
	});

	test('supports actual-size viewing and touch swipe navigation', async ({ page }) => {
		await page.setViewportSize({ width: 390, height: 844 });
		await page.goto('/');
		await page
			.getByTestId('file-input')
			.setInputFiles([
				path.join(fixturesDir, 'scroll-first.png'),
				path.join(fixturesDir, 'scroll-second.png'),
			]);
		await expect(page.getByTestId('image-item')).toHaveCount(2);
		await page.getByRole('button', { name: 'Preview scroll-first.png' }).click();
		await expect(page.getByTestId('image-lightbox')).toBeVisible();

		await page.evaluate(() => {
			const stage = document.querySelector('.lightbox-stage');
			if (!stage) throw new Error('lightbox stage missing');
			const start = new Touch({ identifier: 1, target: stage, clientX: 300, clientY: 400 });
			const end = new Touch({ identifier: 1, target: stage, clientX: 100, clientY: 400 });
			stage.dispatchEvent(
				new TouchEvent('touchstart', {
					bubbles: true,
					touches: [start],
					targetTouches: [start],
					changedTouches: [start],
				})
			);
			stage.dispatchEvent(
				new TouchEvent('touchend', {
					bubbles: true,
					touches: [],
					targetTouches: [],
					changedTouches: [end],
				})
			);
		});
		await expect(page.locator('.lightbox-meta')).toContainText('scroll-second.png');

		const fitted = await page.getByTestId('lightbox-image').boundingBox();
		await page.getByRole('button', { name: 'View actual size' }).click();
		const actual = await page.getByTestId('lightbox-image').boundingBox();
		expect(actual?.width).toBeGreaterThan(fitted?.width ?? 0);
	});
});
