import { create } from 'zustand';
import { mergeImages } from './lib/mergeClient';
import { categorizeFiles } from './lib/files';
import {
	DEFAULT_OPTIONS,
	type BackgroundColor,
	type Direction,
	type ImageItem,
	type MergeMode,
	type MergeResult,
	type ThemeName,
	type ViewName,
} from './shared/types';

type MergeStatus = 'idle' | 'processing' | 'success' | 'error';

interface MergerStore {
	images: ImageItem[];
	direction: Direction;
	mode: MergeMode;
	background: BackgroundColor;
	overlapSensitivity: number;
	status: MergeStatus;
	progressStage: string;
	progressPercent: number;
	result: MergeResult | null;
	errorTitle: string | null;
	errorMessage: string | null;
	view: ViewName;
	theme: ThemeName;
	addFiles: (files: File[]) => void;
	removeImage: (id: string) => void;
	moveImage: (id: string, offset: number) => void;
	moveImageBefore: (sourceId: string, targetId: string) => void;
	setDirection: (direction: Direction) => void;
	setMode: (mode: MergeMode) => void;
	setBackground: (background: BackgroundColor) => void;
	setOverlapSensitivity: (value: number) => void;
	setView: (view: ViewName) => void;
	setTheme: (theme: ThemeName) => void;
	dismissError: () => void;
	resetAll: () => void;
	startMerge: () => Promise<void>;
}

function createImageItem(file: File): ImageItem {
	return {
		id: crypto.randomUUID(),
		file,
		name: file.name,
		size: file.size,
		thumbnailUrl: URL.createObjectURL(file),
	};
}

function revokeItem(item: ImageItem): void {
	URL.revokeObjectURL(item.thumbnailUrl);
}

function initialTheme(): ThemeName {
	const stored = localStorage.getItem('merge-images-theme');
	if (stored === 'light' || stored === 'dark') return stored;
	return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export const useMergerStore = create<MergerStore>((set, get) => ({
	images: [],
	direction: DEFAULT_OPTIONS.direction,
	mode: DEFAULT_OPTIONS.mode,
	background: DEFAULT_OPTIONS.background,
	overlapSensitivity: DEFAULT_OPTIONS.overlapSensitivity,
	status: 'idle',
	progressStage: '',
	progressPercent: 0,
	result: null,
	errorTitle: null,
	errorMessage: null,
	view: 'editor',
	theme: initialTheme(),
	addFiles: (files) => {
		const { supported, heicFiles } = categorizeFiles(files);
		if (supported.length > 0) {
			set((state) => ({ images: [...state.images, ...supported.map(createImageItem)] }));
		}
		if (heicFiles.length > 0) {
			const names = heicFiles.map((file) => file.name).join(', ');
			set({
				errorTitle: 'Unsupported Format',
				errorMessage: `HEIC/HEIF format is not supported: ${names}. Please convert to PNG or JPEG first.`,
			});
		}
	},
	removeImage: (id) => {
		const item = get().images.find((image) => image.id === id);
		if (item) revokeItem(item);
		set((state) => ({ images: state.images.filter((image) => image.id !== id) }));
	},
	moveImage: (id, offset) => {
		set((state) => {
			const index = state.images.findIndex((image) => image.id === id);
			const target = index + offset;
			if (index < 0 || target < 0 || target >= state.images.length) return state;
			const images = [...state.images];
			const [item] = images.splice(index, 1);
			images.splice(target, 0, item);
			return { images };
		});
	},
	moveImageBefore: (sourceId, targetId) => {
		set((state) => {
			if (sourceId === targetId) return state;
			const sourceIndex = state.images.findIndex((image) => image.id === sourceId);
			const targetIndex = state.images.findIndex((image) => image.id === targetId);
			if (sourceIndex < 0 || targetIndex < 0) return state;
			const images = [...state.images];
			const [item] = images.splice(sourceIndex, 1);
			images.splice(targetIndex, 0, item);
			return { images };
		});
	},
	setDirection: (direction) => set({ direction }),
	setMode: (mode) => set({ mode }),
	setBackground: (background) => set({ background }),
	setOverlapSensitivity: (value) => set({ overlapSensitivity: Math.max(0, Math.min(100, value)) }),
	setView: (view) => set({ view }),
	setTheme: (theme) => {
		localStorage.setItem('merge-images-theme', theme);
		set({ theme });
	},
	dismissError: () =>
		set({
			errorTitle: null,
			errorMessage: null,
			status: get().status === 'error' ? 'idle' : get().status,
		}),
	resetAll: () => {
		for (const item of get().images) revokeItem(item);
		const result = get().result;
		if (result) URL.revokeObjectURL(result.url);
		set({
			images: [],
			result: null,
			status: 'idle',
			progressStage: '',
			progressPercent: 0,
			view: 'editor',
		});
	},
	startMerge: async () => {
		const state = get();
		if (state.images.length < 2 || state.status === 'processing') return;
		set({ status: 'processing', progressStage: 'Preparing images', progressPercent: 5 });
		try {
			const response = await mergeImages(
				state.images.map((image) => image.file),
				{
					direction: state.direction,
					mode: state.mode,
					background: state.background,
					overlapSensitivity: state.overlapSensitivity,
				},
				(stage, percent) => set({ progressStage: stage, progressPercent: percent })
			);
			const previousResult = get().result;
			if (previousResult) URL.revokeObjectURL(previousResult.url);
			const blob = new Blob([response.bytes], { type: response.mime });
			const url = URL.createObjectURL(blob);
			set({
				status: 'success',
				progressStage: '',
				progressPercent: 100,
				result: { blob, url, width: response.width, height: response.height, size: blob.size },
				view: 'result',
			});
		} catch (error) {
			set({
				status: 'error',
				progressStage: '',
				progressPercent: 0,
				errorTitle: 'Merge failed',
				errorMessage: error instanceof Error ? error.message : 'The images could not be merged.',
			});
		}
	},
}));
