import * as UTIF from 'utif2';
import type { MergeProgressStage, MergeResponse, WorkerRequest } from './types';
import { MergeWorkerError, workerError } from './errors';
import {
	analyzeScrollStitchPlan,
	cropVertical,
	normalizeStitchPlan,
	rotateCounterClockwise,
	rotatedWorkingImages,
	type ScrollStitchAnalysis,
	type WorkingImage,
} from './scrollStitch';
import {
	STITCH_PLAN_SCHEMA_VERSION,
	type BackgroundColor,
	type Direction,
	type StitchPlan,
} from '../shared/types';

interface CanvasPiece {
	x: number;
	y: number;
	width: number;
	height: number;
}

interface CompositionResult {
	canvas: OffscreenCanvas;
	pieces: CanvasPiece[];
}

interface StitchComposition {
	canvas: OffscreenCanvas;
	plan: StitchPlan;
}

function postProgress(
	stage: MergeProgressStage,
	percent: number,
	stageParams?: Record<string, string | number>
): void {
	self.postMessage({ type: 'MERGE_PROGRESS', stage, stageParams, percent } satisfies MergeResponse);
}

function isTiff(file: File): boolean {
	const extension = file.name.toLowerCase().split('.').pop();
	return file.type === 'image/tiff' || extension === 'tif' || extension === 'tiff';
}

async function decodeTiff(file: File): Promise<ImageBitmap> {
	const buffer = await file.arrayBuffer();
	const ifds = UTIF.decode(buffer);
	const ifd = ifds[0];
	if (!ifd) throw workerError('decodeTiffEmpty', 'The TIFF file does not contain an image.');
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
		if (error instanceof MergeWorkerError) throw error;
		const detail = error instanceof Error ? error.message : '';
		throw workerError(
			'decodeImage',
			`Could not decode image ${index + 1} (${file.name}).${detail ? ` ${detail}` : ''}`,
			{ index: index + 1, name: file.name, detail }
		);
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
): CompositionResult {
	if (items.length === 0)
		throw workerError('needTwoImages', 'Add at least two images before merging.');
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
		throw workerError('invalidOutputDimensions', 'The output image dimensions are invalid.');
	}
	if (outputWidth * outputHeight > 160_000_000) {
		throw workerError('outputTooLarge', 'The merged image is too large for this device.');
	}
	const canvas = new OffscreenCanvas(outputWidth, outputHeight);
	const context = canvas.getContext('2d');
	if (!context) throw workerError('canvasUnavailable', 'Canvas rendering is unavailable.');
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	if (background.a > 0) {
		context.fillStyle = `rgba(${background.r}, ${background.g}, ${background.b}, ${background.a / 255})`;
		context.fillRect(0, 0, outputWidth, outputHeight);
	}
	let offset = 0;
	const pieces: CanvasPiece[] = [];
	for (let index = 0; index < items.length; index++) {
		const [width, height] = dimensions[index];
		const x = direction === 'vertical' ? Math.floor((outputWidth - width) / 2) : offset;
		const y = direction === 'vertical' ? offset : Math.floor((outputHeight - height) / 2);
		context.drawImage(items[index].image, x, y, width, height);
		pieces.push({ x, y, width, height });
		offset += direction === 'vertical' ? height : width;
	}
	return { canvas, pieces };
}

function finalizeStitchPlan(
	plan: StitchPlan,
	composition: CompositionResult,
	horizontal: boolean,
	outputWidth: number,
	outputHeight: number
): StitchPlan {
	const copy = JSON.parse(JSON.stringify(plan)) as StitchPlan;
	copy.outputWidth = outputWidth;
	copy.outputHeight = outputHeight;
	for (const input of copy.inputs) {
		const piece = composition.pieces[input.index];
		if (!piece) continue;
		if (!horizontal) {
			input.outputX = piece.x;
			input.outputY = piece.y;
			input.outputWidth = piece.width;
			input.outputHeight = piece.height;
		} else {
			input.outputX = piece.y;
			input.outputY = composition.canvas.width - (piece.x + piece.width);
			input.outputWidth = piece.height;
			input.outputHeight = piece.width;
		}
	}
	for (const pair of copy.pairs) {
		const piece = composition.pieces[pair.firstInputIndex];
		if (!piece) continue;
		const boundary = piece.y + piece.height;
		if (!horizontal) {
			pair.outputBoundaryX = 0;
			pair.outputBoundaryY = boundary;
		} else {
			pair.outputBoundaryX = boundary;
			pair.outputBoundaryY = 0;
		}
	}
	return copy;
}

