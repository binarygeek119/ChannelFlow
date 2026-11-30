import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, Paper, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useBackendUrl } from '@/store/settings/selectors';

type CbSettings = {
  enabled: boolean;
  baseUrl: string;
  apiToken: string;
  maxSyncResults: number;
  minYear: number | null;
  maxYear: number | null;
  decades: number[];
  brands: string[];
  tags: string[];
  excludeTags: string[];
  genres: string[];
  networks: string[];
  channelNames: string[];
  allowSpoof: boolean;
  allowFake: boolean;
  allowReal: boolean;
  allowAiEnhanced: boolean;
  allowLateNight: boolean;
  allowAdultRated: boolean;
  allowBanned: boolean;
};

export default function CommercialBrainzPage() {
  const backendUrl = useBackendUrl();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<CbSettings | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['commercialbrainz', backendUrl],
    queryFn: async () => {
      const res = await fetch(`${backendUrl}/api/commercialbrainz`);
      if (!res.ok) throw new Error('Failed to load');
      return (await res.json()) as { settings: CbSettings };
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (settings: CbSettings) => {
      const res = await fetch(`${backendUrl}/api/commercialbrainz`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()) as { settings: CbSettings };
    },
    onSuccess: (r) => {
      setMsg('Saved.');
      setDraft(r.settings);
      void qc.invalidateQueries({ queryKey: ['commercialbrainz'] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : String(e)),
  });

  const settings = draft ?? data?.settings;
  if (isLoading) return <Typography>Loading...</Typography>;
  if (isError || !settings) return <Alert severity="error">Failed to load CommercialBrainz settings.</Alert>;

  // Only connection fields are exposed for now. The saved object still carries
  // the remaining settings, so they are preserved until their UI is added.
  const update = (patch: Partial<CbSettings>) => setDraft({ ...settings, ...patch });

  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>CommercialBrainz</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Ad avail sync connection settings.
      </Typography>
      {msg && <Alert severity="info" sx={{ mb: 2 }}>{msg}</Alert>}
      <Paper sx={{ p: 2, maxWidth: 760 }}>
        <Stack gap={2}>
          <TextField
            label="Base URL"
            size="small"
            value={settings.baseUrl}
            onChange={(e) => update({ baseUrl: e.target.value })}
          />
          <TextField
            label="API Token"
            size="small"
            type="password"
            value={settings.apiToken}
            onChange={(e) => update({ apiToken: e.target.value })}
          />
          <Stack direction="row" gap={2}>
            <Button
              variant="contained"
              onClick={() => saveMutation.mutate(settings)}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}
