import {
  HelpMenu,
  type ShellIconButtonVariant,
} from '@/components/ui/patterns/AppShell';
import { useCopyToClipboardSync } from '@/hooks/useCopyToClipboard.ts';
import { useSystemSettings } from '@/hooks/useSystemSettings.ts';
import { useVersion } from '@/hooks/useVersion.tsx';
import { useSettings } from '@/store/settings/selectors.ts';
import { useLingui } from '@lingui/react/macro';
import { isEmpty } from 'lodash-es';
import { useMemo } from 'react';

export const HelpMenuContainer = ({
  variant,
}: {
  variant: ShellIconButtonVariant;
}) => {
  const { t } = useLingui();
  const { data: version, isPending, isError } = useVersion();
  const { data: systemSettings } = useSystemSettings();
  const settings = useSettings();
  const copy = useCopyToClipboardSync();

  const { localBase, publicBase } = useMemo(() => {
    const actualBackendUri = isEmpty(settings.backendUri)
      ? window.location.origin
      : settings.backendUri;
    const raw = systemSettings as
      | {
          server?: { localUrl?: string; publicUrl?: string };
          quickPin?: { localUrl?: string; publicUrl?: string };
        }
      | undefined;
    return {
      localBase:
        raw?.server?.localUrl || raw?.quickPin?.localUrl || actualBackendUri,
      publicBase:
        raw?.server?.publicUrl || raw?.quickPin?.publicUrl || actualBackendUri,
    };
  }, [settings.backendUri, systemSettings]);

  return (
    <HelpMenu
      variant={variant}
      version={
        isPending
          ? { state: 'loading' }
          : isError
            ? { state: 'error' }
            : {
                state: 'loaded',
                tunarr: version.tunarr,
                ffmpeg: version.ffmpeg,
                etvNext: version.etvNext,
              }
      }
      onCopyXmlTvUrl={() =>
        copy(`${localBase}/api/xmltv.xml`, t`Copied XMLTV URL to clipboard`)
      }
      onCopyM3uUrl={() =>
        copy(`${localBase}/api/channels.m3u`, t`Copied M3U URL to clipboard`)
      }
      onCopyXmlTvLocalUrl={() =>
        copy(
          `${localBase}/api/xmltv.xml`,
          `Copied XMLTV Local URL to clipboard`,
        )
      }
      onCopyXmlTvPublicUrl={() =>
        copy(
          `${publicBase}/api/xmltv.xml`,
          `Copied XMLTV Public URL to clipboard`,
        )
      }
      onCopyM3uLocalUrl={() =>
        copy(
          `${localBase}/api/channels.m3u`,
          `Copied M3U Local URL to clipboard`,
        )
      }
      onCopyM3uPublicUrl={() =>
        copy(
          `${publicBase}/api/channels.m3u`,
          `Copied M3U Public URL to clipboard`,
        )
      }
    />
  );
};
