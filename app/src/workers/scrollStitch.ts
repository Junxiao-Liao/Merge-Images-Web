import * as ort from 'onnxruntime-web/wasm';
import type { ScrollStitchConfidence } from '../shared/types';

const INPUT_WIDTH = 224;
const INPUT_HEIGHT = 384;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];

type ImageSource2D = ImageBitmap | OffscreenCanvas;

export interface WorkingImage {
	image: ImageSource2D;
	width: number;
	height: number;
}

export interface PreparedScrollImages {
	items: WorkingImage[];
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
			wasm: absoluteUrl(`${basePath}onnx/ort-wasm-simd-threaded.wasm`),
		};
		ort.env.wasm.numThreads = 1;
		return ort.InferenceSession.create(absoluteUrl(`${basePath}models/scrollstitch-fp16.onnx`), {
			executionProviders: ['wasm'],
			graphOptimizationLevel: 'disabled',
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
	if (!context) throw new Error('Canvas rendering is unavailable.');
	return [canvas, context];
}

export function rotateClockwise(
	source: ImageSource2D,
	width: number,
	height: number
): OffscreenCanvas {
	const [canvas, context] = canvasFor(height, width);
	context.translate(height, 0);
	context.rotate(Math.PI / 2);
	context.drawImage(source, 0, 0);
	return canvas;
}

export function rotateCounterClockwise(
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

function cropVertical(item: WorkingImage, topCrop: number, bottomCrop: number): WorkingImage {
	const top = Math.max(0, Math.min(item.height - 1, topCrop));
	const bottom = Math.max(0, Math.min(item.height - top - 1, bottomCrop));
	const outputHeight = item.height - top - bottom;
	if (top === 0 && bottom === 0) return item;
	const [canvas, context] = canvasFor(item.width, outputHeight);
	context.drawImage(item.image, 0, top, item.width, outputHeight, 0, 0, item.width, outputHeight);
	return { image: canvas, width: item.width, height: outputHeight };
}

function tensorFromImage(item: WorkingImage): ort.Tensor {
	const [, context] = canvasFor(INPUT_WIDTH, INPUT_HEIGHT);
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	context.drawImage(item.image, 0, 0, item.width, item.height, 0, 0, INPUT_WIDTH, INPUT_HEIGHT);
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
	const widthRatio = Math.log(firstWidth / safeWidth);
	const heightRatio = Math.log(firstHeight / safeHeight);
	return new ort.Tensor(
		'float32',
		new Float32Array([
			Math.log(firstWidth / 800),
			Math.log(firstHeight / 800),
			Math.log(secondWidth / 800),
			Math.log(secondHeight / 800),
			widthRatio,
			heightRatio,
			Math.log(firstAspect / secondAspect),
			Math.abs(widthRatio) + Math.abs(heightRatio),
		]),
		[1, 8]
	);
}

function outputScalar(output: ort.Tensor | undefined): number {
	return output?.data instanceof Float32Array ? output.data[0] : 0;
}

async function inferPair(
	session: ort.InferenceSession,
	first: WorkingImage,
	second: WorkingImage
): Promise<PairPrediction> {
	const firstTensor = tensorFromImage(first);
	const secondTensor = tensorFromImage(second);
	const forward = await session.run({
		first_image: firstTensor,
		second_image: secondTensor,
		geometry: geometryTensor(first.width, first.height, second.width, second.height),
	});
	const reverse = await session.run({
		first_image: secondTensor,
		second_image: firstTensor,
		geometry: geometryTensor(second.width, second.height, first.width, first.height),
	});
	return {
		probability: outputScalar(forward.scroll_prob),
		oppositeProbability: outputScalar(reverse.scroll_prob),
		firstBottomCropNorm: outputScalar(forward.first_bottom_crop_norm),
		secondTopCropNorm: outputScalar(forward.second_top_crop_norm),
	};
}

function thresholdForConfidence(confidence: ScrollStitchConfidence): number {
	if (confidence === 'low') return 0.85;
	if (confidence === 'medium') return 0.55;
	return 0.2;
}

export async function prepareScrollStitchItems(
	inputItems: WorkingImage[],
	direction: 'vertical' | 'horizontal',
	confidence: ScrollStitchConfidence,
	basePath: string,
	onProgress?: (stage: string, percent: number) => void
): Promise<PreparedScrollImages> {
	const horizontal = direction === 'horizontal';
	const session = await ensureSession(basePath);
	const working = inputItems.map((item) => {
		if (!horizontal) return item;
		const rotated = rotateClockwise(item.image, item.width, item.height);
		return { image: rotated, width: item.height, height: item.width };
	});
	const topCrops = new Array<number>(inputItems.length).fill(0);
	const bottomCrops = new Array<number>(inputItems.length).fill(0);
	const threshold = thresholdForConfidence(confidence);
	for (let index = 0; index < working.length - 1; index++) {
		onProgress?.(
			`Analyzing pair ${index + 1} of ${working.length - 1}`,
			20 + Math.round((index / Math.max(1, working.length - 1)) * 35)
		);
		const prediction = await inferPair(session, working[index], working[index + 1]);
		if (
			prediction.probability >= threshold &&
			prediction.probability >= prediction.oppositeProbability + 0.05
		) {
			bottomCrops[index] = Math.max(
				bottomCrops[index],
				Math.round(prediction.firstBottomCropNorm * working[index].height)
			);
			topCrops[index + 1] = Math.max(
				topCrops[index + 1],
				Math.round(prediction.secondTopCropNorm * working[index + 1].height)
			);
		}
	}
	return {
		items: working.map((item, index) => cropVertical(item, topCrops[index], bottomCrops[index])),
		horizontal,
	};
}
