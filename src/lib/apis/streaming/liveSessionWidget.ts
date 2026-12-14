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
  value: number;
  label?: string;
};

type LiveSessionWidgetData = StepDelta | MetricDelta;

export type LiveSessionWidgetState = {
  status: 'streaming' | 'complete';
  steps: Record<string, { label: string; status: 'running' | 'complete' }>;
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
    if (value.event === 'widget_done') {
      yield { done: true, value: undefined };
      break;
    }

    try {
      const data = value.data;
      const parsedData: unknown = JSON.parse(data);

      // validate that the parsed data is in the shape we expect it to be in
      if (value.event !== 'widget_delta' || !isValidLiveSessionWidgetData(parsedData)) {
        console.error('Unable to parse SSE event into valid widget_delta data');
        continue;
      }

      yield { done: false, value: parsedData };
    } catch (e) {
      console.error('Error extracting delta from SSE event:', e);
    }
  }
}

function isValidLiveSessionWidgetData(value: unknown): value is LiveSessionWidgetData {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;

  const data = value as Record<string, unknown>;

  // verify the data has both messageId and type since those are required for both StepDelta & MetricDelta
  if (typeof data.messageId !== 'string' || typeof data.type !== 'string') return false;

  // verify the remaining fields based on the type
  switch (data.type) {
    case 'step':
      const validId = typeof data.id === 'string';
      const validStepLabel = typeof data.label === 'string' || typeof data.label === 'undefined';
      const validStatus = data.status === undefined ||
        data.status === 'running' ||
        data.status === 'complete';

      return validId && validStepLabel && validStatus;
    case 'metric':
      const validKey = typeof data.key === 'string';
      const validMetricLabel = typeof data.label === 'string' || typeof data.label === 'undefined';
      const validValue = typeof data.value === 'number' && Number.isFinite(data.value);

      return validKey && validMetricLabel && validValue;
  }

  return false;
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
      // if we've already received this step before, get it's current data so we can merge it with the new data
      const currentStepData = currentState.steps[data.id];

      return {
        ...currentState,
        steps: {
          ...currentState.steps,
          [data.id]: {
            label: data.label ?? currentStepData?.label ?? data.id,
            status: data.status ?? currentStepData?.status ?? 'running'
          }
        }
      };
    case 'metric':
      // if we've already received this metric before, get it's current data so we can merge it with the new data
      const currentMetric = currentState.metrics[data.key];

      return {
        ...currentState,
        metrics: {
          ...currentState.metrics,
          [data.key]: {
            label: data.label ?? currentMetric?.label ?? data.key,
            value: data.value
          }
        }
      };
  };
}
