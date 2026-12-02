import type {
	BackgroundColor,
	Direction,
	MergeMode,
	ScrollStitchConfidence,
	StitchPlan,
} from '../shared/types';

export type MergeProgressStage =
	| 'preparingImages'
	| 'decodingImages'
	| 'analyzingScrollingCaptures'
	| 'analyzingPair'
	| 'composingImage'
	| 'recomposingImage'
	| 'encodingPng';

export type MergeErrorKey =
	| 'decodeTiffEmpty'
	| 'decodeImage'
	| 'needTwoImages'
	| 'invalidOutputDimensions'
	| 'outputTooLarge'
	| 'canvasUnavailable'
	| 'unsupportedStitchPlanVersion'
	| 'stitchPlanMismatch'
	| 'modelLoadFailed'
	| 'analysisFailed'
	| 'workerStopped'
	| 'mergeInProgress'
	| 'mergeFailed';

export interface MergeOptionsMessage {
	direction: Direction;
	mode: MergeMode;
	background: BackgroundColor;
	confidence: ScrollStitchConfidence;
}

export interface MergeRequest {
	type: 'MERGE_REQUEST';
	files: File[];
	options: MergeOptionsMessage;
	basePath: string;
}

export interface RecomposeRequest {
	type: 'RECOMPOSE_REQUEST';
	files: File[];
	plan: StitchPlan;
	background: BackgroundColor;
}

export type WorkerRequest = MergeRequest | RecomposeRequest;

export interface MergeSuccess {
	type: 'MERGE_SUCCESS';
	bytes: ArrayBuffer;
	width: number;
	height: number;
	mime: 'image/png';
	stitchPlan: StitchPlan | null;
}

export interface MergeError {
	type: 'MERGE_ERROR';
	code: string;
	message: string;
	errorKey: MergeErrorKey;
	errorParams?: Record<string, string | number>;
	fileIndex?: number;
}

export interface MergeProgress {
	type: 'MERGE_PROGRESS';
	stage: MergeProgressStage;
	stageParams?: Record<string, string | number>;
	percent: number;
}

export type MergeResponse = MergeSuccess | MergeError | MergeProgress;
