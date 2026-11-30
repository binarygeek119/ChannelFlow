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

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (newPassword !== confirmPassword) {
        throw new Error('Passwords do not match');
      }
      const token = localStorage.getItem('tunarr_auth_token');
      const res = await fetch(`${backendUrl}/api/auth/password`, {
        method: 'PUT',
        headers: {
          'content-type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          currentPassword: status?.authenticated && status.authRequired ? currentPassword : undefined,
          newPassword,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return await res.json();
    },
    onSuccess: (data: any) => {
      setMsg(data.authRequired ? 'Password set. You will need to log in.' : 'Password removed.');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      void qc.invalidateQueries({ queryKey: ['auth-status'] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 1 }}>App Password</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Set a password to protect the web UI. Leave blank to remove password protection.
      </Typography>
      {msg && <Alert severity="info" sx={{ mb: 2 }}>{msg}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {status?.authRequired && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Password protection is currently enabled.
        </Alert>
      )}
      <Paper sx={{ p: 2, maxWidth: 500 }}>
        <Stack gap={2}>
          {status?.authRequired && (
            <TextField
              label="Current Password"
              type="password"
              size="small"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          )}
          <TextField
            label="New Password"
            type="password"
            size="small"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            helperText="Leave blank to remove password protection"
          />
          <TextField
            label="Confirm Password"
            type="password"
            size="small"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
          />
          <Button
            variant="contained"
            onClick={() => saveMutation.mutate()}
            disabled={saveMutation.isPending}
          >
            {saveMutation.isPending ? 'Saving...' : 'Save'}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}