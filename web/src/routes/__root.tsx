import { Root } from '@/App';
import { TanStackRouterDevtools } from '@/dev/TanStackRouterDevtools';
import { ErrorPage } from '@/pages/ErrorPage';
import type { RouterContext } from '@/types/RouterContext';
import { Trans } from '@lingui/react/macro';
import { createRootRouteWithContext, redirect, isRedirect } from '@tanstack/react-router';
import { zodValidator } from '@tanstack/zod-adapter';
import { isNonEmptyString, search as tunarrSearch } from '@tunarr/shared/util';
import { isEmpty } from 'lodash-es';
import type { SearchRequest } from '@tunarr/types/schemas';
import { z } from 'zod/v4';
import { RouterLink } from '../components/base/RouterLink.tsx';
import type { RootSearchLocationSnapshot } from '../helpers/rootSearchSync.ts';
import { syncRootSearchState } from '../helpers/rootSearchSync.ts';
import { programSearchQueryOpts } from '../hooks/useProgramSearchQuery.ts';
import useStore from '../store/index.ts';

let previousRootSearchLocation: RootSearchLocationSnapshot | null = null;

const searchQuerySchema = z.object({
  query: z.string().optional().catch(undefined),
  fields: z.string().optional().catch(undefined),
});

export type RootSearchQueryParams = z.infer<typeof searchQuerySchema>;

export const Route = createRootRouteWithContext<RouterContext>()({
  validateSearch: zodValidator(searchQuerySchema),
  beforeLoad: async ({ location }) => {
    // Skip auth check for login page
    if (location.pathname === '/login') return;
    // Check if auth is required
    const token = localStorage.getItem('tunarr_auth_token');
    const settings = useStore.getState().settings;
    const backendUri = settings.backendUri || (import.meta.env.DEV ? 'http://localhost:8000' : window.location.origin);
    const baseUrl = (isEmpty(backendUri) ? window.location.origin : backendUri).replace(/\/$/, '');
    try {
      const res = await fetch(`${baseUrl}/api/auth/status`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (res.ok) {
        const data = (await res.json()) as { authRequired: boolean; authenticated: boolean };
        if (data.authRequired && !data.authenticated) {
          throw redirect({ to: '/login' });
        }
      }
    } catch (e) {
      if (isRedirect(e)) {
        throw e;
      }
      // Otherwise ignore (server might not be ready)
    }
  },
  loader: async ({
    context: { queryClient },
    location: { search, pathname },
  }) => {
    const parsed = search as RootSearchQueryParams;
    let result: ReturnType<typeof syncRootSearchState> | undefined;

    useStore.setState((s) => {
      result = syncRootSearchState(s, {
        pathname,
        query: parsed.query,
        fields: parsed.fields,
        previousLocation: previousRootSearchLocation,
      });
    });

    if (result) {
      previousRootSearchLocation = result.nextLocation;
    }

    if (!result?.searchRequest) {
      return;
    }

    await queryClient.prefetchInfiniteQuery(
      programSearchQueryOpts(undefined, undefined, result.searchRequest),
    );

    return {
      searchRequest: result.searchRequest,
    };
  },
  component: RootPage,
  notFoundComponent: () => (
    <div>
      <p>
        <Trans>Not found!</Trans>
      </p>
      <RouterLink to="/">
        <Trans>Go Home</Trans>
      </RouterLink>
    </div>
  ),
  errorComponent: ({ error, reset }) => {
    return (
      <Root>
        <ErrorPage error={error} resetRoute={reset} />
        <TanStackRouterDevtools />
      </Root>
    );
  },
});

function RootPage() {
  return (
    <>
      <Root />
      <TanStackRouterDevtools />
    </>
  );
}
