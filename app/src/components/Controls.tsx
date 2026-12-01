import { ArrowDown01, ArrowRightLeft, Scan, ScrollText } from 'lucide-react';
import { useMergerStore } from '../store';
import type {
	BackgroundColor,
	Direction,
	MergeMode,
	ScrollStitchConfidence,
} from '../shared/types';

const backgrounds: { label: string; value: BackgroundColor }[] = [
	{ label: 'Transparent', value: { r: 0, g: 0, b: 0, a: 0 } },
	{ label: 'White', value: { r: 255, g: 255, b: 255, a: 255 } },
	{ label: 'Black', value: { r: 0, g: 0, b: 0, a: 255 } },
];

const confidenceLevels: { label: string; value: ScrollStitchConfidence }[] = [
	{ label: 'Low', value: 'low' },
	{ label: 'Medium', value: 'medium' },
	{ label: 'High', value: 'high' },
];

function sameColor(first: BackgroundColor, second: BackgroundColor): boolean {
	return (
		first.r === second.r && first.g === second.g && first.b === second.b && first.a === second.a
	);
}

export default function Controls() {
	const direction = useMergerStore((state) => state.direction);
	const mode = useMergerStore((state) => state.mode);
	const background = useMergerStore((state) => state.background);
	const confidence = useMergerStore((state) => state.confidence);
	const setDirection = useMergerStore((state) => state.setDirection);
	const setMode = useMergerStore((state) => state.setMode);
	const setBackground = useMergerStore((state) => state.setBackground);
	const setConfidence = useMergerStore((state) => state.setConfidence);

	const directionButton = (value: Direction, label: string, icon: React.ReactNode) => (
		<button
			type="button"
			className={direction === value ? 'segment active' : 'segment'}
			aria-pressed={direction === value}
			onClick={() => setDirection(value)}
		>
			{icon}
			{label}
		</button>
	);
	const modeButton = (value: MergeMode, label: string, icon: React.ReactNode) => (
		<button
			type="button"
			className={mode === value ? 'segment active' : 'segment'}
			aria-pressed={mode === value}
			onClick={() => setMode(value)}
		>
			{icon}
			{label}
		</button>
	);
	const confidenceButton = (level: { label: string; value: ScrollStitchConfidence }) => (
		<button
			type="button"
			key={level.value}
			className={confidence === level.value ? 'segment active' : 'segment'}
			aria-pressed={confidence === level.value}
			onClick={() => setConfidence(level.value)}
		>
			{level.label}
		</button>
	);

	return (
		<section className="panel controls-panel" aria-labelledby="merge-options-title">
			<div className="panel-heading">
				<span className="eyebrow">Compose</span>
				<h2 id="merge-options-title">Merge options</h2>
			</div>
			<div className="control-group">
				<span className="control-label">Direction</span>
				<div className="segmented" role="group" aria-label="Merge direction">
					{directionButton('vertical', 'Vertical', <ArrowDown01 size={16} />)}
					{directionButton('horizontal', 'Horizontal', <ArrowRightLeft size={16} />)}
				</div>
			</div>
			<div className="control-group">
				<span className="control-label">Mode</span>
				<div className="segmented" role="group" aria-label="Merge mode">
					{modeButton('direct', 'Direct', <Scan size={16} />)}
					{modeButton('scrollStitch', 'Scroll Stitch', <ScrollText size={16} />)}
				</div>
				<p className="control-help">
					{mode === 'scrollStitch'
						? 'Detects scrolling captures and removes repeated interface chrome and overlap. Unmatched inputs are merged directly.'
						: 'Joins images in order without Scroll Stitch analysis.'}
				</p>
			</div>
			{mode === 'scrollStitch' && (
				<div className="control-group">
					<span className="control-label">Scroll Stitch confidence</span>
					<div className="segmented three" role="group" aria-label="Scroll Stitch confidence">
						{confidenceLevels.map(confidenceButton)}
					</div>
					<p className="control-help">
						Low is conservative. High applies Scroll Stitch to more pairs.
					</p>
				</div>
			)}
			<div className="control-group">
				<span className="control-label">Background color</span>
				<div className="color-row" role="group" aria-label="Background color">
					{backgrounds.map((preset) => (
						<button
							type="button"
							key={preset.label}
							className={`color-choice ${sameColor(background, preset.value) ? 'active' : ''} ${preset.value.a === 0 ? 'transparent' : ''}`}
							style={
								preset.value.a === 0
									? undefined
									: {
											backgroundColor: `rgb(${preset.value.r} ${preset.value.g} ${preset.value.b})`,
										}
							}
							aria-label={preset.label}
							aria-pressed={sameColor(background, preset.value)}
							title={preset.label}
							onClick={() => setBackground(preset.value)}
						/>
					))}
				</div>
				<p className="control-help">Used behind transparent pixels.</p>
			</div>
		</section>
	);
}
