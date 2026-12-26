import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import { useBackendUrl } from '@/store/settings/selectors';
import { useMediaSources } from '@/hooks/settingsHooks.ts';
import { useMediaSourceLibraries } from '@/hooks/media-sources/useMediaSourceLibraries.ts';

type WeatherSettings = {
  weatherstarVariant: 'ws4kp';
  source: 'auto' | 'us' | 'world';
  defaultLocation: string;
  units: 'us' | 'si';
  autoWide169: boolean;
  screens: string[];
  guideEnabled: boolean;
  guideBuildTime: string;
  musicMode: 'none' | 'musicPack' | 'mediaSource';
  musicPackId?: string;
  musicMediaSourceId?: string;
  musicLibraryId?: string;
  musicPath?: string;
};

type WeatherResponse = {
  settings: WeatherSettings;
  screens: string[];
};

async function fetchWeather(backendUrl: string): Promise<WeatherResponse> {
  const res = await fetch(`${backendUrl}/api/weather`);
  if (!res.ok) throw new Error('Failed to load weather settings');
  return (await res.json()) as WeatherResponse;
}

async function saveWeather(
  backendUrl: string,
  settings: WeatherSettings,
): Promise<WeatherResponse> {
  const res = await fetch(`${backendUrl}/api/weather`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (!res.ok) throw new Error('Failed to save weather settings');
  return (await res.json()) as WeatherResponse;
}

async function fetchForecast(
  backendUrl: string,
  location: string,
): Promise<unknown> {
  const res = await fetch(
    `${backendUrl}/api/weather/forecast?location=${encodeURIComponent(location)}`,
  );
  const data: unknown = await res.json();
  if (!res.ok)
    throw new Error(
      (data as { error?: string }).error ?? 'Failed to fetch forecast',
    );
  return data;
}

export default function WeatherPage() {
  const backendUrl = useBackendUrl();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<WeatherSettings | undefined>(undefined);
  const [msg, setMsg] = useState<string | undefined>(undefined);
  const [error, setError] = useState<string | undefined>(undefined);
  const [forecast, setForecast] = useState<string | undefined>(undefined);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['weather-settings', backendUrl],
    queryFn: () => fetchWeather(backendUrl),
  });
  const { data: musicPacksData } = useQuery({
    queryKey: ['music-packs', backendUrl],
    queryFn: async () => {
      const res = await fetch(`${backendUrl}/api/music-packs`);
      if (!res.ok) throw new Error('Failed to load music packs');
      const json: unknown = await res.json();
      return json as {
        packs: Array<{ id: string; name: string; trackCount: number }>;
      };
    },
  });
  useMediaSources();
  const selectedMediaSourceId =
    draft?.musicMediaSourceId ?? data?.settings?.musicMediaSourceId ?? '';
  useMediaSourceLibraries(selectedMediaSourceId, {
    enabled: !!selectedMediaSourceId,
  });

  const saveMutation = useMutation<WeatherResponse, Error, WeatherSettings>({
    mutationFn: (settings: WeatherSettings) =>
      saveWeather(backendUrl, settings),
    onSuccess: (saved: WeatherResponse) => {
      setError(undefined);
      setMsg('Saved.');
      setDraft(saved.settings);
      void queryClient.invalidateQueries({ queryKey: ['weather-settings'] });
    },
    onError: (e) => {
      setMsg(undefined);
      setError(e instanceof Error ? e.message : 'Failed to save');
    },
  });

  const forecastMutation = useMutation({
    mutationFn: (location: string) => fetchForecast(backendUrl, location),
    onSuccess: (data) => {
      setError(undefined);
      setForecast(JSON.stringify(data, null, 2));
    },
    onError: (e) => {
      setForecast(undefined);
      setError(e instanceof Error ? e.message : 'Failed to fetch forecast');
    },
  });

  const settings = draft ?? data?.settings;
  if (isLoading) return <Typography>Loading...</Typography>;
  if (isError || !settings)
    return <Alert severity="error">Failed to load weather settings.</Alert>;

  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>
        Weather
      </Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        WeatherStar look, weather source, default location, units, and screens.
      </Typography>

      {msg && (
        <Alert severity="success" sx={{ mb: 2 }}>
          {msg}
        </Alert>
      )}
      {error && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error}
        </Alert>
      )}

      <Paper sx={{ p: 2, maxWidth: 720 }}>
        <Stack gap={2}>
          <TextField
            select
            label="WeatherStar Variant"
            size="small"
            value={settings.weatherstarVariant}
            onChange={(e) =>
              setDraft({
                ...settings,
                weatherstarVariant: e.target
                  .value as WeatherSettings['weatherstarVariant'],
              })
            }
          >
            <MenuItem value="ws4kp">WeatherStar 4000+</MenuItem>
          </TextField>

          <TextField
            select
            label="Source"
            size="small"
            value={settings.source}
            onChange={(e) =>
              setDraft({
                ...settings,
                source: e.target.value as WeatherSettings['source'],
              })
            }
          >
            <MenuItem value="auto">Auto</MenuItem>
            <MenuItem value="us">US (NOAA)</MenuItem>
            <MenuItem value="world">World (Open-Meteo)</MenuItem>
          </TextField>

          <TextField
            label="Default Location"
            size="small"
            value={settings.defaultLocation}
            onChange={(e) =>
              setDraft({ ...settings, defaultLocation: e.target.value })
            }
            placeholder="ZIP, city, or lat,lon"
          />

          <TextField
            select
            label="Units"
            size="small"
            value={settings.units}
            onChange={(e) =>
              setDraft({
                ...settings,
                units: e.target.value as WeatherSettings['units'],
              })
            }
          >
            <MenuItem value="us">US (°F, mph)</MenuItem>
            <MenuItem value="si">SI (°C, km/h)</MenuItem>
          </TextField>

          <FormControlLabel
            control={
              <Checkbox
                checked={settings.autoWide169}
                onChange={(e) =>
                  setDraft({ ...settings, autoWide169: e.target.checked })
                }
              />
            }
            label="Auto wide 16:9"
          />
          <FormControlLabel
            control={
              <Checkbox
                checked={settings.guideEnabled}
                onChange={(e) =>
                  setDraft({ ...settings, guideEnabled: e.target.checked })
                }
              />
            }
            label="Guide enabled"
          />
          <TextField
            label="Guide Build Time"
            size="small"
            value={settings.guideBuildTime}
            onChange={(e) =>
              setDraft({ ...settings, guideBuildTime: e.target.value })
            }
            placeholder="00:05"
            sx={{ width: 160 }}
          />

          <TextField
            select
            label="Background Music"
            size="small"
            value={settings.musicMode ?? 'none'}
            onChange={(e) =>
              setDraft({
                ...settings,
                musicMode: e.target.value as WeatherSettings['musicMode'],
              })
            }
          >
            <MenuItem value="none">None</MenuItem>
            <MenuItem value="musicPack">Background Music Pack</MenuItem>
            <MenuItem value="mediaSource">Local Path</MenuItem>
          </TextField>
          {settings.musicMode === 'musicPack' && (
            <TextField
              select
              label="Music Pack"
              size="small"
              value={settings.musicPackId ?? ''}
              onChange={(e) =>
                setDraft({ ...settings, musicPackId: e.target.value })
              }
              helperText="Only installed packs are shown. Manage in Settings > Music Packs."
            >
              {(musicPacksData?.packs ?? [])
                .filter((p) => p.trackCount > 0)
                .map((p) => (
                  <MenuItem key={p.id} value={p.id}>
                    {p.name} ({p.trackCount} tracks)
                  </MenuItem>
                ))}
              {(musicPacksData?.packs ?? []).filter((p) => p.trackCount > 0)
                .length === 0 && (
                <MenuItem value="" disabled>
                  No installed music packs
                </MenuItem>
              )}
            </TextField>
          )}
          {settings.musicMode === 'mediaSource' && (
            <TextField
              label="Music Path"
              size="small"
              value={settings.musicPath ?? ''}
              onChange={(e) =>
                setDraft({ ...settings, musicPath: e.target.value })
              }
              helperText="Local audio file or directory path."
            />
          )}
          <Stack direction="row" gap={2}>
            <Button
              variant="contained"
              onClick={() => saveMutation.mutate(settings)}
              disabled={saveMutation.isPending}
            >
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
            <Button
              variant="outlined"
              onClick={() => forecastMutation.mutate(settings.defaultLocation)}
              disabled={
                forecastMutation.isPending || !settings.defaultLocation.trim()
              }
            >
              {forecastMutation.isPending ? 'Loading...' : 'Fetch Forecast'}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {forecast && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>
            Forecast
          </Typography>
          <Paper
            sx={{
              p: 2,
              bgcolor: '#111',
              color: '#0f0',
              maxHeight: 320,
              overflow: 'auto',
            }}
          >
            <pre style={{ margin: 0, fontSize: 12, whiteSpace: 'pre-wrap' }}>
              {forecast}
            </pre>
          </Paper>
        </Box>
      )}
    </Box>
  );
}
