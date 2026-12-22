import React from 'react';
import { StyleSheet, Text as RNText, TextInput as RNTextInput, useWindowDimensions, type StyleProp, type TextInputProps, type TextProps, type TextStyle } from 'react-native';

/** Largest text enlargement. The phone's font size setting is followed up to here, so rows still fit. */
const MAX_FONT_SCALE = 1.3;

/**
 * Applies the phone's font size setting to the style itself. If React Native does the scaling, it
 * reuses the widths measured before the setting was changed and cuts text off: ₹450 showed as ₹45.
 */
function useScaled(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
  const scale = Math.min(useWindowDimensions().fontScale || 1, MAX_FONT_SCALE);
  if (scale === 1) return style;
  const { fontSize = 14, lineHeight } = StyleSheet.flatten(style) ?? {};
  return [style, { fontSize: fontSize * scale }, lineHeight ? { lineHeight: lineHeight * scale } : null];
}

/** Use these two instead of React Native's own Text and TextInput. */
export const Text: React.FC<TextProps & { ref?: React.Ref<RNText> }> = ({ style, ...props }) =>
  <RNText {...props} allowFontScaling={false} style={useScaled(style)} />;

export const TextInput: React.FC<TextInputProps & { ref?: React.Ref<RNTextInput> }> = ({ style, ...props }) =>
  <RNTextInput {...props} allowFontScaling={false} style={useScaled(style)} />;
