import 'react-native-gesture-handler';
/**
 * @format
 */

import { AppRegistry, Text, TextInput, Platform } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

// Register only the main app component
AppRegistry.registerComponent(appName, () => App);

// Global text settings to reduce overflow across devices
if (Text.defaultProps == null) Text.defaultProps = {};
if (TextInput.defaultProps == null) TextInput.defaultProps = {};

// Respect the user's system font size (accessibility), but cap magnification
// so dense layouts (tables, tab bar, amounts) stay usable.
Text.defaultProps.allowFontScaling = true;
TextInput.defaultProps.allowFontScaling = true;
Text.defaultProps.maxFontSizeMultiplier = 1.3;
TextInput.defaultProps.maxFontSizeMultiplier = 1.3;

// Use system fonts that are available on all devices
Text.defaultProps.style = [
  Text.defaultProps.style,
  { fontFamily: Platform.OS === 'ios' ? 'System' : 'normal' }
];
TextInput.defaultProps.style = [
  TextInput.defaultProps.style,
  { fontFamily: Platform.OS === 'ios' ? 'System' : 'normal' }
];
