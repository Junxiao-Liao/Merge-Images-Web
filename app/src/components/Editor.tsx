import { useRef, type ChangeEvent } from 'react';
import { Images, Lock, Plus, Sparkles, Zap } from 'lucide-react';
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
				<Sparkles size={18} />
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
			<p className="privacy-note">
				<Lock size={15} />
				Files never leave your browser. No uploads, accounts, or tracking.
			</p>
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
				<>
					<section className="hero-section">
						<div className="hero-copy">
							<span className="eyebrow">Private browser image studio</span>
							<h1>Merge screenshots into one clean image.</h1>
							<p>
								Join captures exactly as they are, or let Scroll Stitch carefully remove repeated
								browser bars and overlapping scroll regions.
							</p>
						</div>
						<DropZone onSelect={openFilePicker} onFiles={addFiles} />
						<div className="feature-strip" aria-label="Key features">
							<div>
								<Images size={19} />
								<span>Reordering and multi-image merging</span>
							</div>
							<div>
								<Zap size={19} />
								<span>Fast local canvas processing</span>
							</div>
							<div>
								<Sparkles size={19} />
								<span>Scroll Stitch for long screenshots</span>
							</div>
						</div>
					</section>
					<div className="empty-options-grid">
						<Controls />
						<ActionPanel />
					</div>
				</>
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
