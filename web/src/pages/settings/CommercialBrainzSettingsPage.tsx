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

function split(s: string): string[] {
  return s.split(',').map((x) => x.trim()).filter(Boolean);
}

export default function CommercialBrainzPage() {
  const backendUrl = useBackendUrl();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<CbSettings | null>(null);
  const [brandsStr, setBrandsStr] = useState<string | null>(null);
  const [tagsStr, setTagsStr] = useState<string | null>(null);
  const [excludeTagsStr, setExcludeTagsStr] = useState<string | null>(null);
  const [genresStr, setGenresStr] = useState<string | null>(null);
  const [networksStr, setNetworksStr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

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
      setBrandsStr(r.settings.brands.join(', '));
      setTagsStr(r.settings.tags.join(', '));
      setExcludeTagsStr(r.settings.excludeTags.join(', '));
      setGenresStr(r.settings.genres.join(', '));
      setNetworksStr(r.settings.networks.join(', '));
      void qc.invalidateQueries({ queryKey: ['commercialbrainz'] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : String(e)),
  });

  const testMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${backendUrl}/api/commercialbrainz/test`);
      return (await res.json()) as { result: { ok: boolean; code: string; detail: string } };
    },
    onSuccess: (r) => setTestResult(`${r.result.ok ? 'OK' : 'FAIL'} [${r.result.code}]: ${r.result.detail}`),
    onError: (e) => setTestResult(e instanceof Error ? e.message : String(e)),
  });

  const settings = draft ?? data?.settings;
  if (isLoading) return <Typography>Loading...</Typography>;
  if (isError || !settings) return <Alert severity="error">Failed to load CommercialBrainz settings.</Alert>;

  const update = (patch: Partial<CbSettings>) => setDraft({ ...settings, ...patch });
  const bs = brandsStr ?? settings.brands.join(', ');
  const ts = tagsStr ?? settings.tags.join(', ');
  const es = excludeTagsStr ?? settings.excludeTags.join(', ');
  const gs = genresStr ?? settings.genres.join(', ');
  const ns = networksStr ?? settings.networks.join(', ');

  const buildPayload = (): CbSettings => ({
    ...settings,
    brands: split(bs),
    tags: split(ts),
    excludeTags: split(es),
    genres: split(gs),
    networks: split(ns),
  });

  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>CommercialBrainz</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Ad avail sync connection: server, API token, pool settings, and content filters.
      </Typography>
      {msg && <Alert severity="info" sx={{ mb: 2 }}>{msg}</Alert>}
      {testResult && <Alert severity={testResult.startsWith('OK') ? 'success' : 'warning'} sx={{ mb: 2 }}>{testResult}</Alert>}
      <Paper sx={{ p: 2, maxWidth: 760 }}>
        <Stack gap={2}>
          <FormControlLabel control={<Checkbox checked={settings.enabled} onChange={(e) => update({ enabled: e.target.checked })} />} label="Enabled" />
          <TextField label="Base URL" size="small" value={settings.baseUrl} onChange={(e) => update({ baseUrl: e.target.value })} />
          <TextField label="API Token" size="small" type="password" value={settings.apiToken} onChange={(e) => update({ apiToken: e.target.value })} />
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
            <TextField label="Max Sync Results" type="number" size="small" value={settings.maxSyncResults} onChange={(e) => update({ maxSyncResults: Number(e.target.value) })} sx={{ width: 180 }} />
            <TextField label="Min Year" type="number" size="small" value={settings.minYear ?? ''} onChange={(e) => update({ minYear: e.target.value === '' ? null : Number(e.target.value) })} sx={{ width: 140 }} />
            <TextField label="Max Year" type="number" size="small" value={settings.maxYear ?? ''} onChange={(e) => update({ maxYear: e.target.value === '' ? null : Number(e.target.value) })} sx={{ width: 140 }} />
          </Stack>
          <TextField label="Brands (comma)" size="small" value={bs} onChange={(e) => { setBrandsStr(e.target.value); }} />
          <TextField label="Tags (comma)" size="small" value={ts} onChange={(e) => { setTagsStr(e.target.value); }} />
          <TextField label="Exclude Tags (comma)" size="small" value={es} onChange={(e) => { setExcludeTagsStr(e.target.value); }} />
          <TextField label="Genres (comma)" size="small" value={gs} onChange={(e) => { setGenresStr(e.target.value); }} />
          <TextField label="Networks (comma)" size="small" value={ns} onChange={(e) => { setNetworksStr(e.target.value); }} />
          <Stack direction="row" gap={2}>
            <Button variant="contained" onClick={() => saveMutation.mutate(buildPayload())} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
            <Button variant="outlined" onClick={() => testMutation.mutate()} disabled={testMutation.isPending}>
              {testMutation.isPending ? 'Testing...' : 'Test Connection'}
            </Button>
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}
