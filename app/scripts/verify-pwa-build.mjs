import { createHash } from 'node:crypto';
import {
	cpSync,
	existsSync,
	mkdtempSync,
	readFileSync,
	readdirSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { computePwaBuildInfo, CRITICAL_FILES, runPostbuild } from './postbuild.mjs';

const appRoot = process.cwd();
const dist = join(appRoot, 'dist');
const failures = [];

function fail(message) {
	failures.push(message);
}

function metaContent(html, name) {
	const prefix = `<meta name="${name}" content="`;
	const start = html.indexOf(prefix);
	if (start < 0) return null;
	const valueStart = start + prefix.length;
	const end = html.indexOf('"', valueStart);
	return end < 0 ? null : html.slice(valueStart, end);
}

function portableRelative(path) {
	return relative(appRoot, path).split(sep).join('/');
}

function walk(directory, output = []) {
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		if (
			entry.name === 'node_modules' ||
			entry.name === 'dist' ||
			entry.name === 'playwright-report' ||
			entry.name === 'test-results'
		) {
			continue;
		}
		const path = join(directory, entry.name);
		if (entry.isDirectory()) walk(path, output);
		else if (entry.isFile()) output.push(path);
	}
	return output;
}

function verifyUnitTestInfrastructureAbsent() {
	const packageJson = JSON.parse(readFileSync(join(appRoot, 'package.json'), 'utf8'));
	const prohibitedPackages = new Set([
		'@testing-library/dom',
		'@testing-library/jest-dom',
		'@testing-library/react',
		'ava',
		'happy-dom',
		'jest',
		'jsdom',
		'mocha',
		'vitest',
	]);
	for (const section of ['dependencies', 'devDependencies']) {
		for (const name of Object.keys(packageJson[section] ?? {})) {
			if (prohibitedPackages.has(name)) fail(`unit-test dependency is present: ${name}`);
		}
	}
	for (const [name, command] of Object.entries(packageJson.scripts ?? {})) {
		if (/\b(?:ava|jest|mocha|vitest)\b/.test(command)) {
			fail(`unit-test command is present in script ${name}`);
		}
	}
	for (const path of walk(appRoot)) {
		const name = path.split(sep).pop() ?? '';
		const normalized = portableRelative(path);
		if (
			/^(?:jest|vitest)\.config\.[cm]?[jt]s$/.test(name) ||
			/^jest\.setup\.[cm]?[jt]s$/.test(name)
		) {
			fail(`unit-test configuration is present: ${normalized}`);
		}
		if (/\.(?:spec|test)\.[cm]?[jt]sx?$/.test(name) && !normalized.startsWith('tests/')) {
			fail(`non-E2E test file is present: ${normalized}`);
		}
	}
}

function verifyModelOnlyChange(info) {
	const temporaryRoot = mkdtempSync(join(tmpdir(), 'merge-images-pwa-verify-'));
	try {
		const temporaryDist = join(temporaryRoot, 'dist');
		cpSync(dist, temporaryDist, { recursive: true });
		const modelPath = join(temporaryDist, 'models/scrollstitch-fp16.onnx');
		const modelBytes = readFileSync(modelPath);
		modelBytes[0] = modelBytes[0] === 0 ? 1 : 0;
		writeFileSync(modelPath, modelBytes);
		const changed = runPostbuild(temporaryRoot);
		if (changed.buildVersion === info.buildVersion) {
			fail('cache version did not change when only ONNX model bytes changed');
		}
		const changedServiceWorker = readFileSync(join(temporaryDist, 'sw.js'), 'utf8');
		if (!changedServiceWorker.includes(`'${changed.cacheVersion}'`)) {
			fail('mutated-model service worker does not contain the changed cache version');
		}
	} finally {
		rmSync(temporaryRoot, { recursive: true, force: true });
	}
}

let info = null;
try {
	if (!existsSync(dist)) throw new Error('dist is missing');
	info = computePwaBuildInfo(dist);
} catch (error) {
	fail(error instanceof Error ? error.message : String(error));
}

if (info) {
	const indexPath = join(dist, 'index.html');
	const notFoundPath = join(dist, '404.html');
	const serviceWorkerPath = join(dist, 'sw.js');
	const html = readFileSync(indexPath, 'utf8');
	const serviceWorker = readFileSync(serviceWorkerPath, 'utf8');
	if (serviceWorker.includes('__BUILD_VERSION__'))
		fail('service worker build placeholder was not replaced');
	const cacheVersionMatch = serviceWorker.match(/const CACHE_VERSION = '([^']+)';/);
	if (!cacheVersionMatch) fail('service worker cache version is missing');
	else if (cacheVersionMatch[1] !== info.cacheVersion) {
		fail(
			`service worker cache version ${cacheVersionMatch[1]} does not match ${info.cacheVersion}`
		);
	}
	const precacheMatch = serviceWorker.match(/const PRECACHE_ASSETS = (\[[^\n]*\]);/);
	if (!precacheMatch) fail('service worker precache asset list is missing');
	else {
		try {
			const precacheAssets = JSON.parse(precacheMatch[1]);
			if (JSON.stringify(precacheAssets) !== JSON.stringify(info.precacheAssets)) {
				fail('service worker precache asset list does not match built JS/CSS assets');
			}
		} catch {
			fail('service worker precache asset list is not valid JSON');
		}
	}
	if (!info.cacheCriticalSha256.startsWith(info.buildVersion)) {
		fail('build version is not derived from the cache-critical content hash');
	}
	if (!info.cacheVersion.endsWith(info.buildVersion)) {
		fail('cache version does not contain the build version');
	}
	if (!serviceWorker.includes("'./index.html'")) {
		fail('service worker does not precache index.html');
	}
	for (const criticalPath of CRITICAL_FILES) {
		if (!existsSync(join(dist, criticalPath)))
			fail(`correctness-critical file is missing: ${criticalPath}`);
		if (!serviceWorker.includes(`'./${criticalPath}'`)) {
			fail(`correctness-critical file is not precached by the service worker: ${criticalPath}`);
		}
	}
	const modelHash = createHash('sha256')
		.update(readFileSync(join(dist, 'models/scrollstitch-fp16.onnx')))
		.digest('hex');
	if (modelHash !== info.modelSha256)
		fail('computed model hash does not match production model bytes');
	if (metaContent(html, 'merge-images-build-version') !== info.buildVersion) {
		fail('index.html does not contain the intended build version');
	}
	if (metaContent(html, 'merge-images-cache-version') !== info.cacheVersion) {
		fail('index.html does not contain the intended cache version');
	}
	if (metaContent(html, 'merge-images-model-sha256') !== modelHash) {
		fail('index.html does not contain the intended model hash');
	}
	if (metaContent(html, 'merge-images-onnx-runtime-sha256') !== info.onnxRuntimeSha256) {
		fail('index.html does not contain the intended ONNX runtime hash');
	}
	if (!existsSync(notFoundPath) || readFileSync(notFoundPath, 'utf8') !== html) {
		fail('404.html does not match the versioned index.html');
	}
	for (const token of ['cacheFirst', 'networkFirst', 'staleWhileRevalidate', 'SKIP_WAITING']) {
		if (!serviceWorker.includes(token)) fail(`service worker is missing ${token} behavior`);
	}
	if (serviceWorker.includes('caches.match(')) {
		fail('service worker can fall back to caches outside the active cache version');
	}
	verifyModelOnlyChange(info);
}

verifyUnitTestInfrastructureAbsent();

if (failures.length > 0) {
	console.error(failures.join('\n'));
	process.exit(1);
}
console.log('PWA build verification passed');
