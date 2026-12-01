import type { StitchPlan } from '../shared/types';

function percent(value: number): string {
	return `${(value * 100).toFixed(1)}%`;
}

export default function SeamDiagnostics({ plan }: { plan: StitchPlan }) {
	return (
		<details className="seam-diagnostics" data-testid="stitch-diagnostics">
			<summary>Stitch diagnostics</summary>
			<div className="seam-diagnostics-grid">
				<span>
					Model {plan.model.fileName} • {plan.model.inputWidth}×{plan.model.inputHeight} • hash{' '}
					{plan.model.sha256.slice(0, 12)} • {plan.model.version}
				</span>
				<span>
					Postprocessor {plan.postprocessor.version} • hash {plan.postprocessor.hash}
				</span>
				{plan.pairs.map((pair) => (
					<div className="seam-diagnostics-pair" key={pair.index}>
						<strong>Pair {pair.index + 1}</strong>
						<span className={pair.accepted ? undefined : 'fallback-state'}>
							{pair.accepted ? 'accepted' : `fallback: ${pair.fallbackReason ?? 'direct merge'}`}
						</span>
						<span>forward {percent(pair.forwardProbability)}</span>
						<span>reverse {percent(pair.reverseProbability)}</span>
						<span>overlap {pair.refinedOverlap || pair.predictedOverlap}px</span>
						<span>shift {pair.refinedScrollShift || pair.predictedScrollShift}px</span>
						<span>
							crops {pair.appliedFirstBottomCrop}/{pair.appliedSecondTopCrop}px
						</span>
						{pair.accepted && <span>alignment {percent(pair.refinementScore)}</span>}
						{pair.accepted && <span>model margin {percent(pair.shiftAlignmentMargin)}</span>}
						{pair.accepted && pair.confidenceValue !== undefined && (
							<span>
								alignment confidence {percent(pair.confidenceValue)}
								{pair.confidenceLevel ? ` (${pair.confidenceLevel})` : ''}
							</span>
						)}
						{pair.accepted && pair.warnings && pair.warnings.length > 0 && (
							<span>warnings {pair.warnings.join(', ')}</span>
						)}
						{pair.accepted && pair.lowEnergyOffset !== 0 && (
							<span>low-energy shift {pair.lowEnergyOffset}px</span>
						)}
						{pair.accepted && pair.seamOffset !== 0 && <span>manual {pair.seamOffset}px</span>}
					</div>
				))}
			</div>
		</details>
	);
}
