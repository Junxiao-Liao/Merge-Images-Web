import { useRef, useState, type ChangeEvent } from 'react';
import { ChevronUp, Merge, Plus, SlidersHorizontal, Trash2 } from 'lucide-react';
import Controls from './Controls';
import DropZone from './DropZone';
import ImageQueue from './ImageQueue';
import { useMergerStore } from '../store';
import { useI18n } from '../lib/useI18n';
import type { TranslationKey } from '../lib/i18n';

function ProgressModal() {
	const progressStage = useMergerStore((state) => state.progressStage);
	const progressStageParams = useMergerStore((state) => state.progressStageParams);
	const progressPercent = useMergerStore((state) => state.progressPercent);
	const { t } = useI18n();
	const percent = Math.max(0, Math.min(100, Math.round(progressPercent)));
	return (
		<div className="merge-progress-backdrop">
			<div className="merge-progress-dialog" role="status" aria-live="polite">
				<span className="eyebrow">{t('progress.mergingImages')}</span>
				<strong className="merge-progress-percent">{percent}%</strong>
				<div
					className="progress-track"
					role="progressbar"
					aria-valuenow={percent}
					aria-valuemin={0}
					aria-valuemax={100}
					aria-label={t('progress.mergeProgress')}
				>
					<div className="progress-fill" style={{ width: `${percent}%` }} />
				</div>
				<span className="merge-progress-stage">
					{progressStage
						? t(`progress.${progressStage}` as TranslationKey, progressStageParams)
						: t('progress.preparingImages')}
				</span>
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
	const { t } = useI18n();
	const processing = status === 'processing';
	const canMerge = images.length >= 2 && !processing;
	const label = processing
		? t('editor.merging')
		: images.length < 2
			? t('editor.addAtLeastTwo')
			: t('editor.mergeCount', { count: images.length });
	const modeLabel = mode === 'scrollStitch' ? t('mode.scrollStitch') : t('mode.direct');
	const directionLabel =
		direction === 'vertical' ? t('direction.vertical') : t('direction.horizontal');
	return (
		<section className="panel action-panel" aria-label={t('editor.createMergedImage')}>
			<button
				className="options-trigger"
				type="button"
				aria-expanded={optionsOpen}
				aria-controls="merge-options-panel"
				onClick={onToggleOptions}
			>
				<SlidersHorizontal size={16} />
				<span className="options-trigger-label">{t('editor.options')}</span>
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
	const { t } = useI18n();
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
							<span className="eyebrow">{t('editor.input')}</span>
							<h1 id="empty-state-title">{t('editor.emptyTitle')}</h1>
						</div>
						<p className="empty-copy">{t('editor.emptyCopy')}</p>
						<DropZone onSelect={openFilePicker} onFiles={addFiles} />
						<div className="feature-strip" aria-label={t('editor.keyFeatures')}>
							<div>
								<span className="feature-index">01</span>
								<span>{t('editor.featureDirect')}</span>
							</div>
							<div>
								<span className="feature-index">02</span>
								<span>{t('editor.featureScrollStitch')}</span>
							</div>
							<div>
								<span className="feature-index">03</span>
								<span>{t('editor.featureDirections')}</span>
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
								<span className="eyebrow">{t('editor.inputSequence')}</span>
								<h2 id="image-queue-title">{t('editor.imageCount', { count: images.length })}</h2>
							</div>
							<div className="queue-actions">
								<button className="button secondary small" type="button" onClick={openFilePicker}>
									<Plus size={16} />
									{t('editor.addMoreImages')}
								</button>
								<button
									className="button secondary small"
									type="button"
									title={t('editor.clearAllTitle')}
									disabled={processing}
									onClick={clearImages}
								>
									<Trash2 size={16} />
									{t('editor.clear')}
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
