import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, FormControl, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useBackendUrl } from '@/store/settings/selectors';

type EmergencySettings = {
  alertDisplay: 'off' | 'cutin' | 'ticker';
  cutinIntervalMinutes: number;
  cutinDurationSeconds: number;
  location: string;
  source: 'auto' | 'us' | 'world';
};

export default function EmergencySettingsPage() {
  const backendUrl = useBackendUrl();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<EmergencySettings | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['emergency', backendUrl],
    queryFn: async () => {
      const res = await fetch(`${backendUrl}/api/emergency`);
      if (!res.ok) throw new Error('Failed to load');
      return (await res.json()) as { settings: EmergencySettings };
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (settings: EmergencySettings) => {
      const res = await fetch(`${backendUrl}/api/emergency`, {
        method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()) as { settings: EmergencySettings };
    },
    onSuccess: (r) => { setMsg('Saved.'); setDraft(r.settings); void qc.invalidateQueries({ queryKey: ['emergency'] }); },
    onError: (e) => setMsg(e instanceof Error ? e.message : String(e)),
  });

  const testMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${backendUrl}/api/emergency/test`);
      return (await res.json()) as { result: { ok: boolean; detail: string } };
    },
    onSuccess: (r) => setTestResult((r.result.ok ? 'OK: ' : 'Off: ') + r.result.detail),
  });

  const settings = draft ?? data?.settings;
  if (isLoading) return <Typography>Loading...</Typography>;
  if (isError || !settings) return <Alert severity="error">Failed to load Emergency settings.</Alert>;
  const update = (p: Partial<EmergencySettings>) => setDraft({ ...settings, ...p });

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 1 }}>Emergency Broadcast System</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Weather-alert overlay: off, cut-in, or scrolling ticker.</Typography>
      {msg && <Alert severity="info" sx={{ mb: 2 }}>{msg}</Alert>}
      {testResult && <Alert severity="info" sx={{ mb: 2 }}>{testResult}</Alert>}
      <Paper sx={{ p: 2, maxWidth: 700 }}>
        <Stack gap={2}>
          <FormControl size="small">
            <InputLabel>Alert Display</InputLabel>
            <Select label="Alert Display" value={settings.alertDisplay} onChange={(e) => update({ alertDisplay: e.target.value as any })}>
              <MenuItem value="off">Off</MenuItem>
              <MenuItem value="cutin">Cut-in</MenuItem>
              <MenuItem value="ticker">Ticker</MenuItem>
            </Select>
          </FormControl>
          <TextField label="Location (ZIP, city, or lat,lon)" size="small" value={settings.location} onChange={(e) => update({ location: e.target.value })} />
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
            <TextField label="Cut-in Interval (min)" type="number" size="small" value={settings.cutinIntervalMinutes} onChange={(e) => update({ cutinIntervalMinutes: Number(e.target.value) })} sx={{ width: 200 }} />
            <TextField label="Cut-in Duration (sec)" type="number" size="small" value={settings.cutinDurationSeconds} onChange={(e) => update({ cutinDurationSeconds: Number(e.target.value) })} sx={{ width: 200 }} />
          </Stack>
          <FormControl size="small">
            <InputLabel>Source</InputLabel>
            <Select label="Source" value={settings.source} onChange={(e) => update({ source: e.target.value as any })}>
              <MenuItem value="auto">Auto</MenuItem>
              <MenuItem value="us">US</MenuItem>
              <MenuItem value="world">World</MenuItem>
            </Select>
          </FormControl>
          <Stack direction="row" gap={2}>
            <Button variant="contained" onClick={() => saveMutation.mutate(settings)} disabled={saveMutation.isPending}>Save</Button>
            <Button variant="outlined" onClick={() => testMutation.mutate()} disabled={testMutation.isPending}>Test</Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}
