export interface DownloadResult {
	success: boolean;
	usedFallback: boolean;
	method: 'download' | 'share' | 'new-tab';
}

function isIOS(): boolean {
	if (typeof navigator === 'undefined') return false;
	const ua = navigator.userAgent;
	return /iPad|iPhone|iPod/.test(ua);
}

function canShareFile(file: File): boolean {
	if (typeof navigator === 'undefined') return false;

	if (!('canShare' in navigator)) return false;
	try {
		return navigator.canShare({ files: [file] });
	} catch {
		return false;
	}
}

async function shareBlob(blob: Blob, filename: string): Promise<boolean> {
	const file = new File([blob], filename, { type: blob.type });

	if (!canShareFile(file)) {
		return false;
	}

	try {
		await navigator.share({ files: [file], title: 'Merged Image' });
		return true;
	} catch (error) {
		if (error instanceof Error && error.name === 'AbortError') {
			return true;
		}
		return false;
	}
}

export async function downloadBlob(blob: Blob, filename: string): Promise<DownloadResult> {
	if (isIOS()) {
		const shared = await shareBlob(blob, filename);
		if (shared) {
			return { success: true, usedFallback: false, method: 'share' };
		}

		const url = URL.createObjectURL(blob);
		window.open(url, '_blank');
		return { success: true, usedFallback: true, method: 'new-tab' };
	}

	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = filename;
	link.style.display = 'none';
	document.body.appendChild(link);
	link.click();

	setTimeout(() => {
		document.body.removeChild(link);
		URL.revokeObjectURL(url);
	}, 100);

	return { success: true, usedFallback: false, method: 'download' };
}
