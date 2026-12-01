import { useState } from 'react';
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

export default function ResultView() {
	const result = useMergerStore((state) => state.result);
	const status = useMergerStore((state) => state.status);
	const setView = useMergerStore((state) => state.setView);
	const resetAll = useMergerStore((state) => state.resetAll);
	const [zoom, setZoom] = useState(100);
	const [adjustingSeams, setAdjustingSeams] = useState(false);
	const [actionMessage, setActionMessage] = useState('');
	if (!result) return null;
	const stitchPlan = result.stitchPlan;
	const verticalSeams = stitchPlan?.direction === 'vertical';
	const busy = status === 'processing';
	const download = () => {
		const anchor = document.createElement('a');
		anchor.href = result.url;
		anchor.download = 'merged.png';
		anchor.click();
	};
	const copyImage = async () => {
		try {
			await navigator.clipboard.write([new ClipboardItem({ [result.blob.type]: result.blob })]);
			setActionMessage('Image copied.');
		} catch {
			setActionMessage('Copy was not completed.');
		}
	};
	const shareImage = async () => {
		try {
			const file = new File([result.blob], 'merged.png', { type: result.blob.type });
			await navigator.share({ files: [file], title: 'Merged image' });
			setActionMessage('');
		} catch (error) {
			if (!(error instanceof DOMException && error.name === 'AbortError')) {
				setActionMessage('Share was not completed.');
			}
		}
	};
	return (
		<div className="result-shell">
			<section className="result-hero seam-result-hero">
				<div>
					<span className="eyebrow">Merge complete</span>
					<h1>Merged PNG ready.</h1>
					<p>
						{formatDimensions(result.width, result.height)} • PNG • {formatBytes(result.size)}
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
						Download merged.png
					</button>
					{clipboardImageSupported() && (
						<button
							className="button secondary"
							data-testid="copy-button"
							type="button"
							onClick={() => void copyImage()}
						>
							<Copy size={17} />
							Copy image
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
							Share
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
								verticalSeams
									? 'Adjust Scroll Stitch seams'
									: 'Horizontal seam editing is not available'
							}
							onClick={() => setAdjustingSeams((value) => !value)}
						>
							<Scissors size={17} />
							Adjust seams
						</button>
					)}
					<button className="button secondary" type="button" onClick={resetAll}>
						<RotateCcw size={17} />
						Start over
					</button>
					<button className="button secondary" type="button" onClick={() => setView('editor')}>
						<ArrowLeft size={17} />
						Return to Editor
					</button>
				</div>
			</section>
			<section className="preview-panel" data-testid="preview" aria-label="Merged image preview">
				<div className="preview-toolbar">
					<div className="preview-meta">
						<strong>Preview</strong>
						<span>
							{formatDimensions(result.width, result.height)} • {formatBytes(result.size)}
						</span>
					</div>
					<div className="zoom-controls" aria-label="Preview zoom">
						<button
							type="button"
							aria-label="Zoom out"
							onClick={() => setZoom((value) => Math.max(25, value - 25))}
						>
							<Minus size={16} />
						</button>
						<span>{zoom}%</span>
						<button
							type="button"
							aria-label="Zoom in"
							onClick={() => setZoom((value) => Math.min(300, value + 25))}
						>
							<Plus size={16} />
						</button>
						<button type="button" aria-label="Reset zoom" onClick={() => setZoom(100)}>
							<Maximize2 size={16} />
						</button>
					</div>
				</div>
				<div className="preview-surface">
					<div
						className="seam-preview-frame"
						data-testid="seam-preview-frame"
						style={{ width: `min(${(result.width * zoom) / 100}px, 100%)` }}
					>
						<img src={result.url} alt="Merged result" draggable={false} />
						{adjustingSeams && stitchPlan && verticalSeams && (
							<SeamOverlay key={result.url} plan={stitchPlan} />
						)}
					</div>
				</div>
			</section>
		</div>
	);
}
