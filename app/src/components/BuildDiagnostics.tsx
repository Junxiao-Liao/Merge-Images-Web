import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { buildInfoReport, getBuildInfo } from '../lib/buildInfo';
import { getPwaUpdateSnapshot, subscribePwaUpdates } from '../lib/pwaUpdate';
import { useI18n } from '../lib/useI18n';
import type { TranslationKey } from '../lib/i18n';
import './BuildDiagnostics.css';

export default function BuildDiagnostics() {
	const info = useMemo(() => getBuildInfo(), []);
	const snapshot = useSyncExternalStore(subscribePwaUpdates, getPwaUpdateSnapshot);
	const { t } = useI18n();
	const [copyState, setCopyState] = useState<'copy' | 'unavailable' | 'copied' | 'copyFailed'>(
		'copy'
	);
	const detailsRef = useRef<HTMLDetailsElement>(null);

	useEffect(() => {
		const closeForPointer = (event: PointerEvent) => {
			const details = detailsRef.current;
			if (details?.open && event.target instanceof Node && !details.contains(event.target)) {
				details.open = false;
			}
		};
		const closeForEscape = (event: KeyboardEvent) => {
			if (event.key === 'Escape' && detailsRef.current?.open) detailsRef.current.open = false;
		};
		document.addEventListener('pointerdown', closeForPointer);
		document.addEventListener('keydown', closeForEscape);
		return () => {
			document.removeEventListener('pointerdown', closeForPointer);
			document.removeEventListener('keydown', closeForEscape);
		};
	}, []);
	const report = buildInfoReport(info, snapshot.serviceWorkerState);
	const rows: [TranslationKey, string][] = [
		['buildDiagnostics.build', info.buildVersion],
		['buildDiagnostics.cache', info.cacheVersion],
		['buildDiagnostics.modelSha', info.modelSha256],
		['buildDiagnostics.onnxSha', info.onnxRuntimeSha256],
		['buildDiagnostics.serviceWorker', snapshot.serviceWorkerState],
	];
	const copyReport = () => {
		if (!('clipboard' in navigator)) {
			setCopyState('unavailable');
			return;
		}
		void navigator.clipboard.writeText(report).then(
			() => setCopyState('copied'),
			() => setCopyState('copyFailed')
		);
	};
	return (
		<details ref={detailsRef} className="build-diagnostics" data-testid="build-diagnostics">
			<summary data-testid="build-diagnostics-summary">{t('buildDiagnostics.title')}</summary>
			<div className="build-diagnostics-panel">
				<dl>
					{rows.map(([label, value]) => (
						<div key={label}>
							<dt>{t(label)}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
				<button type="button" data-testid="copy-diagnostics" onClick={copyReport}>
					{t(`buildDiagnostics.${copyState}` as TranslationKey)}
				</button>
			</div>
		</details>
	);
}
