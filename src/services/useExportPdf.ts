import { useCallback, useState } from 'react';
import { todayKey } from '../domain/dates';
import { useAppState } from '../state/AppStateProvider';
import { useGroupMoney } from '../state/GroupMoneyProvider';
import { useAppMessage } from '../ui/AppMessage';
import { notifyPdfSaved } from './notifications';
import { openPdf } from './openPdf';
import { canSaveToDownloads, exportReport } from './pdfExport';

/** Saves the open group's report (balances, pool, borrowed money, all expenses) as a PDF. */
export function useExportPdf() {
  const { expenses, friends, paymentHistory, sessions, activeSessionId, solo } = useAppState();
  const { contributions, loans } = useGroupMoney();
  const { showMessage } = useAppMessage();
  const [isExporting, setIsExporting] = useState(false);
  const groupName = sessions.find(x => x.sessionId === activeSessionId)?.sessionName ?? 'My group';

  const exportPdf = useCallback(async () => {
    if (expenses.length === 0) {
      showMessage({ title: 'Nothing to export', message: 'Add an expense first.', variant: 'info' });
      return false;
    }
    setIsExporting(true);
    try {
      const path = await exportReport({ groupName, friends, expenses, paymentHistory, contributions, loans, today: todayKey(), solo });
      notifyPdfSaved(path).catch(() => {});
      showMessage({
        title: 'PDF saved', message: canSaveToDownloads ? 'Find it in your Downloads folder.' : 'Tap Open to see it.', variant: 'success', durationMs: 6000,
        actionLabel: 'Open',
        onAction: () => openPdf(path).catch(() =>
          showMessage({ title: 'Could not open the PDF', message: 'No PDF viewer was found on this phone.', variant: 'error' })),
      });
      return true;
    } catch (e: any) {
      if (e?.code === 'USER_CANCELED') return false; // closed the "save where" screen
      console.warn('[PDF] export failed', e);
      showMessage({ title: 'PDF not saved', message: 'Please try again.', variant: 'error' });
      return false;
    } finally {
      setIsExporting(false);
    }
  }, [contributions, expenses, friends, paymentHistory, groupName, loans, showMessage, solo]);

  return { exportPdf, isExporting };
}
