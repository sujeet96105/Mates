import 'react-native-gesture-handler';
/**
 * @format
 */

import { AppRegistry, Text, TextInput, Platform } from 'react-native';
import App from './App';
import { name as appName } from './app.json';
import bubbleSyncTask, { BUBBLE_SYNC_TASK } from './src/bubble/syncBubbleQueue';

AppRegistry.registerComponent(appName, () => App);

// Saves expenses queued by the floating quick-add bubble, even when the app is in the
// background or closed (started by QuickAddTaskService on Android).
AppRegistry.registerHeadlessTask(BUBBLE_SYNC_TASK, () => bubbleSyncTask);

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
