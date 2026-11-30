import type {
	BackgroundColor,
	Direction,
	MergeError,
	MergeMode,
	MergeOptions
} from './workers/types';

export interface ImageFile {
	id: string;
	file: File;
	name: string;
	thumbnailUrl: string;
}

export type MergeState =
	| { status: 'idle' }
	| { status: 'processing'; stage: string; percent: number }
	| { status: 'success'; blob: Blob; url: string; width: number; height: number }
	| { status: 'error'; error: MergeError };

export type { BackgroundColor, Direction, MergeError, MergeMode, MergeOptions };
