import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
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

type AiProvider = {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  visionModel?: string | null;
  ttsModel?: string | null;
  ttsVoice?: string | null;
  temperature: number;
  enabled: boolean;
  priority: number;
  ollama: boolean;
};

type AiView = { providers: AiProvider[]; chosen?: string };

const emptyProvider: AiProvider = {
  id: '',
  name: '',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: 'gpt-4o-mini',
  temperature: 0.7,
  enabled: true,
  priority: 0,
  ollama: false,
};

async function fetchAi(backendUrl: string): Promise<AiView> {
  const res = await fetch(`${backendUrl}/api/ai`);
  if (!res.ok) throw new Error('Failed to load AI providers');
  return (await res.json()) as AiView;
}

export default function AiPage() {
  const backendUrl = useBackendUrl();
  const queryClient = useQueryClient();
  const [showForm, setShowForm] = useState(false);
  const [draft, setDraft] = useState<AiProvider>(emptyProvider);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testResult, setTestResult] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({ queryKey: ['ai-providers', backendUrl], queryFn: () => fetchAi(backendUrl) });

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ['ai-providers'] });

  const createMutation = useMutation({
    mutationFn: async (p: AiProvider) => {
      const res = await fetch(`${backendUrl}/api/ai/providers`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) });
      if (!res.ok) throw new Error(await res.text());
    },
    onSuccess: () => { setShowForm(false); setDraft(emptyProvider); setMsg('Provider added.'); setError(null); void invalidate(); },
    onError: (e) => setError(e instanceof Error ? e.message : String(e)),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => { await fetch(`${backendUrl}/api/ai/providers/${id}`, { method: 'DELETE' }); },
    onSuccess: () => { setMsg('Provider deleted.'); void invalidate(); },
  });

  const testDraftMutation = useMutation({
    mutationFn: async (p: AiProvider) => {
      const res = await fetch(`${backendUrl}/api/ai/test`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(p) });
      return (await res.json()) as { ok: boolean; detail: string };
    },
    onSuccess: (r) => setTestResult(r.ok ? `Test passed: ${r.detail}` : `Test failed: ${r.detail}`),
    onError: (e) => setTestResult(`Error: ${e instanceof Error ? e.message : String(e)}`),
  });

  const testProviderMutation = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`${backendUrl}/api/ai/providers/${id}/test`, { method: 'POST' });
      return (await res.json()) as { ok: boolean; detail: string };
    },
    onSuccess: (r) => setMsg(r.ok ? `Test passed: ${r.detail}` : `Test failed: ${r.detail}`),
  });

  const testAllMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch(`${backendUrl}/api/ai/test-all`, { method: 'POST' });
      return (await res.json()) as { ok: boolean; chosen: string | null; attempts: Array<{ name: string; ok: boolean; detail: string }> };
    },
    onSuccess: (r) => setMsg(r.ok ? `Failover OK, chosen: ${r.chosen ?? 'none'}` : `Failover failed: ${r.attempts.map(a => `${a.name}=${a.ok}`).join(', ')}`),
  });

  const providers = data?.providers ?? [];

  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>AI Providers</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Manage AI providers for scheduling and other features. Providers are tried in priority order.
      </Typography>

      <Stack direction="row" gap={1} sx={{ mb: 2 }}>
        <Button variant="contained" onClick={() => setShowForm((v) => !v)}>{showForm ? 'Cancel' : 'Add Provider'}</Button>
        <Button variant="outlined" onClick={() => testAllMutation.mutate()} disabled={testAllMutation.isPending}>
          {testAllMutation.isPending ? 'Testing...' : 'Test All'}
        </Button>
      </Stack>

      {msg && <Alert severity="info" sx={{ mb: 2 }}>{msg}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      {showForm && (
        <Paper sx={{ p: 2, mb: 2, maxWidth: 640 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>New Provider</Typography>
          <Stack gap={2}>
            <TextField label="Name" size="small" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            <TextField label="Base URL" size="small" value={draft.baseUrl} onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })} />
            <TextField label="API Key" size="small" type="password" value={draft.apiKey} onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })} />
            <TextField label="Model" size="small" value={draft.model} onChange={(e) => setDraft({ ...draft, model: e.target.value })} />
            <Stack direction="row" gap={2}>
              <TextField label="Temperature" type="number" size="small" value={draft.temperature} onChange={(e) => setDraft({ ...draft, temperature: Number(e.target.value) })} sx={{ width: 140 }} />
              <TextField label="Priority" type="number" size="small" value={draft.priority} onChange={(e) => setDraft({ ...draft, priority: Number(e.target.value) })} sx={{ width: 120 }} />
            </Stack>
            <FormControlLabel control={<Checkbox checked={draft.enabled} onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })} />} label="Enabled" />
            <Stack direction="row" gap={1}>
              <Button variant="contained" onClick={() => createMutation.mutate(draft)} disabled={createMutation.isPending}>Save</Button>
              <Button variant="outlined" onClick={() => testDraftMutation.mutate(draft)} disabled={testDraftMutation.isPending}>Test</Button>
            </Stack>
            {testResult && <Typography variant="body2">{testResult}</Typography>}
          </Stack>
        </Paper>
      )}

      {isLoading ? <Typography>Loading...</Typography> : isError ? <Alert severity="error">Failed to load AI providers.</Alert> : (
        <Paper sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead><TableRow><TableCell>Name</TableCell><TableCell>Base URL</TableCell><TableCell>Model</TableCell><TableCell>Enabled</TableCell><TableCell>Priority</TableCell><TableCell /></TableRow></TableHead>
            <TableBody>
              {providers.map((p) => (
                <TableRow key={p.id} hover>
                  <TableCell>{p.name}</TableCell>
                  <TableCell><code>{p.baseUrl}</code></TableCell>
                  <TableCell>{p.model}</TableCell>
                  <TableCell>{p.enabled ? 'ON' : 'OFF'}</TableCell>
                  <TableCell>{p.priority}</TableCell>
                  <TableCell>
                    <Stack direction="row" gap={1}>
                      <Button size="small" onClick={() => testProviderMutation.mutate(p.id)}>Test</Button>
                      <Button size="small" color="error" onClick={() => deleteMutation.mutate(p.id)}>Delete</Button>
                    </Stack>
                  </TableCell>
                </TableRow>
              ))}
              {providers.length === 0 && <TableRow><TableCell colSpan={6}><Typography variant="body2" color="text.secondary">No providers configured.</Typography></TableCell></TableRow>}
            </TableBody>
          </Table>
        </Paper>
      )}
    </Box>
  );
}
