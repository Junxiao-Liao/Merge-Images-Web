<script lang="ts">
	import Preview from '$lib/components/Preview.svelte';
	import { mergerState } from '$lib/mergerState.svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';

	import { onMount } from 'svelte';

	onMount(async () => {
		if (mergerState.mergeState.status !== 'success') {
			await goto(resolve('/'));
		}
	});

	async function handleReturn() {
		await goto(resolve('/'));
	}
</script>

<div class="container mx-auto p-4 max-w-4xl space-y-6">
	<button class="btn preset-tonal-primary" onclick={handleReturn}>
		<svg class="w-5 h-5 mr-2" fill="none" stroke="currentColor" viewBox="0 0 24 24">
			<path
				stroke-linecap="round"
				stroke-linejoin="round"
				stroke-width="2"
				d="M10 19l-7-7m0 0l7-7m-7 7h18"
			/>
		</svg>
		Return to Editor
	</button>

	{#if mergerState.mergeState.status === 'success'}
		<div class="card p-4 space-y-4 bg-surface-100 dark:bg-surface-800">
			<Preview
				blob={mergerState.mergeState.blob}
				height={mergerState.mergeState.height}
				url={mergerState.mergeState.url}
				width={mergerState.mergeState.width}
				fullPage={true}
			/>
		</div>
	{/if}
</div>
