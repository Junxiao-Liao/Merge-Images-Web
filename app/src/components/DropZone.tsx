import { useState, type DragEvent, type KeyboardEvent } from 'react';
import { CloudUpload, MousePointerClick } from 'lucide-react';

interface DropZoneProps {
	onSelect: () => void;
	onFiles: (files: File[]) => void;
	compact?: boolean;
}

export default function DropZone({ onSelect, onFiles, compact = false }: DropZoneProps) {
	const [active, setActive] = useState(false);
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
				<CloudUpload size={compact ? 24 : 34} />
			</div>
			<div>
				<strong>Drop images here or click to select</strong>
				<span>PNG, JPG, GIF, WebP, TIFF supported</span>
			</div>
			{!compact && (
				<div className="drop-hint">
					<MousePointerClick size={16} />
					Everything stays on this device
				</div>
			)}
		</div>
	);
}
