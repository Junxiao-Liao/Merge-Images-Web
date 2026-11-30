import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const appRoot = fileURLToPath(new URL('..', import.meta.url));
const repoRoot = join(appRoot, '..');
const scannedRoots = [
	join(appRoot, 'src'),
	join(appRoot, 'tests'),
	join(appRoot, 'scripts'),
	join(repoRoot, 'engine', 'src')
];
const extensions = new Set(['.ts', '.svelte', '.js', '.mjs', '.css', '.rs']);
const failures = [];

function extensionOf(path) {
	const index = path.lastIndexOf('.');
	return index < 0 ? '' : path.slice(index);
}

function filesUnder(root) {
	if (!statSync(root, { throwIfNoEntry: false })) return [];
	const output = [];
	for (const entry of readdirSync(root, { withFileTypes: true })) {
		const path = join(root, entry.name);
		if (entry.isDirectory()) output.push(...filesUnder(path));
		else if (extensions.has(extensionOf(entry.name))) output.push(path);
	}
	return output;
}

function hasComment(text) {
	let state = 'normal';
	let escaped = false;
	for (let index = 0; index < text.length; index++) {
		const char = text[index];
		const next = text[index + 1] ?? '';
		if (state === 'single' || state === 'double' || state === 'template') {
			if (escaped) {
				escaped = false;
			} else if (char === '\\') {
				escaped = true;
			} else if (
				(state === 'single' && char === "'") ||
				(state === 'double' && char === '"') ||
				(state === 'template' && char === '`')
			) {
				state = 'normal';
			}
			continue;
		}
		if (char === "'") {
			state = 'single';
			continue;
		}
		if (char === '"') {
			state = 'double';
			continue;
		}
		if (char === '`') {
			state = 'template';
			continue;
		}
		if (
			(char === '/' && next === '/') ||
			(char === '/' && next === '*') ||
			text.startsWith('<!--', index)
		) {
			return true;
		}
	}
	return false;
}

for (const root of scannedRoots) {
	for (const path of filesUnder(root)) {
		const rel = relative(repoRoot, path);
		const text = readFileSync(path, 'utf8');
		if (hasComment(text)) failures.push(`${rel}: source comment`);
		if (
			text.includes('#[cfg' + '(test)]') ||
			text.includes('#[test' + ']') ||
			text.includes('wasm_bindgen' + '_test')
		) {
			failures.push(`${rel}: Rust unit test construct`);
		}
		if ((rel.includes('.test.') || rel.includes('.spec.')) && !rel.startsWith('app/tests/')) {
			failures.push(`${rel}: non-E2E test location`);
		}
	}
}

if (failures.length > 0) {
	console.error(failures.join('\n'));
	process.exit(1);
}
console.log('coding standards passed');
