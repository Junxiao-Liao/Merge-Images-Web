import { ArrowDown01, ArrowRightLeft, Scan, ScrollText } from 'lucide-react';
import { useMergerStore } from '../store';
import type { BackgroundColor, Direction, MergeMode } from '../shared/types';

const backgrounds: { label: string; value: BackgroundColor }[] = [
	{ label: 'White', value: { r: 255, g: 255, b: 255, a: 255 } },
	{ label: 'Black', value: { r: 0, g: 0, b: 0, a: 255 } },
	{ label: 'Transparent', value: { r: 0, g: 0, b: 0, a: 0 } },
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
	const overlapSensitivity = useMergerStore((state) => state.overlapSensitivity);
	const setDirection = useMergerStore((state) => state.setDirection);
	const setMode = useMergerStore((state) => state.setMode);
	const setBackground = useMergerStore((state) => state.setBackground);
	const setOverlapSensitivity = useMergerStore((state) => state.setOverlapSensitivity);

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

	return (
		<section className="panel controls-panel" aria-labelledby="merge-options-title">
			<div className="panel-heading">
				<span className="eyebrow">Compose</span>
				<h2 id="merge-options-title">Merge options</h2>
			</div>
			<div className="control-group">
				<label>Direction</label>
				<div className="segmented" role="group" aria-label="Merge direction">
					{directionButton('vertical', 'Vertical', <ArrowDown01 size={17} />)}
					{directionButton('horizontal', 'Horizontal', <ArrowRightLeft size={17} />)}
				</div>
			</div>
			<div className="control-group">
				<label>Mode</label>
				<div className="segmented" role="group" aria-label="Merge mode">
					{modeButton('direct', 'Direct', <Scan size={17} />)}
					{modeButton('scrollStitch', 'Scroll Stitch', <ScrollText size={17} />)}
				</div>
				<p className="control-help">
					{mode === 'scrollStitch'
						? 'Detects confident scrolling captures and removes repeated chrome and overlapping content. Uncertain inputs are still merged directly.'
						: 'Simply joins images in order without trying to detect scrolling captures.'}
				</p>
			</div>
			{mode === 'scrollStitch' && (
				<div className="control-group slider-group">
					<div className="slider-label">
						<label htmlFor="confidence-slider">Scroll Stitch confidence</label>
						<strong>{overlapSensitivity}%</strong>
					</div>
					<input
						id="confidence-slider"
						type="range"
						min="0"
						max="100"
						value={overlapSensitivity}
						onChange={(event) => setOverlapSensitivity(Number(event.target.value))}
						aria-label="Scroll Stitch confidence sensitivity"
					/>
					<div className="slider-scale">
						<span>Conservative</span>
						<span>Aggressive</span>
					</div>
				</div>
			)}
			<div className="control-group">
				<label>Background color</label>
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
				<p className="control-help">Used behind transparent pixels and smaller frames.</p>
			</div>
		</section>
	);
}
