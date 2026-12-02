import type { MergeErrorKey } from './types';

export class MergeWorkerError extends Error {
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

export function workerError(
	errorKey: MergeErrorKey,
	message: string,
	errorParams?: Record<string, string | number>
): MergeWorkerError {
	return new MergeWorkerError(errorKey, message, errorParams);
}
