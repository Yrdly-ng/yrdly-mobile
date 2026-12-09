import React,{ createContext,useContext,useMemo } from 'react';
import { useUnistyles,UnistylesRuntime } from 'react-native-unistyles';
import Colors from '../constants/Colors';
import { setStoredThemePreference } from '../lib/theme-preference';

export type ActiveTheme = 'light' | 'dark';

interface ThemeContextType {
  isDarkMode: boolean;
  toggleTheme: () => Promise<void>;
  activeTheme: ActiveTheme;
  colors: typeof Colors.light;
}

export const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Unistyles only re-renders a hook for values it reads, so read themeName through `rt`:
  // calling useUnistyles() without reading anything never re-rendered on a theme switch,
  // which left every useAppTheme() consumer (the tab bar among them) on the old theme.
  const { rt } = useUnistyles();

  const activeTheme: ActiveTheme = rt.themeName === 'light' ? 'light' : 'dark';
  const isDarkMode = activeTheme === 'dark';

  const toggleTheme = async () => {
    const nextTheme: ActiveTheme = isDarkMode ? 'light' : 'dark';
    UnistylesRuntime.setTheme(nextTheme);
    await setStoredThemePreference(nextTheme);
  };

  const colors = Colors[activeTheme];
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const value = useMemo(() => ({ isDarkMode, toggleTheme, activeTheme, colors }), [isDarkMode, activeTheme, colors]);

  return (
    <ThemeContext.Provider value={value}>
      {children}
    </ThemeContext.Provider>
  );
};

export const useAppTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useAppTheme must be used within a ThemeProvider');
  }
  return context;
};
