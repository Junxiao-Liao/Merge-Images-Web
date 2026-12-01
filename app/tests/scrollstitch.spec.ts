import { test, expect, type Page } from '@playwright/test';
import path from 'path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');

function fixture(name: string): string {
	return path.join(fixturesDir, name);
}

async function mergeFiles(page: Page, names: string[]) {
	await page.goto('/');
	await page.getByTestId('file-input').setInputFiles(names.map(fixture));
	await expect(page.getByTestId('image-item')).toHaveCount(names.length, { timeout: 15000 });
	await page.getByTestId('merge-button').click();
	await expect(page).toHaveURL(/\/preview/, { timeout: 30000 });
	await expect(page.getByTestId('preview')).toBeVisible({ timeout: 30000 });
}

test.describe('Scroll Stitch', () => {
	test('runs model-guided vertical stitching', async ({ page }) => {
		await mergeFiles(page, ['scroll-first.png', 'scroll-second.png']);
		const text = await page.getByTestId('preview').textContent();
		const dimensions = /([\d,]+) x ([\d,]+) pixels/.exec(text ?? '');
		expect(dimensions).not.toBeNull();
		expect(Number(dimensions?.[1].replaceAll(',', ''))).toBe(375);
		expect(Math.abs(Number(dimensions?.[2].replaceAll(',', '')) - 1291)).toBeLessThanOrEqual(8);
	});
});

test.describe('Scroll Stitch horizontal', () => {
	test('runs horizontal stitching through rotation and disables manual seams', async ({ page }) => {
		await page.goto('/');
		await page
			.getByTestId('file-input')
			.setInputFiles([
				fixture('horizontal-scroll-first.png'),
				fixture('horizontal-scroll-second.png'),
			]);
		await expect(page.getByTestId('image-item')).toHaveCount(2, { timeout: 15000 });
		await page.getByRole('button', { name: 'Horizontal', exact: true }).click();
		await page.getByTestId('merge-button').click();
		await expect(page.getByTestId('preview')).toBeVisible({ timeout: 30000 });
		const text = await page.getByTestId('preview').textContent();
		const dimensions = /([\d,]+) x ([\d,]+) pixels/.exec(text ?? '');
		expect(dimensions).not.toBeNull();
		expect(Math.abs(Number(dimensions?.[1].replaceAll(',', '')) - 1291)).toBeLessThanOrEqual(8);
		expect(Number(dimensions?.[2].replaceAll(',', ''))).toBe(375);
		await expect(page.getByTestId('adjust-seams-button')).toBeDisabled();
	});
});

test.describe('Scroll Stitch fallback', () => {
	test('directly merges reversed scroll inputs without cropping', async ({ page }) => {
		await mergeFiles(page, ['scroll-second.png', 'scroll-first.png']);
		await expect(page.getByTestId('preview')).toContainText(/375 x 1,596 pixels/);
		await page.getByTestId('adjust-seams-button').click();
		await expect(page.getByTestId('seam-marker-0')).toContainText('Fallback pair 1');
		await expect(page.getByTestId('seam-cut-line')).toHaveCount(0);
	});

	test('directly merges unrelated inputs without cropping', async ({ page }) => {
		await mergeFiles(page, ['red.png', 'blue.png']);
		await expect(page.getByTestId('preview')).toContainText(/10 x 20 pixels/);
		await expect(page.getByTestId('stitch-diagnostics')).toContainText('fallback');
	});

	test('directly merges identical inputs without cropping', async ({ page }) => {
		await mergeFiles(page, ['scroll-first.png', 'scroll-first.png']);
		await expect(page.getByTestId('preview')).toContainText(/375 x 1,596 pixels/);
		await expect(page.getByTestId('stitch-diagnostics')).toContainText('fallback');
	});
});
