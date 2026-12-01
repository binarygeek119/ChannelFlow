import { Trans, useLingui } from '@lingui/react/macro';
import { Box, LinearProgress, Paper, Tabs, Typography } from '@mui/material';
import { Outlet } from '@tanstack/react-router';
import { Suspense } from 'react';
import { RouterTabLink } from '../../components/base/RouterTabLink.tsx';

type Props = {
  currentTab?: string;
};

export function SettingsLayout({ currentTab = '/general' }: Props) {
  const { t } = useLingui();
  return (
    <Box>
      <Typography variant="h3" mb={2}>
        <Trans>Settings</Trans>
      </Typography>
      <Paper sx={{ p: [1, 2] }}>
        <Box sx={{ borderBottom: 1, borderColor: 'divider' }}>
          <Tabs
            value={currentTab}
            variant="scrollable"
            allowScrollButtonsMobile
            sx={{
              '& .MuiTabs-scrollButtons.Mui-disabled': {
                opacity: 0.2,
              },
            }}
          >
            <RouterTabLink
              label={t`General`}
              value="/general"
              to="/settings/general"
            />
            <RouterTabLink
              label={t`XMLTV`}
              value="/xmltv"
              to="/settings/xmltv"
            />
            <RouterTabLink
              label={t`FFMPEG`}
              value="/ffmpeg"
              to="/settings/ffmpeg"
            />
            <RouterTabLink
              label={t`Scanner`}
              value="/scanner"
              to="/settings/scanner"
            />
            <RouterTabLink
              label={t`Music Packs`}
              value="/music-packs"
              to="/settings/music-packs"
            />
            <RouterTabLink label={t`HDHR`} value="/hdhr" to="/settings/hdhr" />
            <RouterTabLink
              label={t`Features`}
              value="/features"
              to="/settings/features"
            />
            <RouterTabLink
              label={t`AI`}
              value="/ai"
              to="/settings/ai"
            />
            <RouterTabLink
              label={t`CommercialBrainz`}
              value="/commercialbrainz"
              to="/settings/commercialbrainz"
            />
            <RouterTabLink
              label={t`CommercialDetect`}
              value="/commercial-detect"
              to="/settings/commercial-detect"
            />
            <RouterTabLink
              label={t`Off Air`}
              value="/offair"
              to="/settings/offair"
            />
            <RouterTabLink
              label={t`App Password`}
              value="/apppassword"
              to="/settings/apppassword"
            />
          </Tabs>
        </Box>

        <Box sx={{ py: [1, 2] }}>
          <Suspense fallback={<LinearProgress />}>
            <Outlet />
          </Suspense>
        </Box>
      </Paper>
    </Box>
  );
}
