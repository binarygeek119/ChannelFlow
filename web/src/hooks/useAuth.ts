import { useMutation, useQuery } from '@tanstack/react-query';
import { useBackendUrl } from '@/store/settings/selectors';

const TOKEN_KEY = 'tunarr_auth_token';

export function getAuthToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearAuthToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export function useAuthStatus() {
  const backendUrl = useBackendUrl();
  return useQuery({
    queryKey: ['auth-status', backendUrl],
    queryFn: async () => {
      const token = getAuthToken();
      const res = await fetch(`${backendUrl}/api/auth/status`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Failed to check auth status');
      return (await res.json()) as { authRequired: boolean; authenticated: boolean };
    },
    retry: false,
  });
}

export function useLogin() {
  const backendUrl = useBackendUrl();
  return useMutation({
    mutationFn: async (password: string) => {
      const res = await fetch(`${backendUrl}/api/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password }),
      });
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()) as { token: string };
    },
    onSuccess: (data) => {
      setAuthToken(data.token);
    },
  });
}

export function useLogout() {
  const backendUrl = useBackendUrl();
  return useMutation({
    mutationFn: async () => {
      const token = getAuthToken();
      await fetch(`${backendUrl}/api/auth/logout`, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      clearAuthToken();
    },
  });
}