import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useBackendUrl } from '@/store/settings/selectors';

type CommercialDetectSettings = {
  enabled: boolean;
  writeChaptersToFiles: boolean;
  applyToMovies: boolean;
  applyToTvShows: boolean;
  silenceDb: number;
  silenceMinSeconds: number;
  blackPixThreshold: number;
  blackPictureRatio: number;
  blackMinFrames: number;
  confidencePercent: number;
  minGapSeconds: number;
};

export default function CommercialDetectSettingsPage() {
  const backendUrl = useBackendUrl();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<CommercialDetectSettings | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['commercial-detect-settings', backendUrl],
    queryFn: async () => {
      const res = await fetch(`${backendUrl}/api/commercial-detect`);
      if (!res.ok) throw new Error('Failed to load');
      return (await res.json()) as { settings: CommercialDetectSettings };
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (settings: CommercialDetectSettings) => {
      const res = await fetch(`${backendUrl}/api/commercial-detect`, {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(settings),
      });
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()) as { settings: CommercialDetectSettings };
    },
    onSuccess: (r) => {
      setMsg('Saved.');
      setDraft(r.settings);
      void qc.invalidateQueries({ queryKey: ['commercial-detect-settings'] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : String(e)),
  });

  const settings = draft ?? data?.settings;
  if (isLoading) return <Typography>Loading...</Typography>;
  if (isError || !settings) return <Alert severity="error">Failed to load CommercialDetect settings.</Alert>;

  const update = (patch: Partial<CommercialDetectSettings>) => setDraft({ ...settings, ...patch });
  const num = (v: string, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  };

  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>CommercialDetect</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Detect commercial break spots in media using ffmpeg blackdetect/silencedetect and write chapter markers.
        Applies to movies and TV shows when enabled.
      </Typography>
      {msg && <Alert severity="info" sx={{ mb: 2 }}>{msg}</Alert>}
      <Paper sx={{ p: 2, maxWidth: 760 }}>
        <Stack gap={2}>
          <FormControlLabel control={<Checkbox checked={settings.enabled} onChange={(e) => update({ enabled: e.target.checked })} />} label="Enable commercial detection" />
          <FormControlLabel control={<Checkbox checked={settings.writeChaptersToFiles} onChange={(e) => update({ writeChaptersToFiles: e.target.checked })} />} label="Write chapter markers to files" />
          <FormControlLabel control={<Checkbox checked={settings.applyToMovies} onChange={(e) => update({ applyToMovies: e.target.checked })} />} label="Apply to movies" />
          <FormControlLabel control={<Checkbox checked={settings.applyToTvShows} onChange={(e) => update({ applyToTvShows: e.target.checked })} />} label="Apply to TV shows" />
          <TextField label="Silence dB" size="small" type="number" value={settings.silenceDb} onChange={(e) => update({ silenceDb: num(e.target.value, -40) })} />
          <TextField label="Silence Min Seconds" size="small" type="number" inputProps={{ step: 0.1 }} value={settings.silenceMinSeconds} onChange={(e) => update({ silenceMinSeconds: num(e.target.value, 0.3) })} />
          <TextField label="Black Pixel Threshold" size="small" type="number" inputProps={{ step: 0.01 }} value={settings.blackPixThreshold} onChange={(e) => update({ blackPixThreshold: num(e.target.value, 0.1) })} />
          <TextField label="Black Picture Ratio" size="small" type="number" inputProps={{ step: 0.01 }} value={settings.blackPictureRatio} onChange={(e) => update({ blackPictureRatio: num(e.target.value, 0.95) })} />
          <TextField label="Black Min Frames" size="small" type="number" value={settings.blackMinFrames} onChange={(e) => update({ blackMinFrames: Math.round(num(e.target.value, 6)) })} />
          <TextField label="Confidence Percent" size="small" type="number" value={settings.confidencePercent} onChange={(e) => update({ confidencePercent: Math.round(num(e.target.value, 70)) })} />
          <TextField label="Min Gap Seconds" size="small" type="number" value={settings.minGapSeconds} onChange={(e) => update({ minGapSeconds: Math.round(num(e.target.value, 480)) })} />
          <Button variant="contained" onClick={() => saveMutation.mutate(settings)} disabled={saveMutation.isPending}>
            {saveMutation.isPending ? 'Saving...' : 'Save'}
          </Button>
        </Stack>
      </Paper>
    </Box>
  );
}
