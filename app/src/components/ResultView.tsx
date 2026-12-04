import { useEffect, useMemo, useRef, useState } from 'react';
import {
	ArrowLeft,
	Copy,
	Download,
	Maximize2,
	Minus,
	Plus,
	RotateCcw,
	Scissors,
	Share2,
} from 'lucide-react';
import { useMergerStore } from '../store';
import { formatBytes, formatDimensions } from '../lib/format';
import { useI18n } from '../lib/useI18n';
import ImageLightbox from './ImageLightbox';
import SeamDiagnostics from './SeamDiagnostics';
import SeamOverlay from './SeamOverlay';

function clipboardImageSupported(): boolean {
	return (
		typeof ClipboardItem !== 'undefined' &&
		typeof navigator.clipboard !== 'undefined' &&
		typeof navigator.clipboard.write === 'function'
	);
}

function shareImageSupported(blob: Blob): boolean {
	if (typeof navigator.share !== 'function') return false;
	try {
		const file = new File([blob], 'merged.png', { type: blob.type });
		return typeof navigator.canShare !== 'function' || navigator.canShare({ files: [file] });
	} catch {
		return false;
	}
}

function readContentBox(element: HTMLElement) {
	const style = window.getComputedStyle(element);
	const horizontal = parseFloat(style.paddingLeft) + parseFloat(style.paddingRight);
	const vertical = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
	return {
		width: Math.max(0, element.clientWidth - horizontal),
		height: Math.max(0, element.clientHeight - vertical),
	};
}

type ActionMessageKey = 'result.copied' | 'result.copyFailed' | 'result.shareFailed';

const desktopFitMedia = '(min-width: 1021px)';

