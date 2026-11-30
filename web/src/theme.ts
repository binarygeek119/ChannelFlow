import { type PaletteOptions, createTheme } from '@mui/material';

// ChannelFlow v3 palette
const cf = {
  pageBg: '#101010',
  drawerBg: '#202020',
  cardBg: '#181818',
  border: '#2a2a2a',
  text: '#eeeeee',
  muted: '#9b9b9b',
  accent: '#e11d48',
  accentHover: '#fb7185',
  ok: '#22c55e',
  danger: '#ef4444',
};

const DarkTheme: PaletteOptions = {
  mode: 'dark',
  primary: {
    main: cf.accent,
    light: cf.accentHover,
    dark: '#be123c',
    contrastText: '#ffffff',
  },
  secondary: {
    main: cf.muted,
    light: '#b5b5b5',
    dark: '#6b7280',
    contrastText: '#101010',
  },
  background: {
    default: cf.pageBg,
    paper: cf.cardBg,
  },
  text: {
    primary: cf.text,
    secondary: cf.muted,
  },
  divider: cf.border,
  error: {
    main: cf.danger,
  },
  warning: {
    main: '#f59e0b',
  },
  info: {
    main: '#60a5fa',
  },
  success: {
    main: cf.ok,
  },
};

const LightTheme: PaletteOptions = {
  mode: 'light',
  primary: {
    main: cf.accent,
    light: cf.accentHover,
    dark: '#be123c',
    contrastText: '#ffffff',
  },
  secondary: {
    main: '#4b5563',
  },
  error: {
    main: cf.danger,
  },
  warning: {
    main: '#f59e0b',
  },
  info: {
    main: '#2563eb',
  },
  success: {
    main: '#16a34a',
  },
};

export const Theme = createTheme({
  colorSchemes: {
    dark: {
      palette: DarkTheme,
    },
    light: {
      palette: LightTheme,
    },
  },
  defaultColorScheme: 'dark',
  shape: {
    borderRadius: 8,
  },
  typography: {
    fontFamily: '"Noto Sans", "Segoe UI", system-ui, sans-serif',
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          scrollbarColor: `${cf.accent} #161616`,
        },
      },
    },
    MuiButton: {
      styleOverrides: {
        root: {
          textTransform: 'none',
          fontWeight: 600,
        },
      },
    },
    MuiAppBar: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
    MuiPaper: {
      styleOverrides: {
        root: {
          backgroundImage: 'none',
        },
      },
    },
  },
});
