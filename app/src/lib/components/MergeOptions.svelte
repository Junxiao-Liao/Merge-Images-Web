<script lang="ts">
	import type { Direction, MergeMode, BackgroundColor } from '$lib/types';

	interface Props {
		direction: Direction;
		mode: MergeMode;
		background: BackgroundColor;
		overlapSensitivity: number;
		onDirectionChange: (direction: Direction) => void;
		onModeChange: (mode: MergeMode) => void;
		onBackgroundChange: (background: BackgroundColor) => void;
		onOverlapSensitivityChange: (value: number) => void;
	}

	let {
		direction,
		mode,
		background,
		overlapSensitivity,
		onDirectionChange,
		onModeChange,
		onBackgroundChange,
		onOverlapSensitivityChange
	}: Props = $props();

	const backgroundPresets: { label: string; color: BackgroundColor }[] = [
		{ label: 'White', color: { r: 255, g: 255, b: 255, a: 255 } },
		{ label: 'Black', color: { r: 0, g: 0, b: 0, a: 255 } },
		{ label: 'Transparent', color: { r: 0, g: 0, b: 0, a: 0 } }
	];

	function isCurrentBackground(preset: BackgroundColor): boolean {
		return (
			preset.r === background.r &&
			preset.g === background.g &&
			preset.b === background.b &&
			preset.a === background.a
		);
	}

	function handleOverlapInput(event: Event) {
		const input = event.target as HTMLInputElement;
		const value = Number.parseInt(input.value, 10);
		if (!Number.isNaN(value)) {
			onOverlapSensitivityChange(value);
		}
	}
</script>

<div class="card p-4 space-y-4">
	<h3 class="font-medium text-surface-900 dark:text-surface-50">Merge Options</h3>

	<div class="space-y-2">
		<span class="text-sm text-surface-600 dark:text-surface-400">Direction</span>
		<div class="flex gap-2" aria-label="Merge direction" role="group">
			<button
				class="flex-1 btn {direction === 'vertical'
					? 'preset-filled-primary-500'
					: 'preset-tonal-surface'}"
				aria-pressed={direction === 'vertical'}
				onclick={() => onDirectionChange('vertical')}
			>
				Vertical
			</button>
			<button
				class="flex-1 btn {direction === 'horizontal'
					? 'preset-filled-primary-500'
					: 'preset-tonal-surface'}"
				aria-pressed={direction === 'horizontal'}
				onclick={() => onDirectionChange('horizontal')}
			>
				Horizontal
			</button>
		</div>
	</div>

	<div class="space-y-2">
		<span class="text-sm text-surface-600 dark:text-surface-400">Mode</span>
		<div class="flex gap-2" aria-label="Merge mode" role="group">
			<button
				class="flex-1 btn {mode === 'direct'
					? 'preset-filled-primary-500'
					: 'preset-tonal-surface'}"
				aria-pressed={mode === 'direct'}
				onclick={() => onModeChange('direct')}
			>
				Direct
			</button>
			<button
				class="flex-1 btn {mode === 'scrollStitch'
					? 'preset-filled-primary-500'
					: 'preset-tonal-surface'}"
				aria-pressed={mode === 'scrollStitch'}
				onclick={() => onModeChange('scrollStitch')}
				title="Detect scrolling captures and remove repeated chrome and overlap"
			>
				Scroll Stitch
			</button>
		</div>
	</div>

	{#if mode === 'scrollStitch'}
		<div class="space-y-2">
			<div class="flex items-center justify-between">
				<span class="text-sm text-surface-600 dark:text-surface-400">Scroll Stitch confidence</span>
				<span class="text-xs text-surface-500">{overlapSensitivity}%</span>
			</div>
			<input
				class="w-full accent-primary-500"
				min="0"
				max="100"
				step="1"
				type="range"
				value={overlapSensitivity}
				oninput={handleOverlapInput}
				aria-label="Scroll Stitch confidence sensitivity"
			/>
			<div class="flex justify-between text-xs text-surface-500">
				<span>Conservative</span>
				<span>Aggressive</span>
			</div>
			<p class="text-xs text-surface-500">
				Aggressive stitching accepts lower-confidence scroll pairs. Inputs that are not confident
				pairs stay directly merged.
			</p>
		</div>
	{/if}

	<div class="space-y-2">
		<span class="text-sm text-surface-600 dark:text-surface-400">Background Color</span>
		<div class="flex gap-2" aria-label="Background color" role="group">
			{#each backgroundPresets as preset (preset.label)}
				<button
					style:background-color="rgba({preset.color.r}, {preset.color.g}, {preset.color.b}, {preset
						.color.a / 255})"
					style={preset.color.a === 0
						? 'background-image: linear-gradient(45deg, #ccc 25%, transparent 25%), linear-gradient(-45deg, #ccc 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #ccc 75%), linear-gradient(-45deg, transparent 75%, #ccc 75%); background-size: 10px 10px; background-position: 0 0, 0 5px, 5px -5px, -5px 0px;'
						: ''}
					class="w-10 h-10 rounded border-2 transition-all {isCurrentBackground(preset.color)
						? 'border-primary-500 ring-2 ring-primary-500/50'
						: 'border-surface-300 dark:border-surface-600'}"
					aria-label={preset.label}
					aria-pressed={isCurrentBackground(preset.color)}
					onclick={() => onBackgroundChange(preset.color)}
					title={preset.label}
				></button>
			{/each}
		</div>
		<p class="text-xs text-surface-500">Used for transparent areas</p>
	</div>
</div>
