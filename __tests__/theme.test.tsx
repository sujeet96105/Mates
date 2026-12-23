import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { ThemeProvider, useThemeSettings, THEME_STORAGE_KEY } from '../src/theme/ThemeProvider';
import { useTheme } from '../src/theme/useTheme';
import { THEME_PRESETS, getPreset } from '../src/theme/presets';

let theme: ReturnType<typeof useTheme>;
let settings: ReturnType<typeof useThemeSettings>;
const Probe = () => {
  theme = useTheme();
  settings = useThemeSettings();
  return null;
};

const flush = () => act(async () => { await new Promise<void>(r => setTimeout(() => r(), 0)); });

async function render() {
  let tree: ReactTestRenderer.ReactTestRenderer;
  await act(async () => {
    tree = ReactTestRenderer.create(<ThemeProvider><Probe /></ThemeProvider>);
  });
  await flush();
  return tree!;
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('theme presets', () => {
  it('has 4 presets with distinct primaries in both modes', () => {
    expect(THEME_PRESETS).toHaveLength(4);
    expect(new Set(THEME_PRESETS.map(p => p.light.primary)).size).toBe(4);
    expect(new Set(THEME_PRESETS.map(p => p.dark.primary)).size).toBe(4);
    expect(getPreset('nope').id).toBe('violet');
  });

  it('defaults to violet and applies a chosen preset and mode, persisting the choice', async () => {
    const tree = await render();
    expect(settings.presetId).toBe('violet');
    expect(theme.colors.primary).toBe(getPreset('violet').light.primary);

    await act(async () => { settings.setPresetId('ocean'); });
    await act(async () => { settings.setMode('dark'); });
    await flush();
    expect(theme.isDarkMode).toBe(true);
    expect(theme.colors.primary).toBe(getPreset('ocean').dark.primary);
    expect(theme.colors.buttonPrimary).toBe(getPreset('ocean').dark.primary);
    expect(JSON.parse((await AsyncStorage.getItem(THEME_STORAGE_KEY))!)).toEqual({ presetId: 'ocean', mode: 'dark' });
    act(() => tree.unmount());
  });

  it('restores the saved choice and ignores invalid values', async () => {
    await AsyncStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ presetId: 'sunset', mode: 'light' }));
    let tree = await render();
    expect(settings.presetId).toBe('sunset');
    expect(theme.isDarkMode).toBe(false);
    expect(theme.colors.primary).toBe(getPreset('sunset').light.primary);
    act(() => tree.unmount());

    await AsyncStorage.setItem(THEME_STORAGE_KEY, JSON.stringify({ presetId: 'neon', mode: 'blue' }));
    tree = await render();
    expect(settings.presetId).toBe('violet');
    expect(settings.mode).toBe('system');
    act(() => tree.unmount());
  });
});
