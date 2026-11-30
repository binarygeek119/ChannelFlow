import { Box, Button, Paper, Stack, TextField, Typography, Alert } from '@mui/material';
import { useState } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { useLogin, useAuthStatus } from '@/hooks/useAuth';

export default function LoginPage() {
  const navigate = useNavigate();
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const loginMutation = useLogin();
  const { data: status } = useAuthStatus();

  // If auth is not required, redirect to home
  if (status && !status.authRequired) {
    void navigate({ to: '/' });
    return null;
  }

  // If already authenticated, redirect to home
  if (status?.authenticated) {
    void navigate({ to: '/' });
    return null;
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    loginMutation.mutate(password, {
      onSuccess: () => {
        void navigate({ to: '/' });
      },
      onError: (err) => {
        setError(err instanceof Error ? err.message : 'Login failed');
      },
    });
  };

  return (
    <Box sx={{ display: 'flex', justifyContent: 'center', alignItems: 'center', minHeight: '100vh' }}>
      <Paper sx={{ p: 4, maxWidth: 400, width: '100%' }}>
        <Stack gap={2}>
          <Typography variant="h5" align="center">ChannelFlow</Typography>
          <Typography variant="body2" color="text.secondary" align="center">
            Enter your app password to continue
          </Typography>
          {error && <Alert severity="error">{error}</Alert>}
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
        </Stack>
      </Paper>
    </Box>
  );
}