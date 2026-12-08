import {
  DEFAULT_PAGE_SIZE,
  type ApiTokenInfo,
  type AuditEntry,
  type AuthorizeParams,
  type ConsentInfo,
  type CreatedApiToken,
  type CreateTokenBody,
  type OAuthClientInfo,
  type Page,
  type RedirectTo,
} from '@app/shared';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';

const TOKENS = ['ai', 'tokens'] as const;
const CLIENTS = ['ai', 'clients'] as const;

export function useConsentInfo(params: AuthorizeParams | null) {
  return useQuery({
    queryKey: ['ai', 'consent', params],
    enabled: params !== null,
    retry: false,
    queryFn: ({ signal }) =>
      api<ConsentInfo>(
        'GET',
        `/api/oauth/consent-info?${new URLSearchParams(params as Record<string, string>)}`,
        undefined,
        signal,
      ),
  });
}

/** Approve or deny; either way the browser leaves for the AI tool's redirect URI. */
export function useDecide() {
  return useMutation({
    mutationFn: (d: { params: AuthorizeParams; projectIds: string[] | null }) =>
      d.projectIds
        ? api<RedirectTo>('POST', '/api/oauth/consent', {
            params: d.params,
            projectIds: d.projectIds,
          })
        : api<RedirectTo>('POST', '/api/oauth/deny', { params: d.params }),
    onSuccess: ({ redirectTo }) => window.location.assign(redirectTo),
  });
}

export function useTokens() {
  return useQuery({
    queryKey: TOKENS,
    queryFn: ({ signal }) =>
      api<{ items: ApiTokenInfo[] }>('GET', '/api/ai/tokens', undefined, signal),
  });
}

export function useCreateToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateTokenBody) => api<CreatedApiToken>('POST', '/api/ai/tokens', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: TOKENS }),
  });
}

export function useRevokeToken() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>('DELETE', `/api/ai/tokens/${encodeURIComponent(id)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: TOKENS }),
  });
}

export function useClients() {
  return useQuery({
    queryKey: CLIENTS,
    queryFn: ({ signal }) =>
      api<{ items: OAuthClientInfo[] }>('GET', '/api/ai/clients', undefined, signal),
  });
}

export function useDisconnectClient() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api<void>('DELETE', `/api/ai/clients/${encodeURIComponent(id)}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: CLIENTS }),
  });
}

export function useAudit() {
  return useInfiniteQuery({
    queryKey: ['ai', 'audit'],
    queryFn: ({ pageParam, signal }) => {
      const params = new URLSearchParams({ limit: String(DEFAULT_PAGE_SIZE) });
      if (pageParam) params.set('cursor', pageParam);
      return api<Page<AuditEntry>>('GET', `/api/ai/audit?${params}`, undefined, signal);
    },
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
}
