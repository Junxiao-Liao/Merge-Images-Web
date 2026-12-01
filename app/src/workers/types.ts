import type {
	BackgroundColor,
	Direction,
	MergeMode,
	ScrollStitchConfidence,
	StitchPlan,
} from '../shared/types';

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
	fileIndex?: number;
}

export interface MergeProgress {
	type: 'MERGE_PROGRESS';
	stage: string;
	percent: number;
}

export type MergeResponse = MergeSuccess | MergeError | MergeProgress;
