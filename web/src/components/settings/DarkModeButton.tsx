import { IconButton, Tooltip } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import type { IconButtonProps } from '@mui/material/IconButton';

export default function DarkModeButton({
  iconOnly: _iconOnly = false,
  ...props
}: { iconOnly?: boolean } & IconButtonProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  return (
    <Tooltip title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
      <IconButton {...props} color="inherit">
        {isDark ? '🌙' : '☀️'}
      </IconButton>
    </Tooltip>
  );
}
