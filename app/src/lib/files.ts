export const SUPPORTED_IMAGE_TYPES = [
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
	'image/tiff',
] as const;
export const HEIC_TYPES = ['image/heic', 'image/heif'] as const;
export const ACCEPT_STRING = `${SUPPORTED_IMAGE_TYPES.join(',')},.tif,.tiff`;

export function isSupportedImage(file: File): boolean {
	if ((SUPPORTED_IMAGE_TYPES as readonly string[]).includes(file.type)) return true;
	const extension = file.name.toLowerCase().split('.').pop();
	return extension === 'tif' || extension === 'tiff';
}

export function isHeicFile(file: File): boolean {
	if ((HEIC_TYPES as readonly string[]).includes(file.type)) return true;
	const extension = file.name.toLowerCase().split('.').pop();
	return extension === 'heic' || extension === 'heif';
}

export function categorizeFiles(files: File[]): {
	supported: File[];
	heicFiles: File[];
	unsupported: File[];
} {
	const supported: File[] = [];
	const heicFiles: File[] = [];
	const unsupported: File[] = [];
	for (const file of files) {
		if (isSupportedImage(file)) supported.push(file);
		else if (isHeicFile(file)) heicFiles.push(file);
		else unsupported.push(file);
	}
	return { supported, heicFiles, unsupported };
}
