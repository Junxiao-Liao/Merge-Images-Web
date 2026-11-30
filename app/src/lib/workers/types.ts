export interface BackgroundColor {
	r: number;
	g: number;
	b: number;
	a: number;
}

export type Direction = 'vertical' | 'horizontal';

export type MergeMode = 'direct' | 'scrollStitch';

export interface MergeOptions {
	direction: Direction;
	mode: MergeMode;
	background: BackgroundColor;

	overlapSensitivity: number;
}

export interface MergeRequest {
	type: 'MERGE_REQUEST';
	files: File[];
	options: MergeOptions;
	basePath?: string;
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
	details?: {
		fileIndex?: number;
		fileName?: string;
	};
}

export interface MergeProgress {
	type: 'MERGE_PROGRESS';
	stage: string;
	percent: number;
}

export type MergeResponse = MergeSuccess | MergeError | MergeProgress;

export type WorkerMessage = MergeRequest | MergeResponse;

export const DEFAULT_OPTIONS: MergeOptions = {
	direction: 'vertical',
	mode: 'direct',
	background: { r: 255, g: 255, b: 255, a: 255 },
	overlapSensitivity: 35
};
