import { isEmpty, trimEnd } from 'lodash-es';
import useStore from '..';

export const useSettings = () => {
  return useStore(({ settings }) => settings);
};

export const useBackendUrl = () => {
  const { backendUri } = useSettings();
  const fallback =
    import.meta.env.DEV && isEmpty(backendUri)
      ? 'http://localhost:8000'
      : window.location.origin;
  return trimEnd((isEmpty(backendUri) ? fallback : backendUri).trim(), '/');
};

export const useChannelTableVisibilityModel = () =>
  useStore(({ settings }) => settings.ui.channelTableColumnModel);
