import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Box, Button, FormControl, InputLabel, MenuItem, Paper, Select, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useBackendUrl } from '@/store/settings/selectors';

type OffAirSettings = {
  displayMode: 'slate_image' | 'color_bars' | 'static';
  slateVariant: 'usa' | 'international';
  audioMode: 'background_music' | 'white_noise' | 'silence' | 'beep_tone';
  musicSource: 'all_music_libraries' | 'named_library' | 'local_packs';
  musicLibraryName: string;
  musicLibraryId: string;
};

type OffAirResponse = {
  settings: OffAirSettings;
  custom_slates?: Record<string, string | null>;
};

export default function OffAirSettingsPage() {
  const backendUrl = useBackendUrl();
  const qc = useQueryClient();
  const [draft, setDraft] = useState<OffAirSettings | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [uploadVariant, setUploadVariant] = useState<'usa' | 'international'>('usa');

  const [previewNonce, setPreviewNonce] = useState(0);
  const { data, isLoading, isError } = useQuery({
    queryKey: ['offair', backendUrl],
    queryFn: async () => {
      const res = await fetch(`${backendUrl}/api/offair`);
      if (!res.ok) throw new Error('Failed to load');
      return (await res.json()) as OffAirResponse;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (settings: OffAirSettings) => {
      const res = await fetch(`${backendUrl}/api/offair`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(settings) });
      if (!res.ok) throw new Error(await res.text());
      return (await res.json()) as { settings: OffAirSettings };
    },
    onSuccess: (r) => { setMsg('Saved.'); setDraft(r.settings); void qc.invalidateQueries({ queryKey: ['offair'] }); },
    onError: (e) => setMsg(e instanceof Error ? e.message : String(e)),
  });

  const uploadMutation = useMutation({
    mutationFn: async (file: File) => {
      const res = await fetch(`${backendUrl}/api/offair/slates/${uploadVariant}`, {
        method: 'POST',
        headers: { 'content-type': file.type || 'application/octet-stream' },
        body: file,
      });
      if (!res.ok) throw new Error(await res.text());
      return await res.json();
    },
    onSuccess: () => {
      setMsg('Slate uploaded.');
      setPreviewNonce((n) => n + 1);
      void qc.invalidateQueries({ queryKey: ['offair'] });
    },
    onError: (e) => setMsg(e instanceof Error ? e.message : String(e)),
  });

  const settings = draft ?? data?.settings;
  if (isLoading) return <Typography>Loading...</Typography>;
  if (isError || !settings) return <Alert severity="error">Failed to load Off Air settings.</Alert>;
  const update = (p: Partial<OffAirSettings>) => setDraft({ ...settings, ...p });

  return (
    <Box>
      <Typography variant="h5" sx={{ mb: 1 }}>Off Air</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>What plays when a channel has no scheduled media, playback fails, or weather capture errors.</Typography>
      {msg && <Alert severity="info" sx={{ mb: 2 }}>{msg}</Alert>}
      <Paper sx={{ p: 2, maxWidth: 700 }}>
        <Stack gap={2}>
          <FormControl size="small"><InputLabel>Display Mode</InputLabel>
            <Select label="Display Mode" value={settings.displayMode} onChange={(e) => update({ displayMode: e.target.value as any })}>
              <MenuItem value="slate_image">Slate Image</MenuItem><MenuItem value="color_bars">Color Bars</MenuItem><MenuItem value="static">Static</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small"><InputLabel>Slate Variant</InputLabel>
            <Select label="Slate Variant" value={settings.slateVariant} onChange={(e) => update({ slateVariant: e.target.value as any })}>
              <MenuItem value="usa">USA</MenuItem><MenuItem value="international">International</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small"><InputLabel>Audio Mode</InputLabel>
            <Select label="Audio Mode" value={settings.audioMode} onChange={(e) => update({ audioMode: e.target.value as any })}>
              <MenuItem value="background_music">Background Music</MenuItem><MenuItem value="white_noise">White Noise</MenuItem><MenuItem value="silence">Silence</MenuItem><MenuItem value="beep_tone">Beep Tone</MenuItem>
            </Select>
          </FormControl>
          <FormControl size="small"><InputLabel>Music Source</InputLabel>
            <Select label="Music Source" value={settings.musicSource} onChange={(e) => update({ musicSource: e.target.value as any })}>
              <MenuItem value="all_music_libraries">All Music Libraries</MenuItem><MenuItem value="named_library">Named Library</MenuItem><MenuItem value="local_packs">Local Packs</MenuItem>
            </Select>
          </FormControl>
          {settings.musicSource === 'named_library' && <>
            <TextField label="Music Library Name" size="small" value={settings.musicLibraryName} onChange={(e) => update({ musicLibraryName: e.target.value })} />
            <TextField label="Music Library ID" size="small" value={settings.musicLibraryId} onChange={(e) => update({ musicLibraryId: e.target.value })} />
          </>}
          <Stack direction="row" gap={2}>
            <Button variant="contained" onClick={() => saveMutation.mutate(settings)} disabled={saveMutation.isPending}>Save</Button>
          </Stack>
          <Typography variant="subtitle1">Custom Slate Upload</Typography>
          <Stack direction="row" gap={2} alignItems="center">
            <FormControl size="small" sx={{ width: 180 }}><InputLabel>Variant</InputLabel>
              <Select label="Variant" value={uploadVariant} onChange={(e) => setUploadVariant(e.target.value as any)}>
                <MenuItem value="usa">USA</MenuItem><MenuItem value="international">International</MenuItem>
              </Select>
            </FormControl>
            <Button variant="outlined" component="label">Upload<input hidden type="file" accept="image/png,image/jpeg" onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadMutation.mutate(f); }} /></Button>
          </Stack>

          <Typography variant="subtitle1">Slate Preview</Typography>
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={2} sx={{ flexWrap: 'wrap' }}>
            {([
              { key: 'usa', label: 'USA', src: `${backendUrl}/api/offair/slates/usa/image?default=1&aspect=0` },
              { key: 'international', label: 'International', src: `${backendUrl}/api/offair/slates/international/image?default=1&aspect=0` },
              {
                key: 'custom',
                label: `Custom (${uploadVariant.toUpperCase()})`,
                src: data?.custom_slates?.[uploadVariant]
                  ? `${backendUrl}/api/offair/slates/${uploadVariant}/image?aspect=0&t=${previewNonce}`
                  : null,
              },
            ] as const).map((item) => (
              <Box key={item.key} sx={{ width: { xs: '100%', sm: 220 } }}>
                <Typography variant="caption" color="text.secondary">{item.label}</Typography>
                <Box
                  sx={{
                    mt: 0.5,
                    border: '1px solid',
                    borderColor: 'divider',
                    borderRadius: 1,
                    overflow: 'hidden',
                    bgcolor: 'background.default',
                    aspectRatio: '16 / 9',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  {item.src ? (
                    <Box
                      component="img"
                      src={item.src}
                      alt={item.label}
                      sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                  ) : (
                    <Typography variant="body2" color="text.secondary">No custom slate</Typography>
                  )}
                </Box>
              </Box>
            ))}
          </Stack>
        </Stack>
      </Paper>
    </Box>
  );
}
