export interface BuildInfo {
	buildVersion: string;
	cacheVersion: string;
	modelSha256: string;
	onnxRuntimeSha256: string;
	basePath: string;
}

function metaContent(name: string): string {
	return document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content || 'unavailable';
}

export function getBuildInfo(): BuildInfo {
	return {
		buildVersion: metaContent('merge-images-build-version'),
		cacheVersion: metaContent('merge-images-cache-version'),
		modelSha256: metaContent('merge-images-model-sha256'),
		onnxRuntimeSha256: metaContent('merge-images-onnx-runtime-sha256'),
		basePath: import.meta.env.BASE_URL,
	};
}

export function buildInfoReport(info: BuildInfo, serviceWorkerState: string): string {
	return [
		`Build: ${info.buildVersion}`,
		`Cache: ${info.cacheVersion}`,
		`Model SHA-256: ${info.modelSha256}`,
		`ONNX runtime SHA-256: ${info.onnxRuntimeSha256}`,
		`Base path: ${info.basePath}`,
		`Service worker: ${serviceWorkerState}`,
		`User agent: ${navigator.userAgent}`,
	].join('\n');
}
