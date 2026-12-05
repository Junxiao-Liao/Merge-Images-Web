import * as ort from 'onnxruntime-web/wasm';
import {
	STITCH_PLAN_SCHEMA_VERSION,
	clampSeamOffset,
	type Direction,
	type ScrollStitchConfidence,
	type StitchModelArtifact,
	type StitchPlan,
	type StitchPairPlan,
} from '../shared/types';
import { workerError } from './errors';

const INPUT_WIDTH = 224;
const INPUT_HEIGHT = 384;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const POSTPROCESS_VERSION = '0.2.0';
const POSTPROCESS_CONFIG_HASH = '81807c8e4c5c0d4f305b0cfeb3d6383cfeea35230bbaecdaee88d950c6a0beda';
const POSTPROCESS_CONFIG = {
	input: {
		minWidthPx: 64,
		minHeightPx: 128,
		requireSameWidth: true,
		requireSameHeight: true,
	},
	acceptance: {
		scrollProbabilityThresholdHigh: 0.2,
		scrollProbabilityThresholdMedium: 0.55,
		scrollProbabilityThresholdLow: 0.85,
		reverseProbabilityMargin: 0.05,
		minForwardShiftPx: 8,
		minOverlapRows: 32,
		maxAlignmentCost: 0.55,
		minGradientCorrelation: 0.65,
		minPeakMargin: 0.3,
		minOverlapFeatureEnergy: 0.2,
		identicalMeanAbsThreshold: 0.5,
		identicalWithinTwoFraction: 0.998,
	},
	fingerprint: {
		horizontalMarginPx: 16,
		horizontalStridePx: 4,
		largeWidthThresholdPx: 160,
		intensityDeadzone: 2,
		intensityNormalizer: 16,
		gradientDeadzone: 1,
		gradientNormalizer: 16,
		rowTrimFraction: 0.1,
		intensityWeight: 0.3,
		gradientWeight: 0.3,
		correlationWeight: 0.4,
	},
	zeroShiftChromeGuard: {
		probeHeightFraction: 0.22,
		minProbeRows: 48,
		maxProbeRows: 768,
		rowErrorThreshold: 0.2,
		gapCloseRows: 48,
		minRunRows: 16,
	},
	seamRefinement: {
		coarseSearchRadiusPx: 256,
		coarseShiftStepPx: 4,
		coarseRowStride: 4,
		coarseHypothesisCount: 3,
		coarseHypothesisSeparationPx: 8,
		nativeRefinementRadiusPx: 8,
		peakExclusionRadiusPx: 2,
		peakMarginAbsoluteScale: 0.15,
		shiftPriorPenaltyWeight: 0.1,
		shiftPriorPenaltyScalePx: 64,
	},
	lowEnergyCut: {
		contextRadiusRows: 1,
		horizontalGradientWeight: 0.75,
		rowStdWeight: 0.25,
		energyNormalizationScale: 8,
		positionPenaltyWeight: 0.05,
	},
	confidenceWarnings: {
		alignmentCost: 0.45,
		gradientCorrelation: 0.75,
		peakMargin: 0.4,
		shiftPriorDistancePx: 64,
	},
	occlusion: {
		floatingMaxBandHeightFraction: 0.16,
		floatingEdgeMarginPx: 32,
		floatingEdgeChangeThreshold: 2,
		unrecoverableConfidenceCap: 0.39,
	},
} as const;

type ImageSource2D = ImageBitmap | OffscreenCanvas;

export interface WorkingImage {
	image: ImageSource2D;
	width: number;
	height: number;
}

export interface ScrollStitchAnalysis {
	items: WorkingImage[];
	plan: StitchPlan;
	horizontal: boolean;
}

interface PairPrediction {
	probability: number;
	oppositeProbability: number;
	overlapNorm: number;
	firstBottomCropNorm: number;
	secondTopCropNorm: number;
	scrollShiftNorm: number;
	firstTopChromeNorm: number;
	firstBottomChromeNorm: number;
	secondTopChromeNorm: number;
	secondBottomChromeNorm: number;
	shiftAlignmentMargin: number;
}

interface ModelContext {
	session: ort.InferenceSession;
	artifact: StitchModelArtifact;
}

interface VerticalProfile {
	width: number;
	sourceWidth: number;
	height: number;
	luma: Float32Array;
	rowEnergy: Float32Array;
	edgeColumns: Float32Array;
}

interface IdentityMetrics {
	meanAbsRgb: number;
	withinTwoFraction: number;
}

interface ChromeGuard {
	topRepeatedEndY: number;
	bottomRepeatedStartY: number;
	topRepeatedRows: number;
	bottomRepeatedRows: number;
	probeRows: number;
}

interface ContentWindow {
	top: number;
	end: number;
}

interface AlignmentScore {
	cost: number;
	intensityError: number;
	gradientError: number;
	gradientCorrelation: number;
	overlapRows: number;
	sampledRows: number;
	featureEnergy: number;
	validSecondSeamMinY: number;
	validSecondSeamMaxY: number;
}

interface ShiftCandidate extends AlignmentScore {
	shift: number;
	penalty: number;
	totalCost: number;
}

interface ShiftRefinement {
	best: ShiftCandidate;
	secondBestShiftPx: number | null;
	secondBestCost: number | null;
	peakMargin: number;
	coarseShiftPx: number;
	coarseCandidateCount: number;
	nativeCandidateCount: number;
	priorCentersPx: number[];
	peakMarginSource: 'native' | 'coarse';
}

interface SeamChoice {
	secondY: number;
	firstY: number;
	cutEnergy: number;
	rawCutEnergy: number;
	positionPenalty: number;
	totalCutCost: number;
	canonicalSecondY: number;
	canonicalFirstY: number;
}

let modelPromise: Promise<ModelContext> | null = null;

function absoluteUrl(path: string): string {
	return new URL(path, self.location.origin).toString();
}

async function sha256Hex(buffer: ArrayBuffer): Promise<string> {
	if (crypto.subtle) {
		const digest = await crypto.subtle.digest('SHA-256', buffer.slice(0));
		return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
	}
	let hash = 0x811c9dc5;
	for (const value of new Uint8Array(buffer)) {
		hash ^= value;
		hash = Math.imul(hash, 0x01000193) >>> 0;
	}
	return hash.toString(16).padStart(8, '0');
}

async function ensureModel(basePath: string): Promise<ModelContext> {
	modelPromise ??= (async () => {
		ort.env.wasm.wasmPaths = {
			mjs: absoluteUrl(`${basePath}onnx/ort-wasm-simd-threaded.mjs`),
			wasm: absoluteUrl(`${basePath}onnx/ort-wasm-simd-threaded.wasm`),
		};
		ort.env.wasm.numThreads = 1;
		const fileName = 'models/scrollstitch-fp16.onnx';
		const response = await fetch(absoluteUrl(`${basePath}${fileName}`));
		if (!response.ok)
			throw workerError('modelLoadFailed', 'The Scroll Stitch model could not be loaded.');
		const bytes = await response.arrayBuffer();
		const [sha256, session] = await Promise.all([
			sha256Hex(bytes),
			ort.InferenceSession.create(bytes, {
				executionProviders: ['wasm'],
				graphOptimizationLevel: 'disabled',
			}),
		]);
		return {
			session,
			artifact: {
				fileName,
				sha256,
				inputWidth: INPUT_WIDTH,
				inputHeight: INPUT_HEIGHT,
				inputShape: [1, 3, INPUT_HEIGHT, INPUT_WIDTH],
				version: 'scrollstitch-v2-onnx-fp16',
			},
		};
	})();
	return modelPromise;
}

