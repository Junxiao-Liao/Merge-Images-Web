import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const dist = join(process.cwd(), 'dist');
const assetsDirectory = join(dist, 'assets');
if (existsSync(join(dist, 'index.html'))) {
	copyFileSync(join(dist, 'index.html'), join(dist, '404.html'));
}
if (existsSync(assetsDirectory) && existsSync(join(dist, 'sw.js'))) {
	const assets = readdirSync(assetsDirectory)
		.filter((name) => name.endsWith('.js') || name.endsWith('.css'))
		.sort()
		.map((name) => `./assets/${name}`);
	const buildVersion = createHash('sha256')
		.update(readFileSync(join(dist, 'index.html')))
		.update(assets.join('\n'))
		.digest('hex')
		.slice(0, 12);
	const serviceWorker = readFileSync(join(dist, 'sw.js'), 'utf8')
		.replace('__BUILD_VERSION__', buildVersion)
		.replace('const PRECACHE_ASSETS = [];', `const PRECACHE_ASSETS = ${JSON.stringify(assets)};`);
	writeFileSync(join(dist, 'sw.js'), serviceWorker);
}
