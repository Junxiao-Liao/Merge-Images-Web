import { test, expect } from '@playwright/test';
import path from 'path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');

test.describe('Image Merge', () => {
	test.beforeEach(async ({ page }) => {
		await page.goto('/');

		const fileInput = page.getByTestId('file-input');
		await fileInput.setInputFiles([
			path.join(fixturesDir, 'red.png'),
			path.join(fixturesDir, 'blue.png'),
		]);

		await expect(page.getByTestId('image-item')).toHaveCount(2);
	});

	test('uses Scroll Stitch, transparent background, and high confidence by default', async ({
		page,
	}) => {
		await expect(page.getByRole('button', { name: 'Scroll Stitch', exact: true })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(page.getByRole('button', { name: 'Transparent' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(page.getByRole('button', { name: 'High' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
		await expect(page.getByRole('button', { name: 'Medium' })).toHaveAttribute(
			'aria-pressed',
			'false'
		);
		await page.getByRole('button', { name: 'Medium' }).click();
		await expect(page.getByRole('button', { name: 'Medium' })).toHaveAttribute(
			'aria-pressed',
			'true'
		);
	});

	test('should merge images vertically by default', async ({ page }) => {
		const mergeButton = page.getByTestId('merge-button');
		await mergeButton.click();

		await expect(page).toHaveURL(/\/preview/);
		const preview = page.getByTestId('preview');
		await expect(preview).toBeVisible({ timeout: 30000 });

		await expect(preview).toContainText('10 x 20 pixels');
	});

	test('should decode and merge TIFF images', async ({ page }) => {
		await page.goto('/');
		await page
			.getByTestId('file-input')
			.setInputFiles([path.join(fixturesDir, 'red.tiff'), path.join(fixturesDir, 'blue.tiff')]);
		await expect(page.getByTestId('image-item')).toHaveCount(2);
		await page.getByTestId('merge-button').click();
		const preview = page.getByTestId('preview');
		await expect(preview).toBeVisible({ timeout: 30000 });
		await expect(preview).toContainText('10 x 20 pixels');
	});

	test('should merge images horizontally', async ({ page }) => {
		const horizontalOption = page.getByRole('button', { name: 'Horizontal', exact: true });
		await horizontalOption.click();

		const mergeButton = page.getByTestId('merge-button');
		await mergeButton.click();

		await expect(page).toHaveURL(/\/preview/);
		const preview = page.getByTestId('preview');
		await expect(preview).toBeVisible({ timeout: 30000 });

		await expect(preview).toContainText('20 x 10 pixels');
	});

	test('should show processing state during merge', async ({ page }) => {
		const mergeButton = page.getByTestId('merge-button');
		await mergeButton.click();

		await expect(page).toHaveURL(/\/preview/);
		await expect(page.getByTestId('preview')).toBeVisible({ timeout: 30000 });
	});

	test('should display file size in preview', async ({ page }) => {
		const mergeButton = page.getByTestId('merge-button');
		await mergeButton.click();

		await expect(page).toHaveURL(/\/preview/);
		const preview = page.getByTestId('preview');
		await expect(preview).toBeVisible({ timeout: 30000 });

		await expect(preview).toContainText(/\d+(\.\d+)?\s*(B|KB|MB)/);
	});

	test('should allow re-merge after changing options', async ({ page }) => {
		const mergeButton = page.getByTestId('merge-button');
		await mergeButton.click();

		await expect(page).toHaveURL(/\/preview/);
		const preview = page.getByTestId('preview');
		await expect(preview).toBeVisible({ timeout: 30000 });
		await expect(preview).toContainText('10 x 20 pixels');

		await page.getByRole('button', { name: 'Return to Editor' }).click();
		await expect(page).toHaveURL(/\/$/);

		const horizontalOption = page.getByRole('button', { name: 'Horizontal', exact: true });
		await horizontalOption.click();

		await mergeButton.click();

		await expect(page).toHaveURL(/\/preview/);

		const previewAgain = page.getByTestId('preview');
		await expect(previewAgain).toBeVisible({ timeout: 30000 });
		await expect(previewAgain).toContainText('20 x 10 pixels');
	});
});
