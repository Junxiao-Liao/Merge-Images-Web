import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BUILD_VERSION_PLACEHOLDER = '__BUILD_VERSION__';
export const CRITICAL_FILES = [
	'favicon.svg',
	'icons/icon-192.png',
	'icons/icon-512.png',
	'icons/icon-maskable-512.png',
	'manifest.webmanifest',
	'models/scrollstitch-fp16.onnx',
	'onnx/ort-wasm-simd-threaded.mjs',
	'onnx/ort-wasm-simd-threaded.wasm',
];

const METADATA_PATTERN =
	/^[ \t]*<meta name="merge-images-(?:build-version|cache-version|model-sha256|onnx-runtime-sha256)" content="[^"]*" \/>[\r\n]?/gm;

function requiredFile(path) {
	if (!existsSync(path)) throw new Error(`missing required PWA build artifact: ${path}`);
	return readFileSync(path);
}

function filesUnder(directory) {
	if (!existsSync(directory)) return [];
	const output = [];
	for (const entry of readdirSync(directory, { withFileTypes: true })) {
		const path = join(directory, entry.name);
		if (entry.isDirectory()) output.push(...filesUnder(path));
		else if (entry.isFile()) output.push(path);
	}
	return output;
}

function portablePath(path) {
	return path.split(sep).join('/');
}

function addBytes(hash, label, bytes) {
	hash.update(label);
	hash.update('\0');
	hash.update(String(bytes.length));
	hash.update('\0');
	hash.update(bytes);
}

function sha256(bytes) {
	return createHash('sha256').update(bytes).digest('hex');
}

function combinedSha256(entries) {
	const hash = createHash('sha256');
	for (const [label, bytes] of entries) addBytes(hash, label, bytes);
	return hash.digest('hex');
}

export function stripBuildInfoMetadata(html) {
	return html.replace(METADATA_PATTERN, '');
}

export function injectBuildInfoMetadata(html, info) {
	const metadata = [
		['merge-images-build-version', info.buildVersion],
		['merge-images-cache-version', info.cacheVersion],
		['merge-images-model-sha256', info.modelSha256],
		['merge-images-onnx-runtime-sha256', info.onnxRuntimeSha256],
	];
	return html.replace(/^([ \t]*)<\/head>/m, (match, indent) => {
		const childIndent = `${indent}\t`;
		const lines = metadata
			.map(([name, content]) => `${childIndent}<meta name="${name}" content="${content}" />`)
			.join('\n');
		return `${lines}\n${indent}</head>`;
	});
}

export function canonicalizeServiceWorker(source) {
	return source
		.replace(
			/const CACHE_VERSION = 'merge-images-[^']+';/,
			`const CACHE_VERSION = 'merge-images-${BUILD_VERSION_PLACEHOLDER}';`
		)
		.replace(/const PRECACHE_ASSETS = \[[^\n]*\];/, 'const PRECACHE_ASSETS = [];');
}

export function computePwaBuildInfo(distDirectory) {
	const indexPath = join(distDirectory, 'index.html');
	const serviceWorkerPath = join(distDirectory, 'sw.js');
	const indexHtml = stripBuildInfoMetadata(requiredFile(indexPath).toString('utf8'));
	const serviceWorker = canonicalizeServiceWorker(requiredFile(serviceWorkerPath).toString('utf8'));
	const assetsDirectory = join(distDirectory, 'assets');
	const assetPaths = filesUnder(assetsDirectory)
		.filter((path) => path.endsWith('.js') || path.endsWith('.css'))
		.map((path) => portablePath(relative(distDirectory, path)))
		.sort();
	const modelBytes = requiredFile(join(distDirectory, 'models/scrollstitch-fp16.onnx'));
	const runtimeMjsBytes = requiredFile(join(distDirectory, 'onnx/ort-wasm-simd-threaded.mjs'));
	const runtimeWasmBytes = requiredFile(join(distDirectory, 'onnx/ort-wasm-simd-threaded.wasm'));
	const modelSha256 = sha256(modelBytes);
	const onnxRuntimeSha256 = combinedSha256([
		['onnx/ort-wasm-simd-threaded.mjs', runtimeMjsBytes],
		['onnx/ort-wasm-simd-threaded.wasm', runtimeWasmBytes],
	]);
	const canonicalIndex = injectBuildInfoMetadata(indexHtml, {
		buildVersion: BUILD_VERSION_PLACEHOLDER,
		cacheVersion: `merge-images-${BUILD_VERSION_PLACEHOLDER}`,
		modelSha256,
		onnxRuntimeSha256,
	});
	const hash = createHash('sha256');
	hash.update('merge-images-pwa-cache-v2\0');
	addBytes(hash, 'index.html', Buffer.from(canonicalIndex));
	for (const assetPath of assetPaths) {
		addBytes(hash, assetPath, requiredFile(join(distDirectory, assetPath)));
	}
	for (const criticalPath of CRITICAL_FILES) {
		addBytes(hash, criticalPath, requiredFile(join(distDirectory, criticalPath)));
	}
	addBytes(hash, 'sw.js', Buffer.from(serviceWorker));
	const cacheCriticalSha256 = hash.digest('hex');
	const buildVersion = cacheCriticalSha256.slice(0, 16);
	return {
		buildVersion,
		cacheVersion: `merge-images-${buildVersion}`,
		cacheCriticalSha256,
		modelSha256,
		onnxRuntimeSha256,
		assetPaths,
		precacheAssets: assetPaths.map((path) => `./${path}`),
	};
}

export function renderServiceWorker(source, buildVersion, precacheAssets) {
	return canonicalizeServiceWorker(source)
		.replaceAll(BUILD_VERSION_PLACEHOLDER, buildVersion)
		.replace(
			'const PRECACHE_ASSETS = [];',
			`const PRECACHE_ASSETS = ${JSON.stringify(precacheAssets)};`
		);
}

export function runPostbuild(appRoot = process.cwd()) {
	const distDirectory = join(appRoot, 'dist');
	const indexPath = join(distDirectory, 'index.html');
	const serviceWorkerPath = join(distDirectory, 'sw.js');
	const info = computePwaBuildInfo(distDirectory);
	const html = injectBuildInfoMetadata(
		stripBuildInfoMetadata(requiredFile(indexPath).toString('utf8')),
		info
	);
	writeFileSync(indexPath, html);
	writeFileSync(join(distDirectory, '404.html'), html);
	writeFileSync(
		serviceWorkerPath,
		renderServiceWorker(
			requiredFile(serviceWorkerPath).toString('utf8'),
			info.buildVersion,
			info.precacheAssets
		)
	);
	return info;
}

const invokedPath = process.argv[1] ? resolve(process.argv[1]) : '';
if (invokedPath === fileURLToPath(import.meta.url)) {
	try {
		const info = runPostbuild();
		console.log(`PWA cache version: ${info.cacheVersion}`);
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exit(1);
	}
}
