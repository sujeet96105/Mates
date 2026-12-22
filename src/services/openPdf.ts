import type { EventDetail } from '@notifee/react-native';
import Share from 'react-native-share';
import { openPdfUri } from '../native/PdfSaver';

/** Opens a saved report: a content:// address on Android, a file path otherwise. */
export async function openPdf(path: string): Promise<void> {
  if (path.startsWith('content://')) await openPdfUri(path);
  else await Share.open({ url: `file://${path}`, type: 'application/pdf', showAppsToView: true });
}

const opened = new Set<string>();

/** Opens the report when its notification was tapped. The same tap can be reported twice when it starts the app. */
export async function openPdfFromNotification({ pressAction, notification }: EventDetail): Promise<void> {
  const path = notification?.data?.filePath;
  const id = notification?.id ?? '';
  if (pressAction?.id !== 'open-pdf' || typeof path !== 'string' || opened.has(id)) return;
  opened.add(id);
  await openPdf(path).catch(e => console.warn('[PDF] could not open', e));
}
