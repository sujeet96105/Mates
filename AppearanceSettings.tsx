import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from './useTheme';
import { useThemeSettings } from './ThemeProvider';
import { THEME_PRESETS, type ThemeMode } from './src/theme/presets';

const MODES: { id: ThemeMode; label: string }[] = [
  { id: 'system', label: 'System' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

/** Profile → Appearance: pick a color preset and light/dark mode. Saved on the device. */
const AppearanceSettings: React.FC = () => {
  const { colors, isDarkMode } = useTheme();
  const { presetId, mode, setPresetId, setMode } = useThemeSettings();

  return (
    <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.borderLight }]}>
      <Text style={[styles.title, { color: colors.text }]}>🎨  Color theme</Text>
      <View style={styles.presetGrid}>
        {THEME_PRESETS.map(preset => {
          const palette = isDarkMode ? preset.dark : preset.light;
          const selected = preset.id === presetId;
          return (
            <TouchableOpacity
              key={preset.id}
              style={[
                styles.preset,
                {
                  borderColor: selected ? palette.primary : colors.border,
                  backgroundColor: selected ? `${palette.primary}${isDarkMode ? '26' : '14'}` : colors.surface,
                },
              ]}
              onPress={() => setPresetId(preset.id)}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${preset.label} color theme`}
            >
              <View style={styles.swatches}>
                <View style={[styles.swatch, { backgroundColor: palette.primary }]} />
                <View style={[styles.swatch, styles.swatchOverlap, { backgroundColor: palette.accent, borderColor: colors.surface }]} />
              </View>
              <Text style={[styles.presetLabel, { color: selected ? palette.primary : colors.text }]} numberOfLines={1}>
                {preset.label}
              </Text>
              {selected && <Text style={[styles.check, { color: palette.primary }]}>✓</Text>}
            </TouchableOpacity>
          );
        })}
      </View>

      <Text style={[styles.subTitle, { color: colors.textSecondary }]}>Mode</Text>
      <View style={[styles.segment, { backgroundColor: colors.backgroundSecondary, borderColor: colors.border }]}>
        {MODES.map(m => {
          const selected = m.id === mode;
          return (
            <TouchableOpacity
              key={m.id}
              style={[styles.segmentItem, selected && { backgroundColor: colors.primary }]}
              onPress={() => setMode(m.id)}
              activeOpacity={0.7}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${m.label} mode`}
            >
              <Text style={[styles.segmentText, { color: selected ? colors.textOnPrimary : colors.text }]}>{m.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 16, marginTop: 8 },
  title: { fontSize: 16, fontWeight: '700', marginBottom: 12 },
  presetGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  preset: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  swatches: { flexDirection: 'row', marginRight: 8 },
  swatch: { width: 20, height: 20, borderRadius: 10 },
  swatchOverlap: { marginLeft: -6, borderWidth: 2 },
  presetLabel: { flex: 1, fontSize: 14, fontWeight: '600', includeFontPadding: false },
  check: { fontSize: 15, fontWeight: '800', marginLeft: 4 },
  subTitle: { fontSize: 13, fontWeight: '600', marginTop: 16, marginBottom: 8 },
  segment: { flexDirection: 'row', borderWidth: 1, borderRadius: 10, padding: 3 },
  segmentItem: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 8 },
  segmentText: { fontSize: 14, fontWeight: '600', includeFontPadding: false },
});

export default AppearanceSettings;
