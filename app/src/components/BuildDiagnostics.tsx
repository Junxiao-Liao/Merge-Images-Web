import { useMemo, useState, useSyncExternalStore } from 'react';
import { buildInfoReport, getBuildInfo } from '../lib/buildInfo';
import { getPwaUpdateSnapshot, subscribePwaUpdates } from '../lib/pwaUpdate';
import './BuildDiagnostics.css';

export default function BuildDiagnostics() {
	const info = useMemo(() => getBuildInfo(), []);
	const snapshot = useSyncExternalStore(subscribePwaUpdates, getPwaUpdateSnapshot);
	const [copyLabel, setCopyLabel] = useState('Copy');
	const report = buildInfoReport(info, snapshot.serviceWorkerState);
	const rows = [
		['Build', info.buildVersion],
		['Cache', info.cacheVersion],
		['Model SHA-256', info.modelSha256],
		['ONNX runtime SHA-256', info.onnxRuntimeSha256],
		['Service worker', snapshot.serviceWorkerState],
	];
	const copyReport = () => {
		if (!('clipboard' in navigator)) {
			setCopyLabel('Unavailable');
			return;
		}
		void navigator.clipboard.writeText(report).then(
			() => setCopyLabel('Copied'),
			() => setCopyLabel('Copy failed')
		);
	};
	return (
		<details className="build-diagnostics" data-testid="build-diagnostics">
			<summary data-testid="build-diagnostics-summary">Diagnostics</summary>
			<div className="build-diagnostics-panel">
				<dl>
					{rows.map(([label, value]) => (
						<div key={label}>
							<dt>{label}</dt>
							<dd>{value}</dd>
						</div>
					))}
				</dl>
				<button type="button" data-testid="copy-diagnostics" onClick={copyReport}>
					{copyLabel}
				</button>
			</div>
		</details>
	);
}
