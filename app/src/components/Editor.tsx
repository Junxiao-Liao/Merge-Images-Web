import { useRef, type ChangeEvent } from 'react';
import { Merge, Plus } from 'lucide-react';
import Controls from './Controls';
import DropZone from './DropZone';
import ImageQueue from './ImageQueue';
import { useMergerStore } from '../store';

function ActionPanel() {
	const images = useMergerStore((state) => state.images);
	const status = useMergerStore((state) => state.status);
	const progressStage = useMergerStore((state) => state.progressStage);
	const progressPercent = useMergerStore((state) => state.progressPercent);
	const startMerge = useMergerStore((state) => state.startMerge);
	const processing = status === 'processing';
	const canMerge = images.length >= 2 && !processing;
	const label = processing
		? 'Merging...'
		: images.length < 2
			? 'Add at least 2 images'
			: `Merge ${images.length} Images`;
	return (
		<section className="panel action-panel" aria-label="Create merged image">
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
			{processing && (
				<div className="progress-wrap" role="status" aria-live="polite">
					<div className="progress-track">
						<div className="progress-fill" style={{ width: `${progressPercent}%` }} />
					</div>
					<span>{progressStage}</span>
				</div>
			)}
		</section>
	);
}

export default function Editor() {
	const images = useMergerStore((state) => state.images);
	const addFiles = useMergerStore((state) => state.addFiles);
	const inputRef = useRef<HTMLInputElement>(null);
	const openFilePicker = () => inputRef.current?.click();
	const handleInput = (event: ChangeEvent<HTMLInputElement>) => {
		addFiles(Array.from(event.target.files ?? []));
		event.target.value = '';
	};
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
							Arrange images in order and merge them vertically or horizontally. Use Direct for
							ordinary concatenation or Scroll Stitch for scrolling screenshots with repeated
							interface chrome and overlap.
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
						<Controls />
						<ActionPanel />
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
							<button className="button secondary small" type="button" onClick={openFilePicker}>
								<Plus size={16} />
								Add More Images
							</button>
						</div>
						<div className="queue-drop-inline">
							<DropZone compact onSelect={openFilePicker} onFiles={addFiles} />
						</div>
						<ImageQueue />
					</section>
					<aside className="side-column">
						<Controls />
						<ActionPanel />
					</aside>
				</div>
			)}
		</div>
	);
}
