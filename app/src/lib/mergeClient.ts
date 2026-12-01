import type { BackgroundColor, MergeOptions, StitchPlan } from '../shared/types';
import type { MergeResponse, MergeSuccess, WorkerRequest } from '../workers/types';

type ProgressCallback = (stage: string, percent: number) => void;

interface PendingRequest {
	resolve: (value: MergeSuccess) => void;
	reject: (error: Error) => void;
	onProgress?: ProgressCallback;
}

let worker: Worker | null = null;
let workerReady = false;
let pending: PendingRequest | null = null;

function createWorker(): Worker {
	const instance = new Worker(new URL('../workers/merge.worker.ts', import.meta.url), {
		type: 'module',
	});
	instance.onmessage = (event: MessageEvent<MergeResponse | { type: 'WORKER_READY' }>) => {
		const response = event.data;
		if (response.type === 'WORKER_READY') {
			workerReady = true;
			return;
		}
		if (!pending) return;
		if (response.type === 'MERGE_PROGRESS') {
			pending.onProgress?.(response.stage, response.percent);
			return;
		}
		if (response.type === 'MERGE_SUCCESS') {
			pending.resolve(response);
		} else {
			pending.reject(new Error(response.message));
		}
		pending = null;
	};
	instance.onerror = () => {
		if (pending) {
			pending.reject(new Error('The merge worker stopped unexpectedly.'));
			pending = null;
		}
	};
	return instance;
}

function getWorker(): Worker {
	worker ??= createWorker();
	return worker;
}

async function waitForWorker(): Promise<Worker> {
	const instance = getWorker();
	if (workerReady) return instance;
	return new Promise((resolve) => {
		const check = () => {
			if (workerReady) resolve(instance);
			else window.setTimeout(check, 10);
		};
		check();
	});
}

async function postWorkerRequest(
	request: WorkerRequest,
	onProgress?: ProgressCallback
): Promise<MergeSuccess> {
	const instance = await waitForWorker();
	if (pending) throw new Error('A merge is already in progress.');
	return new Promise((resolve, reject) => {
		pending = { resolve, reject, onProgress };
		instance.postMessage(request);
	});
}

export async function mergeImages(
	files: File[],
	options: MergeOptions,
	onProgress?: ProgressCallback
): Promise<MergeSuccess> {
	return postWorkerRequest(
		{
			type: 'MERGE_REQUEST',
			files: [...files],
			options,
			basePath: import.meta.env.BASE_URL,
		},
		onProgress
	);
}

export async function recomposeStitchImages(
	files: File[],
	plan: StitchPlan,
	background: BackgroundColor,
	onProgress?: ProgressCallback
): Promise<MergeSuccess> {
	return postWorkerRequest(
		{
			type: 'RECOMPOSE_REQUEST',
			files: [...files],
			plan,
			background,
		},
		onProgress
	);
}
