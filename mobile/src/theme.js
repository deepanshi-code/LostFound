import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { StyleSheet, useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Calm, photo-first palette (Airbnb / Apple feel): white space, refined greys, one brand blue.
// University look: royal blue on navy (like a student portal) as the brand colour with a gold accent, on white. Red/green are used only for Lost/Found status.
const light = {
  bg: '#FFFFFF',
  sky: ['#FFFFFF', '#FFFFFF', '#FFFFFF'], // page background (flat on purpose)
  surface: '#F7F7F7',     // inputs, skeletons, segmented control
  card: '#FFFFFF',
  raised: '#FFFFFF',      // selected segment
  border: '#DDDDDD',
  divider: '#EBEBEB',
  text: '#222222',
  muted: '#6A6A6A',
  faint: '#929292',
  primary: '#2F5BD8',
  primaryEnd: '#1E3A9E',  // brand gradient end
  primarySoft: '#EAF0FF',
  brand: ['#2D4FC4', '#1C2F78'], // royal blue band for headers and primary buttons
  gold: '#A8780F',
  goldSoft: '#FBF3DE',
  onPrimary: '#FFFFFF',
  line: '#C9D3F0',        // illustration strokes
  lost: '#C13515',
  lostSoft: '#FFF1EC',
  found: '#008A05',
  foundSoft: '#EBF7EC',
  warn: '#8F5A00',
  warnSoft: '#FFF6E5',
  danger: '#C13515',
  dangerSoft: '#FFF1EC',
  shadow: 'rgba(0, 0, 0, 0.08)',
  glass: 'rgba(255, 255, 255, 0.94)',
};

// Dark mode is deep navy (like a university portal), not plain black
const dark = {
  bg: '#0E1B3D',
  sky: ['#0E1B3D', '#0E1B3D', '#0E1B3D'],
  surface: '#1A2B57',
  card: '#13244B',
  raised: '#22356A',
  border: '#2C4178',
  divider: '#20325F',
  text: '#F4F6FC',
  muted: '#AEB8D2',
  faint: '#7886A8',
  primary: '#6E95FF',
  primaryEnd: '#3E6BF0',
  primarySoft: '#1D3168',
  brand: ['#2D4FC4', '#1C2F78'],
  gold: '#E6B84A',
  goldSoft: '#2B2414',
  onPrimary: '#FFFFFF',
  line: '#3A4566',
  lost: '#FF8A70',
  lostSoft: '#2D1A15',
  found: '#5FD068',
  foundSoft: '#14261A',
  warn: '#F0B85C',
  warnSoft: '#2A2213',
  danger: '#FF8A70',
  dangerSoft: '#2D1A15',
  shadow: 'rgba(0, 0, 0, 0.5)',
  glass: 'rgba(19, 36, 75, 0.94)',
};

// Plus Jakarta Sans, loaded in App.js. Custom fonts carry their own weight, so use fontFamily, not fontWeight.
export const font = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
  // Headings are bold sans-serif (portal style). The names are kept so existing styles still work.
  serif: 'PlusJakartaSans_800ExtraBold',
  serifSemi: 'PlusJakartaSans_700Bold',
  // Serif italic is kept only for quotes
  quote: 'SourceSerif4_600SemiBold',
};

// v2: everyone starts on the dark portal theme once, even if they picked Light before
const THEME_KEY = 'lf_theme_v2';
const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const system = useColorScheme();
  // Dark navy by default (portal look); people can still pick Light or System in Profile
  const [mode, setModeState] = useState('dark'); // 'system' | 'light' | 'dark'
  const [ready, setReady] = useState(false);

  useEffect(() => {
    AsyncStorage.getItem(THEME_KEY)
      .then((saved) => { if (['system', 'light', 'dark'].includes(saved)) setModeState(saved); })
      .catch(() => {})
      .finally(() => setReady(true));
  }, []);

  const setMode = useCallback((m) => {
    setModeState(m);
    AsyncStorage.setItem(THEME_KEY, m).catch(() => {});
  }, []);

  const isDark = (mode === 'system' ? system : mode) === 'dark';
  const value = useMemo(() => ({ mode, setMode, isDark, colors: isDark ? dark : light }), [mode, setMode, isDark]);

  // Avoid flashing the wrong theme while the saved choice loads
  if (!ready) return null;
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = () => useContext(ThemeContext);

// Define style factories at module level: const makeStyles = (c) => ({ ... })
// then inside a component: const s = useStyles(makeStyles);
export function useStyles(factory) {
  const { colors } = useTheme();
  return useMemo(() => StyleSheet.create(factory(colors)), [colors, factory]);
}

// Soft card shadow used across the app
export const softShadow = (c, y = 8, blur = 28) => ({ boxShadow: `0 ${y}px ${blur}px ${c.shadow}` });

// Pastel version of an accent colour (category tiles, thumbnails)
export const tint = (hex, isDark) => hex + (isDark ? '2E' : '1F');
