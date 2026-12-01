import { useState } from 'react';
import { ArrowLeft, Download, Maximize2, Minus, Plus, RotateCcw } from 'lucide-react';
import { useMergerStore } from '../store';
import { formatBytes, formatDimensions } from '../lib/format';

export default function ResultView() {
	const result = useMergerStore((state) => state.result);
	const setView = useMergerStore((state) => state.setView);
	const resetAll = useMergerStore((state) => state.resetAll);
	const [zoom, setZoom] = useState(100);
	if (!result) return null;
	const download = () => {
		const anchor = document.createElement('a');
		anchor.href = result.url;
		anchor.download = 'merged.png';
		anchor.click();
	};
	return (
		<div className="result-shell">
			<section className="result-hero">
				<div>
					<span className="eyebrow">Merge complete</span>
					<h1>Your image is ready.</h1>
					<p>
						{formatDimensions(result.width, result.height)} • PNG • {formatBytes(result.size)}
					</p>
				</div>
				<div className="result-actions">
					<button className="button secondary" type="button" onClick={() => setView('editor')}>
						<ArrowLeft size={17} />
						Return to Editor
					</button>
					<button className="button secondary" type="button" onClick={resetAll}>
						<RotateCcw size={17} />
						Start over
					</button>
					<button
						className="button primary"
						data-testid="download-button"
						type="button"
						onClick={download}
					>
						<Download size={17} />
						Download merged.png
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
						<button type="button" aria-label="Fit preview" onClick={() => setZoom(100)}>
							<Maximize2 size={16} />
						</button>
					</div>
				</div>
				<div className="preview-surface">
					<img
						src={result.url}
						alt="Merged result"
						style={{ width: `${(result.width * zoom) / 100}px`, maxWidth: '100%' }}
						draggable={false}
					/>
				</div>
			</section>
		</div>
	);
}
