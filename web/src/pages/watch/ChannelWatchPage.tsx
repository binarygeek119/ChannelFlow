import { ChannelOptionsButton } from '@/components/channels/ChannelOptionsButton.tsx';
import { useChannelSuspense } from '@/hooks/useChannels.ts';
import { Route } from '@/routes/channels_/$channelId/watch.tsx';
import { Trans } from '@lingui/react/macro';
import { Box, Stack } from '@mui/material';
import Typography from '@mui/material/Typography';
import { useMemo, useState } from 'react';
import Breadcrumbs from '../../components/Breadcrumbs.tsx';
import Video from '../../components/Video.tsx';
import { TvGuide } from '../../components/guide/TvGuide.tsx';
import { roundCurrentTime } from '../../helpers/util.ts';

function weatherStarAppPath(channelName: string): string | null {
  const name = channelName.toLowerCase();
  if (!name.includes('weatherstar') && !name.includes('weather star')) return null;
  const variant = name.includes('3000') || name.includes('ws3') ? 'ws3kp' : 'ws4kp';
  const base = import.meta.env.BASE_URL || '/';
  return `${base.replace(/\/$/, '')}/weatherstar/${variant}/index.html`;
}

export default function ChannelWatchPage() {
  const { channelId } = Route.useParams();
  const { data: channel } = useChannelSuspense(channelId);
  // Unclear whether these need to be state values right now
  // TODO: We probably want common hooks pulled from the GuidePage
  // that install the useInterval, updaters to start/end time, etc.
  const [start] = useState(roundCurrentTime(15));
  const [end] = useState(start.add(2, 'hours'));
  const weatherStarPath = useMemo(
    () => (channel ? weatherStarAppPath(channel.name) : null),
    [channel],
  );

  return (
    channel && (
      <div>
        <Breadcrumbs />
        <Stack direction="row" spacing={1} sx={{ mb: 2 }}>
          <Typography variant="h4" sx={{ mb: 2, width: '100%' }}>
            <Trans>"{channel.name}" Live</Trans>
          </Typography>
          <ChannelOptionsButton
            channel={channel}
            hideItems={['duplicate', 'delete', 'watch']}
          />
        </Stack>
        {weatherStarPath ? (
          <Box
            component="iframe"
            src={weatherStarPath}
            title={channel.name}
            sx={{
              width: '100%',
              aspectRatio: '16 / 9',
              border: 0,
              borderRadius: 1,
              backgroundColor: 'black',
            }}
            allow="autoplay; fullscreen"
          />
        ) : (
          <Video channelId={channel.id} />
        )}
        <TvGuide channelId={channel.id} start={start} end={end} />
      </div>
    )
  );
}
