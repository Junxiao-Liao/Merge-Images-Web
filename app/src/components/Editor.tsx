import { useRef, useState, type ChangeEvent } from 'react';
import { ChevronUp, Merge, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import Controls from './Controls';
import DropZone from './DropZone';
import ImageQueue from './ImageQueue';
import { useMergerStore } from '../store';

function ProgressModal() {
	const progressStage = useMergerStore((state) => state.progressStage);
	const progressPercent = useMergerStore((state) => state.progressPercent);
	const percent = Math.max(0, Math.min(100, Math.round(progressPercent)));
	return (
		<div className="merge-progress-backdrop">
			<div className="merge-progress-dialog" role="status" aria-live="polite">
				<span className="eyebrow">Merging images</span>
				<strong className="merge-progress-percent">{percent}%</strong>
				<div
					className="progress-track"
					role="progressbar"
					aria-valuenow={percent}
					aria-valuemin={0}
					aria-valuemax={100}
					aria-label="Merge progress"
				>
					<div className="progress-fill" style={{ width: `${percent}%` }} />
				</div>
				<span className="merge-progress-stage">{progressStage || 'Preparing images'}</span>
			</div>
		</div>
	);
}

interface ActionPanelProps {
	optionsOpen: boolean;
	onToggleOptions: () => void;
}

function ActionPanel({ optionsOpen, onToggleOptions }: ActionPanelProps) {
	const images = useMergerStore((state) => state.images);
	const status = useMergerStore((state) => state.status);
	const mode = useMergerStore((state) => state.mode);
	const direction = useMergerStore((state) => state.direction);
	const startMerge = useMergerStore((state) => state.startMerge);
	const processing = status === 'processing';
	const canMerge = images.length >= 2 && !processing;
	const label = processing
		? 'Merging...'
		: images.length < 2
			? 'Add at least 2 images'
			: `Merge ${images.length} Images`;
	const modeLabel = mode === 'scrollStitch' ? 'Scroll Stitch' : 'Direct';
	const directionLabel = direction === 'vertical' ? 'Vertical' : 'Horizontal';
	return (
		<section className="panel action-panel" aria-label="Create merged image">
			<button
				className="options-trigger"
				type="button"
				aria-expanded={optionsOpen}
				aria-controls="merge-options-panel"
				onClick={onToggleOptions}
			>
				<SlidersHorizontal size={16} />
				<span className="options-trigger-label">Options</span>
				<span className="options-summary">
					{modeLabel} · {directionLabel}
				</span>
				<ChevronUp size={16} className="options-chevron" />
			</button>
			<button
				className="button primary merge-button"
				data-testid="merge-button"
				type="button"
				disabled={!canMerge}
				onClick={() => void startMerge()}
			>
				<Merge size={18} />
				{label}
			</button>
			{processing && <ProgressModal />}
		</section>
	);
}

export default function Editor() {
	const images = useMergerStore((state) => state.images);
	const status = useMergerStore((state) => state.status);
	const addFiles = useMergerStore((state) => state.addFiles);
	const removeImage = useMergerStore((state) => state.removeImage);
	const inputRef = useRef<HTMLInputElement>(null);
	const [optionsOpen, setOptionsOpen] = useState(false);
	const openFilePicker = () => inputRef.current?.click();
	const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
		addFiles(Array.from(event.target.files ?? []));
		event.target.value = '';
	};
	const clearImages = () => {
		for (const image of images) removeImage(image.id);
	};
	const processing = status === 'processing';
	const empty = images.length === 0;
	return (
		<div className="editor-shell">
			<input
				ref={inputRef}
				data-testid="file-input"
				className="visually-hidden"
				type="file"
				multiple
				accept="image/png,image/jpeg,image/gif,image/webp,image/tiff,.tif,.tiff"
				onChange={handleInput}
			/>
			{empty ? (
				<div className="empty-state-grid">
					<section className="panel empty-import-panel" aria-labelledby="empty-state-title">
						<div className="panel-heading">
							<span className="eyebrow">Input</span>
							<h1 id="empty-state-title">Combine images into one PNG.</h1>
						</div>
						<p className="empty-copy">
							Add images, arrange them in order, and merge vertically or horizontally with Scroll
							Stitch or Direct concatenation.
						</p>
						<DropZone onSelect={openFilePicker} onFiles={addFiles} />
						<div className="feature-strip" aria-label="Key features">
							<div>
								<span className="feature-index">01</span>
								<span>Direct concatenation</span>
							</div>
							<div>
								<span className="feature-index">02</span>
								<span>Scroll Stitch for scrolling captures</span>
							</div>
							<div>
								<span className="feature-index">03</span>
								<span>Vertical or horizontal output</span>
							</div>
						</div>
					</section>
					<aside className="side-column">
						<Controls open={optionsOpen} onClose={() => setOptionsOpen(false)} />
						<ActionPanel
							optionsOpen={optionsOpen}
							onToggleOptions={() => setOptionsOpen((value) => !value)}
						/>
					</aside>
				</div>
			) : (
				<div className="workspace-grid">
					<section className="panel queue-panel" aria-labelledby="image-queue-title">
						<div className="panel-heading row-heading">
							<div>
								<span className="eyebrow">Input sequence</span>
								<h2 id="image-queue-title">{images.length} images</h2>
							</div>
							<div className="queue-actions">
								<button className="button secondary small" type="button" onClick={openFilePicker}>
									<Plus size={16} />
									Add More Images
								</button>
								<button
									className="button secondary small"
									type="button"
									title="Clear all images"
									disabled={processing}
									onClick={clearImages}
								>
									<Trash2 size={16} />
									Clear
								</button>
							</div>
						</div>
						<div className="queue-drop-inline">
							<DropZone compact onSelect={openFilePicker} onFiles={addFiles} />
						</div>
						<ImageQueue />
					</section>
					<aside className="side-column">
						<Controls open={optionsOpen} onClose={() => setOptionsOpen(false)} />
						<ActionPanel
							optionsOpen={optionsOpen}
							onToggleOptions={() => setOptionsOpen((value) => !value)}
						/>
					</aside>
				</div>
			)}
		</div>
	);
}
