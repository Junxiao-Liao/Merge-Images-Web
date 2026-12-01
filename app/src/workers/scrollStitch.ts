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

const INPUT_WIDTH = 224;
const INPUT_HEIGHT = 384;
const MEAN = [0.485, 0.456, 0.406];
const STD = [0.229, 0.224, 0.225];
const PROFILE_WIDTH = 32;
const SHIFT_SEARCH_RADIUS = 18;
const MIN_SCROLL_SHIFT = 8;
const MIN_OVERLAP = 8;
const MIN_ALIGNMENT_SCORE = 0.48;
const POSTPROCESSOR_VERSION = 'classical-scrollstitch-2026-12-01.1';
const POSTPROCESSOR_PARAMETERS = [
	'profile-width=32',
	'zero-chrome-tolerance=5',
	'shift-radius=18',
	'row-samples=180',
	'low-energy-radius=10',
	'manual-range=overlap-20pct-max64',
].join(';');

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
	height: number;
	luma: Float32Array;
	gradient: Float32Array;
	rowEnergy: Float32Array;
}

interface ChromeEstimate {
	firstTop: number;
	firstBottom: number;
	secondTop: number;
	secondBottom: number;
}

interface ShiftRefinement {
	shift: number;
	quality: number;
	margin: number;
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

function fnv1aHex(text: string): string {
	let hash = 0x811c9dc5;
	for (let index = 0; index < text.length; index++) {
		hash ^= text.charCodeAt(index);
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
		if (!response.ok) throw new Error('The Scroll Stitch model could not be loaded.');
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
	if (confidence === 'low') return 0.85;
	if (confidence === 'medium') return 0.55;
	return 0.2;
}

function clampInteger(value: number, min: number, max: number): number {
	if (max < min) return Math.round(min);
	return Math.round(Math.min(max, Math.max(min, value)));
}

function createVerticalProfile(item: WorkingImage): VerticalProfile {
	const width = PROFILE_WIDTH;
	const height = item.height;
	const [, context] = canvasFor(width, height);
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	context.drawImage(item.image, 0, 0, item.width, item.height, 0, 0, width, height);
	const pixels = context.getImageData(0, 0, width, height).data;
	const luma = new Float32Array(width * height);
	const gradient = new Float32Array(width * height);
	const rowEnergy = new Float32Array(height);
	for (let y = 0; y < height; y++) {
		let energy = 0;
		for (let x = 0; x < width; x++) {
			const pixelIndex = (y * width + x) * 4;
			const value =
				pixels[pixelIndex] * 0.2126 +
				pixels[pixelIndex + 1] * 0.7152 +
				pixels[pixelIndex + 2] * 0.0722;
			const index = y * width + x;
			luma[index] = value;
			const difference = x === 0 ? 0 : Math.abs(value - luma[index - 1]);
			gradient[index] = difference;
			energy += difference;
		}
		rowEnergy[y] = energy / (width * 255);
	}
	return { width, height, luma, gradient, rowEnergy };
}

function rowSimilarity(
	first: VerticalProfile,
	firstRow: number,
	second: VerticalProfile,
	secondRow: number
): number {
	const width = Math.min(first.width, second.width);
	const firstOffset = firstRow * first.width;
	const secondOffset = secondRow * second.width;
	let tolerantDifference = 0;
	let firstGradientMean = 0;
	let secondGradientMean = 0;
	for (let x = 0; x < width; x++) {
		const difference = Math.abs(first.luma[firstOffset + x] - second.luma[secondOffset + x]);
		tolerantDifference += Math.max(0, difference - 5);
		firstGradientMean += first.gradient[firstOffset + x];
		secondGradientMean += second.gradient[secondOffset + x];
	}
	firstGradientMean /= width;
	secondGradientMean /= width;
	let covariance = 0;
	let firstVariance = 0;
	let secondVariance = 0;
	for (let x = 0; x < width; x++) {
		const firstCentered = first.gradient[firstOffset + x] - firstGradientMean;
		const secondCentered = second.gradient[secondOffset + x] - secondGradientMean;
		covariance += firstCentered * secondCentered;
		firstVariance += firstCentered * firstCentered;
		secondVariance += secondCentered * secondCentered;
	}
	const intensityScore = 1 - Math.min(1, tolerantDifference / (width * 42));
	let gradientScore = 0;
	const denominator = Math.sqrt(firstVariance * secondVariance);
	if (denominator > 0.0001) gradientScore = Math.max(0, covariance / denominator);
	else if (firstVariance < 0.0001 && secondVariance < 0.0001) gradientScore = 1;
	else gradientScore = 0.25;
	return intensityScore * 0.68 + gradientScore * 0.32;
}

function measureZeroShiftChrome(
	first: VerticalProfile,
	second: VerticalProfile,
	top: boolean,
	neuralGuess: number
): number {
	const height = Math.min(first.height, second.height);
	const maximumBand = Math.max(1, Math.min(420, Math.floor(height * 0.28), height));
	const similarities: number[] = [];
	for (let inset = 0; inset < maximumBand; inset++) {
		const row = top ? inset : height - 1 - inset;
		similarities.push(rowSimilarity(first, row, second, row));
	}
	let consecutiveWeak = 0;
	let edgeRun = 0;
	for (let inset = 0; inset < maximumBand; inset++) {
		if (similarities[inset] >= 0.76) {
			edgeRun = inset + 1;
			consecutiveWeak = 0;
		} else {
			consecutiveWeak++;
			if (consecutiveWeak >= 3) break;
		}
	}
	const guess = clampInteger(neuralGuess, 0, maximumBand);
	let matches = 0;
	for (let inset = 0; inset < guess; inset++) {
		if (similarities[inset] >= 0.72) matches++;
	}
	const agreement = guess > 0 ? matches / guess : 0;
	const slack = guess > 0 ? clampInteger(guess * 0.08, 8, 20) : 32;
	let extended = agreement >= 0.58 ? guess : 0;
	while (extended < Math.min(maximumBand, guess + slack)) {
		if (similarities[extended] >= 0.68) extended++;
		else break;
	}
	const cappedEdge = Math.min(edgeRun, guess + slack);
	let amount = Math.max(cappedEdge, extended);
	if (guess >= 16 && agreement < 0.45 && edgeRun < guess * 0.65) amount = edgeRun;
	return clampInteger(amount, 0, maximumBand);
}

function refineShift(
	first: VerticalProfile,
	second: VerticalProfile,
	predictedShift: number,
	predictedOverlap: number,
	chrome: ChromeEstimate
): ShiftRefinement {
	const coarseShift = Math.round(predictedShift);
	const overlap = Math.max(1, Math.round(predictedOverlap));
	let secondStart = Math.max(chrome.secondTop + 4, chrome.secondTop + Math.floor(overlap * 0.12));
	let secondEnd = Math.min(chrome.secondTop + overlap - 4, second.height - chrome.secondBottom - 4);
	if (secondEnd - secondStart < 50) {
		secondStart = chrome.secondTop + 4;
		secondEnd = Math.min(
			second.height - chrome.secondBottom - 4,
			chrome.secondTop + Math.max(overlap, 150)
		);
	}
	if (secondEnd < secondStart) {
		secondStart = Math.min(second.height - 1, Math.max(0, chrome.secondTop));
		secondEnd = Math.min(second.height - 1, secondStart + Math.max(8, overlap));
	}
	const length = Math.max(1, secondEnd - secondStart + 1);
	const step = Math.max(1, Math.floor(length / 180));
	const rows: number[] = [];
	for (let row = secondStart; row <= secondEnd; row += step) rows.push(row);
	const evaluateShift = (shift: number, rowStride = 1) => {
		let sum = 0;
		let valid = 0;
		for (let rowIndex = 0; rowIndex < rows.length; rowIndex += rowStride) {
			const secondRow = rows[rowIndex];
			const firstRow = secondRow + shift;
			if (firstRow < chrome.firstTop + 2 || firstRow >= first.height - chrome.firstBottom - 2) {
				continue;
			}
			sum += rowSimilarity(first, firstRow, second, secondRow);
			valid++;
		}
		const required = Math.max(4, Math.floor(rows.length / (rowStride * 3)));
		if (valid < required) return { score: -1, quality: 0 };
		const quality = sum / valid;
		const validRatio = valid / Math.max(1, Math.ceil(rows.length / rowStride));
		return { score: quality * (0.75 + validRatio * 0.25), quality };
	};
	let bestShift = coarseShift;
	let bestScore = -1;
	let bestQuality = 0;
	let secondBest = -1;
	for (
		let shift = coarseShift - SHIFT_SEARCH_RADIUS;
		shift <= coarseShift + SHIFT_SEARCH_RADIUS;
		shift++
	) {
		const evaluation = evaluateShift(shift);
		if (
			evaluation.score > bestScore + 0.0000001 ||
			(Math.abs(evaluation.score - bestScore) <= 0.0000001 && shift < bestShift)
		) {
			secondBest = bestScore;
			bestScore = evaluation.score;
			bestQuality = evaluation.quality;
			bestShift = shift;
		} else if (evaluation.score > secondBest) {
			secondBest = evaluation.score;
		}
	}
	const neural = {
		shift: bestShift,
		quality: bestQuality,
		score: bestScore,
		margin: secondBest >= 0 ? bestScore - secondBest : 0,
	};
	const coarseStep = 18;
	const maximumShift = Math.max(MIN_SCROLL_SHIFT, Math.min(first.height, second.height) - 20);
	let wideCoarseShift = -1;
	let wideCoarseScore = -1;
	for (let shift = MIN_SCROLL_SHIFT; shift <= maximumShift; shift += coarseStep) {
		const evaluation = evaluateShift(shift, 3);
		if (evaluation.score > wideCoarseScore) {
			wideCoarseScore = evaluation.score;
			wideCoarseShift = shift;
		}
	}
	let wide = neural;
	if (wideCoarseShift >= 0) {
		let wideBestScore = -1;
		let wideBestQuality = 0;
		let wideSecondBest = -1;
		let wideBestShift = wideCoarseShift;
		for (
			let shift = Math.max(MIN_SCROLL_SHIFT, wideCoarseShift - coarseStep + 1);
			shift <= Math.min(maximumShift, wideCoarseShift + coarseStep - 1);
			shift++
		) {
			const evaluation = evaluateShift(shift);
			if (
				evaluation.score > wideBestScore + 0.0000001 ||
				(Math.abs(evaluation.score - wideBestScore) <= 0.0000001 && shift < wideBestShift)
			) {
				wideSecondBest = wideBestScore;
				wideBestScore = evaluation.score;
				wideBestQuality = evaluation.quality;
				wideBestShift = shift;
			} else if (evaluation.score > wideSecondBest) {
				wideSecondBest = evaluation.score;
			}
		}
		wide = {
			shift: wideBestShift,
			quality: wideBestQuality,
			score: wideBestScore,
			margin: wideSecondBest >= 0 ? wideBestScore - wideSecondBest : 0,
		};
	}
	const selected =
		wide.quality > neural.quality + 0.07 || (neural.quality < 0.62 && wide.quality > neural.quality)
			? wide
			: neural;
	return {
		shift: selected.shift,
		quality: selected.quality,
		margin: selected.margin,
	};
}

function chooseLowEnergyOffset(
	profile: VerticalProfile,
	baseRow: number,
	overlapStart: number,
	overlap: number
): number {
	const maximum = Math.min(
		10,
		Math.max(0, baseRow - overlapStart),
		Math.max(2, Math.round(overlap * 0.03))
	);
	if (maximum < 2 || baseRow <= 1 || baseRow >= profile.height - 2) return 0;
	let bestOffset = 0;
	let bestScore = Number.POSITIVE_INFINITY;
	for (let offset = 0; offset <= maximum; offset++) {
		const row = clampInteger(baseRow - offset, 1, profile.height - 2);
		const energy =
			(profile.rowEnergy[row - 1] + profile.rowEnergy[row] * 2 + profile.rowEnergy[row + 1]) / 4;
		const score = energy + offset * 0.0006;
		if (score < bestScore - 0.0000001) {
			bestScore = score;
			bestOffset = offset;
		}
	}
	return bestOffset;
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
		predictedFirstBottomCrop: clampInteger(
			prediction.firstBottomCropNorm * first.height,
			0,
			first.height - 1
		),
		predictedSecondTopCrop: clampInteger(
			prediction.secondTopCropNorm * second.height,
			0,
			second.height - 1
		),
		predictedOverlap: clampInteger(prediction.overlapNorm * second.height, 0, second.height - 1),
		predictedScrollShift: clampInteger(
			prediction.scrollShiftNorm * second.height,
			0,
			second.height
		),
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
		predictedFirstTopChrome: clampInteger(
			prediction.firstTopChromeNorm * first.height,
			0,
			first.height - 1
		),
		predictedFirstBottomChrome: clampInteger(
			prediction.firstBottomChromeNorm * first.height,
			0,
			first.height - 1
		),
		predictedSecondTopChrome: clampInteger(
			prediction.secondTopChromeNorm * second.height,
			0,
			second.height - 1
		),
		predictedSecondBottomChrome: clampInteger(
			prediction.secondBottomChromeNorm * second.height,
			0,
			second.height - 1
		),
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
	secondProfile: VerticalProfile
): void {
	const bottomGuard = measureZeroShiftChrome(
		firstProfile,
		secondProfile,
		false,
		pair.predictedFirstBottomCrop
	);
	const topGuard = measureZeroShiftChrome(
		firstProfile,
		secondProfile,
		true,
		pair.predictedSecondTopChrome
	);
	const chrome: ChromeEstimate = {
		firstTop: pair.predictedFirstTopChrome,
		firstBottom: Math.max(pair.predictedFirstBottomChrome, bottomGuard),
		secondTop: Math.max(pair.predictedSecondTopChrome, topGuard),
		secondBottom: pair.predictedSecondBottomChrome,
	};
	const refinement = refineShift(
		firstProfile,
		secondProfile,
		pair.predictedScrollShift,
		pair.predictedOverlap,
		chrome
	);
	pair.refinedScrollShift = refinement.shift;
	pair.refinementScore = refinement.quality;
	if (refinement.shift < MIN_SCROLL_SHIFT) {
		markFallback(pair, 'no forward scroll shift');
		return;
	}
	if (refinement.quality < MIN_ALIGNMENT_SCORE) {
		markFallback(pair, 'weak native-pixel alignment');
		return;
	}
	const firstBottomBase = clampInteger(
		Math.max(pair.predictedFirstBottomCrop, bottomGuard),
		0,
		first.height - 17
	);
	const firstContentEnd = first.height - firstBottomBase - 1;
	const secondCropBase = clampInteger(firstContentEnd - refinement.shift + 1, 0, second.height - 1);
	const secondTopBase = clampInteger(
		Math.min(chrome.secondTop, Math.max(0, secondCropBase - MIN_OVERLAP)),
		0,
		second.height - 1
	);
	const refinedOverlap = secondCropBase - secondTopBase;
	pair.refinedOverlap = refinedOverlap;
	if (refinedOverlap < MIN_OVERLAP) {
		markFallback(pair, 'negative overlap or content gap');
		return;
	}
	if (secondCropBase >= second.height - 4 || firstBottomBase >= first.height - 4) {
		markFallback(pair, 'crop consumes a frame');
		return;
	}
	const lowEnergyOffset = chooseLowEnergyOffset(
		secondProfile,
		secondCropBase,
		secondTopBase,
		refinedOverlap
	);
	const automaticFirstBottomCrop = clampInteger(
		firstBottomBase + lowEnergyOffset,
		0,
		first.height - 1
	);
	const automaticSecondTopCrop = clampInteger(
		secondCropBase - lowEnergyOffset,
		0,
		second.height - 1
	);
	const manualLimit = clampInteger(refinedOverlap * 0.2, 12, 64);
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
	pair.validSeamOffsetMin = minimumOffset;
	pair.validSeamOffsetMax = maximumOffset;
	pair.lowEnergyOffset = lowEnergyOffset;
}

function refreshInputCrops(plan: StitchPlan): void {
	for (const input of plan.inputs) {
		input.appliedTopCrop = 0;
		input.appliedBottomCrop = 0;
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
			pair.refinedScrollShift < MIN_SCROLL_SHIFT ||
			pair.refinedOverlap < MIN_OVERLAP ||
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
	onProgress?: (stage: string, percent: number) => void
): Promise<ScrollStitchAnalysis> {
	const horizontal = direction === 'horizontal';
	const model = await ensureModel(basePath);
	const working = rotatedWorkingImages(inputItems, direction);
	const profiles = working.map((item) => createVerticalProfile(item));
	const threshold = thresholdForConfidence(confidence);
	const pairs: StitchPairPlan[] = [];
	for (let index = 0; index < working.length - 1; index++) {
		onProgress?.(
			`Analyzing pair ${index + 1} of ${working.length - 1}`,
			20 + Math.round((index / Math.max(1, working.length - 1)) * 35)
		);
		const first = working[index];
		const second = working[index + 1];
		const prediction = await inferPair(model.session, first, second);
		const pair = basePair(index, first, second, prediction);
		if (first.width !== second.width) {
			markFallback(pair, 'width mismatch');
		} else if (prediction.probability < threshold) {
			markFallback(pair, 'below confidence threshold');
		} else if (prediction.probability < prediction.oppositeProbability + 0.05) {
			markFallback(pair, 'reverse order is more likely');
		} else if (prediction.shiftAlignmentMargin <= 0) {
			markFallback(pair, 'reverse alignment is stronger');
		} else {
			analyzeAcceptedPair(pair, first, second, profiles[index], profiles[index + 1]);
		}
		pairs.push(pair);
	}
	const plan: StitchPlan = {
		schemaVersion: STITCH_PLAN_SCHEMA_VERSION,
		direction,
		outputWidth: 0,
		outputHeight: 0,
		model: model.artifact,
		postprocessor: {
			version: POSTPROCESSOR_VERSION,
			hash: fnv1aHex(`${POSTPROCESSOR_VERSION};${POSTPROCESSOR_PARAMETERS}`),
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
	refreshInputCrops(plan);
	return { items: working, plan, horizontal };
}
