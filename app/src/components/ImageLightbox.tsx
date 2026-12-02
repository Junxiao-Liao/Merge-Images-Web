import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatBytes, formatDimensions } from '../lib/format';
import { useI18n } from '../lib/useI18n';

interface LightboxImage {
	id: string;
	name: string;
	size: number;
	thumbnailUrl: string;
}

interface ImageLightboxProps {
	images: LightboxImage[];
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
	const { t, language } = useI18n();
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
		? `${formatDimensions(dimensions.width, dimensions.height, language)} • ${formatBytes(image.size, language)}`
		: formatBytes(image.size, language);
	const zoomLabel = actualSize ? t('lightbox.fitImage') : t('lightbox.actualSize');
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
							{t('lightbox.count', { current: index + 1, total: images.length })}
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
							aria-label={zoomLabel}
							aria-pressed={actualSize}
							title={zoomLabel}
							onClick={() => setActualSize((value) => !value)}
						>
							{actualSize ? <ZoomOut size={18} /> : <ZoomIn size={18} />}
						</button>
						<button
							ref={closeButtonRef}
							className="icon-button"
							data-testid="lightbox-close"
							type="button"
							aria-label={t('lightbox.close')}
							onClick={onClose}
						>
							<X size={18} />
						</button>
					</div>
				</div>
				<div
					className={`lightbox-stage ${canNavigate ? '' : 'single'}`}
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
					{canNavigate && (
						<button
							className="lightbox-nav previous"
							type="button"
							aria-label={t('lightbox.previous')}
							onClick={() => navigate(-1)}
						>
							<ChevronLeft size={22} />
						</button>
					)}
					<div className={`lightbox-image-scroll ${actualSize ? 'actual-size' : ''}`}>
						<img
							data-testid="lightbox-image"
							src={image.thumbnailUrl}
							alt={image.name}
							draggable={false}
							onClick={() => {
								if (!actualSize && canNavigate) navigate(1);
							}}
							onLoad={(event) =>
								setDimensions({
									width: event.currentTarget.naturalWidth,
									height: event.currentTarget.naturalHeight,
								})
							}
						/>
					</div>
					{canNavigate && (
						<button
							className="lightbox-nav next"
							type="button"
							aria-label={t('lightbox.next')}
							onClick={() => navigate(1)}
						>
							<ChevronRight size={22} />
						</button>
					)}
				</div>
				<p className="lightbox-help">
					{canNavigate ? t('lightbox.helpNavigate') : t('lightbox.helpSingle')}
				</p>
			</div>
		</div>
	);
}
