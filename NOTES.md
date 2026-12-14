# Live Session Widget Notes

## Design choices

When designing the UI layout, I wanted the widget to act as supporting status information and not compete with the answer for the user's attention since that is the main focus of the response. The widget is extra secondary information, so the design should allow the user's eye to naturally track to the response as the main content still.

- **Visual hierarchy:** I used smaller, more muted text so the assistant's response remains the most prominent content while the widget is still available for a quick glance. The tradeoff is that the muted colors may not have enough contrast; these colors do come from other places in the UI, so the match the system theme, but I have listed this for accessibility review just in case since it yields a ~2.1:1 luminance contrast ratio, which falls short of WCAG 2.1 Level AA minimums across all categories.
- **Activity feedback:** A shimmer on running steps gives a visible sign that work is continuing, which helps avoid the impression that the interface is stuck. If the SSE stream fails, the shimmer stops and the widget uses a neutral indicator and “Live progress unavailable” rather than implying progress is still arriving.
- **Scannability:** I spaced and grouped the timeline, metrics, and status information rather than presenting them as one dense block. Timeline icons distinguish running and completed steps at a glance.
- **Related information:** I placed the viewer count beside the WebSocket status because both describe the live chat session and its connection context.

## Screenshots

These screenshots show the widget during a response, after completion, and at a mobile viewport.

### Desktop — response in progress

![Live Session Widget showing in-progress steps](docs/images/live-session-widget/widgetStartingStatus.png)

### Desktop — response complete

![Live Session Widget showing completed steps and metrics](docs/images/live-session-widget/widgetCompleteState.png)

### Mobile

![Live Session Widget in a mobile viewport](docs/images/live-session-widget/widgetMobile.png)

## Use of AI tools

I used GitHub Copilot as an interactive assistant to:

- Understand the repository and break the assignment into smaller implementation tasks.
- Learn unfamiliar Svelte lifecycle and Socket.IO details by tracing existing code and examples.
- Work through local environment setup and troubleshoot the mock SSE connection.
- Translate CSS ideas into the repository’s Tailwind conventions and relate the reducer to reducer patterns I already knew from React.
- Compare my understanding and implementation against the assignment to identify gaps.
- Turn the rough notes I kept while working into a polished draft of this `NOTES.md`; I then reviewed and edited every section to ensure it accurately reflects my work and what I want to communicate.

In summary, Copilot helped me understand, troubleshoot, and review the work, but I wrote and applied the feature code in the repository myself. I adapted suggestions and made the final implementation decisions; Copilot did not directly modify the feature files.

## Tests and verification

### Automated tests

- Frontend tests: `npm run test:frontend -- --run src\lib\apis\streaming\liveSessionWidget.test.ts` — **passed** in latest run.
- The widget tests cover split and coalesced SSE chunks, valid step and metric events, malformed/invalid payloads, continuing after an invalid event, `widget_done`, end-of-file, reducer updates, and duplicate step updates.

### Viewing the widget

1. Start the backend in development mode (`ENV=dev`) and make sure it is available at `http://localhost:8080`.
2. Start the frontend with `npm run dev`, then open `http://localhost:5173` and sign in.
3. Open or create a chat, select an available model, and send a prompt. The widget appears with the in-progress assistant response; the development-only mock SSE endpoint supplies sample steps and metrics and eventually marks them complete.

The mock endpoint is only available when the backend runs in development mode. To see the in-progress states, observe the response while it is generating.

### Manual verification

- **Multiple viewers on the same chat — Pass**
  - Setup: Create two user accounts.
  - Steps:
    1. Sign in with the first account, open a chat, and start a response.
    2. In a separate browser, sign in with the second account and open that chat by navigating to the url the first account has open.
    3. Close the second browser window.
  - Expected: Both viewers see the count increase to 2; after the second viewer leaves, it returns to 1.
  - Observed: The count changed as expected.

