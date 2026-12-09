import type { Page, SettingKey, SettingView } from '@app/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';

const KEY = ['settings'] as const;

export function useSettings() {
  return useQuery({
    queryKey: KEY,
    queryFn: ({ signal }) => api<Page<SettingView>>('GET', '/api/settings', undefined, signal),
  });
}

/** `null` clears the saved value (back to the default). Channels depend on settings, so they refetch too. */
export function useSaveSetting() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { key: SettingKey; value: string | number | boolean | null }) =>
      api<SettingView>('PUT', `/api/settings/${v.key}`, { value: v.value }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: KEY });
      void qc.invalidateQueries({ queryKey: ['alerts', 'channels'] });
    },
  });
}
