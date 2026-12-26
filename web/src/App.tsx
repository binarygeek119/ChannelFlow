import { Trans } from '@lingui/react/macro';
import CssBaseline from '@mui/material/CssBaseline';
import useMediaQuery from '@mui/material/useMediaQuery';
import { Outlet, useRouterState } from '@tanstack/react-router';
import React from 'react';
import './App.css';
import { RouterLink } from './components/base/RouterLink.tsx';
import { FfmpegErrorAlert } from './components/settings/ffmpeg/FfmpegErrorAlert.tsx';
import { NewMediaSourceLibrariesPrompt } from './components/settings/media_source/NewMediaSourceLibrariesPrompt.tsx';
import { AppShellContainer } from './components/shell/AppShellContainer.tsx';
import { useQueryErrorSnackbar } from './hooks/useQueryErrorSnackbar.tsx';
import { useServerEventsSnackbar } from './hooks/useServerEvents.ts';
import { useVersion } from './hooks/useVersion.tsx';
import { useAuthStatus } from './hooks/useAuth';
import { useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';

const LoginPath = '/login';
export function Root({ children }: { children?: React.ReactNode }) {
  useServerEventsSnackbar();
  useQueryErrorSnackbar();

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
    <>
      <CssBaseline />
      <AppShellContainer>
        <FfmpegErrorAlert error={version?.ffmpegError} />
        {children ?? <Outlet />}
        <NewMediaSourceLibrariesPrompt />
      </AppShellContainer>
    </>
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
