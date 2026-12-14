import { EventSourceParserStream } from 'eventsource-parser/stream';
import type { ParsedEvent } from 'eventsource-parser';

type LiveSessionWidgetStreamUpdate = {
  done: boolean;
  value: LiveSessionWidgetData | undefined;
};

type StepDelta = {
  messageId: string;
  type: 'step';
  id: string;
  label?: string;
  status?: 'running' | 'complete';
};

type MetricDelta = {
  messageId: string;
  type: 'metric';
  key: string;
  label: string;
  value: number;
};

type LiveSessionWidgetData = StepDelta | MetricDelta;

// type TimelineStep = {
//   id: string;
//   label: string;
//   status: 'running' | 'complete';
// }

export type LiveSessionWidgetState = {
  status: 'streaming' | 'complete';
  steps: Record<string, { label: string; status: 'running' | 'complete' | undefined }>; // todo why is status sometimes undefined and is that ok?
  metrics: Record<string, { label: string; value: number }>;
};

export function createInitialLiveSessionWidgetState(): LiveSessionWidgetState {
  return { status: 'streaming', steps: {}, metrics: {} };
}

export async function createLiveSessionWidgetStream(
  responseBody: ReadableStream<Uint8Array>
): Promise<AsyncGenerator<LiveSessionWidgetStreamUpdate>> {
  const eventStream = responseBody
    .pipeThrough(new TextDecoderStream())
    .pipeThrough(new EventSourceParserStream())
    .getReader();
  return liveSessionWidgetStreamToIterator(eventStream);
}

export async function* liveSessionWidgetStreamToIterator(
  reader: ReadableStreamDefaultReader<ParsedEvent>
): AsyncGenerator<LiveSessionWidgetStreamUpdate> {
  while (true) {
    const { value, done } = await reader.read();
    if (done) {
      yield { done: true, value: undefined };
      break;
    }
    if (!value) {
      continue;
    }
    if (value.event?.startsWith('widget_done')) {
      yield { done: true, value: undefined };
      break;
    }

    try {
      const data = value.data;
      const parsedData = JSON.parse(data) as LiveSessionWidgetData;
      // TODO add shape validation?
      console.log("parsed data", parsedData);
      // todo incremental chunks??????

      yield {
        done: false,
        value: parsedData ?? undefined
      };
    } catch (e) {
      console.error('Error extracting delta from SSE event:', e);
    }
  }
}

export function reduceLiveSessionWidget(
  currentState: LiveSessionWidgetState,
  streamUpdate: LiveSessionWidgetStreamUpdate
): LiveSessionWidgetState {
  //  if the stream is done, mark the status as complete
  if (streamUpdate.done) {
    return { ...currentState, status: 'complete' };
  }

  const data = streamUpdate.value;

  // if the data is undefined, return the current state
  if (!data) {
    return currentState;
  }

  // switch on the type of the data and update the state accordingly
  switch (data.type) {
    case 'step':
      const currentStepData = currentState.steps[data.id];

      return {
        ...currentState,
        steps: {
          ...currentState.steps,
          [data.id]: {
            label: data.label ?? currentStepData?.label ?? data.id,
            status: data.status ?? currentStepData?.status
          }
        }
      };
    case 'metric':
      return {
        ...currentState,
        metrics: {
          ...currentState.metrics,
          [data.key]: { label: data.label, value: data.value }
        }
      };
  };
}
