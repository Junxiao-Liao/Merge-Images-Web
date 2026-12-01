import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import type { ImageItem } from '../shared/types';
import { formatBytes, formatDimensions } from '../lib/format';

interface ImageLightboxProps {
	images: ImageItem[];
	currentId: string;
	onClose: () => void;
	onNavigate: (id: string) => void;
}

export default function ImageLightbox({
	images,
	currentId,
	onClose,
	onNavigate,
}: ImageLightboxProps) {
	const index = images.findIndex((image) => image.id === currentId);
	const image = images[index];
	const closeButtonRef = useRef<HTMLButtonElement>(null);
	const dialogRef = useRef<HTMLDivElement>(null);
	const touchStartX = useRef<number | null>(null);
	const [actualSize, setActualSize] = useState(false);
	const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
	const canNavigate = images.length > 1;
	const navigate = useCallback(
		(offset: number) => {
			if (!canNavigate || index < 0) return;
			const nextIndex = (index + offset + images.length) % images.length;
			onNavigate(images[nextIndex].id);
		},
		[canNavigate, images, index, onNavigate]
	);

	useEffect(() => {
		const previousFocus =
			document.activeElement instanceof HTMLElement ? document.activeElement : null;
		closeButtonRef.current?.focus();
		return () => previousFocus?.focus();
	}, []);

	useEffect(() => {
		const previousOverflow = document.body.style.overflow;
		document.body.style.overflow = 'hidden';
		return () => {
			document.body.style.overflow = previousOverflow;
		};
	}, []);

	useEffect(() => {
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Tab') {
				const focusable = Array.from(
					dialogRef.current?.querySelectorAll<HTMLElement>('button:not(:disabled)') ?? []
				);
				const first = focusable[0];
				const last = focusable[focusable.length - 1];
				if (!first || !last) return;
				if (!dialogRef.current?.contains(document.activeElement)) {
					event.preventDefault();
					first.focus();
				} else if (event.shiftKey && document.activeElement === first) {
					event.preventDefault();
					last.focus();
				} else if (!event.shiftKey && document.activeElement === last) {
					event.preventDefault();
					first.focus();
				}
				return;
			}
			if (event.key === 'Escape') {
				event.preventDefault();
				onClose();
			}
			if (event.key === 'ArrowLeft') {
				event.preventDefault();
				navigate(-1);
			}
			if (event.key === 'ArrowRight') {
				event.preventDefault();
				navigate(1);
			}
		};
		window.addEventListener('keydown', handleKeyDown);
		return () => window.removeEventListener('keydown', handleKeyDown);
	}, [navigate, onClose]);

	if (!image) return null;
	const detail = dimensions
		? `${formatDimensions(dimensions.width, dimensions.height)} • ${formatBytes(image.size)}`
		: formatBytes(image.size);
	return (
		<div className="lightbox-backdrop" data-testid="image-lightbox" onClick={onClose}>
			<div
				ref={dialogRef}
				className="lightbox-dialog"
				role="dialog"
				aria-modal="true"
				aria-labelledby="lightbox-title"
				onClick={(event) => event.stopPropagation()}
			>
				<div className="lightbox-toolbar">
					<div className="lightbox-meta">
						<span className="eyebrow">
							{index + 1} of {images.length}
						</span>
						<strong id="lightbox-title" title={image.name}>
							{image.name}
						</strong>
						<span>{detail}</span>
					</div>
					<div className="lightbox-actions">
						<button
							className="icon-button"
							type="button"
							aria-label={actualSize ? 'Fit image to preview' : 'View actual size'}
							aria-pressed={actualSize}
							title={actualSize ? 'Fit image to preview' : 'View actual size'}
							onClick={() => setActualSize((value) => !value)}
						>
							{actualSize ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
						</button>
						<button
							ref={closeButtonRef}
							className="icon-button"
							data-testid="lightbox-close"
							type="button"
							aria-label="Close image preview"
							onClick={onClose}
						>
							<X size={18} />
						</button>
					</div>
				</div>
				<div
					className="lightbox-stage"
					onTouchStart={(event) => {
						touchStartX.current = event.touches[0]?.clientX ?? null;
					}}
					onTouchEnd={(event) => {
						if (touchStartX.current === null) return;
						const delta = event.changedTouches[0].clientX - touchStartX.current;
						touchStartX.current = null;
						if (actualSize || Math.abs(delta) < 40) return;
						navigate(delta < 0 ? 1 : -1);
					}}
				>
					<button
						className="lightbox-nav previous"
						type="button"
						aria-label="Previous image"
						disabled={!canNavigate}
						onClick={() => navigate(-1)}
					>
						<ChevronLeft size={22} />
					</button>
					<div className={`lightbox-image-scroll ${actualSize ? 'actual-size' : ''}`}>
						<img
							data-testid="lightbox-image"
							src={image.thumbnailUrl}
							alt={image.name}
							draggable={false}
							onClick={() => {
								if (!actualSize) navigate(1);
							}}
							onLoad={(event) =>
								setDimensions({
									width: event.currentTarget.naturalWidth,
									height: event.currentTarget.naturalHeight,
								})
							}
						/>
					</div>
					<button
						className="lightbox-nav next"
						type="button"
						aria-label="Next image"
						disabled={!canNavigate}
						onClick={() => navigate(1)}
					>
						<ChevronRight size={22} />
					</button>
				</div>
				<p className="lightbox-help">Click the image, use arrow keys, or swipe to navigate.</p>
			</div>
		</div>
	);
}
