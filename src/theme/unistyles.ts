import { StyleSheet } from 'react-native-unistyles';
import { Appearance } from 'react-native';
import {
  G,
  GLOW,
  GLOW_STRONG,
  GOLD,
  BLUE,
  AMBER,
  RED,
  DANGER,
  WARNING,
  DIVIDER,
  SEVERITY,
  spacing,
  radii,
  fonts,
  glass,
} from '../constants/tokens';

export const darkTheme = {
  colors: {
    G,
    GLOW,
    GLOW_STRONG,
    DARK: '#050505',
    SURFACE_ALT: '#0A0A0A',
    GLASS_BG: 'rgba(8,8,8,0.74)',
    GLASS_BORDER: 'rgba(255,255,255,0.09)',
    SURFACE: 'rgba(255,255,255,0.055)',
    LABEL: 'rgba(255,255,255,0.5)', // was 0.38: 3.4:1 on the dark ground, below the 4.5:1 minimum for small text
    MUTED: 'rgba(255,255,255,0.55)',
    SKELETON: 'rgba(255,255,255,0.14)',
    TEXT_PRIMARY: '#FFFFFF',
    TEXT_SECONDARY: '#A0A0A0',
    // Green for text and icons: lime reads well on dark surfaces.
    ACTION: '#6FD08A',
    ACTION_FILL: '#2E9E55',
    LIME_TINT: 'rgba(130,219,126,0.14)',
    LINE: 'rgba(255,255,255,0.09)',
    GOLD,
    BLUE,
    AMBER,
    RED,
    DANGER,
    WARNING,
    DIVIDER,
  },
  spacing,
  radii,
  fonts,
  glass,
  SEVERITY,
};

export const lightTheme = {
  colors: {
    G,
    GLOW,
    GLOW_STRONG,
    DARK: '#F6F6F2', // Warm ground, so white cards lift off the page
    SURFACE_ALT: '#FFFFFF',
    GLASS_BG: 'rgba(255,255,255,0.74)',
    GLASS_BORDER: 'rgba(0,0,0,0.09)',
    SURFACE: 'rgba(0,0,0,0.055)',
    LABEL: 'rgba(17,21,17,0.62)', // was 0.45: failed contrast on small text
    MUTED: 'rgba(17,21,17,0.68)',
    SKELETON: 'rgba(0,0,0,0.08)',
    TEXT_PRIMARY: '#111511',
    TEXT_SECONDARY: '#5D665F',
    // Lime fails contrast as text on light surfaces; use action green.
    ACTION: '#237A45',
    ACTION_FILL: '#237A45',
    LIME_TINT: '#EAF7E6',
    LINE: '#E6E8E2',
    GOLD,
    BLUE,
    AMBER,
    RED,
    DANGER,
    WARNING,
    DIVIDER: 'rgba(0,0,0,0.09)',
  },
  spacing,
  radii,
  fonts,
  glass: {
    ...glass,
    background: 'rgba(255,255,255,0.74)',
    border: 'rgba(0,0,0,0.09)',
    blurIntensity: 80,
  },
  SEVERITY,
};

export const appThemes = {
  light: lightTheme,
  dark: darkTheme,
};

const breakpoints = {
  phone: 0,
  tablet: 768,
  large: 1024,
};

type AppThemes = typeof appThemes;
type AppBreakpoints = typeof breakpoints;

declare module 'react-native-unistyles' {
  export interface UnistylesThemes extends AppThemes {}
  export interface UnistylesBreakpoints extends AppBreakpoints {}
}

StyleSheet.configure({
  breakpoints,
  themes: {
    light: lightTheme,
    dark: darkTheme,
  },
  settings: {
    adaptiveThemes: false,
    // Use OS appearance only at startup. Stored preference is applied async
    // in _layout.tsx after mount to avoid sync SecureStore crash (SIGABRT).
    initialTheme: (Appearance.getColorScheme() === 'light' ? 'light' : 'dark') as 'light' | 'dark',
  },
});
