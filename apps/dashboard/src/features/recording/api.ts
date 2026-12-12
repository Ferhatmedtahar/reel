import type { RecordingConfig } from '@app/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';

const key = (projectId: string) => ['recording', projectId] as const;

export function useRecording(projectId: string) {
  return useQuery({
    queryKey: key(projectId),
    queryFn: ({ signal }) =>
      api<RecordingConfig>(
        'GET',
        `/api/projects/${encodeURIComponent(projectId)}/recording`,
        undefined,
        signal,
      ),
  });
}

/** Saves the whole config. The server returns it normalized, and that copy replaces the cached one. */
export function useSaveRecording(projectId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (config: RecordingConfig) =>
      api<RecordingConfig>(
        'PUT',
        `/api/projects/${encodeURIComponent(projectId)}/recording`,
        config,
      ),
    onSuccess: (saved) => qc.setQueryData(key(projectId), saved),
  });
}
