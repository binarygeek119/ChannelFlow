import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Divider,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useBackendUrl } from '@/store/settings/selectors';

type QuickPinConfig = {
  pinServerUrl: string;
  localUrl: string;
  publicUrl: string;
};

type PairResponse = {
  delivered: boolean;
  server: string;
};

async function fetchQuickPinConfig(backendUrl: string): Promise<QuickPinConfig> {
  const res = await fetch(`${backendUrl}/api/quickpin`);
  if (!res.ok) {
    throw new Error('Failed to load Quick Pin settings');
  }
  return (await res.json()) as QuickPinConfig;
}

async function saveQuickPinConfig(
  backendUrl: string,
  body: Partial<QuickPinConfig>,
): Promise<QuickPinConfig> {
  const res = await fetch(`${backendUrl}/api/quickpin`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error('Failed to save Quick Pin settings');
  }
  return (await res.json()) as QuickPinConfig;
}

async function pairQuickPin(backendUrl: string, pin: string): Promise<PairResponse> {
  const res = await fetch(`${backendUrl}/api/quickpin/pair`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ pin }),
  });
  const data = (await res.json()) as PairResponse | { error?: string };
  if (!res.ok) {
    throw new Error(('error' in data && data.error) || 'Failed to pair');
  }
  return data as PairResponse;
}

export default function QuickPinSettingsPage() {
  const backendUrl = useBackendUrl();
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ['quickpin-config', backendUrl],
    queryFn: () => fetchQuickPinConfig(backendUrl),
  });

  const [pin, setPin] = useState('');
  const [pairResult, setPairResult] = useState<string | null>(null);
  const [pairError, setPairError] = useState<string | null>(null);

  const saveMutation = useMutation({
    mutationFn: (body: Partial<QuickPinConfig>) => saveQuickPinConfig(backendUrl, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(['quickpin-config', backendUrl], saved);
    },
  });

  const pairMutation = useMutation({
    mutationFn: (pinValue: string) => pairQuickPin(backendUrl, pinValue),
    onSuccess: (result) => {
      setPairError(null);
      setPairResult(
        result.delivered
          ? `Delivered to app via ${result.server}`
          : `Sent to relay ${result.server}, but no app was waiting for that PIN`,
      );
      setPin('');
    },
    onError: (e) => {
      setPairResult(null);
      setPairError(e instanceof Error ? e.message : 'Failed to pair');
    },
  });

  const [draft, setDraft] = useState<QuickPinConfig | null>(null);
  const config = draft ?? data;

  if (isLoading) {
    return <Typography>Loading...</Typography>;
  }

  if (error || !config) {
    return <Alert severity="error">Failed to load Quick Pin settings.</Alert>;
  }

  return (
    <Box>
      <Stack direction="column" gap={3}>
        <Box>
          <Typography variant="h5" gutterBottom>
            Pair an app
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            On the ChannelFlow app, start pairing to get an 8-character PIN. Enter it here to
            deliver your Live TV URLs. URLs are encrypted with the PIN; the relay never sees
            plaintext URLs or keys.
          </Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={2} alignItems="flex-start">
            <TextField
              label="Pairing PIN"
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="XXXX-XXXX"
              inputProps={{ maxLength: 12 }}
              helperText="Shown on the app while it waits; case and dashes do not matter."
              size="small"
            />
            <Button
              variant="contained"
              onClick={() => pairMutation.mutate(pin)}
              disabled={pairMutation.isPending || pin.trim().length === 0}
            >
              {pairMutation.isPending ? 'Pairing...' : 'Pair app'}
            </Button>
          </Stack>
          {pairResult && <Alert severity="success" sx={{ mt: 2 }}>{pairResult}</Alert>}
          {pairError && <Alert severity="error" sx={{ mt: 2 }}>{pairError}</Alert>}
        </Box>

        <Divider />

        <Box>
          <Typography variant="h5" gutterBottom>
            Quick Pin settings
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Configure the relay and the Live TV URLs delivered to paired apps.
          </Typography>
          <Stack direction="column" gap={2} maxWidth={720}>
            <TextField
              label="Pin server"
              value={config.pinServerUrl}
              onChange={(e) => setDraft({ ...config, pinServerUrl: e.target.value })}
              helperText="Default: https://channelflow.duckdns.org"
              fullWidth
              size="small"
            />
            <TextField
              label="Local Live TV URL"
              value={config.localUrl}
              onChange={(e) => setDraft({ ...config, localUrl: e.target.value })}
              helperText="Base URL for this server on your local network, e.g. http://192.168.1.10:8000"
              fullWidth
              size="small"
            />
            <TextField
              label="Public Live TV URL"
              value={config.publicUrl}
              onChange={(e) => setDraft({ ...config, publicUrl: e.target.value })}
              helperText="Public/reverse-proxied base URL, if available"
              fullWidth
              size="small"
            />
            <Box>
              <Button
                variant="contained"
                onClick={() => saveMutation.mutate(config)}
                disabled={saveMutation.isPending}
              >
                {saveMutation.isPending ? 'Saving...' : 'Save'}
              </Button>
              {saveMutation.isSuccess && (
                <Typography variant="caption" color="success.main" sx={{ ml: 2 }}>
                  Saved
                </Typography>
              )}
              {saveMutation.isError && (
                <Typography variant="caption" color="error" sx={{ ml: 2 }}>
                  Failed to save
                </Typography>
              )}
            </Box>
          </Stack>
        </Box>
      </Stack>
    </Box>
  );
}