function composeAnalyzedScrollStitch(
	analysis: ScrollStitchAnalysis,
	background: BackgroundColor
): StitchComposition {
	const normalized = normalizeStitchPlan(analysis.plan);
	const cropped = analysis.items.map((item, index) =>
		cropVertical(
			item,
			normalized.inputs[index].appliedTopCrop,
			normalized.inputs[index].appliedBottomCrop
		)
	);
	const composition = mergeToCanvas(cropped, 'vertical', background);
	const output = analysis.horizontal
		? rotateCounterClockwise(
				composition.canvas,
				composition.canvas.width,
				composition.canvas.height
			)
		: composition.canvas;
	const plan = finalizeStitchPlan(
		normalized,
		composition,
		analysis.horizontal,
		output.width,
		output.height
	);
	return { canvas: output, plan };
}

function validateStitchPlanInputs(
	plan: StitchPlan,
	decoded: WorkingImage[],
	working: WorkingImage[]
): void {
	if (plan.schemaVersion !== STITCH_PLAN_SCHEMA_VERSION) {
		throw workerError('unsupportedStitchPlanVersion', 'The stitch plan version is not supported.');
	}
	if (plan.inputs.length !== decoded.length) {
		throw workerError(
			'stitchPlanMismatch',
			'The stitch plan no longer matches the original images.'
		);
	}
	for (let index = 0; index < decoded.length; index++) {
		const input = plan.inputs[index];
		if (
			!input ||
			input.sourceWidth !== decoded[index].width ||
			input.sourceHeight !== decoded[index].height ||
			input.analysisWidth !== working[index].width ||
			input.analysisHeight !== working[index].height
		) {
			throw workerError(
				'stitchPlanMismatch',
				'The stitch plan no longer matches the original images.'
			);
		}
	}
}

function composeEditedStitchPlan(
	decoded: WorkingImage[],
	plan: StitchPlan,
	background: BackgroundColor
): StitchComposition {
	const horizontal = plan.direction === 'horizontal';
	const working = rotatedWorkingImages(decoded, plan.direction);
	validateStitchPlanInputs(plan, decoded, working);
	const normalized = normalizeStitchPlan(plan);
	const cropped = working.map((item, index) =>
		cropVertical(
			item,
			normalized.inputs[index].appliedTopCrop,
			normalized.inputs[index].appliedBottomCrop
		)
	);
	const composition = mergeToCanvas(cropped, 'vertical', background);
	const output = horizontal
		? rotateCounterClockwise(
				composition.canvas,
				composition.canvas.width,
				composition.canvas.height
			)
		: composition.canvas;
	return {
		canvas: output,
		plan: finalizeStitchPlan(normalized, composition, horizontal, output.width, output.height),
	};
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

async function handleMergeRequest(
	request: Extract<WorkerRequest, { type: 'MERGE_REQUEST' }>,
	decoded: WorkingImage[]
): Promise<StitchComposition | CompositionResult> {
	if (request.options.mode === 'scrollStitch') {
		postProgress('analyzingScrollingCaptures', 20);
		const analysis = await analyzeScrollStitchPlan(
			decoded,
			request.options.direction,
			request.options.confidence,
			request.basePath,
			postProgress
		);
		postProgress('composingImage', 70);
		return composeAnalyzedScrollStitch(analysis, request.options.background);
	}
	postProgress('composingImage', 70);
	return mergeToCanvas(decoded, request.options.direction, request.options.background);
}

self.onmessage = async (event: MessageEvent<WorkerRequest>) => {
	const request = event.data;
	let decoded: WorkingImage[] = [];
	try {
		postProgress('decodingImages', 10);
		decoded = await Promise.all(request.files.map((file, index) => decodeFile(file, index)));
		let output: OffscreenCanvas;
		let stitchPlan: StitchPlan | null = null;
		if (request.type === 'MERGE_REQUEST') {
			const composed = await handleMergeRequest(request, decoded);
			if ('plan' in composed) {
				output = composed.canvas;
				stitchPlan = composed.plan;
			} else {
				output = composed.canvas;
			}
		} else {
			postProgress('recomposingImage', 55);
			const composed = composeEditedStitchPlan(decoded, request.plan, request.background);
			output = composed.canvas;
			stitchPlan = composed.plan;
		}
		postProgress('encodingPng', 90);
		const bytes = await encodePng(output);
		const response: MergeResponse = {
			type: 'MERGE_SUCCESS',
			bytes,
			width: output.width,
			height: output.height,
			mime: 'image/png',
			stitchPlan,
		};
		self.postMessage(response, { transfer: [bytes] });
	} catch (error) {
		const workerErrorResponse = error instanceof MergeWorkerError ? error : null;
		const response: MergeResponse = {
			type: 'MERGE_ERROR',
			code: 'MERGE_FAILED',
			message: error instanceof Error ? error.message : 'The images could not be merged.',
			errorKey: workerErrorResponse?.errorKey ?? 'mergeFailed',
			errorParams: workerErrorResponse?.errorParams,
		};
		self.postMessage(response);
	} finally {
		closeBitmaps(decoded);
	}
};

self.postMessage({ type: 'WORKER_READY' });
