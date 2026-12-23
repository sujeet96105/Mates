import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { useTheme } from '../theme/useTheme';
import { useThemeSettings } from '../theme/ThemeProvider';
import { THEME_PRESETS, type ThemeMode } from '../theme/presets';
import { Icon, type IconName } from '../ui/Icon';
import { Card, Label, Segments, Txt } from '../ui/kit';

const MODES: { id: ThemeMode; label: string; icon: IconName }[] = [
  { id: 'system', label: 'System', icon: 'phone' },
  { id: 'light', label: 'Light', icon: 'sun' },
  { id: 'dark', label: 'Dark', icon: 'moon' },
];

/** Profile → Appearance: pick a color preset and light/dark mode. Saved on the device. */
const AppearanceSettings: React.FC = () => {
  const { isDarkMode } = useTheme();
  const { presetId, mode, setPresetId, setMode } = useThemeSettings();

  return (
    <Card>
      <Txt bold size={14} tone="soft">Colour</Txt>
      <View style={s.presets}>
        {THEME_PRESETS.map(preset => {
          const palette = isDarkMode ? preset.dark : preset.light;
          const selected = preset.id === presetId;
          return (
            <TouchableOpacity
              key={preset.id}
              style={s.preset}
              onPress={() => setPresetId(preset.id)}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${preset.label} color theme`}
            >
              <View style={[s.ring, { borderColor: selected ? palette.primary : 'transparent' }]}>
                <Svg width={44} height={44} style={s.swatch}>
                  <Defs>
                    <LinearGradient id={`swatch-${preset.id}`} x1="0" y1="0" x2="1" y2="1">
                      <Stop offset="0.3" stopColor={palette.primary} />
                      <Stop offset="1" stopColor={palette.accent} />
                    </LinearGradient>
                  </Defs>
                  <Circle cx={22} cy={22} r={22} fill={`url(#swatch-${preset.id})`} />
                </Svg>
                {selected && <Icon name="check" size={22} color="#FFFFFF" strokeWidth={3} />}
              </View>
              <Txt size={13} bold={selected} tone={selected ? 'normal' : 'soft'} lines={1}>{preset.label}</Txt>
            </TouchableOpacity>
          );
        })}
      </View>
      <Label>Light or dark</Label>
      <Segments items={MODES} value={mode} onChange={id => setMode(id as ThemeMode)} />
    </Card>
  );
};

const s = StyleSheet.create({
  presets: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 10 },
  preset: { flex: 1, alignItems: 'center', gap: 6 },
  ring: { width: 56, height: 56, borderRadius: 28, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  swatch: { position: 'absolute' },
});

export default AppearanceSettings;
