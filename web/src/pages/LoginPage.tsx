import { Alert, Box, Button, Divider, Paper, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useLogin, useAuthStatus } from '@/hooks/useAuth';
import { useBackendUrl } from '@/store/settings/selectors';

export default function LoginPage() {
  const navigate = useNavigate();
  const backendUrl = useBackendUrl();
  const qc = useQueryClient();
  const [password, setPassword] = useState('');
  const [resetPin, setResetPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [resetMsg, setResetMsg] = useState<string | null>(null);
  const loginMutation = useLogin();
  const { data: status } = useAuthStatus();
  const shouldRedirect = !!status && (!status.authRequired || status.authenticated);

  const resetMutation = useMutation({
    mutationFn: async (pin: string) => {
      const res = await fetch(`${backendUrl}/api/auth/password/reset`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ pin }),
      });
      const text = await res.text();
      let data: { error?: string } = {};
      try {
        data = JSON.parse(text) as { error?: string };
      } catch {
        // ignore
      }
      if (!res.ok) throw new Error(data.error ?? text);
      return data;
    },
    onSuccess: async () => {
      setError(null);
      setResetMsg('Password removed. You can now access the web UI.');
      await qc.invalidateQueries({ queryKey: ['auth-status'] });
      void navigate({ to: '/' });
    },
    onError: (err) => {
      setResetMsg(null);
      setError(err instanceof Error ? err.message : 'Reset failed');
    },
  });

  const generateResetFileMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${backendUrl}/api/auth/password/reset-file`, {
        method: 'POST',
      });
      const text = await res.text();
      let data: { error?: string; path?: string } = {};
      try {
        data = JSON.parse(text) as { error?: string; path?: string };
      } catch {
        // ignore
      }
      if (!res.ok) throw new Error(data.error ?? text);
      return data as { path: string };
    },
    onSuccess: (data) => {
      setError(null);
      setResetMsg(`Reset PIN file created at ${data.path}. Open that local file on the server to get the PIN.`);
    },
    onError: (err) => {
      setResetMsg(null);
      setError(err instanceof Error ? err.message : 'Failed to generate reset PIN file');
    },
  });

  useEffect(() => {
    if (shouldRedirect) {
      void navigate({ to: '/' });
    }
  }, [navigate, shouldRedirect]);

  if (shouldRedirect) {
    return null;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMsg(null);
    loginMutation.mutate(password, {
      onSuccess: () => {
        void navigate({ to: '/' });
      },
      onError: (err) => {
        setError(err instanceof Error ? err.message : 'Login failed');
      },
    });
  };

  const handleReset = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setResetMsg(null);
    resetMutation.mutate(resetPin);
  };

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
      <Paper sx={{ p: 4, maxWidth: 440, width: '100%' }}>
        <Stack gap={2}>
          <Typography variant="h5" align="center">ChannelFlow</Typography>
          <Typography variant="body2" color="text.secondary" align="center">
            Enter your app password to continue
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
          {resetMsg && <Alert severity="success">{resetMsg}</Alert>}
          <form onSubmit={handleSubmit}>
            <Stack gap={2}>
              <TextField
                type="password"
                label="Password"
                fullWidth
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoFocus
              />
              <Button type="submit" variant="contained" fullWidth disabled={loginMutation.isPending}>
                {loginMutation.isPending ? 'Logging in...' : 'Login'}
              </Button>
            </Stack>
          </form>
          <Divider />
          <Typography variant="subtitle2">Forgot password?</Typography>
          <Typography variant="body2" color="text.secondary">
            Generate a reset PIN file on the server, then open that local file to read the PIN and enter it
            here. The PIN is never shown in the web UI or API.
          </Typography>
          <Button
            variant="outlined"
            fullWidth
            onClick={() => generateResetFileMutation.mutate()}
            disabled={generateResetFileMutation.isPending}
          >
            {generateResetFileMutation.isPending ? 'Generating...' : 'Generate Reset PIN File'}
          </Button>
          <form onSubmit={handleReset}>
            <Stack gap={2}>
              <TextField
                label="Reset PIN"
                fullWidth
                value={resetPin}
                onChange={(e) => setResetPin(e.target.value)}
                helperText="Read the PIN from the local file on the server."
              />
              <Button type="submit" variant="outlined" color="warning" fullWidth disabled={resetMutation.isPending}>
                {resetMutation.isPending ? 'Resetting...' : 'Reset Password With PIN'}
              </Button>
            </Stack>
          </form>
        </Stack>
      </Paper>
    </Box>
  );
}