import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useBackendUrl } from '@/store/settings/selectors';
import { useAuthStatus } from '@/hooks/useAuth';

export default function AppPasswordSettingsPage() {
  const backendUrl = useBackendUrl();
  const qc = useQueryClient();
  const { data: status } = useAuthStatus();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (nextPassword: string) => {
    const token = localStorage.getItem('tunarr_auth_token');
    const res = await fetch(`${backendUrl}/api/auth/password`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({
        currentPassword: status?.authRequired ? currentPassword : undefined,
        newPassword: nextPassword,
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      try {
        const data = JSON.parse(text) as { error?: string };
        throw new Error(data.error ?? text);
      } catch (e) {
        if (e instanceof Error && e.message) throw e;
        throw new Error(text);
      }
    }
    return (await res.json()) as { authRequired: boolean };
  };

  const changeMutation = useMutation({
    mutationFn: async () => {
      if (!newPassword.trim()) throw new Error('New password is required');
      if (newPassword !== confirmPassword) throw new Error('Passwords do not match');
      return submit(newPassword);
    },
    onSuccess: () => {
      setError(null);
      setMsg('Password updated. You will need to log in again.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      void qc.invalidateQueries({ queryKey: ['auth-status'] });
    },
    onError: (e) => {
      setMsg(null);
      setError(e instanceof Error ? e.message : String(e));
    },
  });

  const removeMutation = useMutation({
    mutationFn: async () => {
      if (!status?.authRequired) throw new Error('No password is set');
      if (!currentPassword) throw new Error('Current password is required');
      return submit('');
    },
    onSuccess: () => {
      setError(null);
      setMsg('Password removed. The web UI is no longer password protected.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      void qc.invalidateQueries({ queryKey: ['auth-status'] });
    },
    onError: (e) => {
      setMsg(null);
      setError(e instanceof Error ? e.message : String(e));
    },
  });

  const busy = changeMutation.isPending || removeMutation.isPending;

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 1 }}>App Password</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Protect the web UI with a password. XMLTV, M3U, streams, and API endpoints remain open.
      </Typography>
      {msg && <Alert severity="info" sx={{ mb: 2 }}>{msg}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {status?.authRequired && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Password protection is currently enabled. Current password is required to change or remove it.
        </Alert>
      )}
      <Paper sx={{ p: 2, maxWidth: 560 }}>
        <Stack gap={2}>
          {status?.authRequired && (
            <TextField
              label="Current Password"
              type="password"
              size="small"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              autoComplete="current-password"
            />
          )}
          <TextField
            label={status?.authRequired ? 'New Password' : 'Password'}
            type="password"
            size="small"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            autoComplete="new-password"
          />
          <TextField
            label="Confirm New Password"
            type="password"
            size="small"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            autoComplete="new-password"
          />
          <Stack direction="row" gap={2}>
            <Button
              variant="contained"
              onClick={() => changeMutation.mutate()}
              disabled={busy}
            >
              {changeMutation.isPending
                ? 'Saving...'
                : status?.authRequired
                  ? 'Change Password'
                  : 'Set Password'}
            </Button>
            {status?.authRequired && (
              <Button
                variant="outlined"
                color="error"
                onClick={() => removeMutation.mutate()}
                disabled={busy}
              >
                {removeMutation.isPending ? 'Removing...' : 'Remove Password'}
              </Button>
            )}
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}