export default function ResultView() {
	const result = useMergerStore((state) => state.result);
	const status = useMergerStore((state) => state.status);
	const setView = useMergerStore((state) => state.setView);
	const resetAll = useMergerStore((state) => state.resetAll);
	const [zoomScale, setZoomScale] = useState<number | null>(null);
	const [adjustingSeams, setAdjustingSeams] = useState(false);
	const [actionMessageKey, setActionMessageKey] = useState<ActionMessageKey | null>(null);
	const [lightboxOpen, setLightboxOpen] = useState(false);
	const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
	const [desktopFit, setDesktopFit] = useState(() => window.matchMedia(desktopFitMedia).matches);
	const surfaceRef = useRef<HTMLDivElement>(null);
	const { t, language } = useI18n();

	useEffect(() => {
		const element = surfaceRef.current;
		if (!element) return;
		const update = () => setViewportSize(readContentBox(element));
		update();
		const observer = new ResizeObserver(update);
		observer.observe(element);
		return () => observer.disconnect();
	}, []);

	useEffect(() => {
		const media = window.matchMedia(desktopFitMedia);
		const update = () => setDesktopFit(media.matches);
		update();
		media.addEventListener('change', update);
		return () => media.removeEventListener('change', update);
	}, []);

	const lightboxImages = useMemo(
		() =>
			result
				? [
						{
							id: 'merged-result',
							name: 'merged.png',
							size: result.size,
							thumbnailUrl: result.url,
						},
					]
				: [],
		[result]
	);

	if (!result) return null;
	const stitchPlan = result.stitchPlan;
	const verticalSeams = stitchPlan?.direction === 'vertical';
	const busy = status === 'processing';
	const widthFitScale = viewportSize.width > 0 ? Math.min(1, viewportSize.width / result.width) : 1;
	const fitScale =
		desktopFit && viewportSize.height > 0
			? Math.min(widthFitScale, viewportSize.height / result.height)
			: widthFitScale;
	const displayScale = zoomScale ?? fitScale;
	const frameWidth = Math.max(1, Math.round(result.width * displayScale));
	const displayPercent = Math.max(1, Math.round(displayScale * 100));
	const actionMessage = actionMessageKey ? t(actionMessageKey) : '';
	const changeZoom = (factor: number) => {
		const base = zoomScale ?? fitScale;
		const next = factor > 1 ? Math.min(4, base * factor) : Math.max(fitScale * 0.5, base * factor);
		setZoomScale(next);
	};
	const openLightbox = () => {
		if (!adjustingSeams) setLightboxOpen(true);
	};
	const download = () => {
		const anchor = document.createElement('a');
		anchor.href = result.url;
		anchor.download = 'merged.png';
		anchor.click();
	};
	const copyImage = async () => {
		try {
			await navigator.clipboard.write([new ClipboardItem({ [result.blob.type]: result.blob })]);
			setActionMessageKey('result.copied');
		} catch {
			setActionMessageKey('result.copyFailed');
		}
	};
	const shareImage = async () => {
		try {
			const file = new File([result.blob], 'merged.png', { type: result.blob.type });
			await navigator.share({ files: [file], title: t('result.shareTitle') });
			setActionMessageKey(null);
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'AbortError')) {
				setActionMessageKey('result.shareFailed');
			}
		}
	};
	return (
		<div className="result-shell">
			<section className="result-hero seam-result-hero">
				<div>
					<span className="eyebrow">{t('result.mergeComplete')}</span>
					<h1>{t('result.ready')}</h1>
					<p>
						{formatDimensions(result.width, result.height, language)} • PNG •{' '}
						{formatBytes(result.size, language)}
						{actionMessage ? ` • ${actionMessage}` : ''}
					</p>
					{stitchPlan && <SeamDiagnostics plan={stitchPlan} />}
				</div>
				<div className="result-actions">
					<button
						className="button primary"
						data-testid="download-button"
						type="button"
						onClick={download}
					>
						<Download size={17} />
						{t('result.download')}
					</button>
					{clipboardImageSupported() && (
						<button
							className="button secondary"
							data-testid="copy-button"
							type="button"
							onClick={() => void copyImage()}
						>
							<Copy size={17} />
							{t('result.copyImage')}
						</button>
					)}
					{shareImageSupported(result.blob) && (
						<button
							className="button secondary"
							data-testid="share-button"
							type="button"
							onClick={() => void shareImage()}
						>
							<Share2 size={17} />
							{t('result.share')}
						</button>
					)}
					{stitchPlan && (
						<button
							className={adjustingSeams ? 'button primary' : 'button secondary'}
							data-testid="adjust-seams-button"
							type="button"
							aria-pressed={adjustingSeams}
							disabled={!verticalSeams || busy}
							title={
								verticalSeams ? t('result.adjustSeamsTitle') : t('result.horizontalSeamUnavailable')
							}
							onClick={() => setAdjustingSeams((value) => !value)}
						>
							<Scissors size={17} />
							{t('result.adjustSeams')}
						</button>
					)}
					<button className="button secondary" type="button" onClick={resetAll}>
						<RotateCcw size={17} />
						{t('result.startOver')}
					</button>
					<button className="button secondary" type="button" onClick={() => setView('editor')}>
						<ArrowLeft size={17} />
						{t('result.returnToEditor')}
					</button>
				</div>
			</section>
			<section className="preview-panel" data-testid="preview" aria-label={t('result.previewAria')}>
				<div className="preview-toolbar">
					<div className="preview-meta">
						<strong>{t('result.preview')}</strong>
						<span>
							{formatDimensions(result.width, result.height, language)} •{' '}
							{formatBytes(result.size, language)} • {t('result.clickToEnlarge')}
						</span>
					</div>
					<div className="zoom-controls" aria-label={t('result.zoomAria')}>
						<button
							type="button"
							aria-label={t('result.zoomOut')}
							onClick={() => changeZoom(1 / 1.25)}
						>
							<Minus size={16} />
						</button>
						<span>{zoomScale === null ? t('result.fit') : `${displayPercent}%`}</span>
						<button type="button" aria-label={t('result.zoomIn')} onClick={() => changeZoom(1.25)}>
							<Plus size={16} />
						</button>
						<button
							type="button"
							aria-label={t('result.fitEntireImage')}
							title={t('result.fitEntireImage')}
							onClick={() => setZoomScale(null)}
						>
							<Maximize2 size={16} />
						</button>
					</div>
				</div>
				<div className="preview-surface" ref={surfaceRef}>
					<div
						className={`seam-preview-frame ${adjustingSeams ? 'editing' : 'interactive'}`}
						data-testid="seam-preview-frame"
						style={{ width: `${frameWidth}px` }}
						role={adjustingSeams ? undefined : 'button'}
						tabIndex={adjustingSeams ? undefined : 0}
						aria-label={t('result.openLargePreview')}
						onClick={openLightbox}
						onKeyDown={(event) => {
							if ((event.key === 'Enter' || event.key === ' ') && !adjustingSeams) {
								event.preventDefault();
								setLightboxOpen(true);
							}
						}}
					>
						<img src={result.url} alt={t('result.mergedResultAlt')} draggable={false} />
						{adjustingSeams && stitchPlan && verticalSeams && (
							<SeamOverlay key={result.url} plan={stitchPlan} />
						)}
					</div>
				</div>
			</section>
			{lightboxOpen && (
				<ImageLightbox
					images={lightboxImages}
					currentId="merged-result"
					onClose={() => setLightboxOpen(false)}
					onNavigate={() => {}}
				/>
			)}
		</div>
	);
}
