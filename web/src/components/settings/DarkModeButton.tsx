import { IconButton, Tooltip } from '@mui/material';
import Brightness4Icon from '@mui/material/icons/Brightness4';
import Brightness7Icon from '@mui/material/icons/Brightness7';
import { useTheme } from '@mui/material/styles';
import type { IconButtonProps } from '@mui/material/IconButton';

export default function DarkModeButton({
  _iconOnly = false,
  ...props
}: { iconOnly?: boolean } & IconButtonProps) {
  const theme = useTheme();
  const isDark = theme.palette.mode === 'dark';

  return (
    <Tooltip title={isDark ? 'Switch to light mode' : 'Switch to dark mode'}>
      <IconButton {...props} color="inherit">
        {isDark ? <Brightness7Icon /> : <Brightness4Icon />}
      </IconButton>
    </Tooltip>
  );
}
