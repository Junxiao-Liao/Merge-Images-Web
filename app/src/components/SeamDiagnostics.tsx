import type { StitchPlan } from '../shared/types';
import { useI18n } from '../lib/useI18n';

function percent(value: number): string {
	return `${(value * 100).toFixed(1)}%`;
}

export default function SeamDiagnostics({ plan }: { plan: StitchPlan }) {
	const { t } = useI18n();
	return (
		<details className="seam-diagnostics" data-testid="stitch-diagnostics">
			<summary>{t('diagnostics.stitch')}</summary>
			<div className="seam-diagnostics-grid">
				<span>
					{t('diagnostics.model')} {plan.model.fileName} • {plan.model.inputWidth}×
					{plan.model.inputHeight} • {t('diagnostics.hash')} {plan.model.sha256.slice(0, 12)} •{' '}
					{plan.model.version}
				</span>
				<span>
					{t('diagnostics.postprocessor')} {plan.postprocessor.version} • {t('diagnostics.hash')}{' '}
					{plan.postprocessor.hash}
				</span>
				{plan.pairs.map((pair) => (
					<div className="seam-diagnostics-pair" key={pair.index}>
						<strong>{t('diagnostics.pair', { index: pair.index + 1 })}</strong>
						<span className={pair.accepted ? undefined : 'fallback-state'}>
							{pair.accepted
								? t('diagnostics.accepted')
								: t('diagnostics.fallback', {
										reason: pair.fallbackReason ?? t('diagnostics.directMerge'),
									})}
						</span>
						<span>{t('diagnostics.forward', { value: percent(pair.forwardProbability) })}</span>
						<span>{t('diagnostics.reverse', { value: percent(pair.reverseProbability) })}</span>
						<span>
							{t('diagnostics.overlap', { value: pair.refinedOverlap || pair.predictedOverlap })}
						</span>
						<span>
							{t('diagnostics.shift', {
								value: pair.refinedScrollShift || pair.predictedScrollShift,
							})}
						</span>
						<span>
							{t('diagnostics.crops', {
								first: pair.appliedFirstBottomCrop,
								second: pair.appliedSecondTopCrop,
							})}
						</span>
						{pair.accepted && (
							<span>{t('diagnostics.alignment', { value: percent(pair.refinementScore) })}</span>
						)}
						{pair.accepted && (
							<span>
								{t('diagnostics.modelMargin', { value: percent(pair.shiftAlignmentMargin) })}
							</span>
						)}
						{pair.accepted && pair.confidenceValue !== undefined && (
							<span>
								{t('diagnostics.alignmentConfidence', { value: percent(pair.confidenceValue) })}
								{pair.confidenceLevel ? ` (${pair.confidenceLevel})` : ''}
							</span>
						)}
						{pair.accepted && pair.warnings && pair.warnings.length > 0 && (
							<span>{t('diagnostics.warnings', { value: pair.warnings.join(', ') })}</span>
						)}
						{pair.accepted && pair.lowEnergyOffset !== 0 && (
							<span>{t('diagnostics.lowEnergyShift', { value: pair.lowEnergyOffset })}</span>
						)}
						{pair.accepted && pair.seamOffset !== 0 && (
							<span>{t('diagnostics.manual', { value: pair.seamOffset })}</span>
						)}
					</div>
				))}
			</div>
		</details>
	);
}
