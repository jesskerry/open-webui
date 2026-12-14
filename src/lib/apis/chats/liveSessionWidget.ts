import { WEBUI_API_BASE_URL } from '$lib/constants';
import { createLiveSessionWidgetStream } from '../streaming/liveSessionWidget';

export async function fetchMockWidgetStream(
    token: string,
    chatId: string,
    messageId: string,
    signal: AbortSignal
) {
    const response = await fetch(
        `${WEBUI_API_BASE_URL}/chats/${encodeURIComponent(chatId)}/messages/${encodeURIComponent(messageId)}/mockSSE`,
        {
            cache: 'no-store',
            headers: {
                Accept: 'text/event-stream',
                authorization: `Bearer ${token}`
            },
            signal
        }
    );

    if (!response.ok) {
        throw new Error(`Mock SSE request failed: ${response.status}`);
    }
    if (!response.body) {
        throw new Error('Mock SSE response has no body');
    }

    return createLiveSessionWidgetStream(response.body);
}