import { describe, expect, it } from 'vitest';
import { createInitialLiveSessionWidgetState, createLiveSessionWidgetStream, liveSessionWidgetStreamToIterator, reduceLiveSessionWidget } from './liveSessionWidget';

const msgId = "msg1";

const step1Id = "step1";
const step1Label = "Step 1";
const step1Delta = {
  messageId: msgId,
  type: 'step',
  id: step1Id,
  label: step1Label,
  status: 'running'
} as const;
const step1DeltaEvent = { event: 'widget_delta', data: JSON.stringify(step1Delta) };
const step1DeltaUpdate = { done: false, value: step1Delta };

const step2Id = "step2";
const step2Label = "Step 2";
const step2Delta = {
  messageId: msgId,
  type: 'step',
  id: step2Id,
  label: step2Label,
  status: 'running'
} as const;
const step2DeltaEvent = { event: 'widget_delta', data: JSON.stringify(step2Delta) };
const step2DeltaUpdate = { done: false, value: step2Delta };

const streamDoneUpdate = { done: true, value: undefined };

const metricKey = "metric1";
const metricLabel = "Metric 1";
const metricValue1 = 1;
const metricValue2 = 2;
const metricDelta = {
  messageId: msgId,
  type: 'metric',
  key: metricKey,
  label: metricLabel,
  value: metricValue1
} as const;
const metricDeltaEvent = { event: 'widget_delta', data: JSON.stringify(metricDelta) };
const metricDeltaUpdate = { done: false, value: metricDelta };

function createTextStream(...chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();

  return new ReadableStream({
    start(controller) {
      chunks.forEach((chunk) => controller.enqueue(encoder.encode(chunk)));
      controller.close();
    }
  });
}

describe('createLiveSessionWidgetStream', () => {
  it('parses an event split across chunks', async () => {
    const responseBody = createTextStream(
      `event: widget_delta\ndata: {"messageId":"${msgId}","type":"step","id":`,
      `"${step1Id}","label":"${step1Label}","status":"running"}\n\n`
    );

    const result = await createLiveSessionWidgetStream(responseBody);

    const updates = [];
    for await (const update of result) {
      updates.push(update);
    }

    expect(updates).toEqual([step1DeltaUpdate, streamDoneUpdate]);
  });

  it('parses two events in one chunk', async () => {
    const responseBody = createTextStream(
      `event: widget_delta\ndata: {"messageId":"${msgId}","type":"step","id":"${step1Id}","label":"${step1Label}","status":"running"}\n\n` +
      `event: widget_delta\ndata: {"messageId":"${msgId}","type":"step","id":"${step2Id}","label":"${step2Label}","status":"running"}\n\n`
    );

    const result = await createLiveSessionWidgetStream(responseBody);

    const updates = [];
    for await (const update of result) {
      updates.push(update);
    }

    expect(updates).toEqual([step1DeltaUpdate, step2DeltaUpdate, streamDoneUpdate]);
  });
});

