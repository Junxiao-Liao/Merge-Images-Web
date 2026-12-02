import type { BackgroundColor, MergeOptions, StitchPlan } from '../shared/types';
import type {
	MergeErrorKey,
	MergeProgressStage,
	MergeResponse,
	MergeSuccess,
	WorkerRequest,
} from '../workers/types';

type ProgressCallback = (
	stage: MergeProgressStage,
	percent: number,
	params?: Record<string, string | number>
) => void;

export class MergeClientError extends Error {
	readonly errorKey: MergeErrorKey;
	readonly errorParams?: Record<string, string | number>;

	constructor(
		errorKey: MergeErrorKey,
		message: string,
		errorParams?: Record<string, string | number>
	) {
		super(message);
		this.errorKey = errorKey;
		this.errorParams = errorParams;
	}
}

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
			pending.onProgress?.(response.stage, response.percent, response.stageParams);
			return;
		}
		if (response.type === 'MERGE_SUCCESS') {
			pending.resolve(response);
		} else {
			pending.reject(
				new MergeClientError(response.errorKey, response.message, response.errorParams)
			);
		}
		pending = null;
	};
	instance.onerror = () => {
		if (pending) {
			pending.reject(
				new MergeClientError('workerStopped', 'The merge worker stopped unexpectedly.')
			);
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
	if (pending) throw new MergeClientError('mergeInProgress', 'A merge is already in progress.');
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
