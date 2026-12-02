import { useEffect, useRef, useState } from 'react';
import { Scissors } from 'lucide-react';
import { clampSeamOffset, type StitchPairPlan, type StitchPlan } from '../shared/types';
import { useMergerStore } from '../store';
import { useI18n } from '../lib/useI18n';
import type { TranslationKey } from '../lib/i18n';
import './SeamEditor.css';

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

function percentFor(value: number, total: number): number {
	return clamp((value / Math.max(1, total)) * 100, 0, 100);
}

export default function SeamOverlay({ plan }: { plan: StitchPlan }) {
	const applySeamEdit = useMergerStore((state) => state.applySeamEdit);
	const resetSeam = useMergerStore((state) => state.resetSeam);
	const rerunAutomaticAnalysis = useMergerStore((state) => state.rerunAutomaticAnalysis);
	const status = useMergerStore((state) => state.status);
	const progressStage = useMergerStore((state) => state.progressStage);
	const progressStageParams = useMergerStore((state) => state.progressStageParams);
	const [editingPairIndex, setEditingPairIndex] = useState<number | null>(null);
	const [draftOffset, setDraftOffset] = useState(0);
	const overlayRef = useRef<HTMLDivElement | null>(null);
	const cutLineRef = useRef<HTMLDivElement | null>(null);
	const dragRef = useRef<{ startY: number; startOffset: number } | null>(null);
	const { t } = useI18n();
	const editingPair =
		editingPairIndex === null
			? null
			: (plan.pairs.find((pair) => pair.index === editingPairIndex && pair.accepted) ?? null);
	const busy = status === 'processing';

	useEffect(() => {
		if (editingPair?.accepted) cutLineRef.current?.focus();
	}, [editingPair?.accepted, editingPairIndex]);

	const beginEdit = (pair: StitchPairPlan) => {
		if (!pair.accepted || busy) return;
		setEditingPairIndex(pair.index);
		setDraftOffset(pair.seamOffset);
	};

	const closeEditor = () => {
		setEditingPairIndex(null);
		dragRef.current = null;
	};

	const confirmEdit = () => {
		if (!editingPair) return;
		if (draftOffset !== editingPair.seamOffset) {
			void applySeamEdit(editingPair.index, draftOffset);
		}
		closeEditor();
	};

	const cancelEdit = () => closeEditor();

	const resetEdit = () => {
		if (!editingPair) return;
		if (editingPair.seamOffset !== 0) void resetSeam(editingPair.index);
		closeEditor();
	};

	const updateDraft = (value: number) => {
		if (!editingPair) return;
		setDraftOffset(clampSeamOffset(editingPair, value));
	};

	const pointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
		const drag = dragRef.current;
		const overlay = overlayRef.current;
		if (!drag || !overlay || !editingPair) return;
		const rect = overlay.getBoundingClientRect();
		if (rect.height <= 0) return;
		const scale = rect.height / Math.max(1, plan.outputHeight);
		updateDraft(drag.startOffset + (event.clientY - drag.startY) / scale);
	};

	const keyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
		if (!editingPair) return;
		const large = event.shiftKey ? 8 : 1;
		if (event.key === 'ArrowUp') updateDraft(draftOffset - large);
		else if (event.key === 'ArrowDown') updateDraft(draftOffset + large);
		else if (event.key === 'PageUp') updateDraft(draftOffset - 8);
		else if (event.key === 'PageDown') updateDraft(draftOffset + 8);
		else if (event.key === 'Home') updateDraft(editingPair.validSeamOffsetMin);
		else if (event.key === 'End') updateDraft(editingPair.validSeamOffsetMax);
		else if (event.key === 'Enter') {
			event.preventDefault();
			confirmEdit();
			return;
		} else if (event.key === 'Escape') {
			event.preventDefault();
			cancelEdit();
			return;
		} else return;
		event.preventDefault();
	};

	return (
		<div className="seam-overlay" data-testid="seam-overlay" ref={overlayRef}>
			<div className="seam-mode-toolbar">
				<span>{t('seam.edit')}</span>
				<button
					className="button secondary small"
					data-testid="rerun-analysis"
					type="button"
					disabled={busy}
					onClick={() => void rerunAutomaticAnalysis()}
				>
					{t('seam.rerunAutomatic')}
				</button>
			</div>
			{plan.pairs.map((pair) => {
				if (editingPair?.index === pair.index) return null;
				const top = percentFor(pair.outputBoundaryY, plan.outputHeight);
				const label = pair.accepted
					? t('seam.label', { index: pair.index + 1 })
					: t('seam.fallbackLabel', { index: pair.index + 1 });
				return pair.accepted ? (
					<button
						className="seam-marker"
						data-testid={`seam-marker-${pair.index}`}
						key={pair.index}
						type="button"
						style={{ top: `${top}%` }}
						aria-label={t('seam.adjustAria', { index: pair.index + 1 })}
						disabled={busy}
						onClick={() => beginEdit(pair)}
					>
						<span>{label}</span>
					</button>
				) : (
					<div
						className="seam-marker fallback"
						data-testid={`seam-marker-${pair.index}`}
						key={pair.index}
						style={{ top: `${top}%` }}
						title={pair.fallbackReason ?? t('seam.directFallback')}
					>
						<span>{label}</span>
					</div>
				);
			})}
			{editingPair?.accepted &&
				(() => {
					const visualDelta = draftOffset - editingPair.seamOffset;
					const lineY = editingPair.outputBoundaryY + visualDelta;
					const bandTop =
						editingPair.outputBoundaryY + (editingPair.validSeamOffsetMin - editingPair.seamOffset);
					const bandBottom =
						editingPair.outputBoundaryY + (editingPair.validSeamOffsetMax - editingPair.seamOffset);
					const linePercent = percentFor(lineY, plan.outputHeight);
					const bandTopPercent = percentFor(bandTop, plan.outputHeight);
					const bandBottomPercent = percentFor(bandBottom, plan.outputHeight);
					const panelBelow = linePercent < 82;
					return (
						<div key={editingPair.index}>
							<div className="seam-dim" style={{ top: 0, height: `${bandTopPercent}%` }} />
							<div
								className="seam-valid-range"
								style={{
									top: `${bandTopPercent}%`,
									height: `${Math.max(0, bandBottomPercent - bandTopPercent)}%`,
								}}
							>
								<span>{t('seam.validOverlapRange')}</span>
							</div>
							<div className="seam-dim" style={{ top: `${bandBottomPercent}%`, bottom: 0 }} />
							<div
								aria-label={t('seam.cropAdjustmentAria', { index: editingPair.index + 1 })}
								aria-valuemax={editingPair.validSeamOffsetMax}
								aria-valuemin={editingPair.validSeamOffsetMin}
								aria-valuenow={draftOffset}
								aria-valuetext={`${draftOffset} px`}
								className="seam-cut-line"
								data-testid="seam-cut-line"
								onKeyDown={keyDown}
								onPointerCancel={() => {
									dragRef.current = null;
								}}
								onPointerDown={(event) => {
									if (busy) return;
									event.preventDefault();
									event.currentTarget.setPointerCapture(event.pointerId);
									dragRef.current = { startY: event.clientY, startOffset: draftOffset };
								}}
								onPointerMove={pointerMove}
								onPointerUp={() => {
									dragRef.current = null;
								}}
								ref={cutLineRef}
								role="slider"
								style={{ top: `${linePercent}%` }}
								tabIndex={0}
							>
								<span className="seam-cut-handle">
									<Scissors size={25} />
								</span>
							</div>
							<div
								className="seam-edit-panel"
								style={{
									top: `${linePercent}%`,
									transform: panelBelow ? 'translateY(14px)' : 'translateY(calc(-100% - 14px))',
								}}
							>
								<output aria-label={t('seam.offsetAria')}>{draftOffset}px</output>
								<button
									className="button primary"
									data-testid="seam-confirm"
									type="button"
									disabled={busy}
									onClick={confirmEdit}
								>
									{t('seam.confirm')}
								</button>
								<button
									className="button secondary"
									data-testid="seam-cancel"
									type="button"
									onClick={cancelEdit}
								>
									{t('seam.cancel')}
								</button>
								<button
									className="button secondary"
									data-testid="seam-reset"
									type="button"
									disabled={busy || (editingPair.seamOffset === 0 && draftOffset === 0)}
									onClick={resetEdit}
								>
									{t('seam.reset')}
								</button>
							</div>
						</div>
					);
				})()}
			{busy && (
				<div className="seam-processing-note">
					{progressStage
						? t(`progress.${progressStage}` as TranslationKey, progressStageParams)
						: t('seam.processing')}
				</div>
			)}
		</div>
	);
}