describe('liveSessionWidgetStreamToIterator', () => {
  const invalidJsonEvent = { event: 'widget_delta', data: 'not JSON' };
  const widgetDoneEvent = { event: 'widget_done', data: '' };
  const unexpectedEventTypeEvent = { event: 'widget_not_expected', data: step1DeltaEvent.data };

  it('accepts valid step and metric events', async () => {
    const reader = new ReadableStream({
      start(controller) {
        controller.enqueue(step1DeltaEvent);
        controller.enqueue(metricDeltaEvent);
        controller.enqueue(step2DeltaEvent);
        controller.enqueue(widgetDoneEvent);
        controller.close();
      }
    }).getReader();

    const updates = [];
    for await (const update of liveSessionWidgetStreamToIterator(reader)) {
      updates.push(update);
    }

    expect(updates).toEqual([step1DeltaUpdate, metricDeltaUpdate, step2DeltaUpdate, streamDoneUpdate]);
  });

  it.each([
    ['step without label or status', { messageId: msgId, type: 'step', id: step1Id }],
    ['metric without label', { messageId: msgId, type: 'metric', key: metricKey, value: 1 }]
  ] as const)('accepts %s', async (_description, payload) => {
    const reader = new ReadableStream({
      start(controller) {
        controller.enqueue({
          event: 'widget_delta',
          data: JSON.stringify(payload)
        });
        controller.enqueue(widgetDoneEvent);
        controller.close();
      }
    }).getReader();

    const updates = [];
    for await (const update of liveSessionWidgetStreamToIterator(reader)) {
      updates.push(update);
    }

    expect(updates).toEqual([
      { done: false, value: payload },
      streamDoneUpdate
    ]);
  });

  it('does not error on malformed JSON', async () => {
    const reader = new ReadableStream({
      start(controller) {
        controller.enqueue(invalidJsonEvent);
        controller.enqueue(widgetDoneEvent);
        controller.close();
      }
    }).getReader();

    const updates = [];
    for await (const update of liveSessionWidgetStreamToIterator(reader)) {
      updates.push(update);
    }

    expect(updates).toEqual([streamDoneUpdate]);
  });

  it('continues to a valid event after an invalid one', async () => {
    const reader = new ReadableStream({
      start(controller) {
        controller.enqueue(invalidJsonEvent);
        controller.enqueue(step1DeltaEvent);
        controller.enqueue(widgetDoneEvent);
        controller.close();
      }
    }).getReader();

    const updates = [];
    for await (const update of liveSessionWidgetStreamToIterator(reader)) {
      updates.push(update);
    }

    expect(updates).toEqual([step1DeltaUpdate, streamDoneUpdate]);
  });

  it.each([
    ['null', 'null'],
    ['array', '[]'],
    ['missing messageId', '{"type":"step","id":"step1"}'],
    ['missing type', '{"messageId":"msg1","id":"step1"}'],
    ['unknown type', '{"messageId":"msg1","type":"unknown"}'],
    ['missing step id', '{"messageId":"msg1","type":"step"}'],
    ['invalid step label', '{"messageId":"msg1","type":"step","id":"step1","label":123}'],
    ['invalid step status', '{"messageId":"msg1","type":"step","id":"step1","status":"pending"}'],
    ['missing metric key', '{"messageId":"msg1","type":"metric","value":1}'],
    ['invalid metric label', '{"messageId":"msg1","type":"metric","key":"metric1","label":123,"value":1}'],
    ['non-number metric value', '{"messageId":"msg1","type":"metric","key":"metric1","value":"1"}'],
    ['non-finite metric value', '{"messageId":"msg1","type":"metric","key":"metric1","value":1e400}']
  ] as const)('skips invalid payload: %s', async (_description, data) => {
    const reader = new ReadableStream({
      start(controller) {
        controller.enqueue({ event: 'widget_delta', data });
        controller.enqueue(widgetDoneEvent);
        controller.close();
      }
    }).getReader();

    const updates = [];
    for await (const update of liveSessionWidgetStreamToIterator(reader)) {
      updates.push(update);
    }

    expect(updates).toEqual([streamDoneUpdate]);
  });

  it('skips an unexpected event type', async () => {
    const reader = new ReadableStream({
      start(controller) {
        controller.enqueue(unexpectedEventTypeEvent);
        controller.enqueue(step1DeltaEvent);
        controller.enqueue(widgetDoneEvent);
        controller.close();
      }
    }).getReader();

    const updates = [];
    for await (const update of liveSessionWidgetStreamToIterator(reader)) {
      updates.push(update);
    }

    expect(updates).toEqual([step1DeltaUpdate, streamDoneUpdate]);
  });

  it('stops at widget_done', async () => {
    const reader = new ReadableStream({
      start(controller) {
        controller.enqueue(step1DeltaEvent);
        controller.enqueue(widgetDoneEvent);
        controller.enqueue(step2DeltaEvent);
        controller.close();
      }
    }).getReader();

    const updates = [];
    for await (const update of liveSessionWidgetStreamToIterator(reader)) {
      updates.push(update);
    }

    expect(updates).toEqual([step1DeltaUpdate, streamDoneUpdate]);
  });

  it('ends cleanly at end-of-file without widget_done', async () => {
    const reader = new ReadableStream({
      start(controller) {
        controller.enqueue(step1DeltaEvent);
        controller.close();
      }
    }).getReader();

    const updates = [];
    for await (const update of liveSessionWidgetStreamToIterator(reader)) {
      updates.push(update);
    }

    expect(updates).toEqual([step1DeltaUpdate, streamDoneUpdate]);
  });
});

