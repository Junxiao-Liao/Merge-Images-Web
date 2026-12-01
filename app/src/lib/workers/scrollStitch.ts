import * as ort from 'onnxruntime-web';

const INPUT_WIDTH = 224;
const INPUT_HEIGHT = 384;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

type ImageSource2D = ImageBitmap | OffscreenCanvas;

export interface ScrollStitchPreparation {
	arrays: Uint8Array<ArrayBuffer>[];
	horizontal: boolean;
}

interface PairPrediction {
	probability: number;
	oppositeProbability: number;
	firstBottomCropNorm: number;
	secondTopCropNorm: number;
}

let sessionPromise: Promise<ort.InferenceSession> | null = null;

function absoluteUrl(path: string): string {
	return new URL(path, self.location.origin).toString();
}

async function ensureSession(basePath: string): Promise<ort.InferenceSession> {
	sessionPromise ??= (async () => {
		ort.env.wasm.wasmPaths = {
			mjs: absoluteUrl(`${basePath}onnx/ort-wasm-simd-threaded.mjs`),
			wasm: absoluteUrl(`${basePath}onnx/ort-wasm-simd-threaded.wasm`)
		};
		ort.env.wasm.numThreads = 1;
		return ort.InferenceSession.create(absoluteUrl(`${basePath}models/scrollstitch-fp16.onnx`), {
			executionProviders: ['wasm'],
			graphOptimizationLevel: 'disabled'
		});
	})();
	return sessionPromise;
}

function canvasFor(
	width: number,
	height: number
): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext('2d');
	if (!context) {
		throw new Error('Canvas 2D is unavailable');
	}
	return [canvas, context];
}

function rotateClockwise(source: ImageSource2D, width: number, height: number): OffscreenCanvas {
	const [canvas, context] = canvasFor(height, width);
	context.translate(height, 0);
	context.rotate(Math.PI / 2);
	context.drawImage(source, 0, 0);
	return canvas;
}

function rotateCounterClockwise(
	source: ImageSource2D,
	width: number,
	height: number
): OffscreenCanvas {
	const [canvas, context] = canvasFor(height, width);
	context.translate(0, width);
	context.rotate(-Math.PI / 2);
	context.drawImage(source, 0, 0);
	return canvas;
}

function cropVertical(
	source: ImageSource2D,
	width: number,
	height: number,
	topCrop: number,
	bottomCrop: number
): [ImageSource2D, number, number] {
	const top = Math.max(0, Math.min(height - 1, topCrop));
	const bottom = Math.max(0, Math.min(height - top - 1, bottomCrop));
	const outputHeight = height - top - bottom;
	if (top === 0 && bottom === 0) {
		return [source, width, height];
	}
	const [canvas, context] = canvasFor(width, outputHeight);
	context.drawImage(source, 0, top, width, outputHeight, 0, 0, width, outputHeight);
	return [canvas, width, outputHeight];
}

async function encodePng(
	source: ImageSource2D,
	width: number,
	height: number
): Promise<Uint8Array<ArrayBuffer>> {
	const [canvas, context] = canvasFor(width, height);
	context.drawImage(source, 0, 0);
	const blob = await canvas.convertToBlob({ type: 'image/png' });
	return new Uint8Array(await blob.arrayBuffer());
}

function tensorFromImage(source: ImageSource2D, width: number, height: number): ort.Tensor {
	const [, context] = canvasFor(INPUT_WIDTH, INPUT_HEIGHT);
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	context.drawImage(source, 0, 0, width, height, 0, 0, INPUT_WIDTH, INPUT_HEIGHT);
	const pixels = context.getImageData(0, 0, INPUT_WIDTH, INPUT_HEIGHT).data;
	const plane = INPUT_WIDTH * INPUT_HEIGHT;
	const data = new Float32Array(3 * plane);
	for (let channel = 0; channel < 3; channel++) {
		for (let index = 0; index < plane; index++) {
			data[channel * plane + index] =
				(pixels[index * 4 + channel] / 255 - MEAN[channel]) / STD[channel];
		}
	}
	return new ort.Tensor('float32', data, [1, 3, INPUT_HEIGHT, INPUT_WIDTH]);
}

function geometryTensor(
	firstWidth: number,
	firstHeight: number,
	secondWidth: number,
	secondHeight: number
): ort.Tensor {
	const safeWidth = Math.max(1, secondWidth);
	const safeHeight = Math.max(1, secondHeight);
	const firstAspect = firstWidth / Math.max(1, firstHeight);
	const secondAspect = secondWidth / safeHeight;
	return new ort.Tensor(
		'float32',
		new Float32Array([
			Math.log(firstWidth / 800),
			Math.log(firstHeight / 800),
			Math.log(secondWidth / 800),
			Math.log(secondHeight / 800),
			Math.log(firstWidth / safeWidth),
			Math.log(firstHeight / safeHeight),
			Math.log(firstAspect / secondAspect),
			Math.abs(Math.log(firstWidth / safeWidth)) + Math.abs(Math.log(firstHeight / safeHeight))
		]),
		[1, 8]
	);
}

