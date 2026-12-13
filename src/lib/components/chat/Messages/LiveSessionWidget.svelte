<script lang="ts">
	import Icon from '../FileNav/Icon.svelte';
	import Spinner from '$lib/components/common/Spinner.svelte';

	// define interface for the timeline events
	interface TimelineStep {
		id: string;
		label: string;
		status: 'running' | 'complete';
	}

	const demoStep1 = {
		id: 'step1',
		label: 'Processing request',
		status: 'complete'
	};
	const demoStep2 = {
		id: 'step2',
		label: 'Searching docs',
		status: 'complete'
	};
	const demoStep3 = {
		id: 'step3',
		label: 'Querying database',
		status: 'running'
	};

	// props
	export let responseStatus; // TODO does this need a placeholder?
	export let websocketStatus = 'connected';
	export let numViewers = 1;
	export let numSources = 3;
	export let steps: TimelineStep[] = [demoStep1, demoStep2, demoStep3]; // TODO remove placeholder data once wired up
</script>

<div
	class="flex gap-2 flex-col text-sm font-normal text-[0.6875rem] tabular-nums text-base-400 dark:text-base-600 mb-2.5 w-full md:min-w-[20rem]"
>
	<div class="flex justify-between">
		<div>
			<!-- steps timeline -->
			{#each steps as step (step.id)}
      <!-- if a step is running it gets a shimmer and ellipsis icon, completed steps display a checkmark -->
				<div
					class={step.status === 'running' ? 'flex gap-1 shimmer dark:opacity-60' : 'flex gap-1'}
				>
					<p>{step.label}</p>
					{#if step.status === 'running'}
						<Icon class="align-baseline" name="three-dots" size={14} strokeWidth={1} />
					{:else}
						<Icon name="check" size={14} strokeWidth={2.5} />
					{/if}
				</div>
			{/each}
		</div>
    <!-- metrics and viewers count -->
		<div class="flex flex-col items-end">
			<p>Viewers: {numViewers}</p>
			<p>Sources: {numSources}</p>
		</div>
	</div>
  <!-- footer with the response and websocket statuses -->
	<div class="flex justify-between">
		<div class="flex gap-1">
			{#if responseStatus === 'Starting' || responseStatus === 'Streaming'}
				<Spinner className="size-3.5" />
			{/if}
			<span>{responseStatus}</span>
		</div>
		<p>WebSocket: {websocketStatus}</p>
	</div>
</div>
