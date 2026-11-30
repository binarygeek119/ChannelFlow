import { Trans } from '@lingui/react/macro';
import { Alert, Box, Toolbar, useTheme } from '@mui/material';
import Container from '@mui/material/Container';
import CssBaseline from '@mui/material/CssBaseline';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Outlet, useRouterState } from '@tanstack/react-router';
import React from 'react';
import './App.css';
import { RouterButtonLink } from './components/base/RouterButtonLink.tsx';
import { RouterLink } from './components/base/RouterLink.tsx';
import { BottomNavBar } from './components/BottomNavBar.tsx';
import { Drawer } from './components/Drawer.tsx';
import { NewMediaSourceLibrariesPrompt } from './components/settings/media_source/NewMediaSourceLibrariesPrompt.tsx';
import { TopBar } from './components/TopBar.tsx';
import { useServerEventsSnackbar } from './hooks/useServerEvents.ts';
import { useIsDarkMode } from './hooks/useTunarrTheme.ts';
import { useVersion } from './hooks/useVersion.tsx';
import { useAuthStatus } from './hooks/useAuth';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';

const LoginPath = '/login';
export function Root({ children }: { children?: React.ReactNode }) {
  useServerEventsSnackbar();

  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const isLoginPage = pathname === LoginPath;
  const { data: authStatus } = useAuthStatus();

  useEffect(() => {
    if (!isLoginPage && authStatus?.authRequired && !authStatus?.authenticated) {
      void navigate({ to: LoginPath });
    }
  }, [authStatus, isLoginPage, navigate]);

  const authResolved = authStatus !== undefined;
  const isAuthenticated = authResolved && (!authStatus!.authRequired || authStatus!.authenticated);
  const { data: version } = useVersion({
    enabled: isAuthenticated,
  });

  const theme = useTheme();
  const darkMode = useIsDarkMode();

  const smallViewport = useMediaQuery(theme.breakpoints.down('sm'));

  // The login route is rendered under this root layout. Do not gate it behind
  // authentication, or the login form can never be reached.
  if (isLoginPage) {
    return <>{children ?? <Outlet />}</>;
  }

  // Wait for auth status before rendering
  if (authStatus === undefined) {
    return null;
  }

  // If auth is required and not authenticated, redirect to login
  if (authStatus.authRequired && !authStatus.authenticated) {
    return null;
  }

  return (
    <Box
      sx={{
        display: 'flex',
        backgroundColor: darkMode ? 'transparent' : '#f5fafc',
        minHeight: '100vh',
      }}
    >
      <CssBaseline />

      <TopBar />
      {!smallViewport ? <Drawer /> : <BottomNavBar />}
      <Box
        component="main"
        sx={{
          flexGrow: 1,
          // height: '100vh', // Uncommenting this breaks any use of scrollTo()
          // overflow: 'auto', // Commenting out to support position: sticky
        }}
      >
        <Toolbar />
        <Container
          disableGutters
          maxWidth="xl"
          sx={{
            mt: [2, 4],
            mb: ['56px', 4],
            px: [2, 5],
            pb: [4, undefined],
            maxWidth: { xs: '100vw', sm: 'calc(100vw - 240px)' },
            flexGrow: 1,
          }}
        >
          {version?.ffmpeg === 'unknown' ? (
            <Alert
              variant="filled"
              severity="error"
              sx={{ my: 2, display: 'flex', flexGrow: 1, width: '100%' }}
              action={
                <RouterButtonLink
                  to={'/settings/ffmpeg'}
                  size="small"
                  sx={{
                    color: 'inherit',
                  }}
                >
                  Fix
                </RouterButtonLink>
              }
            >
              <Trans>
                FFmpeg not found. For all features to work, we recommend
                installing FFmpeg 7.1+ or update your FFmpeg executable path in
                settings.
              </Trans>
            </Alert>
          ) : null}
          {children ?? <Outlet />}
          <NewMediaSourceLibrariesPrompt />
        </Container>
      </Box>
    </Box>
  );
}

export default function App() {
  return (
    <>
      <RouterLink to={'/channels'}>
        <Trans>Channels</Trans>
      </RouterLink>
    </>
  );
}
