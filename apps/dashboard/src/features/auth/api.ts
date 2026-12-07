import type { AdminMe } from '@app/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, ApiRequestError } from '../../shared/api/client.ts';

export const ME_KEY = ['me'] as const;

/** `null` means "not signed in" (an answer), as opposed to an error (could not find out). */
export function useMe() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: async ({ signal }) => {
      try {
        return await api<AdminMe>('GET', '/api/auth/me', undefined, signal);
      } catch (err) {
        if (err instanceof ApiRequestError && err.status === 401) return null;
        throw err;
      }
    },
    retry: false,
    staleTime: 5 * 60_000,
  });
}

export function useLogin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (password: string) => api<AdminMe>('POST', '/api/auth/login', { password }),
    onSuccess: (admin) => qc.setQueryData(ME_KEY, admin),
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<void>('POST', '/api/auth/logout'),
    onSettled: () => {
      // Drop every cached answer: the next person to sign in must not see this one's data.
      qc.clear();
      qc.setQueryData(ME_KEY, null);
    },
  });
}
