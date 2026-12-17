import {
  CSRF_HEADER,
  CSRF_VALUE,
  type ApiError,
  type AssistantChat,
  type AssistantChatDetail,
  type AssistantSendBody,
  type AssistantStatus,
  type AssistantStreamEvent,
  type AssistantSuggestions,
  type Page,
} from '@app/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiRequestError } from '../../shared/api/client.ts';

export const ASSISTANT = ['assistant'] as const;

export function useAssistantStatus() {
  return useQuery({
    queryKey: [...ASSISTANT, 'status'],
    queryFn: ({ signal }) =>
      api<AssistantStatus>('GET', '/api/assistant/status', undefined, signal),
  });
}

export function useSuggestions(projectId: string, enabled: boolean) {
  return useQuery({
    queryKey: [...ASSISTANT, 'suggestions', projectId],
    enabled,
    staleTime: 60_000,
    queryFn: ({ signal }) =>
      api<AssistantSuggestions>(
        'GET',
        `/api/assistant/suggestions?projectId=${encodeURIComponent(projectId)}`,
        undefined,
        signal,
      ),
  });
}

export function useChats(projectId: string) {
  return useInfiniteQuery({
    queryKey: [...ASSISTANT, 'chats', projectId],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ projectId, limit: '30' });
      if (pageParam) params.set('cursor', pageParam);
      return api<Page<AssistantChat>>('GET', `/api/assistant/chats?${params}`, undefined, signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}

export function usePinnedChats(projectId: string) {
  return useQuery({
    queryKey: [...ASSISTANT, 'chats', projectId, 'pinned'],
    queryFn: ({ signal }) =>
      api<{ items: AssistantChat[] }>(
        'GET',
        `/api/assistant/chats/pinned?projectId=${encodeURIComponent(projectId)}`,
        undefined,
        signal,
      ),
  });
}

export function useSetPinned() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; pinned: boolean }) =>
      api<AssistantChat>('PATCH', `/api/assistant/chats/${encodeURIComponent(v.id)}`, {
        pinned: v.pinned,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...ASSISTANT, 'chats'] }),
  });
}

export function useChat(id: string | undefined) {
  return useQuery({
    queryKey: [...ASSISTANT, 'chat', id],
    enabled: !!id,
    queryFn: ({ signal }) =>
      api<AssistantChatDetail>(
        'GET',
        `/api/assistant/chats/${encodeURIComponent(id!)}`,
        undefined,
        signal,
      ),
  });
}

export function useDeleteChat() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      api<void>('DELETE', `/api/assistant/chats/${encodeURIComponent(id)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: [...ASSISTANT, 'chats'] }),
  });
}

/** Splits an NDJSON byte stream into parsed lines. Pure, tested. */
export function ndjsonSplitter(onLine: (value: unknown) => void) {
  const decoder = new TextDecoder();
  let buffer = '';
  const flush = (final: boolean) => {
    const lines = buffer.split('\n');
    buffer = final ? '' : (lines.pop() ?? '');
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      try {
        onLine(JSON.parse(trimmed));
      } catch {
        /* a broken line is skipped, never shown */
      }
    }
  };
  return {
    push(chunk: Uint8Array) {
      buffer += decoder.decode(chunk, { stream: true });
      flush(false);
    },
    end() {
      buffer += decoder.decode();
      flush(true);
    },
  };
}

/**
 * Sends a message and calls `onEvent` for each stream event. HTTP errors (limits, not set up, rate limit)
 * reject with an ApiRequestError whose message is safe to show.
 */
export async function streamMessage(
  body: AssistantSendBody,
  signal: AbortSignal,
  onEvent: (event: AssistantStreamEvent) => void,
): Promise<void> {
  let res: Response;
  try {
    res = await fetch('/api/assistant/messages', {
      method: 'POST',
      credentials: 'same-origin',
      signal,
      headers: { [CSRF_HEADER]: CSRF_VALUE, 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') throw err;
    throw new ApiRequestError(0, 'network', 'Could not reach the server. Check your connection.');
  }
  if (!res.ok || !res.body) {
    const data = (await res.json().catch(() => null)) as ApiError | null;
    let message = data?.error?.message ?? res.statusText;
    if (res.status === 429) {
      const wait = res.headers.get('retry-after');
      message = `You can send 5 messages a minute.${wait ? ` Try again in ${wait} s.` : ''}`;
    }
    throw new ApiRequestError(res.status, data?.error?.code ?? 'internal', message);
  }
  const splitter = ndjsonSplitter((v) => onEvent(v as AssistantStreamEvent));
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    splitter.push(value);
  }
  splitter.end();
}
