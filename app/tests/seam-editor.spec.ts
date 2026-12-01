import { test, expect, type Page } from '@playwright/test';
import path from 'path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');
const mobileFrames = [
	'mobile-comment-frame-1.png',
	'mobile-comment-frame-2.png',
	'mobile-comment-frame-3.png',
];

function fixture(name: string): string {
	return path.join(fixturesDir, name);
}

async function mergeMobileFrames(page: Page) {
	await page.goto('/');
	await page.getByTestId('file-input').setInputFiles(mobileFrames.map(fixture));
	await expect(page.getByTestId('image-item')).toHaveCount(3, { timeout: 15000 });
	await page.getByTestId('merge-button').click();
	await expect(page.getByTestId('preview')).toBeVisible({ timeout: 45000 });
}

async function resultHeight(page: Page): Promise<number> {
	const text = await page.getByTestId('preview').textContent();
	const match = /[\d,]+ x ([\d,]+) pixels/.exec(text ?? '');
	expect(match).not.toBeNull();
	return Number(match?.[1].replaceAll(',', ''));
}

async function openFirstSeam(page: Page) {
	const marker = page.getByTestId('seam-marker-0');
	await marker.scrollIntoViewIfNeeded();
	await marker.click();
	await expect(page.getByTestId('seam-cut-line')).toBeVisible();
}

test.describe('Mobile scroll sequence seams', () => {
	test('stitches three mobile-comment frames and displays both seams', async ({ page }) => {
		await mergeMobileFrames(page);
		await expect(page.getByTestId('preview')).toContainText('1,290 x 6,056 pixels');
		await expect(page.getByTestId('stitch-diagnostics')).toContainText('Pair 1');
		await expect(page.getByTestId('stitch-diagnostics')).toContainText('accepted');
		await page.getByTestId('adjust-seams-button').click();
		await expect(page.getByTestId('seam-overlay')).toBeVisible();
		await expect(page.locator('[data-testid^="seam-marker-"]')).toHaveCount(2);
		const positions = await page.evaluate(() =>
			[...document.querySelectorAll('[data-testid^="seam-marker-"]')].map((element) =>
				Number((element as HTMLElement).style.top.replace('%', ''))
			)
		);
		expect(Math.abs(positions[0] - (2514 / 6056) * 100)).toBeLessThan(1.5);
		expect(Math.abs(positions[1] - (4104 / 6056) * 100)).toBeLessThan(1.5);
	});

	test('supports keyboard editing, reset, and drag recomposition', async ({ page }) => {
		test.setTimeout(90000);
		await mergeMobileFrames(page);
		const automaticHeight = await resultHeight(page);
		expect(automaticHeight).toBe(6056);
		await page.getByTestId('adjust-seams-button').click();
		await openFirstSeam(page);
		const cutLine = page.getByTestId('seam-cut-line');
		await expect(cutLine).toBeFocused();
		await expect(page.locator('.seam-valid-range')).toBeVisible();
		await cutLine.press('ArrowDown');
		await expect(cutLine).toHaveAttribute('aria-valuenow', '1');
		await cutLine.press('Escape');
		await expect(cutLine).toHaveCount(0);
		await openFirstSeam(page);
		await expect(cutLine).toHaveAttribute('aria-valuenow', '0');
		await cutLine.press('ArrowDown');
		await page.getByTestId('seam-cancel').click();
		await openFirstSeam(page);
		await expect(cutLine).toHaveAttribute('aria-valuenow', '0');
		for (let index = 0; index < 6; index++) await cutLine.press('ArrowDown');
		await expect(cutLine).toHaveAttribute('aria-valuenow', '6');
		await cutLine.press('Enter');
		await expect.poll(() => resultHeight(page), { timeout: 30000 }).toBe(automaticHeight);

		await openFirstSeam(page);
		await page.getByTestId('seam-reset').click();
		await expect.poll(() => resultHeight(page), { timeout: 30000 }).toBe(automaticHeight);

		await openFirstSeam(page);
		const metrics = await page.evaluate(() => {
			const line = document.querySelector('[data-testid="seam-cut-line"]')?.getBoundingClientRect();
			const overlay = document
				.querySelector('[data-testid="seam-overlay"]')
				?.getBoundingClientRect();
			if (!line || !overlay) throw new Error('seam editor geometry missing');
			return {
				x: line.left + line.width / 2,
				y: line.top + line.height / 2,
				overlayHeight: overlay.height,
			};
		});
		const dragDistance = 8 / (automaticHeight / metrics.overlayHeight);
		await page.mouse.move(metrics.x, metrics.y);
		await page.mouse.down();
		await page.mouse.move(metrics.x, metrics.y + dragDistance, { steps: 4 });
		await page.mouse.up();
		const dragOffset = Number(await cutLine.getAttribute('aria-valuenow'));
		expect(dragOffset).toBeGreaterThanOrEqual(5);
		expect(dragOffset).toBeLessThanOrEqual(11);
		await page.getByTestId('seam-confirm').click();
		await expect.poll(() => resultHeight(page), { timeout: 30000 }).toBe(automaticHeight);
	});
});
