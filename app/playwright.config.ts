import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config();

const configuredBasePath = process.env.BASE_PATH || '';
const basePath = configuredBasePath ? `${configuredBasePath.replace(/\/+$/, '')}/` : '';

export default defineConfig({
	testDir: './tests',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 2 : 0,
	workers: 1,
	reporter: 'html',
	use: {
		baseURL: `http://localhost:4173${basePath}`,
		trace: 'on-first-retry',
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] },
		},
		{
			name: 'firefox',
			use: { ...devices['Desktop Firefox'] },
		},
		{
			name: 'webkit',
			use: { ...devices['Desktop Safari'] },
		},
	],
	webServer: {
		command: 'npm run build && npm run preview',
		url: `http://localhost:4173${basePath}`,
		reuseExistingServer: !process.env.CI,
		timeout: 120000,
	},
});
