import { useSyncExternalStore } from 'react';
import { activatePwaUpdate, getPwaUpdateSnapshot, subscribePwaUpdates } from '../lib/pwaUpdate';
import { useI18n } from '../lib/useI18n';
import './PwaUpdatePrompt.css';

export default function PwaUpdatePrompt() {
	const snapshot = useSyncExternalStore(subscribePwaUpdates, getPwaUpdateSnapshot);
	const { t } = useI18n();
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
			<span>{t('pwa.newVersion')}</span>
			<button
				type="button"
				data-testid="update-reload-button"
				disabled={activating}
				onClick={() => activatePwaUpdate(true)}
			>
				{activating ? t('pwa.updating') : t('pwa.reload')}
			</button>
		</div>
	);
}
