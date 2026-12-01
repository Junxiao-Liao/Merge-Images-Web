import { useSyncExternalStore } from 'react';
import { activatePwaUpdate, getPwaUpdateSnapshot, subscribePwaUpdates } from '../lib/pwaUpdate';
import './PwaUpdatePrompt.css';

export default function PwaUpdatePrompt() {
	const snapshot = useSyncExternalStore(subscribePwaUpdates, getPwaUpdateSnapshot);
	if (!snapshot.updateAvailable && !snapshot.reloadBlocked) return null;
	const activating = snapshot.updateActivating && !snapshot.reloadBlocked;
	return (
		<div
			className="pwa-update-prompt"
			role="status"
			aria-live="polite"
			data-testid="update-prompt"
			data-update-state={
				snapshot.reloadBlocked
					? 'reload-blocked'
					: snapshot.updateActivating
						? 'activating'
						: 'available'
			}
		>
			<span>New version available</span>
			<button
				type="button"
				data-testid="update-reload-button"
				disabled={activating}
				onClick={() => activatePwaUpdate(true)}
			>
				{activating ? 'Updating…' : 'Reload'}
			</button>
		</div>
	);
}
