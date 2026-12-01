import { test, expect } from '@playwright/test';
import path from 'path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');

test.describe('Scroll Stitch', () => {
	test('runs model-guided vertical stitching', async ({ page }) => {
		await page.goto('/');
		const fileInput = page.getByTestId('file-input');
		await fileInput.setInputFiles([
			path.join(fixturesDir, 'scroll-first.png'),
			path.join(fixturesDir, 'scroll-second.png'),
		]);
		await expect(page.getByTestId('image-item')).toHaveCount(2, { timeout: 15000 });
		await page.getByRole('button', { name: 'Scroll Stitch', exact: true }).click();
		await page.getByTestId('merge-button').click();
		await expect(page).toHaveURL(/\/preview/, { timeout: 30000 });
		const preview = page.getByTestId('preview');
		await expect(preview).toBeVisible({ timeout: 30000 });
		const text = await preview.textContent();
		const dimensions = /([\d,]+) x ([\d,]+) pixels/.exec(text ?? '');
		expect(dimensions).not.toBeNull();
		expect(Number(dimensions?.[1].replaceAll(',', ''))).toBe(375);
		expect(Math.abs(Number(dimensions?.[2].replaceAll(',', '')) - 1291)).toBeLessThanOrEqual(100);
	});
});

test.describe('Scroll Stitch horizontal', () => {
	test('runs horizontal stitching through rotation', async ({ page }) => {
		await page.goto('/');
		const fileInput = page.getByTestId('file-input');
		await fileInput.setInputFiles([
			path.join(fixturesDir, 'horizontal-scroll-first.png'),
			path.join(fixturesDir, 'horizontal-scroll-second.png'),
		]);
		await expect(page.getByTestId('image-item')).toHaveCount(2, { timeout: 15000 });
		await page.getByRole('button', { name: 'Horizontal', exact: true }).click();
		await page.getByRole('button', { name: 'Scroll Stitch', exact: true }).click();
		await page.getByTestId('merge-button').click();
		await expect(page).toHaveURL(/\/preview/, { timeout: 30000 });
		const preview = page.getByTestId('preview');
		await expect(preview).toBeVisible({ timeout: 30000 });
		const text = await preview.textContent();
		const dimensions = /([\d,]+) x ([\d,]+) pixels/.exec(text ?? '');
		expect(dimensions).not.toBeNull();
		expect(Math.abs(Number(dimensions?.[1].replaceAll(',', '')) - 1291)).toBeLessThanOrEqual(100);
		expect(Number(dimensions?.[2].replaceAll(',', ''))).toBe(375);
	});
});

test.describe('Scroll Stitch fallback', () => {
	test('directly merges reversed scroll inputs without cropping', async ({ page }) => {
		await page.goto('/');
		const fileInput = page.getByTestId('file-input');
		await fileInput.setInputFiles([
			path.join(fixturesDir, 'scroll-second.png'),
			path.join(fixturesDir, 'scroll-first.png'),
		]);
		await expect(page.getByTestId('image-item')).toHaveCount(2, { timeout: 15000 });
		await page.getByRole('button', { name: 'Scroll Stitch', exact: true }).click();
		await page.getByTestId('merge-button').click();
		await expect(page).toHaveURL(/\/preview/, { timeout: 30000 });
		const preview = page.getByTestId('preview');
		await expect(preview).toBeVisible({ timeout: 30000 });
		await expect(preview).toContainText(/375 x 1,596 pixels/);
	});

	test('directly merges unrelated inputs without cropping', async ({ page }) => {
		await page.goto('/');
		const fileInput = page.getByTestId('file-input');
		await fileInput.setInputFiles([
			path.join(fixturesDir, 'red.png'),
			path.join(fixturesDir, 'blue.png'),
		]);
		await expect(page.getByTestId('image-item')).toHaveCount(2, { timeout: 15000 });
		await page.getByRole('button', { name: 'Scroll Stitch', exact: true }).click();
		await page.getByTestId('merge-button').click();
		await expect(page).toHaveURL(/\/preview/, { timeout: 30000 });
		const preview = page.getByTestId('preview');
		await expect(preview).toBeVisible({ timeout: 30000 });
		await expect(preview).toContainText(/10 x 20 pixels/);
	});
});
