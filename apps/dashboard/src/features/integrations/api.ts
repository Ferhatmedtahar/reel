import type { IntegrationsStatus } from '@app/shared';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';

/** Refreshed every 15 s so the OTLP counters on the page move while you watch. */
export function useIntegrations() {
  return useQuery({
    queryKey: ['integrations', 'status'],
    refetchInterval: 15_000,
    queryFn: ({ signal }) =>
      api<IntegrationsStatus>('GET', '/api/integrations/status', undefined, signal),
  });
}
