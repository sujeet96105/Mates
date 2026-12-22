import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Appearance } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  DEFAULT_MODE,
  DEFAULT_PRESET,
  isThemeMode,
  isThemePresetId,
  type ThemeMode,
  type ThemePresetId,
} from './presets';

export const THEME_STORAGE_KEY = 'billbuddy:theme';

export interface ThemeSettings {
  presetId: ThemePresetId;
  mode: ThemeMode;
  setPresetId: (id: ThemePresetId) => void;
  setMode: (mode: ThemeMode) => void;
}

const noop = () => {};

/** Default (no provider, e.g. in isolated tests): the original violet theme following the system. */
export const ThemeSettingsContext = createContext<ThemeSettings>({
  presetId: DEFAULT_PRESET,
  mode: DEFAULT_MODE,
  setPresetId: noop,
  setMode: noop,
});

export const useThemeSettings = () => useContext(ThemeSettingsContext);

/** Holds the user's color preset and light/dark choice, persisted in AsyncStorage. */
export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<{ presetId: ThemePresetId; mode: ThemeMode }>({
    presetId: DEFAULT_PRESET,
    mode: DEFAULT_MODE,
  });
  const [ready, setReady] = useState(false);
  const userChanged = useRef(false);

  useEffect(() => {
    let cancelled = false;
    AsyncStorage.getItem(THEME_STORAGE_KEY)
      .then(raw => {
        if (cancelled || !raw) return;
        const saved = JSON.parse(raw);
        setSettings(prev => ({
          presetId: isThemePresetId(saved?.presetId) ? saved.presetId : prev.presetId,
          mode: isThemeMode(saved?.mode) ? saved.mode : prev.mode,
        }));
      })
      .catch(() => {
        // corrupt or unavailable storage: keep defaults
      })
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Save only after the user changes something (not when the saved value is first loaded).
  useEffect(() => {
    if (!userChanged.current) return;
    AsyncStorage.setItem(THEME_STORAGE_KEY, JSON.stringify(settings)).catch(() => {});
  }, [settings]);

  // Also tells Android, so the navigation bar buttons and keyboard match the app and not only the phone.
  useEffect(() => {
    if (ready) Appearance.setColorScheme(settings.mode === 'system' ? null : settings.mode);
  }, [ready, settings.mode]);

  const setPresetId = useCallback((presetId: ThemePresetId) => {
    userChanged.current = true;
    setSettings(prev => ({ ...prev, presetId }));
  }, []);

  const setMode = useCallback((mode: ThemeMode) => {
    userChanged.current = true;
    setSettings(prev => ({ ...prev, mode }));
  }, []);

  const value = useMemo(
    () => ({ presetId: settings.presetId, mode: settings.mode, setPresetId, setMode }),
    [settings, setPresetId, setMode],
  );

  // Wait for the saved choice (a few ms) so the app doesn't flash the default colors first.
  if (!ready) return null;

  return <ThemeSettingsContext.Provider value={value}>{children}</ThemeSettingsContext.Provider>;
};
