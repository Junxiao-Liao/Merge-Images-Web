import { test, expect } from '@playwright/test';
import path from 'path';

const fixturesDir = path.join(import.meta.dirname, 'fixtures');

test.describe('Internationalization', () => {
	test('switches between English and Simplified Chinese and persists the choice', async ({
		page,
	}) => {
		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('lang', 'en');
		await expect(page.getByTestId('drop-zone')).toContainText(
			'Drop images here or click to select'
		);
		await page.getByTestId('language-select').selectOption('zh-CN');
		await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
		await expect(page.getByTestId('drop-zone')).toContainText('将图片拖到这里，或点击选择');
		await expect(page.getByTestId('merge-button')).toContainText('请至少添加 2 张图片');
		await page.reload();
		await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
		await expect(page.getByTestId('drop-zone')).toContainText('将图片拖到这里，或点击选择');
		await page.getByTestId('language-select').selectOption('en');
		await expect(page.locator('html')).toHaveAttribute('lang', 'en');
		await expect(page.getByTestId('drop-zone')).toContainText(
			'Drop images here or click to select'
		);
	});

	test('uses Simplified Chinese throughout the merge workflow', async ({ page }) => {
		await page.goto('/');
		await page.getByTestId('language-select').selectOption('zh-CN');
		await page
			.getByTestId('file-input')
			.setInputFiles([path.join(fixturesDir, 'red.png'), path.join(fixturesDir, 'blue.png')]);
		await expect(page.getByRole('button', { name: '直接拼接', exact: true })).toBeVisible();
		await page.getByRole('button', { name: '直接拼接', exact: true }).click();
		await page.getByTestId('merge-button').click();
		await expect(page.getByTestId('preview')).toBeVisible({ timeout: 30000 });
		await expect(page.getByTestId('preview')).toContainText('10 x 20 像素');
		await expect(page.getByTestId('download-button')).toContainText('下载 merged.png');
		await expect(page.getByRole('button', { name: '返回编辑器' })).toBeVisible();
	});
});

test.describe('Internationalization browser detection', () => {
	test.use({ locale: 'zh-CN' });

	test('detects Simplified Chinese from the browser locale', async ({ page }) => {
		await page.goto('/');
		await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
		await expect(page.getByTestId('drop-zone')).toContainText('将图片拖到这里，或点击选择');
	});
});
