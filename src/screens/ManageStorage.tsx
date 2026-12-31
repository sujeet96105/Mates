import React, { useMemo, useRef, useState } from 'react';
import { Switch } from 'react-native';
import { pendingDrafts } from '../data/outbox';
import { applyCleanup } from '../data/applyCleanup';
import { CLEANUP_LIMIT, planCleanup, type CleanupPlan } from '../domain/cleanup';
import { isPoolExpense } from '../domain/balances';
import { monthsAgoKey } from '../domain/dates';
import { db } from '../services/firebase';
import FloatingBubble from '../native/FloatingBubble';
import { useExportPdf } from '../services/useExportPdf';
import { useAppState } from '../state/AppStateProvider';
import { useAuth } from '../state/AuthProvider';
import { useAppMessage } from '../ui/AppMessage';
import { DateField, dateLabel } from '../ui/DateField';
import { Btn, Chip, Chips, ErrorText, Label, Row, Sheet, Txt } from '../ui/kit';

const periods = ['3 months', '6 months', '1 year', 'Custom date', 'All time'];

export function ManageStorage({ close }: { close: () => void }) {
  const { expenses, expensesSynced, activeSessionId, activeOwnerId, isGroupOwner, solo, groupName, isLoading } = useAppState();
  const { user } = useAuth();
  const { showMessage } = useAppMessage();
  const { exportPdf } = useExportPdf();
  const [period, setPeriod] = useState(0);
  const [custom, setCustom] = useState(monthsAgoKey(3));
  const [backup, setBackup] = useState(true);
  const [review, setReview] = useState<CleanupPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const [error, setError] = useState('');
  const before = period === 4 ? null : period === 3 ? custom : monthsAgoKey([3, 6, 12][period]);
  const uid = user?.uid;
  const allowed = isGroupOwner && uid === activeOwnerId && !isLoading && expensesSynced;
  const plan = useMemo(() => allowed && uid && activeSessionId
    ? planCleanup(expenses, uid, activeSessionId, before)
    : { originals: [], summaries: [] }, [allowed, uid, activeSessionId, before, expenses]);
  const selected = review ?? plan;
  const count = selected.originals.length;
  const saved = count - selected.summaries.length;
  const pool = expenses.filter(isPoolExpense).length;
  const name = solo ? 'My expenses' : groupName;

  const run = async () => {
    if (!review || !allowed || !uid || !activeSessionId || lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      if (review !== plan) {
        setReview(null);
        setError('Records changed. Please review the new count.');
        return;
      }
      if (backup && !(await exportPdf())) {
        setError('PDF not saved. Nothing was cleared.');
        return;
      }
      // Check native first: a bubble entry moves from there to the app outbox.
      const queued = await FloatingBubble.getPendingExpenses();
      const drafts = await pendingDrafts(uid);
      if (queued.some(q => q.userId === uid && q.sessionId === activeSessionId) ||
          drafts.some(d => d.userId === uid && d.sessionId === activeSessionId)) {
        setError('Expenses are waiting to sync. Open this wallet online before clearing storage.');
        return;
      }
      await applyCleanup(db, uid, activeSessionId, before, review);
      close();
      showMessage({ title: 'Storage cleaned', message: saved + ' fewer expense records in ' + name + '.', variant: 'success' });
    } catch {
      setReview(null);
      setError('Could not confirm cleanup. Check your connection and refresh the history before retrying.');
    } finally {
      setBusy(false);
      lock.current = false;
    }
  };

  return (
    <Sheet visible title={review ? 'Confirm cleanup' : 'Manage storage'} onClose={() => {
      if (!busy) { if (review) setReview(null); else close(); }
    }} footer={<>
      <ErrorText text={error} />
      {review ? <>
        <Btn title={backup ? 'Export PDF & clear' : 'Clear permanently'} kind="danger" busy={busy} disabled={!allowed} onPress={run} />
        <Btn title="Go back" kind="outline" disabled={busy} onPress={() => setReview(null)} />
      </> : <Btn title="Review cleanup" disabled={!count || !allowed} onPress={() => { setError(''); setReview(plan); }} />}
    </>}>
      <Txt bold size={18}>{name}</Txt>
      {!review && <>
        <Txt tone="soft">{expenses.length} expense records · {pool} paid from the pool</Txt>
        <Label>Clear details older than</Label>
        <Chips>{periods.map((label, i) => <Chip key={label} label={label} selected={period === i} onPress={() => setPeriod(i)} />)}</Chips>
        {period === 3 && <DateField value={custom} onChange={setCustom} />}
      </>}
      <Txt bold>{before ? 'Before ' + dateLabel(before) : 'All dates'} · {count} selected</Txt>
      {!allowed ? <Txt tone="error">Connect to the internet and wait for all expenses to sync.</Txt> : count > 0 ? <Txt>{solo
        ? 'These personal expenses will be removed from your history and spending totals.'
        : count + ' entries will become ' + selected.summaries.length + ' read-only monthly ' +
          (selected.summaries.length === 1 ? 'summary' : 'summaries') +
          ' for the whole group. Daily detail is lost. Each summary uses the last included date.'}</Txt>
        : <Txt tone="soft">No eligible entries. Pool expenses, past summaries and records that cannot be safely reduced are kept.</Txt>}
      {saved > 0 && <Txt bold>{expenses.length} → {expenses.length - saved} expense records</Txt>}
      <Txt tone="success">Balances, pool history, contributions and loans stay intact.</Txt>
      {!review && <>
        <Txt tone="soft">Up to {CLEANUP_LIMIT} entries per cleanup. {solo ? '' : 'Only matching bills in the same month and category are combined.'}</Txt>
        <Row><Switch accessibilityLabel="Export PDF before clearing" value={backup} onValueChange={setBackup} />
          <Txt>Save PDF first</Txt></Row>
      </>}
      {review && <Txt tone="error">This permanently removes the original details. {backup
        ? 'A PDF of the full history will be saved first. It cannot restore entries.'
        : 'No PDF will be saved.'}</Txt>}
    </Sheet>
  );
}
