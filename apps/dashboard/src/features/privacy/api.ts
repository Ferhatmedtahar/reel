import type { EraseResult } from '@app/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '../../shared/api/client.ts';
import { usePreferences } from '../preferences/api.ts';

/** True when the admin has "Hide people" on. Shared by every page that shows a person. */
export function useAnonymize(): boolean {
  return usePreferences().data?.anonymize_view === true;
}

export interface ErasePerson {
  projectId: string;
  userId?: string;
  anonId?: string;
}

/** Deletes one person's data. Only the counts come back. Refreshes the lists that showed them. */
export function useErasePerson() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: ErasePerson) => {
      const params = new URLSearchParams({ projectId: v.projectId });
      if (v.userId) params.set('userId', v.userId);
      if (v.anonId) params.set('anonId', v.anonId);
      return api<EraseResult>('DELETE', `/api/privacy/people?${params}`);
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['users'] });
      void qc.invalidateQueries({ queryKey: ['user'] });
      void qc.invalidateQueries({ queryKey: ['user-sessions'] });
      void qc.invalidateQueries({ queryKey: ['sessions'] });
    },
  });
}
