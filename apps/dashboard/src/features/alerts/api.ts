import type {
  AlertChannel,
  AlertChannels,
  AlertDelivery,
  AlertRule,
  Page,
  UpdateAlertRuleBody,
} from '@app/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';

export function useAlertChannels() {
  return useQuery({
    queryKey: ['alerts', 'channels'],
    queryFn: ({ signal }) => api<AlertChannels>('GET', '/api/alerts/channels', undefined, signal),
  });
}

export function useAlertRules(projectId: string) {
  return useQuery({
    queryKey: ['alerts', 'rules', projectId],
    queryFn: ({ signal }) =>
      api<Page<AlertRule>>(
        'GET',
        `/api/alerts/rules?projectId=${encodeURIComponent(projectId)}`,
        undefined,
        signal,
      ),
  });
}

export function useUpdateRule(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { id: string; body: UpdateAlertRuleBody }) =>
      api<AlertRule>('PATCH', `/api/alerts/rules/${encodeURIComponent(v.id)}`, v.body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['alerts', 'rules', projectId] }),
  });
}

/** The latest deliveries: refreshed while the page is open so a retry going from pending to sent shows up. */
export function useDeliveries(projectId: string) {
  return useQuery({
    queryKey: ['alerts', 'deliveries', projectId],
    refetchInterval: 15_000,
    queryFn: ({ signal }) =>
      api<Page<AlertDelivery>>(
        'GET',
        `/api/alerts/deliveries?projectId=${encodeURIComponent(projectId)}&limit=20`,
        undefined,
        signal,
      ),
  });
}

export function useTestAlert() {
  return useMutation({
    mutationFn: (channel: AlertChannel) =>
      api<{ ok: true }>('POST', '/api/alerts/test', { channel }),
  });
}