- **Mobile layout — Pass**
  - Setup: Mobile viewport/device.
  - Steps: 
    1. Open devtools panel and press Ctrl+Shift+M to toggle the mobile device toolbar
  - Expected: The widget fits the screen and remains readable without horizontal overflow.
  - Observed: The widget remains readable and there is no overflow.

- **Socket.IO reconnect and resubscribe**
  - Setup: Two tabs open to the same chat.
  - Steps:
    1. In tab 1, use DevTools Network to switch from “No throttling” to “Offline.”
    2. Observe both tabs, then refresh tab 1 while it is still offline.
  - Expected: The disconnected tab returns to Connected and rejoins the chat; the viewer count returns without refreshing.
  - Observed: At first, both tabs appeared unchanged after tab 1 was set to Offline. After refreshing tab 1 while it was still offline, it displayed an offline error instead of loading Open WebUI. Tab 2's viewer count then decreased to 1. Reconnection and resubscription after restoring the network worked as expected and viewer count increased to 2 again.

- **Switch chats during an active stream — Pass**
  - Setup: Two chats; start the mock stream in the first chat.
  - Steps:
    1. Switch to the second chat while the first chat's assistant response is still in progress.
    2. Return to the first chat before the assistant response finishes.
  - Expected: The first chat's widget updates do not appear in the second chat.
  - Observed: No first-chat updates appeared in the second chat; the first stream was still progressing when I returned.

- **Regenerate a completed response — Pass**
  - Setup: A chat with a completed assistant response.
  - Steps: Use Regenerate after the action becomes available.
  - Expected: The new response gets a fresh widget state and does not inherit the previous response's steps or metrics.
  - Observed: The new response got a fresh widget.

- **Stop an active response — Pass**
  - Setup: Start a response while the widget stream is active.
  - Steps: Use the Stop control before the response finishes.
  - Expected: The old stream stops updating the widget; existing progress remains visible.
  - Observed: The stream stops and shimmer/running icons change to neutral.

## Deferred requirements
In the "Testing And Verification" section, the spec mentions testing for "done/error events". The test data set provided documents `widget_delta` and `widget_done` without defining an error event’s name or payload. Given the time, I prioritized the documented event contract and core widget/lifecycle behavior. The current error handling covers transport failures and assistant response errors, but not an explicit SSE error event, such as `widget_error`. To add coverage for such a case, next steps would be:
1. Define what the `widget_error` expected payload would look like
2. Teach the SSE parser to recognize and validate `widget_error` instead of skipping it as unexpected.
3. Extend the stream-update and widget-state types to represent errors separately from successful completion; have the reducer mark the widget as errored while preserving steps and metrics already received.
4. Decide whether receiving `widget_error` should stop the stream and show the existing “Live progress unavailable” state; if so, implement that behavior.
5. Add tests for an error after a valid update, confirming the prior progress is preserved and later events are ignored.

## Follow-up hardening/productionizing

- Add localization for user-facing widget text.
- Review accessibility:
  - ARIA labels and screen reader behavior
  - Keyboard focus handling and navigation
  - Reduced motion with the shimmer
  - High-contrast mode: check shimmer behavior, and in dark mode the `dark:opacity-60` as well in high-contrast mode and adjust or disable it if needed.
  - Confirm whether the presence of HC mode means it's ok that contrast in regular modes fails WCAG standards
- Consider whether viewer-count data should use chat context rather than additional prop drilling.
- Revisit how we want to define the distinction between “Starting...” from “Streaming...” message statuses. The code currently checks whether `message.content` is nonempty, so a response doing tool or other non-text work could potentially remain labeled “Starting...” even though generation is underway.
- Other production hardening would include validating the event source against real provider behavior and reviewing retry, error, and presence behavior beyond the development mock. Production-grade multi-node presence and artifact persistence were out of scope for this assignment.
- A nice to have but not necessary for MVP production would be a way to collapse the widget if a user is uninterested in the contents