function canvasFor(
	width: number,
	height: number
): [OffscreenCanvas, OffscreenCanvasRenderingContext2D] {
	const canvas = new OffscreenCanvas(width, height);
	const context = canvas.getContext('2d');
	if (!context) throw workerError('canvasUnavailable', 'Canvas rendering is unavailable.');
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

export function cropVertical(
	item: WorkingImage,
	topCrop: number,
	bottomCrop: number
): WorkingImage {
	const top = Math.max(0, Math.min(item.height - 1, Math.round(topCrop)));
	const bottom = Math.max(0, Math.min(item.height - top - 1, Math.round(bottomCrop)));
	const outputHeight = item.height - top - bottom;
	if (top === 0 && bottom === 0) return item;
	const [canvas, context] = canvasFor(item.width, outputHeight);
	context.drawImage(item.image, 0, top, item.width, outputHeight, 0, 0, item.width, outputHeight);
	return { image: canvas, width: item.width, height: outputHeight };
}

interface ResampleCoefficients {
	bounds: Int32Array;
	weights: Int32Array;
	kernelSize: number;
}

function bilinearWeight(value: number): number {
	const magnitude = Math.abs(value);
	return magnitude < 1 ? 1 - magnitude : 0;
}

function precomputeBilinearCoefficients(
	inputSize: number,
	outputSize: number
): ResampleCoefficients {
	const scale = inputSize / outputSize;
	const filterScale = Math.max(1, scale);
	const support = filterScale;
	const kernelSize = Math.ceil(support) * 2 + 1;
	const inverseFilterScale = 1 / filterScale;
	const bounds = new Int32Array(outputSize * 2);
	const weights = new Int32Array(outputSize * kernelSize);
	for (let outputIndex = 0; outputIndex < outputSize; outputIndex++) {
		const center = (outputIndex + 0.5) * scale;
		let minimum = Math.trunc(center - support + 0.5);
		if (minimum < 0) minimum = 0;
		let maximum = Math.trunc(center + support + 0.5);
		if (maximum > inputSize) maximum = inputSize;
		maximum -= minimum;
		const rawWeights = new Float64Array(maximum);
		let weightSum = 0;
		for (let index = 0; index < maximum; index++) {
			const weight = bilinearWeight((index + minimum - center + 0.5) * inverseFilterScale);
			rawWeights[index] = weight;
			weightSum += weight;
		}
		for (let index = 0; index < maximum; index++) {
			const normalized = weightSum === 0 ? 0 : rawWeights[index] / weightSum;
			weights[outputIndex * kernelSize + index] = Math.trunc(0.5 + normalized * 4194304);
		}
		bounds[outputIndex * 2] = minimum;
		bounds[outputIndex * 2 + 1] = maximum;
	}
	return { bounds, weights, kernelSize };
}

function clip8Fixed(value: number): number {
	const shifted = value >> 22;
	return shifted < 0 ? 0 : shifted > 255 ? 255 : shifted;
}

function resampleVertical8(
	input: Uint8Array,
	width: number,
	outputHeight: number,
	coefficients: ResampleCoefficients
): Uint8Array {
	const output = new Uint8Array(width * outputHeight * 3);
	for (let y = 0; y < outputHeight; y++) {
		const minimum = coefficients.bounds[y * 2];
		const maximum = coefficients.bounds[y * 2 + 1];
		const kernelOffset = y * coefficients.kernelSize;
		for (let x = 0; x < width; x++) {
			let red = 1 << 21;
			let green = 1 << 21;
			let blue = 1 << 21;
			for (let kernel = 0; kernel < maximum; kernel++) {
				const weight = coefficients.weights[kernelOffset + kernel];
				const source = ((minimum + kernel) * width + x) * 3;
				red += input[source] * weight;
				green += input[source + 1] * weight;
				blue += input[source + 2] * weight;
			}
			const target = (y * width + x) * 3;
			output[target] = clip8Fixed(red);
			output[target + 1] = clip8Fixed(green);
			output[target + 2] = clip8Fixed(blue);
		}
	}
	return output;
}

function resampleHorizontal8(
	input: Uint8Array,
	inputWidth: number,
	inputHeight: number,
	outputWidth: number,
	coefficients: ResampleCoefficients,
	rowOffset = 0
): Uint8Array {
	const output = new Uint8Array(outputWidth * inputHeight * 3);
	for (let y = 0; y < inputHeight; y++) {
		const sourceRow = (y + rowOffset) * inputWidth * 3;
		const targetRow = y * outputWidth * 3;
		for (let x = 0; x < outputWidth; x++) {
			const minimum = coefficients.bounds[x * 2];
			const maximum = coefficients.bounds[x * 2 + 1];
			const kernelOffset = x * coefficients.kernelSize;
			let red = 1 << 21;
			let green = 1 << 21;
			let blue = 1 << 21;
			for (let kernel = 0; kernel < maximum; kernel++) {
				const weight = coefficients.weights[kernelOffset + kernel];
				const source = sourceRow + (minimum + kernel) * 3;
				red += input[source] * weight;
				green += input[source + 1] * weight;
				blue += input[source + 2] * weight;
			}
			const target = targetRow + x * 3;
			output[target] = clip8Fixed(red);
			output[target + 1] = clip8Fixed(green);
			output[target + 2] = clip8Fixed(blue);
		}
	}
	return output;
}

function pillowBilinearResizeRgb(
	input: Uint8Array,
	inputWidth: number,
	inputHeight: number,
	outputWidth: number,
	outputHeight: number
): Uint8Array {
	const vertical = precomputeBilinearCoefficients(inputHeight, outputHeight);
	const horizontal = precomputeBilinearCoefficients(inputWidth, outputWidth);
	const horizontalFirst =
		inputHeight - outputHeight <= 0 || inputHeight - outputHeight <= (inputWidth - outputWidth) * 2;
	if (horizontalFirst) {
		let firstRow = vertical.bounds[0];
		let lastRow =
			vertical.bounds[(outputHeight - 1) * 2] + vertical.bounds[(outputHeight - 1) * 2 + 1];
		firstRow = Math.max(0, firstRow);
		lastRow = Math.min(inputHeight, lastRow);
		const adjustedVertical: ResampleCoefficients = {
			bounds: new Int32Array(vertical.bounds),
			weights: vertical.weights,
			kernelSize: vertical.kernelSize,
		};
		if (firstRow !== 0) {
			for (let index = 0; index < outputHeight; index++) {
				adjustedVertical.bounds[index * 2] -= firstRow;
			}
		}
		const croppedHeight = Math.max(1, lastRow - firstRow);
		const horizontallyResampled = resampleHorizontal8(
			input,
			inputWidth,
			croppedHeight,
			outputWidth,
			horizontal,
			firstRow
		);
		return resampleVertical8(horizontallyResampled, outputWidth, outputHeight, adjustedVertical);
	}
	const verticallyResampled = resampleVertical8(input, inputWidth, outputHeight, vertical);
	return resampleHorizontal8(
		verticallyResampled,
		inputWidth,
		outputHeight,
		outputWidth,
		horizontal
	);
}

function tensorFromImage(item: WorkingImage): ort.Tensor {
	const [, context] = canvasFor(item.width, item.height);
	context.drawImage(item.image, 0, 0);
	const sourcePixels = context.getImageData(0, 0, item.width, item.height).data;
	const rgb = new Uint8Array(item.width * item.height * 3);
	for (let source = 0, target = 0; target < rgb.length; source += 4, target += 3) {
		rgb[target] = sourcePixels[source];
		rgb[target + 1] = sourcePixels[source + 1];
		rgb[target + 2] = sourcePixels[source + 2];
	}
	const pixels = pillowBilinearResizeRgb(rgb, item.width, item.height, INPUT_WIDTH, INPUT_HEIGHT);
	const plane = INPUT_WIDTH * INPUT_HEIGHT;
	const data = new Float32Array(3 * plane);
	for (let channel = 0; channel < 3; channel++) {
		for (let index = 0; index < plane; index++) {
			data[channel * plane + index] =
				(pixels[index * 3 + channel] / 255 - MEAN[channel]) / STD[channel];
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
			Math.log(firstAspect / Math.max(1e-9, secondAspect)),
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
		overlapNorm: outputScalar(forward.overlap_norm),
		firstBottomCropNorm: outputScalar(forward.first_bottom_crop_norm),
		secondTopCropNorm: outputScalar(forward.second_top_crop_norm),
		scrollShiftNorm: outputScalar(forward.scroll_shift_norm),
		firstTopChromeNorm: outputScalar(forward.first_top_chrome_norm),
		firstBottomChromeNorm: outputScalar(forward.first_bottom_chrome_norm),
		secondTopChromeNorm: outputScalar(forward.second_top_chrome_norm),
		secondBottomChromeNorm: outputScalar(forward.second_bottom_chrome_norm),
		shiftAlignmentMargin: outputScalar(forward.shift_alignment_margin),
	};
}

function thresholdForConfidence(confidence: ScrollStitchConfidence): number {
	if (confidence === 'low') return POSTPROCESS_CONFIG.acceptance.scrollProbabilityThresholdLow;
	if (confidence === 'medium')
		return POSTPROCESS_CONFIG.acceptance.scrollProbabilityThresholdMedium;
	return POSTPROCESS_CONFIG.acceptance.scrollProbabilityThresholdHigh;
}

function clampInteger(value: number, min: number, max: number): number {
	if (max < min) return Math.round(min);
	return Math.round(Math.min(max, Math.max(min, value)));
}

function pythonRound(value: number): number {
	if (!Number.isFinite(value)) return 0;
	const lower = Math.floor(value);
	const fraction = value - lower;
	if (fraction > 0.5) return lower + 1;
	if (fraction < 0.5) return lower;
	return lower % 2 === 0 ? lower : lower + 1;
}

function finiteScalar(value: number, defaultValue = 0): number {
	return Number.isFinite(value) ? value : defaultValue;
}

function normToPx(value: number, height: number, clampUnit = true): number {
	let scalar = finiteScalar(value);
	if (clampUnit) scalar = Math.min(1, Math.max(0, scalar));
	return pythonRound(scalar * height);
}

function grayValue(pixels: Uint8ClampedArray, pixelIndex: number): number {
	return Math.fround(
		pixels[pixelIndex] * 0.299 + pixels[pixelIndex + 1] * 0.587 + pixels[pixelIndex + 2] * 0.114
	);
}

function rowTextureEnergy(width: number, height: number, luma: Float32Array): Float32Array {
	const result = new Float32Array(height);
	for (let y = 0; y < height; y++) {
		const offset = y * width;
		let gradient = 0;
		let sum = 0;
		let squareSum = 0;
		for (let x = 0; x < width; x++) {
			const value = luma[offset + x];
			sum += value;
			squareSum += value * value;
			if (x > 0) gradient += Math.abs(value - luma[offset + x - 1]);
		}
		const mean = sum / width;
		const variance = Math.max(0, squareSum / width - mean * mean);
		const averageGradient = width > 1 ? gradient / (width - 1) : 0;
		result[y] =
			POSTPROCESS_CONFIG.lowEnergyCut.horizontalGradientWeight * averageGradient +
			POSTPROCESS_CONFIG.lowEnergyCut.rowStdWeight * Math.sqrt(variance);
	}
	return result;
}

function createVerticalProfile(item: WorkingImage): VerticalProfile {
	const width = item.width;
	const height = item.height;
	const [, context] = canvasFor(width, height);
	context.drawImage(item.image, 0, 0);
	const pixels = context.getImageData(0, 0, width, height).data;
	const fingerprint = POSTPROCESS_CONFIG.fingerprint;
	let margin = 0;
	let stride = 1;
	if (width >= fingerprint.largeWidthThresholdPx) {
		margin = Math.min(fingerprint.horizontalMarginPx, Math.max(0, Math.floor((width - 32) / 2)));
		stride = fingerprint.horizontalStridePx;
	}
	let end = margin ? width - margin : width;
	if (end <= margin) {
		margin = 0;
		stride = 1;
		end = width;
	}
	const fingerprintWidth = Math.max(1, Math.ceil((end - margin) / stride));
	const luma = new Float32Array(fingerprintWidth * height);
	const edgeColumns = new Float32Array(64 * height);
	for (let y = 0; y < height; y++) {
		for (let outX = 0; outX < fingerprintWidth; outX++) {
			const x = margin + outX * stride;
			luma[y * fingerprintWidth + outX] = grayValue(pixels, (y * width + x) * 4);
		}
		for (let edgeIndex = 0; edgeIndex < 64; edgeIndex++) {
			const x =
				edgeIndex < 32 ? Math.min(edgeIndex, width - 1) : Math.max(0, width - 32 + edgeIndex - 32);
			edgeColumns[y * 64 + edgeIndex] = grayValue(pixels, (y * width + x) * 4);
		}
	}
	return {
		width: fingerprintWidth,
		sourceWidth: width,
		height,
		luma,
		rowEnergy: rowTextureEnergy(fingerprintWidth, height, luma),
		edgeColumns,
	};
}

function measureIdentity(first: WorkingImage, second: WorkingImage): IdentityMetrics {
	if (first.width !== second.width || first.height !== second.height) {
		return { meanAbsRgb: Number.POSITIVE_INFINITY, withinTwoFraction: 0 };
	}
	const width = first.width;
	const height = first.height;
	const maximumRows = Math.min(128, height);
	const [, context] = canvasFor(width, maximumRows);
	let differenceSum = 0;
	let withinTwo = 0;
	for (let y = 0; y < height; y += maximumRows) {
		const rows = Math.min(maximumRows, height - y);
		context.clearRect(0, 0, width, maximumRows);
		context.drawImage(first.image, 0, y, width, rows, 0, 0, width, rows);
		const firstPixels = context.getImageData(0, 0, width, rows).data;
		context.clearRect(0, 0, width, maximumRows);
		context.drawImage(second.image, 0, y, width, rows, 0, 0, width, rows);
		const secondPixels = context.getImageData(0, 0, width, rows).data;
		for (let index = 0; index < rows * width * 4; index += 4) {
			for (let channel = 0; channel < 3; channel++) {
				const difference = Math.abs(firstPixels[index + channel] - secondPixels[index + channel]);
				differenceSum += difference;
				if (difference <= 2) withinTwo++;
			}
		}
	}
	const count = width * height * 3;
	return {
		meanAbsRgb: differenceSum / count,
		withinTwoFraction: withinTwo / count,
	};
}

function closeFalseGaps(mask: boolean[], maxGap: number): boolean[] {
	const result = [...mask];
	let index = 0;
	while (index < result.length) {
		if (result[index]) {
			index++;
			continue;
		}
		let end = index;
		while (end < result.length && !result[end]) end++;
		if (index > 0 && end < result.length && end - index <= maxGap) {
			for (let fill = index; fill < end; fill++) result[fill] = true;
		}
		index = end;
	}
	return result;
}

function detectZeroShiftChrome(first: VerticalProfile, second: VerticalProfile): ChromeGuard {
	const config = POSTPROCESS_CONFIG.zeroShiftChromeGuard;
	const fingerprint = POSTPROCESS_CONFIG.fingerprint;
	const height = Math.min(first.height, second.height);
	const width = Math.min(first.width, second.width);
	if (height <= 0 || width <= 0) {
		return {
			topRepeatedEndY: 0,
			bottomRepeatedStartY: height,
			topRepeatedRows: 0,
			bottomRepeatedRows: 0,
			probeRows: 0,
		};
	}
	const rowError = new Float32Array(height);
	for (let y = 0; y < height; y++) {
		let sum = 0;
		const firstOffset = y * first.width;
		const secondOffset = y * second.width;
		for (let x = 0; x < width; x++) {
			sum += Math.max(
				0,
				Math.abs(first.luma[firstOffset + x] - second.luma[secondOffset + x]) -
					fingerprint.intensityDeadzone
			);
		}
		rowError[y] = sum / width / fingerprint.intensityNormalizer;
	}
	const probe = Math.min(
		Math.max(config.minProbeRows, pythonRound(height * config.probeHeightFraction)),
		config.maxProbeRows,
		Math.max(1, Math.floor(height / 2))
	);
	const match = Array.from(
		{ length: height },
		(_, index) => rowError[index] <= config.rowErrorThreshold
	);
	const topMask = closeFalseGaps(match.slice(0, probe), config.gapCloseRows);
	let topEnd = 0;
	if (topMask.length > 0 && topMask[0]) {
		while (topEnd < topMask.length && topMask[topEnd]) topEnd++;
		if (topEnd < config.minRunRows) topEnd = 0;
	}
	const bottomMask = closeFalseGaps(match.slice(height - probe), config.gapCloseRows);
	let bottomStart = height;
	if (bottomMask.length > 0 && bottomMask[bottomMask.length - 1]) {
		let index = bottomMask.length;
		while (index > 0 && bottomMask[index - 1]) index--;
		const candidate = height - probe + index;
		if (height - candidate >= config.minRunRows) bottomStart = candidate;
	}
	return {
		topRepeatedEndY: topEnd,
		bottomRepeatedStartY: bottomStart,
		topRepeatedRows: topEnd,
		bottomRepeatedRows: height - bottomStart,
		probeRows: probe,
	};
}

function repeatedTranslucentChrome(profiles: VerticalProfile[]): ContentWindow | null {
	const { height, width, sourceWidth } = profiles[0];
	if (
		profiles.length < 3 ||
		sourceWidth < 160 ||
		height < 1.6 * sourceWidth ||
		profiles.some((profile) => profile.height !== height || profile.sourceWidth !== sourceWidth)
	)
		return null;
	const block = Math.max(4, pythonRound(height / 256));
	const probe = pythonRound(height * 0.2);
	const minimumMatches = Math.max(4, pythonRound(width * 0.012));
	function matchedRow(y: number): boolean {
		let matches = 0;
		const offset = y * width;
		for (let x = offset + 1; x < offset + width; x++) {
			let low = Infinity;
			let high = -Infinity;
			for (const { luma } of profiles) {
				const gradient = luma[x] - luma[x - 1];
				low = Math.min(low, gradient);
				high = Math.max(high, gradient);
			}
			const minMagnitude = Math.min(Math.abs(low), Math.abs(high));
			const maxMagnitude = Math.max(Math.abs(low), Math.abs(high));
			if (
				minMagnitude >= 8 &&
				high - low <= Math.max(5, 0.35 * maxMagnitude) &&
				++matches >= minimumMatches
			)
				return true;
		}
		return false;
	}
	function matchedBlock(start: number): boolean {
		let rows = 0;
		for (let y = start; y < start + block; y++) if (matchedRow(y)) rows++;
		return rows * 2 >= block;
	}
	let top = 0;
	let end = height;
	let topBlocks = 0;
	let bottomBlocks = 0;
	for (let offset = 0; offset + block <= probe; offset += block) {
		if (matchedBlock(offset)) {
			top = offset + block;
			topBlocks++;
		}
		if (matchedBlock(height - offset - block)) {
			end = height - offset - block;
			bottomBlocks++;
		}
	}
	if (topBlocks < 3 || bottomBlocks < 3) return null;
	return { top: top + pythonRound(height * 0.017), end: end - pythonRound(height * 0.015) };
}

function trimmedMean(values: number[], fraction: number): number {
	if (values.length === 0) return 0;
	const sorted = [...values].sort((first, second) => first - second);
	const trim = Math.floor(sorted.length * fraction);
	if (sorted.length - 2 * trim <= 0) {
		return sorted.reduce((sum, value) => sum + value, 0) / sorted.length;
	}
	let sum = 0;
	for (let index = trim; index < sorted.length - trim; index++) sum += sorted[index];
	return sum / (sorted.length - 2 * trim);
}

function alignmentCost(
	first: VerticalProfile,
	second: VerticalProfile,
	secondTopY: number,
	firstBottomEndY: number,
	secondBottomEndY: number,
	shift: number,
	rowStride: number
): AlignmentScore | null {
	const fingerprint = POSTPROCESS_CONFIG.fingerprint;
	const minOverlap = POSTPROCESS_CONFIG.acceptance.minOverlapRows;
	const start = Math.trunc(secondTopY);
	const end = Math.min(
		Math.trunc(firstBottomEndY) - Math.trunc(shift),
		Math.trunc(secondBottomEndY)
	);
	const overlapRows = end - start;
	if (overlapRows < minOverlap) return null;
	const firstStart = start + Math.trunc(shift);
	const firstEnd = end + Math.trunc(shift);
	if (firstStart < 0 || firstEnd > first.height || end > second.height) return null;
	const stride = Math.max(1, Math.trunc(rowStride));
	const width = Math.min(first.width, second.width);
	const sampledRows = Math.floor((overlapRows - 1) / stride) + 1;
	if (sampledRows < 4 || width < 4) return null;
	const rowIntensity: number[] = new Array(sampledRows);
	const rowGradient: number[] = new Array(sampledRows);
	const gradientCount = sampledRows * (width - 1);
	let firstGradientSum = 0;
	let secondGradientSum = 0;
	let firstGradientAbsSum = 0;
	let secondGradientAbsSum = 0;
	for (let sample = 0; sample < sampledRows; sample++) {
		const firstRow = firstStart + sample * stride;
		const secondRow = start + sample * stride;
		const firstOffset = firstRow * first.width;
		const secondOffset = secondRow * second.width;
		let intensityDeadenedSum = 0;
		let gradientDeadenedSum = 0;
		for (let x = 0; x < width; x++) {
			const firstValue = first.luma[firstOffset + x];
			const secondValue = second.luma[secondOffset + x];
			intensityDeadenedSum += Math.max(
				0,
				Math.abs(firstValue - secondValue) - fingerprint.intensityDeadzone
			);
			if (x < width - 1) {
				const firstGradient = first.luma[firstOffset + x + 1] - firstValue;
				const secondGradient = second.luma[secondOffset + x + 1] - secondValue;
				gradientDeadenedSum += Math.max(
					0,
					Math.abs(firstGradient - secondGradient) - fingerprint.gradientDeadzone
				);
				firstGradientSum += firstGradient;
				secondGradientSum += secondGradient;
				firstGradientAbsSum += Math.abs(firstGradient);
				secondGradientAbsSum += Math.abs(secondGradient);
			}
		}
		rowIntensity[sample] = intensityDeadenedSum / width / fingerprint.intensityNormalizer;
		rowGradient[sample] = gradientDeadenedSum / (width - 1) / fingerprint.gradientNormalizer;
	}
	const intensityError = trimmedMean(rowIntensity, fingerprint.rowTrimFraction);
	const gradientError = trimmedMean(rowGradient, fingerprint.rowTrimFraction);
	const firstMean = firstGradientSum / gradientCount;
	const secondMean = secondGradientSum / gradientCount;
	let covarianceSum = 0;
	let firstVarianceSum = 0;
	let secondVarianceSum = 0;
	for (let sample = 0; sample < sampledRows; sample++) {
		const firstRow = firstStart + sample * stride;
		const secondRow = start + sample * stride;
		const firstOffset = firstRow * first.width;
		const secondOffset = secondRow * second.width;
		for (let x = 0; x < width - 1; x++) {
			const firstCentered =
				first.luma[firstOffset + x + 1] - first.luma[firstOffset + x] - firstMean;
			const secondCentered =
				second.luma[secondOffset + x + 1] - second.luma[secondOffset + x] - secondMean;
			covarianceSum += firstCentered * secondCentered;
			firstVarianceSum += firstCentered * firstCentered;
			secondVarianceSum += secondCentered * secondCentered;
		}
	}
	const denominator = Math.sqrt(
		(firstVarianceSum / gradientCount) * (secondVarianceSum / gradientCount) + 1e-6
	);
	let correlation = covarianceSum / gradientCount / denominator;
	correlation = Math.max(-1, Math.min(1, correlation));
	const cost =
		fingerprint.intensityWeight * Math.min(1, intensityError) +
		fingerprint.gradientWeight * Math.min(1, gradientError) +
		fingerprint.correlationWeight * (1 - Math.max(0, correlation));
	const featureEnergy =
		(firstGradientAbsSum / gradientCount + secondGradientAbsSum / gradientCount) * 0.5;
	return {
		cost,
		intensityError,
		gradientError,
		gradientCorrelation: correlation,
		overlapRows,
		sampledRows,
		featureEnergy,
		validSecondSeamMinY: start,
		validSecondSeamMaxY: end,
	};
}

function priorPenalty(shift: number, centers: number[]): number {
	if (centers.length === 0) return 0;
	const distance = Math.min(...centers.map((center) => Math.abs(shift - center)));
	const scale = Math.max(1, POSTPROCESS_CONFIG.seamRefinement.shiftPriorPenaltyScalePx);
	return POSTPROCESS_CONFIG.seamRefinement.shiftPriorPenaltyWeight * Math.min(1, distance / scale);
}

function refineShift(
	first: VerticalProfile,
	second: VerticalProfile,
	secondTopY: number,
	firstBottomEndY: number,
	secondBottomEndY: number,
	priorCenters: number[]
): ShiftRefinement | null {
	const config = POSTPROCESS_CONFIG.seamRefinement;
	const minShift = POSTPROCESS_CONFIG.acceptance.minForwardShiftPx;
	const centers = [
		...new Set(priorCenters.map((center) => Math.trunc(center)).filter(Number.isFinite)),
	].sort((firstValue, secondValue) => firstValue - secondValue);
	if (centers.length === 0) return null;
	const coarse = new Map<number, ShiftCandidate>();
	for (const center of centers) {
		for (
			let shift = center - config.coarseSearchRadiusPx;
			shift <= center + config.coarseSearchRadiusPx;
			shift += config.coarseShiftStepPx
		) {
			if (shift < minShift || coarse.has(shift)) continue;
			const score = alignmentCost(
				first,
				second,
				secondTopY,
				firstBottomEndY,
				secondBottomEndY,
				shift,
				config.coarseRowStride
			);
			if (!score) continue;
			const penalty = priorPenalty(shift, centers);
			coarse.set(shift, { ...score, shift, penalty, totalCost: score.cost + penalty });
		}
	}
	if (coarse.size === 0) return null;
	const ordered = [...coarse.values()].sort(
		(firstValue, secondValue) =>
			firstValue.totalCost - secondValue.totalCost || firstValue.shift - secondValue.shift
	);
	const hypotheses: ShiftCandidate[] = [];
	for (const candidate of ordered) {
		if (
			hypotheses.every(
				(other) => Math.abs(candidate.shift - other.shift) >= config.coarseHypothesisSeparationPx
			)
		) {
			hypotheses.push(candidate);
		}
		if (hypotheses.length >= config.coarseHypothesisCount) break;
	}
	if (hypotheses.length === 0) hypotheses.push(ordered[0]);
	const native = new Map<number, ShiftCandidate>();
	for (const hypothesis of hypotheses) {
		for (
			let shift = hypothesis.shift - config.nativeRefinementRadiusPx;
			shift <= hypothesis.shift + config.nativeRefinementRadiusPx;
			shift++
		) {
			if (shift < minShift || native.has(shift)) continue;
			const score = alignmentCost(
				first,
				second,
				secondTopY,
				firstBottomEndY,
				secondBottomEndY,
				shift,
				1
			);
			if (!score) continue;
			const penalty = priorPenalty(shift, centers);
			native.set(shift, { ...score, shift, penalty, totalCost: score.cost + penalty });
		}
	}
	if (native.size === 0) return null;
	const best = [...native.values()].reduce((currentBest, candidate) =>
		candidate.totalCost < currentBest.totalCost ||
		(candidate.totalCost === currentBest.totalCost && candidate.shift < currentBest.shift)
			? candidate
			: currentBest
	);
	let alternatives = [...native.values()].filter(
		(candidate) => Math.abs(candidate.shift - best.shift) > config.peakExclusionRadiusPx
	);
	let alternativeSource: 'native' | 'coarse' = 'native';
	if (alternatives.length === 0) {
		alternatives = [...coarse.values()].filter(
			(candidate) => Math.abs(candidate.shift - best.shift) > config.peakExclusionRadiusPx
		);
		alternativeSource = 'coarse';
	}
	const secondBest = alternatives.length
		? alternatives.reduce((currentBest, candidate) =>
				candidate.totalCost < currentBest.totalCost ||
				(candidate.totalCost === currentBest.totalCost && candidate.shift < currentBest.shift)
					? candidate
					: currentBest
			)
		: null;
	let peakMargin = 0;
	let secondBestShiftPx: number | null = null;
	let secondBestCost: number | null = null;
	if (secondBest) {
		secondBestCost = secondBest.totalCost;
		const costGap = Math.max(0, secondBestCost - best.totalCost);
		const relativeMargin = costGap / Math.max(secondBestCost, 1e-6);
		const absoluteMargin = Math.min(1, costGap / config.peakMarginAbsoluteScale);
		peakMargin = Math.max(relativeMargin, absoluteMargin);
		secondBestShiftPx = secondBest.shift;
	}
	return {
		best,
		secondBestShiftPx,
		secondBestCost,
		peakMargin,
		coarseShiftPx: hypotheses[0].shift,
		coarseCandidateCount: coarse.size,
		nativeCandidateCount: native.size,
		priorCentersPx: centers,
		peakMarginSource: alternativeSource,
	};
}

function chooseLowEnergySeam(
	first: VerticalProfile,
	second: VerticalProfile,
	validSecondMinY: number,
	validSecondMaxY: number,
	shift: number
): SeamChoice {
	const config = POSTPROCESS_CONFIG.lowEnergyCut;
	const radius = config.contextRadiusRows;
	const overlapSpan = Math.max(1, validSecondMaxY - validSecondMinY);
	let best: SeamChoice | null = null;
	for (let secondY = validSecondMinY; secondY <= validSecondMaxY; secondY++) {
		const firstY = secondY + shift;
		let energy = 0;
		let count = 0;
		for (let delta = -radius; delta <= radius; delta++) {
			const firstIndex = Math.min(Math.max(0, firstY + delta), first.height - 1);
			const secondIndex = Math.min(Math.max(0, secondY + delta), second.height - 1);
			energy += Math.max(first.rowEnergy[firstIndex], second.rowEnergy[secondIndex]);
			count++;
		}
		const rawEnergy = energy / Math.max(1, count);
		const normalizedEnergy = rawEnergy / (rawEnergy + config.energyNormalizationScale);
		const positionPenalty =
			(config.positionPenaltyWeight * (validSecondMaxY - secondY)) / overlapSpan;
		const totalCutCost = normalizedEnergy + positionPenalty;
		const candidate: SeamChoice = {
			secondY,
			firstY,
			cutEnergy: normalizedEnergy,
			rawCutEnergy: rawEnergy,
			positionPenalty,
			totalCutCost,
			canonicalSecondY: validSecondMaxY,
			canonicalFirstY: validSecondMaxY + shift,
		};
		if (!best || candidate.totalCutCost < best.totalCutCost - 1e-12) best = candidate;
	}
	if (!best) throw workerError('analysisFailed', 'Scroll Stitch analysis could not be completed.');
	return best;
}

function floatingBottomSuspected(profile: VerticalProfile, startY: number): boolean {
	const config = POSTPROCESS_CONFIG.occlusion;
	const height = profile.height;
	const width = profile.sourceWidth;
	const start = Math.trunc(startY);
	if (start <= 1 || start >= height - 1) return false;
	const bandRows = height - start;
	if (bandRows > pythonRound(height * config.floatingMaxBandHeightFraction)) return false;
	const margin = Math.min(config.floatingEdgeMarginPx, Math.max(1, Math.floor(width / 4)));
	const beforeRows = Math.max(0, Math.min(2, start));
	const afterRows = Math.max(0, Math.min(height, start + 4) - start);
	const rows = Math.min(beforeRows, afterRows);
	if (rows <= 0) return false;
	let difference = 0;
	let count = 0;
	for (let row = 0; row < rows; row++) {
		const beforeY = start - beforeRows + row;
		const afterY = start + row;
		for (let x = 0; x < margin; x++) {
			const leftIndex = x;
			const rightIndex = 64 - margin + x;
			difference += Math.abs(
				profile.edgeColumns[afterY * 64 + leftIndex] - profile.edgeColumns[beforeY * 64 + leftIndex]
			);
			difference += Math.abs(
				profile.edgeColumns[afterY * 64 + rightIndex] -
					profile.edgeColumns[beforeY * 64 + rightIndex]
			);
			count += 2;
		}
	}
	return count > 0 && difference / count < config.floatingEdgeChangeThreshold;
}

function basePair(
	index: number,
	first: WorkingImage,
	second: WorkingImage,
	prediction: PairPrediction
): StitchPairPlan {
	return {
		index,
		firstInputIndex: index,
		secondInputIndex: index + 1,
		forwardProbability: prediction.probability,
		reverseProbability: prediction.oppositeProbability,
		predictedFirstBottomCrop: normToPx(prediction.firstBottomCropNorm, first.height),
		predictedSecondTopCrop: normToPx(prediction.secondTopCropNorm, second.height),
		predictedOverlap: normToPx(prediction.overlapNorm, second.height),
		predictedScrollShift: pythonRound(finiteScalar(prediction.scrollShiftNorm) * second.height),
		accepted: false,
		state: 'fallback',
		fallbackReason: null,
		automaticFirstBottomCrop: 0,
		automaticSecondTopCrop: 0,
		appliedFirstBottomCrop: 0,
		appliedSecondTopCrop: 0,
		seamOffset: 0,
		validSeamOffsetMin: 0,
		validSeamOffsetMax: 0,
		outputBoundaryX: 0,
		outputBoundaryY: 0,
		predictedFirstTopChrome: normToPx(prediction.firstTopChromeNorm, first.height),
		predictedFirstBottomChrome: normToPx(prediction.firstBottomChromeNorm, first.height),
		predictedSecondTopChrome: normToPx(prediction.secondTopChromeNorm, second.height),
		predictedSecondBottomChrome: normToPx(prediction.secondBottomChromeNorm, second.height),
		shiftAlignmentMargin: prediction.shiftAlignmentMargin,
		refinedScrollShift: 0,
		refinedOverlap: 0,
		refinementScore: 0,
		lowEnergyOffset: 0,
	};
}

function markFallback(pair: StitchPairPlan, reason: string): void {
	pair.accepted = false;
	pair.state = 'fallback';
	pair.fallbackReason = reason;
	pair.automaticFirstBottomCrop = 0;
	pair.automaticSecondTopCrop = 0;
	pair.appliedFirstBottomCrop = 0;
	pair.appliedSecondTopCrop = 0;
	pair.seamOffset = 0;
	pair.validSeamOffsetMin = 0;
	pair.validSeamOffsetMax = 0;
}

function analyzeAcceptedPair(
	pair: StitchPairPlan,
	first: WorkingImage,
	second: WorkingImage,
	firstProfile: VerticalProfile,
	secondProfile: VerticalProfile,
	prediction: PairPrediction,
	contentWindow?: ContentWindow
): void {
	const acceptance = POSTPROCESS_CONFIG.acceptance;
	const guard = detectZeroShiftChrome(firstProfile, secondProfile);
	const firstHeight = first.height;
	const secondHeight = second.height;
	const neuralFirstBottomCrop = normToPx(prediction.firstBottomCropNorm, firstHeight);
	const neuralFirstBottomChrome = normToPx(prediction.firstBottomChromeNorm, firstHeight);
	const neuralSecondTopCrop = normToPx(prediction.secondTopCropNorm, secondHeight);
	const neuralSecondTopChrome = normToPx(prediction.secondTopChromeNorm, secondHeight);
	const neuralSecondBottomChrome = normToPx(prediction.secondBottomChromeNorm, secondHeight);
	const guardBottomCrop = guard.bottomRepeatedRows ? firstHeight - guard.bottomRepeatedStartY : 0;
	let firstBottomCrop = Math.max(neuralFirstBottomCrop, neuralFirstBottomChrome, guardBottomCrop);
	let secondBottomCrop = Math.max(neuralSecondBottomChrome, guardBottomCrop);
	const secondTopCropGuard = Math.max(neuralSecondTopChrome, guard.topRepeatedEndY);
	firstBottomCrop = Math.min(
		firstBottomCrop,
		Math.max(0, firstHeight - acceptance.minOverlapRows - 1)
	);
	secondBottomCrop = Math.min(
		secondBottomCrop,
		Math.max(0, secondHeight - acceptance.minOverlapRows - 1)
	);
	const secondTopY =
		contentWindow?.top ??
		Math.min(secondTopCropGuard, Math.max(0, secondHeight - acceptance.minOverlapRows - 1));
	const firstBottomEnd = contentWindow?.end ?? firstHeight - firstBottomCrop;
	const secondBottomEnd = contentWindow?.end ?? secondHeight - secondBottomCrop;
	if (contentWindow) firstBottomCrop = firstHeight - firstBottomEnd;
	const scrollPrior = pythonRound(finiteScalar(prediction.scrollShiftNorm) * secondHeight);
	const cropPrior = firstHeight - neuralFirstBottomCrop - neuralSecondTopCrop;
	const refinement = refineShift(
		firstProfile,
		secondProfile,
		secondTopY,
		firstBottomEnd,
		secondBottomEnd,
		[scrollPrior, cropPrior]
	);
	if (!refinement) {
		markFallback(pair, 'no_verifiable_overlap');
		return;
	}
	const best = refinement.best;
	pair.refinedScrollShift = best.shift;
	pair.refinedOverlap = best.overlapRows;
	pair.refinementScore = 1 - Math.min(1, best.cost);
	pair.alignmentCost = best.cost;
	pair.gradientCorrelation = best.gradientCorrelation;
	pair.peakMargin = refinement.peakMargin;
	pair.featureEnergy = best.featureEnergy;
	pair.validSecondSeamMinY = best.validSecondSeamMinY;
	pair.validSecondSeamMaxY = best.validSecondSeamMaxY;
	if (best.shift < acceptance.minForwardShiftPx) {
		markFallback(pair, 'non_forward_or_zero_shift');
		return;
	}
	if (best.featureEnergy < acceptance.minOverlapFeatureEnergy) {
		markFallback(pair, 'low_information_overlap');
		return;
	}
	if (best.cost > acceptance.maxAlignmentCost) {
		markFallback(pair, 'weak_alignment_cost');
		return;
	}
	if (best.gradientCorrelation < acceptance.minGradientCorrelation) {
		markFallback(pair, 'weak_gradient_correlation');
		return;
	}
	if (refinement.peakMargin < acceptance.minPeakMargin) {
		markFallback(pair, 'ambiguous_shift_peak');
		return;
	}
	if (
		contentWindow &&
		(best.cost > 0.12 ||
			best.gradientCorrelation < 0.9 ||
			refinement.peakMargin < 0.65 ||
			best.overlapRows < Math.max(64, pythonRound(secondHeight * 0.1)))
	) {
		markFallback(pair, 'weak_translucent_chrome_retry');
		return;
	}
	const seam = chooseLowEnergySeam(
		firstProfile,
		secondProfile,
		best.validSecondSeamMinY,
		best.validSecondSeamMaxY,
		best.shift
	);
	const firstY = seam.firstY;
	const secondY = seam.secondY;
	const seamFirstBottomCrop = firstHeight - firstY;
	const seamSecondTopCrop = secondY;
	const floatingSuspected = floatingBottomSuspected(firstProfile, firstBottomEnd);
	const unrecoverable = floatingSuspected ? Math.max(0, firstBottomCrop - best.overlapRows) : 0;
	const warnings: string[] = [];
	if (contentWindow) warnings.push('fixed_translucent_chrome_trimmed');
	if (unrecoverable) warnings.push('possible_unrecoverable_bottom_occlusion');
	if (best.cost > POSTPROCESS_CONFIG.confidenceWarnings.alignmentCost) {
		warnings.push('alignment_cost_near_limit');
	}
	if (best.gradientCorrelation < POSTPROCESS_CONFIG.confidenceWarnings.gradientCorrelation) {
		warnings.push('gradient_correlation_near_limit');
	}
	if (refinement.peakMargin < POSTPROCESS_CONFIG.confidenceWarnings.peakMargin) {
		warnings.push('peak_margin_near_limit');
	}
	if (
		Math.abs(best.shift - scrollPrior) > POSTPROCESS_CONFIG.confidenceWarnings.shiftPriorDistancePx
	) {
		warnings.push('refined_shift_far_from_neural_prior');
	}
	const costComponent = Math.min(1, Math.max(0, 1 - best.cost / acceptance.maxAlignmentCost));
	const correlationComponent = Math.min(
		1,
		Math.max(
			0,
			(best.gradientCorrelation - acceptance.minGradientCorrelation) /
				Math.max(1e-6, 1 - acceptance.minGradientCorrelation)
		)
	);
	const marginComponent = Math.min(
		1,
		Math.max(0, refinement.peakMargin / acceptance.minPeakMargin)
	);
	const featureComponent = Math.min(
		1,
		Math.max(0, best.featureEnergy / Math.max(1e-6, 4 * acceptance.minOverlapFeatureEnergy))
	);
	let confidenceValue = Math.min(
		pair.forwardProbability,
		costComponent,
		correlationComponent,
		marginComponent,
		featureComponent
	);
	if (unrecoverable) {
		confidenceValue = Math.min(
			confidenceValue,
			POSTPROCESS_CONFIG.occlusion.unrecoverableConfidenceCap
		);
	}
	const confidenceLevel: ScrollStitchConfidence =
		confidenceValue >= 0.75 ? 'high' : confidenceValue >= 0.4 ? 'medium' : 'low';
	const automaticFirstBottomCrop = seamFirstBottomCrop;
	const automaticSecondTopCrop = seamSecondTopCrop;
	const manualLimit = clampInteger(best.overlapRows * 0.2, 12, 64);
	const minimumOffset = -Math.min(
		manualLimit,
		Math.max(0, first.height - automaticFirstBottomCrop - 16),
		automaticSecondTopCrop
	);
	const maximumOffset = Math.min(
		manualLimit,
		automaticFirstBottomCrop,
		Math.max(0, second.height - automaticSecondTopCrop - 16)
	);
	pair.accepted = true;
	pair.state = 'accepted';
	pair.fallbackReason = null;
	pair.automaticFirstBottomCrop = automaticFirstBottomCrop;
	pair.automaticSecondTopCrop = automaticSecondTopCrop;
	pair.appliedFirstBottomCrop = automaticFirstBottomCrop;
	pair.appliedSecondTopCrop = automaticSecondTopCrop;
	pair.seamOffset = 0;
	pair.validSeamOffsetMin = contentWindow
		? Math.max(minimumOffset, best.validSecondSeamMinY - secondY)
		: minimumOffset;
	pair.validSeamOffsetMax = contentWindow
		? Math.min(maximumOffset, best.validSecondSeamMaxY - secondY)
		: maximumOffset;
	pair.lowEnergyOffset = seam.canonicalSecondY - seam.secondY;
	pair.confidenceValue = confidenceValue;
	pair.confidenceLevel = confidenceLevel;
	pair.warnings = warnings;
	pair.canonicalFirstY = seam.canonicalFirstY;
	pair.canonicalSecondY = seam.canonicalSecondY;
}

function analyzePair(
	index: number,
	first: WorkingImage,
	second: WorkingImage,
	firstProfile: VerticalProfile,
	secondProfile: VerticalProfile,
	prediction: PairPrediction,
	threshold: number,
	contentWindow?: ContentWindow
): StitchPairPlan {
	const pair = basePair(index, first, second, prediction);
	const input = POSTPROCESS_CONFIG.input;
	if (
		input.minWidthPx > Math.min(first.width, second.width) ||
		input.minHeightPx > Math.min(first.height, second.height)
	) {
		markFallback(pair, 'input_too_small');
		return pair;
	}
	if (input.requireSameWidth && first.width !== second.width) {
		markFallback(pair, 'width_mismatch');
		return pair;
	}
	if (input.requireSameHeight && first.height !== second.height) {
		markFallback(pair, 'height_mismatch');
		return pair;
	}
	const identity = measureIdentity(first, second);
	if (
		identity.meanAbsRgb <= POSTPROCESS_CONFIG.acceptance.identicalMeanAbsThreshold ||
		identity.withinTwoFraction >= POSTPROCESS_CONFIG.acceptance.identicalWithinTwoFraction
	) {
		markFallback(pair, 'identical_or_static_input');
		return pair;
	}
	if (pair.forwardProbability < threshold) {
		markFallback(pair, 'neural_probability_below_threshold');
		return pair;
	}
	if (
		pair.forwardProbability <
		pair.reverseProbability + POSTPROCESS_CONFIG.acceptance.reverseProbabilityMargin
	) {
		markFallback(pair, 'reverse_direction_preferred_or_uncertain');
		return pair;
	}
	analyzeAcceptedPair(pair, first, second, firstProfile, secondProfile, prediction, contentWindow);
	return pair;
}

function refreshInputCrops(plan: StitchPlan): void {
	for (const input of plan.inputs) {
		input.appliedTopCrop = 0;
		input.appliedBottomCrop = 0;
	}
	if (plan.edgeTrim && plan.pairs.every((pair) => pair.accepted)) {
		plan.inputs[0].appliedTopCrop = plan.edgeTrim.top;
		plan.inputs[plan.inputs.length - 1].appliedBottomCrop = plan.edgeTrim.bottom;
	}
	for (const pair of plan.pairs) {
		if (!pair.accepted) continue;
		const first = plan.inputs[pair.firstInputIndex];
		const second = plan.inputs[pair.secondInputIndex];
		first.appliedBottomCrop = Math.max(first.appliedBottomCrop, pair.appliedFirstBottomCrop);
		second.appliedTopCrop = Math.max(second.appliedTopCrop, pair.appliedSecondTopCrop);
	}
	for (const input of plan.inputs) {
		const top = clampInteger(input.appliedTopCrop, 0, input.analysisHeight - 1);
		input.appliedTopCrop = top;
		input.appliedBottomCrop = clampInteger(
			input.appliedBottomCrop,
			0,
			input.analysisHeight - top - 1
		);
	}
}

function enforceSequenceConsistency(plan: StitchPlan): void {
	for (const pair of plan.pairs) {
		if (!pair.accepted) continue;
		if (
			pair.refinedScrollShift < POSTPROCESS_CONFIG.acceptance.minForwardShiftPx ||
			pair.refinedOverlap < POSTPROCESS_CONFIG.acceptance.minOverlapRows ||
			pair.refinedScrollShift >= plan.inputs[pair.secondInputIndex].analysisHeight
		) {
			markFallback(pair, 'sequence shift inconsistency');
		}
	}
	for (let iteration = 0; iteration < plan.pairs.length; iteration++) {
		refreshInputCrops(plan);
		const impossible = plan.inputs.find(
			(input) => input.appliedTopCrop + input.appliedBottomCrop >= input.analysisHeight - 8
		);
		if (!impossible) return;
		const candidates = plan.pairs.filter(
			(pair) =>
				pair.accepted &&
				(pair.firstInputIndex === impossible.index || pair.secondInputIndex === impossible.index)
		);
		if (candidates.length === 0) return;
		candidates.sort((first, second) => first.forwardProbability - second.forwardProbability);
		markFallback(candidates[0], 'sequence crop inconsistency');
	}
}

export function normalizeStitchPlan(plan: StitchPlan): StitchPlan {
	const copy = JSON.parse(JSON.stringify(plan)) as StitchPlan;
	for (const pair of copy.pairs) {
		if (!pair.accepted || pair.state !== 'accepted') {
			markFallback(pair, pair.fallbackReason ?? 'direct fallback');
			continue;
		}
		const first = copy.inputs[pair.firstInputIndex];
		const second = copy.inputs[pair.secondInputIndex];
		pair.automaticFirstBottomCrop = clampInteger(
			pair.automaticFirstBottomCrop,
			0,
			first.analysisHeight - 1
		);
		pair.automaticSecondTopCrop = clampInteger(
			pair.automaticSecondTopCrop,
			0,
			second.analysisHeight - 1
		);
		pair.seamOffset = clampSeamOffset(pair, pair.seamOffset);
		pair.appliedFirstBottomCrop = clampInteger(
			pair.automaticFirstBottomCrop - pair.seamOffset,
			0,
			first.analysisHeight - 1
		);
		pair.appliedSecondTopCrop = clampInteger(
			pair.automaticSecondTopCrop + pair.seamOffset,
			0,
			second.analysisHeight - 1
		);
	}
	refreshInputCrops(copy);
	return copy;
}

export function rotatedWorkingImages(
	inputItems: WorkingImage[],
	direction: Direction
): WorkingImage[] {
	if (direction === 'vertical') return inputItems;
	return inputItems.map((item) => {
		const rotated = rotateClockwise(item.image, item.width, item.height);
		return { image: rotated, width: item.height, height: item.width };
	});
}

export async function analyzeScrollStitchPlan(
	inputItems: WorkingImage[],
	direction: Direction,
	confidence: ScrollStitchConfidence,
	basePath: string,
	onProgress?: (
		stage: 'analyzingPair',
		percent: number,
		params?: Record<string, string | number>
	) => void
): Promise<ScrollStitchAnalysis> {
	const horizontal = direction === 'horizontal';
	const model = await ensureModel(basePath);
	const working = rotatedWorkingImages(inputItems, direction);
	const profiles = working.map((item) => createVerticalProfile(item));
	const threshold = thresholdForConfidence(confidence);
	const pairs: StitchPairPlan[] = [];
	const predictions: PairPrediction[] = [];
	for (let index = 0; index < working.length - 1; index++) {
		onProgress?.('analyzingPair', 20 + Math.round((index / Math.max(1, working.length - 1)) * 35), {
			current: index + 1,
			total: working.length - 1,
		});
		const first = working[index];
		const second = working[index + 1];
		const prediction = await inferPair(model.session, first, second);
		predictions.push(prediction);
		pairs.push(
			analyzePair(index, first, second, profiles[index], profiles[index + 1], prediction, threshold)
		);
	}
	const plan: StitchPlan = {
		schemaVersion: STITCH_PLAN_SCHEMA_VERSION,
		direction,
		outputWidth: 0,
		outputHeight: 0,
		model: model.artifact,
		postprocessor: {
			version: POSTPROCESS_VERSION,
			hash: POSTPROCESS_CONFIG_HASH,
		},
		inputs: inputItems.map((item, index) => ({
			index,
			sourceWidth: item.width,
			sourceHeight: item.height,
			analysisWidth: working[index].width,
			analysisHeight: working[index].height,
			appliedTopCrop: 0,
			appliedBottomCrop: 0,
			outputX: 0,
			outputY: 0,
			outputWidth: 0,
			outputHeight: 0,
		})),
		pairs,
	};
	enforceSequenceConsistency(plan);
	if (
		!horizontal &&
		pairs.some((pair) => !pair.accepted) &&
		pairs.every(
			(pair) =>
				pair.accepted ||
				['weak_gradient_correlation', 'weak_alignment_cost', 'no_verifiable_overlap'].includes(
					pair.fallbackReason ?? ''
				)
		)
	) {
		const window = repeatedTranslucentChrome(profiles);
		if (window) {
			const retry = predictions.map((prediction, index) =>
				analyzePair(
					index,
					working[index],
					working[index + 1],
					profiles[index],
					profiles[index + 1],
					prediction,
					threshold,
					window
				)
			);
			if (
				retry.every(
					(pair, index) =>
						pair.accepted &&
						(!pairs[index].accepted ||
							Math.abs(pair.refinedScrollShift - pairs[index].refinedScrollShift) <= 2)
				) &&
				profiles.every((profile, index) => {
					const top = index === 0 ? window.top : retry[index - 1].automaticSecondTopCrop;
					const end =
						index === retry.length
							? window.end
							: profile.height - retry[index].automaticFirstBottomCrop;
					return end - top >= 8;
				})
			) {
				plan.pairs = retry;
				plan.edgeTrim = { top: window.top, bottom: profiles[0].height - window.end };
			}
		}
	}
	refreshInputCrops(plan);
	return { items: working, plan, horizontal };
}
