export interface BackgroundColor {
	r: number;
	g: number;
	b: number;
	a: number;
}

export type Direction = 'vertical' | 'horizontal';
export type MergeMode = 'direct' | 'scrollStitch';
export type ScrollStitchConfidence = 'low' | 'medium' | 'high';
export type ViewName = 'editor' | 'result';
export type ThemeName = 'dark' | 'light';

export interface MergeOptions {
	direction: Direction;
	mode: MergeMode;
	background: BackgroundColor;
	confidence: ScrollStitchConfidence;
}

export interface ImageItem {
	id: string;
	file: File;
	name: string;
	size: number;
	thumbnailUrl: string;
}

export const STITCH_PLAN_SCHEMA_VERSION = 1;

export interface StitchModelArtifact {
	fileName: string;
	sha256: string;
	inputWidth: number;
	inputHeight: number;
	inputShape: [number, number, number, number];
	version: string;
}

export interface StitchPostprocessorInfo {
	version: string;
	hash: string;
}

export interface StitchInputPlan {
	index: number;
	sourceWidth: number;
	sourceHeight: number;
	analysisWidth: number;
	analysisHeight: number;
	appliedTopCrop: number;
	appliedBottomCrop: number;
	outputX: number;
	outputY: number;
	outputWidth: number;
	outputHeight: number;
}

export type StitchPairState = 'accepted' | 'fallback';

export interface StitchPairPlan {
	index: number;
	firstInputIndex: number;
	secondInputIndex: number;
	forwardProbability: number;
	reverseProbability: number;
	predictedFirstBottomCrop: number;
	predictedSecondTopCrop: number;
	predictedOverlap: number;
	predictedScrollShift: number;
	accepted: boolean;
	state: StitchPairState;
	fallbackReason: string | null;
	automaticFirstBottomCrop: number;
	automaticSecondTopCrop: number;
	appliedFirstBottomCrop: number;
	appliedSecondTopCrop: number;
	seamOffset: number;
	validSeamOffsetMin: number;
	validSeamOffsetMax: number;
	outputBoundaryX: number;
	outputBoundaryY: number;
	predictedFirstTopChrome: number;
	predictedFirstBottomChrome: number;
	predictedSecondTopChrome: number;
	predictedSecondBottomChrome: number;
	shiftAlignmentMargin: number;
	refinedScrollShift: number;
	refinedOverlap: number;
	refinementScore: number;
	lowEnergyOffset: number;
	confidenceValue?: number;
	confidenceLevel?: ScrollStitchConfidence;
	warnings?: string[];
	alignmentCost?: number;
	gradientCorrelation?: number;
	peakMargin?: number;
	featureEnergy?: number;
	canonicalFirstY?: number;
	canonicalSecondY?: number;
	validSecondSeamMinY?: number;
	validSecondSeamMaxY?: number;
}

export interface StitchPlan {
	schemaVersion: number;
	direction: Direction;
	outputWidth: number;
	outputHeight: number;
	model: StitchModelArtifact;
	postprocessor: StitchPostprocessorInfo;
	inputs: StitchInputPlan[];
	pairs: StitchPairPlan[];
	edgeTrim?: { top: number; bottom: number };
}

export interface MergeResult {
	blob: Blob;
	url: string;
	width: number;
	height: number;
	size: number;
	stitchPlan: StitchPlan | null;
}

export const DEFAULT_OPTIONS: MergeOptions = {
	direction: 'vertical',
	mode: 'scrollStitch',
	background: { r: 0, g: 0, b: 0, a: 0 },
	confidence: 'high',
};

export function clampSeamOffset(pair: StitchPairPlan, value: number): number {
	return Math.round(Math.min(pair.validSeamOffsetMax, Math.max(pair.validSeamOffsetMin, value)));
}

export function stitchPlanWithSeamOffset(
	plan: StitchPlan,
	pairIndex: number,
	offset: number
): StitchPlan {
	const copy = JSON.parse(JSON.stringify(plan)) as StitchPlan;
	const pair = copy.pairs.find((candidate) => candidate.index === pairIndex);
	if (!pair || !pair.accepted) return copy;
	const clamped = clampSeamOffset(pair, offset);
	pair.seamOffset = clamped;
	pair.appliedFirstBottomCrop = Math.max(0, pair.automaticFirstBottomCrop - clamped);
	pair.appliedSecondTopCrop = Math.max(0, pair.automaticSecondTopCrop + clamped);
	return copy;
}
