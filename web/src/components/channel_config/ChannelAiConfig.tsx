import { useMutation } from '@tanstack/react-query';
import type { SaveableChannel } from '@tunarr/types';
import { Alert, Box, Button, Checkbox, FormControlLabel, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { Controller, useFormContext } from 'react-hook-form';
import { useBackendUrl } from '@/store/settings/selectors';

function csvToList(v: string): string[] {
  return v.split(',').map((s) => s.trim()).filter(Boolean);
}

function listToCsv(v: string[] | undefined): string {
  return (v ?? []).join(', ');
}

export default function ChannelAiConfig() {
  const { control, watch, getValues } = useFormContext<SaveableChannel>();
  const backendUrl = useBackendUrl();
  const channelId = watch('id' as any) ?? (getValues() as any).id;
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const buildMutation = useMutation({
    mutationFn: async () => {
      const id = (getValues() as any).id;
      const res = await fetch(`${backendUrl}/api/channels/${id}/ai/build`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({}),
      });
      const text = await res.text();
      let data: any = {};
      try { data = JSON.parse(text); } catch {}
      if (!res.ok) throw new Error(data.error ?? text);
      return data;
    },
    onSuccess: (data) => {
      setErr(null);
      setMsg(`AI schedule build started/completed: ${JSON.stringify(data)}`);
    },
    onError: (e) => {
      setMsg(null);
      setErr(e instanceof Error ? e.message : String(e));
    },
  });

  return (
    <Stack gap={2}>
      <Typography variant="body2" color="text.secondary">
        Manage this channel with AI. Configure scheduler rules and build programming using your configured AI provider.
      </Typography>
      {msg && <Alert severity="info">{msg}</Alert>}
      {err && <Alert severity="error">{err}</Alert>}

      <Controller
        control={control}
        name={'aiConfig.enabled' as any}
        render={({ field }) => (
          <FormControlLabel
            control={<Checkbox checked={!!field.value} onChange={(e) => field.onChange(e.target.checked)} />}
            label="Enable AI management for this channel"
          />
        )}
      />

      <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
        <Controller
          control={control}
          name={'aiConfig.horizonDays' as any}
          render={({ field }) => (
            <TextField label="Horizon (days)" type="number" size="small" value={field.value ?? 7} onChange={(e) => field.onChange(Number(e.target.value))} />
          )}
        />
        <Controller
          control={control}
          name={'aiConfig.slotMinutes' as any}
          render={({ field }) => (
            <TextField label="Slot Minutes" type="number" size="small" value={field.value ?? 30} onChange={(e) => field.onChange(Number(e.target.value))} />
          )}
        />
      </Stack>

      <Controller
        control={control}
        name={'aiConfig.kinds' as any}
        render={({ field }) => (
          <TextField label="Kinds (comma-separated)" size="small" value={listToCsv(field.value)} onChange={(e) => field.onChange(csvToList(e.target.value))} helperText="Example: movie, series, episode" />
        )}
      />
      <Controller
        control={control}
        name={'aiConfig.genres' as any}
        render={({ field }) => (
          <TextField label="Genres (comma-separated)" size="small" value={listToCsv(field.value)} onChange={(e) => field.onChange(csvToList(e.target.value))} />
        )}
      />
      <Controller
        control={control}
        name={'aiConfig.tags' as any}
        render={({ field }) => (
          <TextField label="Tags (comma-separated)" size="small" value={listToCsv(field.value)} onChange={(e) => field.onChange(csvToList(e.target.value))} />
        )}
      />
      <Controller
        control={control}
        name={'aiConfig.releaseYears' as any}
        render={({ field }) => (
          <TextField
            label="Release Years"
            size="small"
            value={field.value ?? ''}
            onChange={(e) => field.onChange(e.target.value)}
            helperText="Examples: 1987, 1988, 1989 or 1980-1990. Matches movie release year or first episode release year."
          />
        )}
      />

      <Controller
        control={control}
        name={'aiConfig.rerunDetection' as any}
        render={({ field }) => (
          <FormControlLabel control={<Checkbox checked={!!field.value} onChange={(e) => field.onChange(e.target.checked)} />} label="Rerun detection" />
        )}
      />
      <Controller
        control={control}
        name={'aiConfig.openSwimAlternation' as any}
        render={({ field }) => (
          <FormControlLabel control={<Checkbox checked={!!field.value} onChange={(e) => field.onChange(e.target.checked)} />} label="Open Swim alternation" />
        )}
      />

      <Box>
        <Button variant="contained" onClick={() => buildMutation.mutate()} disabled={buildMutation.isPending || !channelId}>
          {buildMutation.isPending ? 'Building...' : 'Build AI Schedule'}
        </Button>
      </Box>
    </Stack>
  );
}
