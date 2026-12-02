import { create } from 'zustand';
import { MergeClientError, mergeImages, recomposeStitchImages } from './lib/mergeClient';
import { translate, type LanguageName, type TranslationKey } from './lib/i18n';
import { initialLanguage } from './lib/language';
import { categorizeFiles } from './lib/files';
import {
	DEFAULT_OPTIONS,
	stitchPlanWithSeamOffset,
	type BackgroundColor,
	type Direction,
	type ImageItem,
	type MergeMode,
	type MergeResult,
	type ScrollStitchConfidence,
	type ThemeName,
	type ViewName,
} from './shared/types';
import type { MergeProgressStage, MergeSuccess } from './workers/types';

type MergeStatus = 'idle' | 'processing' | 'success' | 'error';

interface MergerStore {
	images: ImageItem[];
	direction: Direction;
	mode: MergeMode;
	background: BackgroundColor;
	confidence: ScrollStitchConfidence;
	status: MergeStatus;
	progressStage: MergeProgressStage | null;
	progressStageParams: Record<string, string | number>;
	progressPercent: number;
	result: MergeResult | null;
	errorTitle: string | null;
	errorMessage: string | null;
	view: ViewName;
	theme: ThemeName;
	language: LanguageName;
	addFiles: (files: File[]) => void;
	removeImage: (id: string) => void;
	moveImage: (id: string, offset: number) => void;
	moveImageBefore: (sourceId: string, targetId: string) => void;
	setDirection: (direction: Direction) => void;
	setMode: (mode: MergeMode) => void;
	setBackground: (background: BackgroundColor) => void;
	setConfidence: (confidence: ScrollStitchConfidence) => void;
	setView: (view: ViewName) => void;
	setTheme: (theme: ThemeName) => void;
	setLanguage: (language: LanguageName) => void;
	dismissError: () => void;
	resetAll: () => void;
	startMerge: () => Promise<void>;
	applySeamEdit: (pairIndex: number, offset: number) => Promise<void>;
	resetSeam: (pairIndex: number) => Promise<void>;
	rerunAutomaticAnalysis: () => Promise<void>;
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
	return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

function resultFromResponse(response: MergeSuccess): MergeResult {
	const blob = new Blob([response.bytes], { type: response.mime });
	const url = URL.createObjectURL(blob);
	return {
		blob,
		url,
		width: response.width,
		height: response.height,
		size: blob.size,
		stitchPlan: response.stitchPlan,
	};
}

function localizedError(
	language: LanguageName,
	error: unknown,
	fallbackKey: 'error.unknownMergeFailure' | 'error.unknownRecomposeFailure'
): string {
	if (error instanceof MergeClientError) {
		return translate(language, `error.${error.errorKey}` as TranslationKey, error.errorParams);
	}
	return translate(language, fallbackKey);
}

function replaceResult(response: MergeSuccess): MergeResult {
	const previousResult = useMergerStore.getState().result;
	if (previousResult) URL.revokeObjectURL(previousResult.url);
	return resultFromResponse(response);
}

export const useMergerStore = create<MergerStore>((set, get) => ({
	images: [],
	direction: DEFAULT_OPTIONS.direction,
	mode: DEFAULT_OPTIONS.mode,
	background: DEFAULT_OPTIONS.background,
	confidence: DEFAULT_OPTIONS.confidence,
	status: 'idle',
	progressStage: null,
	progressStageParams: {},
	progressPercent: 0,
	result: null,
	errorTitle: null,
	errorMessage: null,
	view: 'editor',
	theme: initialTheme(),
	language: initialLanguage(),
	addFiles: (files) => {
		const { supported, heicFiles } = categorizeFiles(files);
		if (supported.length > 0) {
			set((state) => ({ images: [...state.images, ...supported.map(createImageItem)] }));
		}
		if (heicFiles.length > 0) {
			const names = heicFiles.map((file) => file.name).join(', ');
			set((state) => ({
				errorTitle: translate(state.language, 'error.unsupportedFormat'),
				errorMessage: translate(state.language, 'error.heicUnsupported', { names }),
			}));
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
	setConfidence: (confidence) => set({ confidence }),
	setView: (view) => set({ view }),
	setTheme: (theme) => {
		localStorage.setItem('merge-images-theme', theme);
		set({ theme });
	},
	setLanguage: (language) => {
		localStorage.setItem('merge-images-language', language);
		set({ language });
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
			progressStage: null,
			progressStageParams: {},
			progressPercent: 0,
			view: 'editor',
		});
	},
	startMerge: async () => {
		const state = get();
		if (state.images.length < 2 || state.status === 'processing') return;
		set({
			status: 'processing',
			progressStage: 'preparingImages',
			progressStageParams: {},
			progressPercent: 5,
		});
		try {
			const response = await mergeImages(
				state.images.map((image) => image.file),
				{
					direction: state.direction,
					mode: state.mode,
					background: state.background,
					confidence: state.confidence,
				},
				(stage, percent, params) =>
					set({ progressStage: stage, progressStageParams: params ?? {}, progressPercent: percent })
			);
			set({
				status: 'success',
				progressStage: null,
				progressStageParams: {},
				progressPercent: 100,
				result: replaceResult(response),
				view: 'result',
			});
		} catch (error) {
			set({
				status: 'error',
				progressStage: null,
				progressStageParams: {},
				progressPercent: 0,
				errorTitle: translate(get().language, 'error.mergeFailed'),
				errorMessage: localizedError(get().language, error, 'error.unknownMergeFailure'),
			});
		}
	},
	applySeamEdit: async (pairIndex, offset) => {
		const state = get();
		const currentPlan = state.result?.stitchPlan;
		if (!currentPlan || state.status === 'processing') return;
		const pair = currentPlan.pairs.find((candidate) => candidate.index === pairIndex);
		if (!pair?.accepted) return;
		const editedPlan = stitchPlanWithSeamOffset(currentPlan, pairIndex, offset);
		const editedPair = editedPlan.pairs.find((candidate) => candidate.index === pairIndex);
		if (!editedPair || editedPair.seamOffset === pair.seamOffset) return;
		set({
			status: 'processing',
			progressStage: 'recomposingImage',
			progressStageParams: {},
			progressPercent: 20,
		});
		try {
			const response = await recomposeStitchImages(
				state.images.map((image) => image.file),
				editedPlan,
				state.background,
				(stage, percent, params) =>
					set({ progressStage: stage, progressStageParams: params ?? {}, progressPercent: percent })
			);
			set({
				status: 'success',
				progressStage: null,
				progressStageParams: {},
				progressPercent: 100,
				result: replaceResult(response),
				view: 'result',
			});
		} catch (error) {
			set({
				status: 'error',
				progressStage: null,
				progressStageParams: {},
				progressPercent: 0,
				errorTitle: translate(get().language, 'error.seamAdjustmentFailed'),
				errorMessage: localizedError(get().language, error, 'error.unknownRecomposeFailure'),
			});
		}
	},
	resetSeam: async (pairIndex) => {
		await get().applySeamEdit(pairIndex, 0);
	},
	rerunAutomaticAnalysis: async () => {
		await get().startMerge();
	},
}));
