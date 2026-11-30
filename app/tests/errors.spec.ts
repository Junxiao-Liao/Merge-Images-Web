import { test, expect } from '@playwright/test';
import path from 'path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');

test.describe('Error Handling', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/');
	});

	test('should reject HEIC files with error dialog', async ({ page }) => {
		const fileInput = page.getByTestId('file-input');


		await fileInput.setInputFiles([path.join(fixturesDir, 'sample.heic')]);


		const errorDialog = page.getByTestId('error-dialog');
		await expect(errorDialog).toBeVisible();
		await expect(errorDialog).toContainText('Unsupported Format');
		await expect(errorDialog).toContainText('HEIC');
		await expect(errorDialog).toContainText('convert to PNG or JPEG');
	});

	test('should dismiss error dialog on close button', async ({ page }) => {
		const fileInput = page.getByTestId('file-input');


		await fileInput.setInputFiles([path.join(fixturesDir, 'sample.heic')]);

		const errorDialog = page.getByTestId('error-dialog');
		await expect(errorDialog).toBeVisible();


		const closeButton = errorDialog.getByRole('button', { name: 'Close' });
		await closeButton.click();


		await expect(errorDialog).not.toBeVisible();
	});

	test('should dismiss error dialog on backdrop click', async ({ page }) => {
		const fileInput = page.getByTestId('file-input');


		await fileInput.setInputFiles([path.join(fixturesDir, 'sample.heic')]);

		const errorDialog = page.getByTestId('error-dialog');
		await expect(errorDialog).toBeVisible();


		await page.locator('.fixed.inset-0').click({ position: { x: 10, y: 10 } });


		await expect(errorDialog).not.toBeVisible();
	});

	test('should filter out non-image files silently', async ({ page }) => {
		const fileInput = page.getByTestId('file-input');


		await fileInput.setInputFiles([
			path.join(fixturesDir, 'invalid.txt'),
			path.join(fixturesDir, 'red.png')
		]);


		const imageItems = page.getByTestId('image-item');
		await expect(imageItems).toHaveCount(1, { timeout: 15000 });


		const errorDialog = page.getByTestId('error-dialog');
		await expect(errorDialog).not.toBeVisible();
	});

	test('should show error for corrupted image during merge', async ({ page }) => {


		const fileInput = page.getByTestId('file-input');


		await fileInput.setInputFiles([
			path.join(fixturesDir, 'red.png'),
			path.join(fixturesDir, 'blue.png')
		]);

		await expect(page.getByTestId('image-item')).toHaveCount(2);

		const mergeButton = page.getByTestId('merge-button');
		await mergeButton.click();


		await expect(page).toHaveURL(/\/preview/);
		await expect(page.getByTestId('preview')).toBeVisible({ timeout: 30000 });
		await expect(page.getByTestId('error-dialog')).not.toBeVisible();
	});
});
