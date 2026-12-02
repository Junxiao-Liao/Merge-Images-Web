import { CircleAlert, X } from 'lucide-react';
import { useMergerStore } from '../store';
import { useI18n } from '../lib/useI18n';

export default function ErrorDialog() {
	const title = useMergerStore((state) => state.errorTitle);
	const message = useMergerStore((state) => state.errorMessage);
	const dismissError = useMergerStore((state) => state.dismissError);
	const { t } = useI18n();
	if (!title || !message) return null;
	return (
		<div className="error-backdrop" data-testid="error-backdrop" onClick={dismissError}>
			<div
				className="error-dialog"
				data-testid="error-dialog"
				role="alertdialog"
				aria-modal="true"
				aria-labelledby="error-title"
				onClick={(event) => event.stopPropagation()}
			>
				<div className="error-icon">
					<CircleAlert size={24} />
				</div>
				<div className="error-copy">
					<h2 id="error-title">{title}</h2>
					<p>{message}</p>
				</div>
				<button
					className="icon-button error-close"
					type="button"
					aria-label={t('error.dismiss')}
					onClick={dismissError}
				>
					<X size={18} />
				</button>
				<button className="button secondary error-action" type="button" onClick={dismissError}>
					{t('error.close')}
				</button>
			</div>
		</div>
	);
}
