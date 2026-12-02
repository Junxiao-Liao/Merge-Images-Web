import { useEffect, useRef } from 'react';
import { ArrowDown01, ArrowRightLeft, Scan, ScrollText, X } from 'lucide-react';
import { useMergerStore } from '../store';
import { useI18n } from '../lib/useI18n';
import type { TranslationKey } from '../lib/i18n';
import type {
	BackgroundColor,
	Direction,
	MergeMode,
	ScrollStitchConfidence,
} from '../shared/types';

const backgrounds: { key: TranslationKey; value: BackgroundColor }[] = [
	{ key: 'background.transparent', value: { r: 0, g: 0, b: 0, a: 0 } },
	{ key: 'background.white', value: { r: 255, g: 255, b: 255, a: 255 } },
	{ key: 'background.black', value: { r: 0, g: 0, b: 0, a: 255 } },
];

const confidenceLevels: { key: TranslationKey; value: ScrollStitchConfidence }[] = [
	{ key: 'confidence.low', value: 'low' },
	{ key: 'confidence.medium', value: 'medium' },
	{ key: 'confidence.high', value: 'high' },
];

function sameColor(first: BackgroundColor, second: BackgroundColor): boolean {
	return (
		first.r === second.r && first.g === second.g && first.b === second.b && first.a === second.a
	);
}

interface ControlsProps {
	open: boolean;
	onClose: () => void;
}

export default function Controls({ open, onClose }: ControlsProps) {
	const direction = useMergerStore((state) => state.direction);
	const mode = useMergerStore((state) => state.mode);
	const background = useMergerStore((state) => state.background);
	const confidence = useMergerStore((state) => state.confidence);
	const setDirection = useMergerStore((state) => state.setDirection);
	const setMode = useMergerStore((state) => state.setMode);
	const setBackground = useMergerStore((state) => state.setBackground);
	const setConfidence = useMergerStore((state) => state.setConfidence);
	const { t } = useI18n();
	const closeRef = useRef<HTMLButtonElement>(null);
	const restoreFocusRef = useRef<HTMLElement | null>(null);
	const wasOpenRef = useRef(false);

	useEffect(() => {
		if (open && !wasOpenRef.current) {
			restoreFocusRef.current =
				document.activeElement instanceof HTMLElement ? document.activeElement : null;
			closeRef.current?.focus();
		}
		if (!open && wasOpenRef.current) {
			restoreFocusRef.current?.focus();
			restoreFocusRef.current = null;
		}
		wasOpenRef.current = open;
	}, [open]);

	useEffect(() => {
		if (!open) return;
		const handleKeyDown = (event: KeyboardEvent) => {
			if (event.key === 'Escape') onClose();
		};
		window.addEventListener('keydown', handleKeyDown);
		return () => window.removeEventListener('keydown', handleKeyDown);
	}, [open, onClose]);

	const directionButton = (value: Direction, key: TranslationKey, icon: React.ReactNode) => (
		<button
			type="button"
			className={direction === value ? 'segment active' : 'segment'}
			aria-pressed={direction === value}
			onClick={() => setDirection(value)}
		>
			{icon}
			{t(key)}
		</button>
	);
	const modeButton = (value: MergeMode, key: TranslationKey, icon: React.ReactNode) => (
		<button
			type="button"
			className={mode === value ? 'segment active' : 'segment'}
			aria-pressed={mode === value}
			onClick={() => setMode(value)}
		>
			{icon}
			{t(key)}
		</button>
	);
	const confidenceButton = (level: { key: TranslationKey; value: ScrollStitchConfidence }) => (
		<button
			type="button"
			key={level.value}
			className={confidence === level.value ? 'segment active' : 'segment'}
			aria-pressed={confidence === level.value}
			onClick={() => setConfidence(level.value)}
		>
			{t(level.key)}
		</button>
	);

	return (
		<>
			{open && <div className="sheet-backdrop" aria-hidden="true" onClick={onClose} />}
			<section
				className={`panel controls-panel ${open ? 'sheet-open' : ''}`}
				id="merge-options-panel"
				aria-labelledby="merge-options-title"
			>
				<div className="panel-heading controls-heading">
					<div>
						<span className="eyebrow">{t('controls.compose')}</span>
						<h2 id="merge-options-title">{t('controls.title')}</h2>
					</div>
					<button
						ref={closeRef}
						className="icon-button sheet-close"
						type="button"
						aria-label={t('controls.close')}
						onClick={onClose}
					>
						<X size={18} />
					</button>
				</div>
				<div className="control-group">
					<span className="control-label">{t('controls.direction')}</span>
					<div className="segmented" role="group" aria-label={t('controls.directionAria')}>
						{directionButton('vertical', 'direction.vertical', <ArrowDown01 size={16} />)}
						{directionButton('horizontal', 'direction.horizontal', <ArrowRightLeft size={16} />)}
					</div>
				</div>
				<div className="control-group">
					<span className="control-label">{t('controls.mode')}</span>
					<div className="segmented" role="group" aria-label={t('controls.modeAria')}>
						{modeButton('direct', 'mode.direct', <Scan size={16} />)}
						{modeButton('scrollStitch', 'mode.scrollStitch', <ScrollText size={16} />)}
					</div>
					<p className="control-help">
						{mode === 'scrollStitch' ? t('controls.scrollStitchHelp') : t('controls.directHelp')}
					</p>
				</div>
				{mode === 'scrollStitch' && (
					<div className="control-group">
						<span className="control-label">{t('controls.confidence')}</span>
						<div className="segmented three" role="group" aria-label={t('controls.confidenceAria')}>
							{confidenceLevels.map(confidenceButton)}
						</div>
						<p className="control-help">{t('controls.confidenceHelp')}</p>
					</div>
				)}
				<div className="control-group">
					<span className="control-label">{t('controls.background')}</span>
					<div className="color-row" role="group" aria-label={t('controls.backgroundAria')}>
						{backgrounds.map((preset) => (
							<button
								type="button"
								key={preset.key}
								className={`color-choice ${sameColor(background, preset.value) ? 'active' : ''} ${preset.value.a === 0 ? 'transparent' : ''}`}
								style={
									preset.value.a === 0
										? undefined
										: {
												backgroundColor: `rgb(${preset.value.r} ${preset.value.g} ${preset.value.b})`,
											}
								}
								aria-label={t(preset.key)}
								aria-pressed={sameColor(background, preset.value)}
								title={t(preset.key)}
								onClick={() => setBackground(preset.value)}
							/>
						))}
					</div>
					<p className="control-help">{t('controls.backgroundHelp')}</p>
				</div>
				<button className="button secondary sheet-done" type="button" onClick={onClose}>
					{t('controls.done')}
				</button>
			</section>
		</>
	);
}
