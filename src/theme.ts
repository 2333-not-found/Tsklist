import { alpha, createTheme, type Theme } from '@mui/material/styles';

export interface MdTokens {
  surfaceContainerLowest: string;
  surfaceContainerLow: string;
  surfaceContainer: string;
  surfaceContainerHigh: string;
  surfaceContainerHighest: string;
  outlineVariant: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiaryContainer: string;
  onTertiaryContainer: string;
}

declare module '@mui/material/styles' {
  interface Palette {
    md: MdTokens;
  }
  interface PaletteOptions {
    md?: MdTokens;
  }
}

const lightTokens: MdTokens = {
  surfaceContainerLowest: '#FFFFFF',
  surfaceContainerLow: '#F7F2FA',
  surfaceContainer: '#F3EDF7',
  surfaceContainerHigh: '#ECE6F0',
  surfaceContainerHighest: '#E6E0E9',
  outlineVariant: '#CAC4D0',
  secondaryContainer: '#E8DEF8',
  onSecondaryContainer: '#1D192B',
  tertiaryContainer: '#FFD8E4',
  onTertiaryContainer: '#31111D',
};

const darkTokens: MdTokens = {
  surfaceContainerLowest: '#0F0D13',
  surfaceContainerLow: '#1D1B20',
  surfaceContainer: '#211F26',
  surfaceContainerHigh: '#2B2930',
  surfaceContainerHighest: '#36343B',
  outlineVariant: '#49454F',
  secondaryContainer: '#4A4458',
  onSecondaryContainer: '#E8DEF8',
  tertiaryContainer: '#633B48',
  onTertiaryContainer: '#FFD8E4',
};

export function buildTheme(mode: 'light' | 'dark'): Theme {
  const dark = mode === 'dark';
  const tokens = dark ? darkTokens : lightTokens;
  const scrollThumb = dark ? 'rgba(230, 224, 233, 0.26)' : 'rgba(29, 27, 32, 0.24)';
  const scrollThumbHover = dark ? 'rgba(230, 224, 233, 0.45)' : 'rgba(29, 27, 32, 0.42)';

  const theme = createTheme({
    palette: {
      mode,
      primary: { main: dark ? '#D0BCFF' : '#6750A4', contrastText: dark ? '#381E72' : '#FFFFFF' },
      secondary: { main: dark ? '#CCC2DC' : '#625B71' },
      error: { main: dark ? '#F2B8B5' : '#B3261E' },
      background: { default: dark ? '#141218' : '#FEF7FF', paper: dark ? '#141218' : '#FEF7FF' },
      text: { primary: dark ? '#E6E0E9' : '#1D1B20', secondary: dark ? '#CAC4D0' : '#49454F' },
      divider: tokens.outlineVariant,
      md: tokens,
    },
    shape: { borderRadius: 10 },
    typography: {
      fontFamily: ['Roboto', '"Noto Sans SC"', '"PingFang SC"', '"Microsoft YaHei"', 'sans-serif'].join(
        ',',
      ),
      h1: { fontSize: '2.25rem', fontWeight: 400 },
      h2: { fontSize: '1.75rem', fontWeight: 400 },
      h5: { fontWeight: 500 },
      h6: { fontWeight: 500, letterSpacing: 0.15 },
      button: { textTransform: 'none', fontWeight: 500 },
    },
    components: {
      MuiCssBaseline: {
        styleOverrides: {
          html: { height: '100%', colorScheme: dark ? 'dark' : 'light' },
          body: {
            backgroundColor: tokens.surfaceContainerLowest,
            backgroundImage: 'none',
            // 移动端只允许上下滚动：任何超出视口的横向内容都不撑开页面
            maxWidth: '100%',
            overflowX: 'clip',
          },
          '*': { scrollbarWidth: 'thin', scrollbarColor: `${scrollThumb} transparent` },
          '*::-webkit-scrollbar': { width: 8, height: 8 },
          '*::-webkit-scrollbar-track': { background: 'transparent' },
          '*::-webkit-scrollbar-thumb': {
            background: scrollThumb,
            borderRadius: 999,
            border: '2px solid transparent',
            backgroundClip: 'content-box',
          },
          '*::-webkit-scrollbar-thumb:hover': { background: scrollThumbHover, backgroundClip: 'content-box' },
          '*::-webkit-scrollbar-corner': { background: 'transparent' },
          '#root': { minHeight: '100vh' },
          '::selection': { backgroundColor: alpha('#6750A4', 0.24) },
        },
      },
      MuiPaper: {
        defaultProps: { elevation: 0 },
        styleOverrides: { root: { backgroundImage: 'none' } },
      },
      MuiAppBar: {
        defaultProps: { elevation: 0, color: 'transparent' },
        styleOverrides: {
          root: ({ theme: t }) => ({
            backgroundColor: t.palette.background.default,
            borderBottom: `1px solid ${t.palette.md.outlineVariant}`,
          }),
        },
      },
      MuiButton: {
        defaultProps: { disableElevation: true },
        styleOverrides: {
          root: { borderRadius: 999, paddingInline: 20, minHeight: 40 },
        },
      },
      MuiIconButton: { styleOverrides: { root: { borderRadius: 999 } } },
      MuiListItemButton: {
        styleOverrides: {
          root: ({ theme: t }) => ({
            borderRadius: 999,
            paddingBlock: 10,
            '&.Mui-selected': {
              backgroundColor: t.palette.md.secondaryContainer,
              color: t.palette.md.onSecondaryContainer,
            },
            '&.Mui-selected:hover': {
              backgroundColor: alpha(t.palette.md.onSecondaryContainer, 0.12),
            },
          }),
        },
      },
      MuiChip: {
        styleOverrides: { root: { borderRadius: 6, fontWeight: 500 } },
      },
      MuiTextField: { defaultProps: { size: 'small' } },
      MuiOutlinedInput: {
        styleOverrides: { root: ({ theme: t }) => ({ borderRadius: 12, backgroundColor: t.palette.md.surfaceContainerLowest }) },
      },
      MuiDialog: { styleOverrides: { paper: { borderRadius: '20px', backgroundImage: 'none' } } },
      MuiDialogTitle: { styleOverrides: { root: { fontWeight: 500, paddingTop: 24 } } },
      MuiTooltip: {
        defaultProps: { arrow: true },
        styleOverrides: { tooltip: { fontSize: 12, borderRadius: 8 } },
      },
      MuiDivider: { styleOverrides: { root: ({ theme: t }) => ({ borderColor: t.palette.md.outlineVariant }) } },
      MuiSnackbar: { defaultProps: { anchorOrigin: { vertical: 'bottom', horizontal: 'center' } } },
    },
  });

  return theme;
}