describe('reduceLiveSessionWidget', () => {
  it('keeps a second step independent when it completes before the first', () => {
    const step1CompleteUpdate = { ...step1DeltaUpdate, value: { ...step1DeltaUpdate.value, status: 'complete' } } as const;
    const step2CompleteUpdate = { ...step2DeltaUpdate, value: { ...step2DeltaUpdate.value, status: 'complete' } } as const;

    const initialState = createInitialLiveSessionWidgetState();
    const stateAfterStep1Running = reduceLiveSessionWidget(initialState, step1DeltaUpdate);
    const stateAfterStep2Running = reduceLiveSessionWidget(stateAfterStep1Running, step2DeltaUpdate);
    const stateAfterStep2Complete = reduceLiveSessionWidget(stateAfterStep2Running, step2CompleteUpdate);

    expect(Object.keys(stateAfterStep2Complete.steps)).toHaveLength(2)
    expect(stateAfterStep2Complete.steps[step1Id].label).toBe(step1Label);
    expect(stateAfterStep2Complete.steps[step1Id].status).toBe('running');
    expect(stateAfterStep2Complete.steps[step2Id].label).toBe(step2Label);
    expect(stateAfterStep2Complete.steps[step2Id].status).toBe('complete');

    const stateAfterStep1Complete = reduceLiveSessionWidget(stateAfterStep2Complete, step1CompleteUpdate);

    expect(Object.keys(stateAfterStep1Complete.steps)).toHaveLength(2)
    expect(stateAfterStep1Complete.steps[step1Id].label).toBe(step1Label);
    expect(stateAfterStep1Complete.steps[step1Id].status).toBe('complete');
    expect(stateAfterStep1Complete.steps[step2Id].label).toBe(step2Label);
    expect(stateAfterStep1Complete.steps[step2Id].status).toBe('complete');
  });

  it('does not add a second entry for a duplicate step', () => {
    const initialState = createInitialLiveSessionWidgetState();
    const stateAfterFirstUpdate = reduceLiveSessionWidget(initialState, step1DeltaUpdate);

    const result = reduceLiveSessionWidget(stateAfterFirstUpdate, step1DeltaUpdate);

    expect(Object.keys(result.steps)).toEqual([step1Id]);
    expect(result.steps[step1Id]).toEqual({
      label: step1Label,
      status: 'running'
    });
  });

  it('replaces a metric value when it is updated', () => {
    const initialState = createInitialLiveSessionWidgetState();
    const stateAfterFirstUpdate = reduceLiveSessionWidget(initialState, metricDeltaUpdate);

    const result = reduceLiveSessionWidget(stateAfterFirstUpdate, {
      done: false,
      value: { messageId: msgId, type: 'metric', key: metricKey, value: metricValue2 }
    });
    expect(result.metrics[metricKey].value).toBe(metricValue2);
    expect(result.metrics[metricKey].label).toBe(metricLabel);
  });

  it('keeps the previous label when an update omits it', () => {
    const initialState = createInitialLiveSessionWidgetState();
    const stateAfterFirstUpdate = reduceLiveSessionWidget(initialState, {
      done: false,
      value: { messageId: msgId, type: 'step', id: step1Id, label: step1Label, status: "running" }
    });

    const result = reduceLiveSessionWidget(stateAfterFirstUpdate, {
      done: false,
      value: { messageId: msgId, type: 'step', id: step1Id, status: "complete" }
    });
    expect(result.steps[step1Id].label).toBe(step1Label);
  });

  it('defaults a new step with no status to running', () => {
    const initialState = createInitialLiveSessionWidgetState();
    const result = reduceLiveSessionWidget(initialState, {
      done: false,
      value: { messageId: msgId, type: 'step', id: step1Id } // no status provided
    });
    expect(result.steps[step1Id].status).toBe('running');
  });

  it('marks the state complete when the stream is done without clearing steps', () => {
    const stateBeforeDone = reduceLiveSessionWidget(
      createInitialLiveSessionWidgetState(),
      {
        done: false,
        value: { messageId: msgId, type: 'step', id: step1Id, label: step1Label, status: 'running' }
      }
    );

    const result = reduceLiveSessionWidget(stateBeforeDone, streamDoneUpdate);

    expect(result.status).toBe('complete');
    expect(result.steps[step1Id]).toEqual({ label: step1Label, status: 'running' });
  });
});
