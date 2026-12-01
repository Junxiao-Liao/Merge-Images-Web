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

export interface MergeResult {
	blob: Blob;
	url: string;
	width: number;
	height: number;
	size: number;
}

export const DEFAULT_OPTIONS: MergeOptions = {
	direction: 'vertical',
	mode: 'scrollStitch',
	background: { r: 0, g: 0, b: 0, a: 0 },
	confidence: 'high',
};
