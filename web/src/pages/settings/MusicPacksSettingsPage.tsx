import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Chip,
  Paper,
  Stack,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useBackendUrl } from '@/store/settings/selectors';

type MusicPackStatus = {
  id: string;
  name: string;
  season: string;
  playsWhen: string;
  catalogVersion: string;
  installedVersion?: string | null;
  trackCount: number;
  status: string;
  error?: string | null;
  hasDriveFile: boolean;
  isActive: boolean;
  autoDownloadSkipped: boolean;
};

export default function MusicPacksSettingsPage() {
  const backendUrl = useBackendUrl();
  const qc = useQueryClient();
  const [msg, setMsg] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['music-packs', backendUrl],
    queryFn: async () => {
      const res = await fetch(`${backendUrl}/api/music-packs`);
      if (!res.ok) throw new Error('Failed to load music packs');
      return (await res.json()) as { packs: MusicPackStatus[] };
    },
  });

  const downloadMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${backendUrl}/api/music-packs/${encodeURIComponent(id)}/download`, { method: 'POST' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as any).error ?? 'Download failed');
      return body as { packs: MusicPackStatus[] };
    },
    onSuccess: () => {
      setMsg('Download started/completed.');
      void qc.invalidateQueries({ queryKey: ['music-packs'] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : String(e)),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${backendUrl}/api/music-packs/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as any).error ?? 'Delete failed');
      return body as { packs: MusicPackStatus[] };
    },
    onSuccess: () => {
      setMsg('Music pack removed.');
      void qc.invalidateQueries({ queryKey: ['music-packs'] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : String(e)),
  });

  const packs = data?.packs ?? [];

  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>Background Music Packs</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Download and manage background music packs used by ChannelFlow. The Anytime pack is downloaded automatically when missing unless you remove it.
      </Typography>
      {msg && <Alert severity="info" sx={{ mb: 2 }} onClose={() => setMsg(null)}>{msg}</Alert>}
      {isLoading && <Typography>Loading...</Typography>}
      {isError && <Alert severity="error">Failed to load music packs.</Alert>}
      <Stack gap={2}>
        {packs.map((p) => (
          <Paper key={p.id} sx={{ p: 2 }}>
            <Stack direction={{ xs: 'column', sm: 'row' }} justifyContent="space-between" gap={2}>
              <Box>
                <Stack direction="row" gap={1} alignItems="center" sx={{ mb: 0.5 }}>
                  <Typography variant="h6">{p.name}</Typography>
                  <Chip size="small" label={p.status} color={p.status === 'ready' ? 'success' : p.status === 'error' ? 'error' : 'default'} />
                  {p.isActive && <Chip size="small" label="active" color="primary" />}
                </Stack>
                <Typography variant="body2" color="text.secondary">{p.playsWhen}</Typography>
                <Typography variant="body2" color="text.secondary">
                  Tracks: {p.trackCount} · Catalog v{p.catalogVersion}{p.installedVersion ? ` · Installed v${p.installedVersion}` : ''}
                </Typography>
                {p.error && <Alert severity="error" sx={{ mt: 1 }}>{p.error}</Alert>}
              </Box>
              <Stack direction="row" gap={1} alignItems="center">
                <Button
                  variant="contained"
                  disabled={!p.hasDriveFile || downloadMut.isPending}
                  onClick={() => downloadMut.mutate(p.id)}
                >
                  {p.trackCount > 0 ? 'Update/Redownload' : 'Download'}
                </Button>
                <Button
                  variant="outlined"
                  color="error"
                  disabled={p.trackCount === 0 || deleteMut.isPending}
                  onClick={() => deleteMut.mutate(p.id)}
                >
                  Remove
                </Button>
              </Stack>
            </Stack>
          </Paper>
        ))}
      </Stack>
    </Box>
  );
}
