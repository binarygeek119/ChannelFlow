import DiscordIcon from '@/assets/icon_clyde_black_RGB.svg?react';
import { Trans, useLingui } from '@lingui/react/macro';
import {
  ContentCopy,
  GitHub,
  HelpOutline,
  TextSnippet,
} from '@mui/icons-material';
import {
  Box,
  Divider,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  SvgIcon,
  Tooltip,
} from '@mui/material';
import { useId, useState } from 'react';
import { ShellIconButton, type ShellIconButtonVariant } from './shellLinks.ts';

export type HelpMenuVersion =
  | { state: 'loading' }
  | { state: 'error' }
  | { state: 'loaded'; tunarr: string; ffmpeg: string; etvNext?: string };

export type HelpMenuProps = {
  version: HelpMenuVersion;
  onCopyXmlTvUrl: () => void;
  onCopyM3uUrl: () => void;
  onCopyXmlTvLocalUrl?: () => void;
  onCopyXmlTvPublicUrl?: () => void;
  onCopyM3uLocalUrl?: () => void;
  onCopyM3uPublicUrl?: () => void;
  variant?: ShellIconButtonVariant;
};

const externalLinks = [
  { key: 'docs', href: 'https://tunarr.com/', icon: <TextSnippet /> },
  {
    key: 'github',
    href: 'https://github.com/binarygeek119/ChannelFlow',
    icon: <GitHub />,
  },
  {
    key: 'discord',
    href: 'https://discord.gg/svgSBYkEK5',
    icon: (
      <SvgIcon>
        <DiscordIcon />
      </SvgIcon>
    ),
  },
] as const;

export const HelpMenu = ({
  version,
  onCopyXmlTvUrl,
  onCopyM3uUrl,
  onCopyXmlTvLocalUrl,
  onCopyXmlTvPublicUrl,
  onCopyM3uLocalUrl,
  onCopyM3uPublicUrl,
  variant,
}: HelpMenuProps) => {
  const { t } = useLingui();
  const menuId = useId();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [submenuAnchor, setSubmenuAnchor] = useState<HTMLElement | null>(null);
  const [submenuType, setSubmenuType] = useState<'XMLTV' | 'M3U' | null>(null);
  const close = () => {
    setAnchor(null);
    setSubmenuAnchor(null);
    setSubmenuType(null);
  };

  const linkLabels = {
    docs: t`Documentation`,
    github: 'GitHub',
    discord: 'Discord',
  };

  return (
    <>
      <Tooltip title={t`Help and links`}>
        <ShellIconButton
          variant={variant}
          aria-label={t`Help and links`}
          aria-haspopup="menu"
          aria-controls={anchor ? menuId : undefined}
          aria-expanded={anchor ? 'true' : undefined}
          onClick={(e) => setAnchor(e.currentTarget)}
        >
          <HelpOutline />
        </ShellIconButton>
      </Tooltip>
      <Menu
        anchorEl={submenuAnchor}
        open={submenuType !== null && submenuAnchor !== null}
        onClose={() => {
          setSubmenuAnchor(null);
          setSubmenuType(null);
        }}
        anchorOrigin={{ vertical: 'top', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'left' }}
        slotProps={{ paper: { sx: { minWidth: 160 } } }}
      >
        <MenuItem
          onClick={() => {
            if (submenuType === 'XMLTV') {
              (onCopyXmlTvLocalUrl ?? onCopyXmlTvUrl)();
            } else if (submenuType === 'M3U') {
              (onCopyM3uLocalUrl ?? onCopyM3uUrl)();
            }
            close();
          }}
        >
          Local
        </MenuItem>
        <MenuItem
          onClick={() => {
            if (submenuType === 'XMLTV') {
              (onCopyXmlTvPublicUrl ?? onCopyXmlTvUrl)();
            } else if (submenuType === 'M3U') {
              (onCopyM3uPublicUrl ?? onCopyM3uUrl)();
            }
            close();
          }}
        >
          Public
        </MenuItem>
      </Menu>
      <Menu
        id={menuId}
        anchorEl={anchor}
        open={anchor !== null}
        onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        slotProps={{ paper: { sx: { minWidth: 240, mt: 1 } } }}
      >
        {(['XMLTV', 'M3U'] as const).map((type) => (
          <MenuItem
            key={type}
            onClick={(e) => {
              setSubmenuAnchor(e.currentTarget);
              setSubmenuType(type);
            }}
          >
            <ListItemIcon>
              <ContentCopy fontSize="small" />
            </ListItemIcon>
            <ListItemText>{type}</ListItemText>
          </MenuItem>
        ))}
        <Divider />
        {externalLinks.map((link) => (
          <MenuItem
            key={link.key}
            component="a"
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            onClick={close}
          >
            <ListItemIcon>{link.icon}</ListItemIcon>
            <ListItemText>{linkLabels[link.key]}</ListItemText>
          </MenuItem>
        ))}
        <Divider />
        <Box component="li" role="none" sx={{ px: 2, py: 0.75 }}>
          <ListItemText
            slotProps={{
              primary: { variant: 'mono', color: 'text.secondary' },
              secondary: { variant: 'mono' },
            }}
            primary={
              version.state === 'loaded' ? (
                `ChannelFlow ${version.tunarr}`
              ) : version.state === 'error' ? (
                <Trans>Version unknown</Trans>
              ) : (
                <Trans>Loading version…</Trans>
              )
            }
            secondary={
              version.state === 'loaded' ? (
                <>
                  <Box component="span" sx={{ display: 'block' }}>
                    <Trans>FFmpeg {version.ffmpeg}</Trans>
                  </Box>
                  {version.etvNext ? (
                    <Box component="span" sx={{ display: 'block' }}>
                      <Trans>ErsatzTV Next {version.etvNext}</Trans>
                    </Box>
                  ) : null}
                </>
              ) : undefined
            }
          />
        </Box>
      </Menu>
    </>
  );
};
