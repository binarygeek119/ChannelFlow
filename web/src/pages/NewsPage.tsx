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

type NewsFeed = { url: string; enabled: boolean };
type NewsSettings = {
  header: string;
  feeds: NewsFeed[];
  refreshMinutes: number;
  articleCount: number;
  ttsVoice: string;
  ttsEngine: 'ai' | 'google';
  anchorIntro: string;
  anchorOutro: string;
  use24Hour: boolean;
  ttsEnabled: boolean;
  aiRewrite: boolean;
  showHeader: boolean;
  headlinesOnly: boolean;
  noMusic: boolean;
  bulletinEnabled: boolean;
  minimumNewStories: number;
  bulletinTimes: string;
  bulletinMarks: string[];
};

type Headline = { title: string; link: string; description: string; feed: string };

async function fetchNews(backendUrl: string): Promise<{ settings: NewsSettings }> {
  const res = await fetch(`${backendUrl}/api/news`);
  if (!res.ok) throw new Error('Failed to load news settings');
  return (await res.json()) as { settings: NewsSettings };
}

async function saveNews(backendUrl: string, settings: NewsSettings): Promise<{ settings: NewsSettings }> {
  const res = await fetch(`${backendUrl}/api/news`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (!res.ok) throw new Error('Failed to save news settings');
  return (await res.json()) as { settings: NewsSettings };
}

async function fetchHeadlines(backendUrl: string): Promise<{ headlines: Headline[]; count: number }> {
  const res = await fetch(`${backendUrl}/api/news/headlines`);
  if (!res.ok) throw new Error('Failed to fetch headlines');
  return (await res.json()) as { headlines: Headline[]; count: number };
}

export default function NewsPage() {
  const backendUrl = useBackendUrl();
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<NewsSettings | null>(null);
  const [feedsText, setFeedsText] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { data, isLoading, isError } = useQuery({
    queryKey: ['news-settings', backendUrl],
    queryFn: () => fetchNews(backendUrl),
  });

  const headlinesQuery = useMutation({
    mutationFn: () => fetchHeadlines(backendUrl),
    onError: (e) => setError(e instanceof Error ? e.message : 'Failed to fetch headlines'),
  });

  const saveMutation = useMutation({
    mutationFn: (settings: NewsSettings) => saveNews(backendUrl, settings),
    onSuccess: (saved) => {
      setMsg('Saved.');
      setError(null);
      setDraft(saved.settings);
      setFeedsText(saved.settings.feeds.map((f) => f.url).join('\n'));
      void queryClient.invalidateQueries({ queryKey: ['news-settings'] });
    },
    onError: (e) => {
      setMsg(null);
      setError(e instanceof Error ? e.message : 'Failed to save');
    },
  });

  const settings = draft ?? data?.settings;
  const feedsToText = (feeds: NewsFeed[]) => feeds.map((f) => f.url).join('\n');
  const textToFeeds = (text: string): NewsFeed[] => text.split('\n').map((s) => s.trim()).filter(Boolean).map((url) => ({ url, enabled: true }));
  const currentFeedsText = feedsText ?? (settings ? feedsToText(settings.feeds) : '');

  if (isLoading) return <Typography>Loading...</Typography>;
  if (isError || !settings) return <Alert severity="error">Failed to load news settings.</Alert>;

  const update = (patch: Partial<NewsSettings>) => setDraft({ ...settings, ...patch });

  return (
    <Box>
      <Typography variant="h4" sx={{ mb: 1 }}>News (FlowWire)</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        RSS news channel settings, headline preview, and bulletin schedule.
      </Typography>

      {msg && <Alert severity="success" sx={{ mb: 2 }}>{msg}</Alert>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Paper sx={{ p: 2, maxWidth: 760 }}>
        <Stack gap={2}>
          <TextField label="Header" size="small" value={settings.header} onChange={(e) => update({ header: e.target.value })} />
          <Stack direction={{ xs: 'column', sm: 'row' }} gap={2}>
            <TextField label="Article Count" type="number" size="small" value={settings.articleCount} onChange={(e) => update({ articleCount: Number(e.target.value) })} sx={{ width: 160 }} />
            <TextField label="Refresh (min)" type="number" size="small" value={settings.refreshMinutes} onChange={(e) => update({ refreshMinutes: Number(e.target.value) })} sx={{ width: 160 }} />
            <TextField label="Min New Stories" type="number" size="small" value={settings.minimumNewStories} onChange={(e) => update({ minimumNewStories: Number(e.target.value) })} sx={{ width: 160 }} />
          </Stack>
          <TextField label="TTS Voice" size="small" value={settings.ttsVoice} onChange={(e) => update({ ttsVoice: e.target.value })} />
          <TextField label="TTS Engine" size="small" value={settings.ttsEngine} onChange={(e) => update({ ttsEngine: e.target.value as 'ai' | 'google' })} helperText="ai or google" />
          <TextField label="Anchor Intro" size="small" multiline minRows={2} value={settings.anchorIntro} onChange={(e) => update({ anchorIntro: e.target.value })} />
          <TextField label="Anchor Outro" size="small" multiline minRows={2} value={settings.anchorOutro} onChange={(e) => update({ anchorOutro: e.target.value })} />
          <TextField label="Bulletin Times (comma-separated hours)" size="small" value={settings.bulletinTimes} onChange={(e) => update({ bulletinTimes: e.target.value })} />
          <Stack direction="row" gap={2} flexWrap="wrap">
            <FormControlLabel control={<Checkbox checked={settings.bulletinEnabled} onChange={(e) => update({ bulletinEnabled: e.target.checked })} />} label="Bulletin Enabled" />
            <FormControlLabel control={<Checkbox checked={settings.ttsEnabled} onChange={(e) => update({ ttsEnabled: e.target.checked })} />} label="TTS Enabled" />
            <FormControlLabel control={<Checkbox checked={settings.aiRewrite} onChange={(e) => update({ aiRewrite: e.target.checked })} />} label="AI Rewrite" />
            <FormControlLabel control={<Checkbox checked={settings.showHeader} onChange={(e) => update({ showHeader: e.target.checked })} />} label="Show Header" />
            <FormControlLabel control={<Checkbox checked={settings.headlinesOnly} onChange={(e) => update({ headlinesOnly: e.target.checked })} />} label="Headlines Only" />
            <FormControlLabel control={<Checkbox checked={settings.noMusic} onChange={(e) => update({ noMusic: e.target.checked })} />} label="No Music" />
            <FormControlLabel control={<Checkbox checked={settings.use24Hour} onChange={(e) => update({ use24Hour: e.target.checked })} />} label="24-hour time" />
          </Stack>
          <TextField
            label="Feeds (one URL per line)"
            size="small"
            multiline
            minRows={4}
            value={currentFeedsText}
            onChange={(e) => {
              setFeedsText(e.target.value);
              update({ feeds: textToFeeds(e.target.value) });
            }}
          />
          <Stack direction="row" gap={2}>
            <Button variant="contained" onClick={() => saveMutation.mutate({ ...settings, feeds: textToFeeds(currentFeedsText) })} disabled={saveMutation.isPending}>
              {saveMutation.isPending ? 'Saving...' : 'Save'}
            </Button>
            <Button variant="outlined" onClick={() => headlinesQuery.mutate()} disabled={headlinesQuery.isPending}>
              {headlinesQuery.isPending ? 'Loading...' : 'Preview Headlines'}
            </Button>
          </Stack>
        </Stack>
      </Paper>

      {headlinesQuery.data && (
        <Box sx={{ mt: 2 }}>
          <Typography variant="h6" sx={{ mb: 1 }}>Headlines ({headlinesQuery.data.count})</Typography>
          <Paper sx={{ p: 2 }}>
            <Stack gap={1}>
              {headlinesQuery.data.headlines.map((h, i) => (
                <Box key={`${h.link}-${i}`}>
                  <Typography variant="body2"><strong>{h.title}</strong></Typography>
                  <Typography variant="caption" color="text.secondary">{h.feed}</Typography>
                </Box>
              ))}
            </Stack>
          </Paper>
        </Box>
      )}
    </Box>
  );
}
