import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useBackendUrl } from '@/store/settings/selectors';

type PresetDto = {
  id: string;
  number: string;
  retro: string;
  modern: string;
  name: string;
  category: string;
  description: string;
  logo: string;
  exists: boolean;
};

type PresetsResponse = {
  mode: 'retro' | 'modern';
  presets: PresetDto[];
  note?: string;
};

async function fetchPresets(backendUrl: string, mode: 'retro' | 'modern'): Promise<PresetsResponse> {
  const res = await fetch(`${backendUrl}/api/presets?mode=${mode}`);
  if (!res.ok) {
    throw new Error('Failed to load presets');
  }
  return (await res.json()) as PresetsResponse;
}

async function createPresetChannel(
  backendUrl: string,
  id: string,
  mode: 'retro' | 'modern',
): Promise<{ id: string; name: string; number: number }> {
  const res = await fetch(`${backendUrl}/api/presets/${encodeURIComponent(id)}/create`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ mode }),
  });
  const data = (await res.json()) as { id?: string; name?: string; number?: number; error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? 'Failed to create channel');
  }
  return data as { id: string; name: string; number: number };
}

export default function PresetsPage() {
  const backendUrl = useBackendUrl();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'retro' | 'modern'>('retro');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const presetsQuery = useQuery({
    queryKey: ['presets', backendUrl, mode],
    queryFn: () => fetchPresets(backendUrl, mode),
  });

  const createMutation = useMutation({
    mutationFn: (id: string) => createPresetChannel(backendUrl, id, mode),
    onSuccess: (created) => {
      setError(null);
      setMsg(`Created ${created.name} (${created.number}).`);
      void queryClient.invalidateQueries({ queryKey: ['presets'] });
      void queryClient.invalidateQueries({ queryKey: ['getChannels'] });
    },
    onError: (e) => {
      setMsg(null);
      setError(e instanceof Error ? e.message : 'Failed to create channel');
    },
  });

  const presets = presetsQuery.data?.presets ?? [];

  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>
        Presets
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Ready-made channel templates. Create missing channels with one click.
      </Typography>

      <Stack direction="row" gap={2} sx={{ mb: 2 }} alignItems="center">
        <TextField
          select
          size="small"
          label="Numbering mode"
          value={mode}
          onChange={(e) => setMode(e.target.value as 'retro' | 'modern')}
          sx={{ width: 220 }}
        >
          <MenuItem value="retro">Retro (original)</MenuItem>
          <MenuItem value="modern">Modern (subchannels)</MenuItem>
        </TextField>
      </Stack>

      {msg && <Alert severity="success" sx={{ mb: 2 }}>{msg}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {presetsQuery.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>Failed to load presets.</Alert>
      )}

      <Paper sx={{ overflowX: 'auto' }}>
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Logo</TableCell>
              <TableCell>Number</TableCell>
              <TableCell>Name</TableCell>
              <TableCell>Category</TableCell>
              <TableCell>Description</TableCell>
              <TableCell>Status</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {presets.map((p) => (
              <TableRow key={p.id} hover>
                <TableCell>
                  <Box
                    component="img"
                    src={`${import.meta.env.BASE_URL.replace(/\/$/, '')}/${p.logo}`}
                    alt=""
                    sx={{ width: 48, height: 48, objectFit: 'contain' }}
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.visibility = 'hidden'; }}
                  />
                </TableCell>
                <TableCell>{p.number}</TableCell>
                <TableCell><strong>{p.name}</strong></TableCell>
                <TableCell>{p.category}</TableCell>
                <TableCell sx={{ fontSize: '0.85rem' }}>{p.description}</TableCell>
                <TableCell>{p.exists ? 'Exists' : 'Missing'}</TableCell>
                <TableCell>
                  {!p.exists && (
                    <Button
                      variant="contained"
                      size="small"
                      onClick={() => createMutation.mutate(p.id)}
                      disabled={createMutation.isPending}
                    >
                      Create
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
            {!presetsQuery.isLoading && presets.length === 0 && (
              <TableRow>
                <TableCell colSpan={7}>
                  <Typography variant="body2" color="text.secondary">No presets available.</Typography>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Paper>
    </Box>
  );
}
