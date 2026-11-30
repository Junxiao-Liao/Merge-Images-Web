import type { MergeRequest, MergeSuccess, MergeError } from './types';
import { prepareScrollStitchImages, rotateMergedOutputIfNeeded } from './scrollStitch';

const normalizeBase = (base: string): string => (base.endsWith('/') ? base : `${base}/`);
const deriveBaseFromWorker = (): string => {
	const path = self.location.pathname;
	const appRootIndex = path.indexOf('/_app/');
	if (appRootIndex > 0) {
		return path.slice(0, appRootIndex);
	}
	return '';
};
const resolveBase = (basePath?: string): string => {
	if (basePath && basePath.length > 0) {
		return normalizeBase(basePath);
	}
	return normalizeBase(deriveBaseFromWorker() || '/');
};
const toAbsoluteUrl = (url: string): string => new URL(url, self.location.origin).toString();

interface WasmModule {
	default: (path: string) => Promise<void>;
	greet: () => string;
	merge_images: (images: Uint8Array[], options: Record<string, unknown>) => Uint8Array;
}

const isWasmModule = (value: unknown): value is WasmModule => {
	if (!value || typeof value !== 'object') {
		return false;
	}

	const module = value as Record<string, unknown>;

	return (
		typeof module.default === 'function' &&
		typeof module.greet === 'function' &&
		typeof module.merge_images === 'function'
	);
};

let wasmModule: WasmModule | null = null;
let initPromise: Promise<void> | null = null;

async function ensureInitialized(basePath?: string): Promise<void> {
	if (wasmModule) return;

	initPromise ??= (async () => {
		const resolvedBase = resolveBase(basePath);

		const moduleUrl = toAbsoluteUrl(`${resolvedBase}wasm/merge_images_engine.js`);
		const wasmUrl = toAbsoluteUrl(`${resolvedBase}wasm/merge_images_engine_bg.wasm`);
		const module = (await import(moduleUrl)) as unknown;

		if (!isWasmModule(module)) {
			throw new Error('Invalid WASM module shape');
		}

		await module.default(wasmUrl);
		wasmModule = module;
	})();

	await initPromise;
}

function parsePngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
	const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
	if (bytes.length < 24) return null;

	for (let i = 0; i < PNG_SIGNATURE.length; i++) {
		if (bytes[i] !== PNG_SIGNATURE[i]) return null;
	}

	const IHDR = [0x49, 0x48, 0x44, 0x52];
	for (let i = 12; i < 12 + 4; i++) {
		if (bytes[i] !== IHDR[i - 12]) return null;
	}

	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

	const width = view.getUint32(16, false);

	const height = view.getUint32(20, false);

	return { width, height };
}

self.onmessage = async (event: MessageEvent<MergeRequest>) => {
	const request = event.data;

	try {
		const resolvedBase = resolveBase(request.basePath);
		await ensureInitialized(resolvedBase);

		if (!wasmModule) {
			throw new Error('WASM module failed to initialize');
		}

		const buffers = await Promise.all(request.files.map((file) => file.arrayBuffer()));

		let arrays: Uint8Array<ArrayBuffer>[] = buffers.map((buf) => new Uint8Array(buf));
		let rotateBack = false;
		if (request.options.mode === 'scrollStitch') {
			const prepared = await prepareScrollStitchImages(
				request.files,
				request.options.direction,
				request.options.overlapSensitivity,
				resolvedBase
			);
			arrays = prepared.arrays;
			rotateBack = prepared.horizontal;
		}

		const wasmOptions: Record<string, unknown> = {
			direction: request.options.mode === 'scrollStitch' ? 'vertical' : request.options.direction,
			background: request.options.background,
			overlapSensitivity: request.options.overlapSensitivity
		};

		const result = wasmModule.merge_images(arrays, wasmOptions);

		const mergedBytes = await rotateMergedOutputIfNeeded(new Uint8Array(result), rotateBack);
		const resultBuffer = mergedBytes.buffer.slice(
			mergedBytes.byteOffset,
			mergedBytes.byteOffset + mergedBytes.byteLength
		) as ArrayBuffer;

		const dimensions = parsePngDimensions(new Uint8Array(resultBuffer));
		if (!dimensions) {
			throw new Error('Failed to parse output PNG dimensions');
		}

		const response: MergeSuccess = {
			type: 'MERGE_SUCCESS',
			bytes: resultBuffer,
			width: dimensions.width,
			height: dimensions.height,
			mime: 'image/png'
		};

		postMessage(response, { transfer: [resultBuffer] });
	} catch (error: unknown) {
		const details: NonNullable<MergeError['details']> = {};
		const response: MergeError = {
			type: 'MERGE_ERROR',
			code: 'INTERNAL_ERROR',
			message: 'Unknown error',
			details
		};

		if (error && typeof error === 'object') {
			const err = error as Record<string, unknown>;

			if ('code' in err && typeof err.code === 'string') {
				response.code = err.code;
			}
			if ('message' in err && typeof err.message === 'string') {
				response.message = err.message;
			}

			if ('fileIndex' in err && typeof err.fileIndex === 'number') {
				details.fileIndex = err.fileIndex;
			}
		} else if (error instanceof Error) {
			response.message = error.message;
		}

		self.postMessage(response);
	}
};

self.postMessage({ type: 'WORKER_READY' });
