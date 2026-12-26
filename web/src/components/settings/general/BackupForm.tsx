import { Stack, Typography } from '@mui/material';

export function BackupForm() {
  return (
    <Stack spacing={2}>
      <Typography variant="h6">Backup Settings</Typography>
      <Typography variant="body2" color="text.secondary">
        Backup configuration will be available in a future update.
      </Typography>
    </Stack>
  );
}
