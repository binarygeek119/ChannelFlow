import { Stack, Typography } from '@mui/material';

export function LogRollForm() {
  return (
    <Stack spacing={2}>
      <Typography variant="h6">Log Settings</Typography>
      <Typography variant="body2" color="text.secondary">
        Log configuration will be available in a future update.
      </Typography>
    </Stack>
  );
}
