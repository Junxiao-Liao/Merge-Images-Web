import type {
	BackgroundColor,
	Direction,
	MergeMode,
	ScrollStitchConfidence,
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

export interface MergeSuccess {
	type: 'MERGE_SUCCESS';
	bytes: ArrayBuffer;
	width: number;
	height: number;
	mime: 'image/png';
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
