import type { PreferenceKey, PreferenceValue, Preferences } from '@app/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';

export const PREFERENCES_KEY = ['preferences'] as const;

/** One of { key: 'theme', value: 'dark' } | { key: 'anonymize_view', value: true } | ... */
type SavePreference = {
  [K in PreferenceKey]: { key: K; value: PreferenceValue<K> };
}[PreferenceKey];

export function usePreferences() {
  return useQuery({
    queryKey: PREFERENCES_KEY,
    queryFn: ({ signal }) => api<Preferences>('GET', '/api/preferences', undefined, signal),
  });
}

/** Saves one preference. The cache updates immediately; a failed save rolls it back. */
export function useSavePreference() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: SavePreference) =>
      api<void>('PUT', `/api/preferences/${v.key}`, { value: v.value }),
    onMutate: async (v: SavePreference) => {
      await qc.cancelQueries({ queryKey: PREFERENCES_KEY });
      const previous = qc.getQueryData<Preferences>(PREFERENCES_KEY);
      qc.setQueryData<Preferences>(PREFERENCES_KEY, { ...previous, [v.key]: v.value });
      return { previous };
    },
    onError: (_err, _v, ctx) => qc.setQueryData(PREFERENCES_KEY, ctx?.previous),
  });
}
