import * as UTIF from 'utif2';
import type { MergeRequest, MergeResponse } from './types';
import {
	prepareScrollStitchItems,
	rotateCounterClockwise,
	type WorkingImage,
} from './scrollStitch';
import type { BackgroundColor, Direction } from '../shared/types';

function postProgress(stage: string, percent: number): void {
	self.postMessage({ type: 'MERGE_PROGRESS', stage, percent } satisfies MergeResponse);
}

function isTiff(file: File): boolean {
	const extension = file.name.toLowerCase().split('.').pop();
	return file.type === 'image/tiff' || extension === 'tif' || extension === 'tiff';
}

async function decodeTiff(file: File): Promise<ImageBitmap> {
	const buffer = await file.arrayBuffer();
	const ifds = UTIF.decode(buffer);
	const ifd = ifds[0];
	if (!ifd) throw new Error('The TIFF file does not contain an image.');
	UTIF.decodeImage(buffer, ifd);
	const rgba = UTIF.toRGBA8(ifd);
	const pixels = new ImageData(new Uint8ClampedArray(rgba), ifd.width, ifd.height);
	return createImageBitmap(pixels);
}

async function decodeFile(file: File, index: number): Promise<WorkingImage> {
	try {
		const bitmap = isTiff(file)
			? await decodeTiff(file)
			: await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
		return { image: bitmap, width: bitmap.width, height: bitmap.height };
	} catch (error) {
		const suffix = error instanceof Error ? ` ${error.message}` : '';
		throw new Error(`Could not decode image ${index + 1} (${file.name}).${suffix}`);
	}
}

function roundHalfUp(value: number): number {
	return Math.max(1, Math.floor(value + 0.5));
}

function scaledDimensions(
	width: number,
	height: number,
	target: number,
	direction: Direction
): [number, number] {
	if (direction === 'vertical') {
		return [target, roundHalfUp((height * target) / width)];
	}
	return [roundHalfUp((width * target) / height), target];
}

function mergeToCanvas(
	items: WorkingImage[],
	direction: Direction,
	background: BackgroundColor
): OffscreenCanvas {
	if (items.length === 0) throw new Error('Add at least two images before merging.');
	const target = Math.max(
		...items.map((item) => (direction === 'vertical' ? item.width : item.height))
	);
	const dimensions = items.map((item) =>
		scaledDimensions(item.width, item.height, target, direction)
	);
	const outputWidth =
		direction === 'vertical' ? target : dimensions.reduce((sum, [width]) => sum + width, 0);
	const outputHeight =
		direction === 'vertical' ? dimensions.reduce((sum, [, height]) => sum + height, 0) : target;
	if (
		!Number.isFinite(outputWidth) ||
		!Number.isFinite(outputHeight) ||
		outputWidth <= 0 ||
		outputHeight <= 0
	) {
		throw new Error('The output image dimensions are invalid.');
	}
	if (outputWidth * outputHeight > 160_000_000) {
		throw new Error('The merged image is too large for this device.');
	}
	const canvas = new OffscreenCanvas(outputWidth, outputHeight);
	const context = canvas.getContext('2d');
	if (!context) throw new Error('Canvas rendering is unavailable.');
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	if (background.a > 0) {
		context.fillStyle = `rgba(${background.r}, ${background.g}, ${background.b}, ${background.a / 255})`;
		context.fillRect(0, 0, outputWidth, outputHeight);
	}
	let offset = 0;
	for (let index = 0; index < items.length; index++) {
		const [width, height] = dimensions[index];
		const x = direction === 'vertical' ? Math.floor((outputWidth - width) / 2) : offset;
		const y = direction === 'vertical' ? offset : Math.floor((outputHeight - height) / 2);
		context.drawImage(items[index].image, x, y, width, height);
		offset += direction === 'vertical' ? height : width;
	}
	return canvas;
}

async function encodePng(canvas: OffscreenCanvas): Promise<ArrayBuffer> {
	const blob = await canvas.convertToBlob({ type: 'image/png' });
	return blob.arrayBuffer();
}

function closeBitmaps(items: WorkingImage[]): void {
	const seen = new Set<unknown>();
	for (const item of items) {
		if (item.image instanceof ImageBitmap && !seen.has(item.image)) {
			seen.add(item.image);
			item.image.close();
		}
	}
}

self.onmessage = async (event: MessageEvent<MergeRequest>) => {
	const request = event.data;
	let decoded: WorkingImage[] = [];
	try {
		postProgress('Decoding images', 10);
		decoded = await Promise.all(request.files.map((file, index) => decodeFile(file, index)));
		let items = decoded;
		let rotateBack = false;
		let mergeDirection = request.options.direction;
		if (request.options.mode === 'scrollStitch') {
			postProgress('Analyzing scrolling captures', 20);
			const prepared = await prepareScrollStitchItems(
				decoded,
				request.options.direction,
				request.options.overlapSensitivity,
				request.basePath,
				postProgress
			);
			items = prepared.items;
			rotateBack = prepared.horizontal;
			mergeDirection = 'vertical';
		}
		postProgress('Composing image', 70);
		const merged = mergeToCanvas(items, mergeDirection, request.options.background);
		const output = rotateBack
			? rotateCounterClockwise(merged, merged.width, merged.height)
			: merged;
		postProgress('Encoding PNG', 90);
		const bytes = await encodePng(output);
		const response: MergeResponse = {
			type: 'MERGE_SUCCESS',
			bytes,
			width: output.width,
			height: output.height,
			mime: 'image/png',
		};
		self.postMessage(response, { transfer: [bytes] });
	} catch (error) {
		const response: MergeResponse = {
			type: 'MERGE_ERROR',
			code: 'MERGE_FAILED',
			message: error instanceof Error ? error.message : 'The images could not be merged.',
		};
		self.postMessage(response);
	} finally {
		closeBitmaps(decoded);
	}
};

self.postMessage({ type: 'WORKER_READY' });
