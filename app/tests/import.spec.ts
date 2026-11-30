import { test, expect } from '@playwright/test';
import path from 'path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');

test.describe('Image Import', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/');
	});

	test('should display empty state initially', async ({ page }) => {
		const dropZone = page.getByTestId('drop-zone');
		await expect(dropZone).toBeVisible();
		await expect(dropZone).toContainText('Drop images here or click to select');
		await expect(dropZone).toContainText('PNG, JPG, GIF, WebP, TIFF supported');
	});

	test('should import images via file picker', async ({ page }) => {
		const fileInput = page.getByTestId('file-input');


		await fileInput.setInputFiles([
			path.join(fixturesDir, 'red.png'),
			path.join(fixturesDir, 'blue.png')
		]);


		const imageItems = page.getByTestId('image-item');
		await expect(imageItems).toHaveCount(2);


		await expect(page.getByTestId('drop-zone')).not.toBeVisible();
	});

	test('should show merge button disabled with less than 2 images', async ({ page }) => {
		const mergeButton = page.getByTestId('merge-button');
		await expect(mergeButton).toBeDisabled();
		await expect(mergeButton).toContainText('Add at least 2 images');
	});

	test('should enable merge button with 2+ images', async ({ page }) => {
		const fileInput = page.getByTestId('file-input');
		await fileInput.setInputFiles([
			path.join(fixturesDir, 'red.png'),
			path.join(fixturesDir, 'blue.png')
		]);

		const mergeButton = page.getByTestId('merge-button');
		await expect(mergeButton).toBeEnabled();
		await expect(mergeButton).toContainText('Merge 2 Images');
	});

	test('should allow adding more images after initial import', async ({ page }) => {
		const fileInput = page.getByTestId('file-input');
		await fileInput.setInputFiles([path.join(fixturesDir, 'red.png')]);


		await expect(page.getByTestId('image-item')).toHaveCount(1, { timeout: 10000 });


		const addMoreButton = page.getByRole('button', { name: 'Add More Images' });
		await expect(addMoreButton).toBeVisible({ timeout: 10000 });


		const addMoreInput = page.locator('input[type="file"]').first();
		await addMoreInput.setInputFiles([path.join(fixturesDir, 'blue.png')]);


		await expect(page.getByTestId('image-item')).toHaveCount(2, { timeout: 10000 });
	});
});