function outputScalar(output: ort.Tensor | undefined): number {
	return output?.data instanceof Float32Array ? output.data[0] : 0;
}

async function inferPair(
	session: ort.InferenceSession,
	first: ImageSource2D,
	firstWidth: number,
	firstHeight: number,
	second: ImageSource2D,
	secondWidth: number,
	secondHeight: number
): Promise<PairPrediction> {
	const firstTensor = tensorFromImage(first, firstWidth, firstHeight);
	const secondTensor = tensorFromImage(second, secondWidth, secondHeight);
	const forward = await session.run({
		first_image: firstTensor,
		second_image: secondTensor,
		geometry: geometryTensor(firstWidth, firstHeight, secondWidth, secondHeight)
	});
	const reverse = await session.run({
		first_image: secondTensor,
		second_image: firstTensor,
		geometry: geometryTensor(secondWidth, secondHeight, firstWidth, firstHeight)
	});
	return {
		probability: outputScalar(forward.scroll_prob),
		oppositeProbability: outputScalar(reverse.scroll_prob),
		firstBottomCropNorm: outputScalar(forward.first_bottom_crop_norm),
		secondTopCropNorm: outputScalar(forward.second_top_crop_norm)
	};
}

function thresholdForSensitivity(sensitivity: number): number {
	return 0.85 - (Math.max(0, Math.min(100, sensitivity)) / 100) * 0.65;
}

export async function prepareScrollStitchImages(
	files: File[],
	direction: 'vertical' | 'horizontal',
	sensitivity: number,
	basePath: string
): Promise<ScrollStitchPreparation> {
	const horizontal = direction === 'horizontal';
	const session = await ensureSession(basePath);
	const decoded = await Promise.all(files.map((file) => createImageBitmap(file)));
	const originalBytes = await Promise.all(
		files.map(async (file) => new Uint8Array(await file.arrayBuffer()))
	);
	const working = decoded.map((bitmap) => {
		if (!horizontal) {
			return { image: bitmap as ImageSource2D, width: bitmap.width, height: bitmap.height };
		}
		return {
			image: rotateClockwise(bitmap, bitmap.width, bitmap.height),
			width: bitmap.height,
			height: bitmap.width
		};
	});
	const topCrops = new Array<number>(files.length).fill(0);
	const bottomCrops = new Array<number>(files.length).fill(0);
	const threshold = thresholdForSensitivity(sensitivity);
	for (let index = 0; index < working.length - 1; index++) {
		const first = working[index];
		const second = working[index + 1];
		const prediction = await inferPair(
			session,
			first.image,
			first.width,
			first.height,
			second.image,
			second.width,
			second.height
		);
		if (
			prediction.probability >= threshold &&
			prediction.probability >= prediction.oppositeProbability + 0.05
		) {
			bottomCrops[index] = Math.max(
				bottomCrops[index],
				Math.round(prediction.firstBottomCropNorm * first.height)
			);
			topCrops[index + 1] = Math.max(
				topCrops[index + 1],
				Math.round(prediction.secondTopCropNorm * second.height)
			);
		}
	}
	const arrays: Uint8Array<ArrayBuffer>[] = [];
	for (let index = 0; index < working.length; index++) {
		const item = working[index];
		const [cropped, width, height] = cropVertical(
			item.image,
			item.width,
			item.height,
			topCrops[index],
			bottomCrops[index]
		);
		if (!horizontal && topCrops[index] === 0 && bottomCrops[index] === 0) {
			arrays.push(originalBytes[index]);
		} else {
			arrays.push(await encodePng(cropped, width, height));
		}
	}
	for (const bitmap of decoded) {
		bitmap.close();
	}
	return { arrays, horizontal };
}

export async function rotateMergedOutputIfNeeded(
	bytes: Uint8Array,
	horizontal: boolean
): Promise<Uint8Array> {
	if (!horizontal) {
		return bytes;
	}
	const buffer = bytes.buffer.slice(
		bytes.byteOffset,
		bytes.byteOffset + bytes.byteLength
	) as ArrayBuffer;
	const bitmap = await createImageBitmap(new Blob([buffer], { type: 'image/png' }));
	const rotated = rotateCounterClockwise(bitmap, bitmap.width, bitmap.height);
	const output = await encodePng(rotated, bitmap.height, bitmap.width);
	bitmap.close();
	return output;
}
