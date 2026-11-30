import type { ImageFile } from '$lib/types';

function generateId(): string {
	return crypto.randomUUID();
}

export function createImageFile(file: File): ImageFile {
	return {
		id: generateId(),
		file,
		name: file.name,
		thumbnailUrl: URL.createObjectURL(file)
	};
}

export function revokeImageFile(image: ImageFile): void {
	URL.revokeObjectURL(image.thumbnailUrl);
}

export function revokeAllImageFiles(images: ImageFile[]): void {
	images.forEach(revokeImageFile);
}
