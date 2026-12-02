import { useState } from 'react';
import { ArrowDown, ArrowUp, GripVertical, X } from 'lucide-react';
import { useMergerStore } from '../store';
import ImageLightbox from './ImageLightbox';
import { formatBytes } from '../lib/format';
import { useI18n } from '../lib/useI18n';

export default function ImageQueue() {
	const images = useMergerStore((state) => state.images);
	const removeImage = useMergerStore((state) => state.removeImage);
	const moveImage = useMergerStore((state) => state.moveImage);
	const moveImageBefore = useMergerStore((state) => state.moveImageBefore);
	const [draggedId, setDraggedId] = useState<string | null>(null);
	const [previewId, setPreviewId] = useState<string | null>(null);
	const { t, language } = useI18n();
	const previewImage = previewId ? images.find((image) => image.id === previewId) : undefined;

	return (
		<>
			<div className="image-grid">
				{images.map((image, index) => (
					<article
						className={`image-card ${draggedId === image.id ? 'dragging' : ''}`}
						data-testid="image-item"
						key={image.id}
						onDragOver={(event) => event.preventDefault()}
						onDrop={(event) => {
							event.preventDefault();
							const sourceId = event.dataTransfer.getData('text/plain') || draggedId;
							if (sourceId) moveImageBefore(sourceId, image.id);
							setDraggedId(null);
						}}
					>
						<div className="image-preview">
							<button
								className="image-open"
								type="button"
								aria-label={t('image.preview', { name: image.name })}
								onClick={() => setPreviewId(image.id)}
							>
								<img src={image.thumbnailUrl} alt={image.name} draggable={false} />
							</button>
							<span className="position-badge">{index + 1}</span>
							<span
								className="drag-handle"
								aria-hidden="true"
								draggable
								onDragStart={(event) => {
									setDraggedId(image.id);
									event.dataTransfer.effectAllowed = 'move';
									event.dataTransfer.setData('text/plain', image.id);
								}}
								onDragEnd={() => setDraggedId(null)}
							>
								<GripVertical size={16} />
							</span>
						</div>
						<div className="image-card-body">
							<div className="image-meta">
								<p title={image.name}>{image.name}</p>
								<span>{formatBytes(image.size, language)}</span>
							</div>
							<div className="image-actions">
								<button
									type="button"
									aria-label={t('image.moveUp')}
									title={t('image.moveUp')}
									disabled={index === 0}
									onClick={() => moveImage(image.id, -1)}
								>
									<ArrowUp size={16} />
								</button>
								<button
									type="button"
									aria-label={t('image.moveDown')}
									title={t('image.moveDown')}
									disabled={index === images.length - 1}
									onClick={() => moveImage(image.id, 1)}
								>
									<ArrowDown size={16} />
								</button>
								<button
									type="button"
									aria-label={t('image.remove')}
									title={t('image.remove')}
									className="danger"
									onClick={() => removeImage(image.id)}
								>
									<X size={16} />
								</button>
							</div>
						</div>
					</article>
				))}
			</div>
			{previewImage && (
				<ImageLightbox
					images={images}
					currentId={previewImage.id}
					onClose={() => setPreviewId(null)}
					onNavigate={setPreviewId}
				/>
			)}
		</>
	);
}
