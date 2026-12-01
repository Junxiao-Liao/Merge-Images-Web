export interface BackgroundColor {
	r: number;
	g: number;
	b: number;
	a: number;
}

export type Direction = 'vertical' | 'horizontal';
export type MergeMode = 'direct' | 'scrollStitch';
export type ViewName = 'editor' | 'result';
export type ThemeName = 'dark' | 'light';

export interface MergeOptions {
	direction: Direction;
	mode: MergeMode;
	background: BackgroundColor;
	overlapSensitivity: number;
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
	mode: 'direct',
	background: { r: 255, g: 255, b: 255, a: 255 },
	overlapSensitivity: 35,
};
