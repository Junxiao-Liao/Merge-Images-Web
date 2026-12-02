import { useState, type DragEvent, type KeyboardEvent } from 'react';
import { ImagePlus } from 'lucide-react';
import { useI18n } from '../lib/useI18n';

interface DropZoneProps {
	onSelect: () => void;
	onFiles: (files: File[]) => void;
	compact?: boolean;
}

export default function DropZone({ onSelect, onFiles, compact = false }: DropZoneProps) {
	const [active, setActive] = useState(false);
	const { t } = useI18n();
	const handleDrop = (event: DragEvent) => {
		event.preventDefault();
		setActive(false);
		onFiles(Array.from(event.dataTransfer.files));
	};
	const handleKeyDown = (event: KeyboardEvent) => {
		if (event.key === 'Enter' || event.key === ' ') {
			event.preventDefault();
			onSelect();
		}
	};
	return (
		<div
			className={`drop-zone ${compact ? 'compact' : ''} ${active ? 'drag-active' : ''}`}
			data-testid="drop-zone"
			role="button"
			tabIndex={0}
			onClick={onSelect}
			onKeyDown={handleKeyDown}
			onDragEnter={(event) => {
				event.preventDefault();
				setActive(true);
			}}
			onDragOver={(event) => event.preventDefault()}
			onDragLeave={() => setActive(false)}
			onDrop={handleDrop}
		>
			<div className="drop-icon">
				<ImagePlus size={compact ? 22 : 32} />
			</div>
			<div>
				<strong>{t('dropZone.title')}</strong>
				<span>{t('dropZone.formats')}</span>
			</div>
		</div>
	);
}
