<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '../FileNav/Icon.svelte';
	import Spinner from '$lib/components/common/Spinner.svelte';
	import { socketLost } from '$lib/stores';
	import { fetchMockWidgetStream } from '$lib/apis/chats/liveSessionWidget';
	import {
		reduceLiveSessionWidget,
		createInitialLiveSessionWidgetState
	} from '$lib/apis/streaming/liveSessionWidget';
	import type { LiveSessionWidgetResponseStatus } from '$lib/types';

	// props
	export let chatId: string;
	export let messageId: string;
	export let responseStatus: LiveSessionWidgetResponseStatus;
	export let viewersCount: number | undefined = undefined;
	export let numSources = 0;

	let widgetState = createInitialLiveSessionWidgetState();
	let streamAbortController: AbortController | null = null;
	let sseStreamError: boolean = false;

	onMount(() => {
		// dont call the mock SSE event stream if the response is already complete or errored
		if (responseStatus === 'Complete' || responseStatus === 'Error') return;

		// call the mock SSE event stream and update the widget state with each event
		const abortController = new AbortController();
		streamAbortController = abortController;
		void (async () => {
			try {
				const stream = await fetchMockWidgetStream(
					localStorage.token,
					chatId,
					messageId,
					abortController.signal
				);

				for await (const update of stream) {
					if (abortController.signal.aborted) break;
					widgetState = reduceLiveSessionWidget(widgetState, update);
				}
			} catch (error) {
				if (!abortController.signal.aborted) {
					console.error('Error with SSE stream', error);
					sseStreamError = true;
				}
			}
		})();

		return () => abortController.abort();
	});

	// stop the stream if the status changes to complete or error
	$: if (responseStatus === 'Complete' || responseStatus === 'Error') {
		streamAbortController?.abort();
	}
</script>

<div
	class="flex gap-2 flex-col text-sm font-normal text-[0.6875rem] tabular-nums text-base-400 dark:text-base-600 mb-2.5 w-full md:min-w-[20rem]"
>
	<div class="flex justify-between">
		<div>
			<!-- steps timeline -->
			{#each Object.entries(widgetState.steps) as [stepKey, step] (stepKey)}
				<!-- if a step is running it gets a shimmer and ellipsis icon, completed steps display a checkmark 
         Unless there was an error with the stream, in which case running events get no shimmer and a - icon -->
				<div
					class={step.status === 'running' && !sseStreamError
						? 'flex gap-1 shimmer dark:opacity-60'
						: 'flex gap-1'}
				>
					<p>{step.label}</p>
					{#if step.status === 'running'}
						<Icon
							name={sseStreamError ? 'minus' : 'three-dots'}
							class="align-baseline"
							size={14}
							strokeWidth={1}
						/>
					{:else}
						<Icon name="check" size={14} strokeWidth={2.5} />
					{/if}
				</div>
			{/each}
			{#if sseStreamError}
				<div class="flex gap-1">
					<p>Live progress unavailable</p>
					<Icon name="xmark" size={14} strokeWidth={2.5} />
				</div>
			{/if}
		</div>
		<!-- metrics and viewers count -->
		<div class="flex flex-col items-end">
			{#if numSources > 0}
				<p>Sources: {numSources}</p>
			{/if}
			{#each Object.entries(widgetState.metrics) as [metricKey, metric] (metricKey)}
				<div class="flex gap-1">
					<p>{metric.label}:</p>
					<p>{metric.value}</p>
				</div>
			{/each}
		</div>
	</div>
	<!-- footer with the response and websocket statuses -->
	<div class="flex justify-between">
		<div class="flex gap-1 self-end">
			<span>{responseStatus}</span>
			{#if responseStatus === 'Streaming...'}
				<!-- <Spinner className="size-3.5" /> TODO do i want this or want to delete it -->
			{/if}
		</div>
		<div class="flex flex-col items-end">
			{#if viewersCount !== undefined}
				<p>Viewers: {viewersCount}</p>
			{/if}
			<p>WebSocket: {$socketLost ? 'Disconnected' : 'Connected'}</p>
		</div>
	</div>
</div>
