import 'react-native-gesture-handler';
/**
 * @format
 */

import { AppRegistry } from 'react-native';
import notifee, { EventType } from '@notifee/react-native';
import App from './src/app/App';
import { openPdfFromNotification } from './src/services/openPdf';
import { name as appName } from './app.json';
import bubbleSyncTask, { BUBBLE_SYNC_TASK } from './src/bubble/syncBubbleQueue';

AppRegistry.registerComponent(appName, () => App);

// Saves expenses queued by the floating quick-add bubble, even when the app is in the
// background or closed (started by QuickAddTaskService on Android).
AppRegistry.registerHeadlessTask(BUBBLE_SYNC_TASK, () => bubbleSyncTask);

// Tapping the "PDF is ready" notification while the app is in the background.
notifee.onBackgroundEvent(async ({ type, detail }) => {
  if (type === EventType.PRESS) await openPdfFromNotification(detail);
});
