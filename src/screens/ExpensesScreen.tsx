import React, { useMemo, useState } from 'react';
import { FlatList, Platform, StyleSheet, View } from 'react-native';
import { AddExpenseSheet } from './AddExpenseSheet';
import { ManageStorage } from './ManageStorage';
import { useAuth } from '../state/AuthProvider';
import { useAppState } from '../state/AppStateProvider';
import { useTheme } from '../theme/useTheme';
import NativeAdCard from '../ui/NativeAdCard';
import { ANDROID_NATIVE_AD_UNIT_ID_STATISTICS, IOS_NATIVE_AD_UNIT_ID_STATISTICS } from '../config/ads';
import type { Expense } from '../domain/types';
import { dedupeExpenses, getParticipants, splitPaise, toPaise } from '../domain/balances';
import { isDateInRange, monthsAgoKey, todayKey } from '../domain/dates';
import { formatMoney } from '../domain/money';
import { shiftMonth } from '../domain/pool';
import { DateField, dateLabel } from '../ui/DateField';
import { Btn, Card, Chip, Chips, Empty, Field, Label, Row, Segments, Sheet, Txt } from '../ui/kit';
import { byNewest, categoryEmoji } from '../domain/expenseList';
import { ExpenseRow } from './ExpenseRow';
import { Bar } from './HomeScreen';
import { useNav } from './nav';
import { useExportPdf } from '../services/useExportPdf';

type Period = 'month' | 'last' | 'year' | 'all' | 'custom';
const PERIODS: { id: Period; label: string }[] = [
  { id: 'month', label: 'This month' }, { id: 'last', label: 'Last month' }, { id: 'year', label: 'Last 12 months' },
  { id: 'all', label: 'All time' }, { id: 'custom', label: 'Choose dates' },
];

const ExpensesScreen: React.FC = () => {
  const { colors } = useTheme();
  const { user } = useAuth();
  const { expenses, expensesSynced, outbox, friends, categories, handleRemoveExpense, isGroupOwner, solo, activeSessionId, activeOwnerId } = useAppState();
  const { openAddExpense } = useNav();
  const { exportPdf, isExporting } = useExportPdf();

  const [view, setView] = useState('history');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState<Period>('month');
  const [category, setCategory] = useState('All');
  const [from, setFrom] = useState(monthsAgoKey(1));
  const [to, setTo] = useState(todayKey());
  const [filterOpen, setFilterOpen] = useState(false);
  const [open, setOpen] = useState<Expense | null>(null);
  const [form, setForm] = useState<{ source: Expense; editing: boolean } | null>(null);
  const [managing, setManaging] = useState<string | null>(null);
  const scope = JSON.stringify([activeOwnerId, activeSessionId]);

  const shown = useMemo(() => {
    const month = todayKey().slice(0, 7);
    const last = shiftMonth(month, -1);
    // '-31' works as an upper bound for any month because dates are compared as text.
    const [start, end] = {
      month: [`${month}-01`, `${month}-31`],
      last: [`${last}-01`, `${last}-31`],
      year: [monthsAgoKey(12), '9999-12-31'],
      all: ['0000-01-01', '9999-12-31'],
      custom: from <= to ? [from, to] : [to, from],
    }[period];
    const q = search.trim().toLowerCase();
    return dedupeExpenses(expenses).filter(e =>
      isDateInRange(e.date, start, end) &&
      (category === 'All' || e.category === category || (category === 'Other' && !categories.includes(e.category))) &&
      (!q || `${e.description} ${solo ? '' : e.paidBy} ${e.category}`.toLowerCase().includes(q)),
    ).sort(byNewest);
  }, [categories, category, expenses, from, period, search, solo, to]);

  const stats = useMemo(() => {
    const byCategory = new Map<string, number>();
    let total = 0;
    let highest: Expense | null = null;
    shown.forEach(e => {
      const p = toPaise(e.amount);
      if (!(p > 0)) return;
      total += p;
      byCategory.set(e.category || 'Other', (byCategory.get(e.category || 'Other') ?? 0) + p);
      if (!e.archived && (!highest || p > toPaise(highest.amount))) highest = e;
    });
    return { total, highest: highest as Expense | null, categories: [...byCategory].sort((a, b) => b[1] - a[1]) };
  }, [shown]);

  const filterLabel = `${PERIODS.find(p => p.id === period)!.label}${category === 'All' ? '' : `, ${category}`}`;
  const people = open ? getParticipants(open, friends) : [];
  const shares = open ? splitPaise(toPaise(open.amount) || 0, people.length) : [];

  const header = (
    <View style={s.head}>
      <Segments value={view} onChange={setView} items={[{ id: 'history', label: 'History' }, { id: 'insights', label: 'Insights' }]} />
      {outbox?.pending.length > 0 && <Card>
        <Txt bold>{outbox.failed ? 'Sync needs attention' : 'Pending sync'}</Txt>
        {outbox.pending.map(e => <Txt key={e.firestoreId}>{e.description} · {formatMoney(e.amount)}</Txt>)}
        <Btn small kind="outline" title="Retry sync" onPress={outbox.retrySync} />
      </Card>}
      {isGroupOwner && view === 'history' && expenses.length > 0 && (
        <Btn small kind="outline" title="Manage storage" onPress={() => setManaging(scope)} />
      )}
      {view === 'history' && <Field placeholder="Search expenses" value={search} onChangeText={setSearch} />}
      <Row style={s.between}>
        <Btn small kind="outline" icon="filter" title={filterLabel} onPress={() => setFilterOpen(true)} style={s.shrink} />
        <Txt bold size={17}>{formatMoney(stats.total / 100)}</Txt>
      </Row>
    </View>
  );

  const insights = (
    <View style={s.head}>
      {stats.total > 0 ? <>
        <Card>
          <Txt bold size={16}>Where the money went</Txt>
          {stats.categories.map(([name, p]) => (
            <View key={name} style={s.top}>
              <Row style={s.between}><Txt style={s.shrink} lines={1}>{categoryEmoji(name)} {name}</Txt><Txt bold>{formatMoney(p / 100)}</Txt></Row>
              <Bar part={p / stats.total} color={colors.primary} track={`${colors.primary}22`} />
            </View>
          ))}
        </Card>
        {stats.highest && <Card><Txt bold size={16}>Biggest expense</Txt><ExpenseRow expense={stats.highest} /></Card>}
      </> : <Empty icon="receipt" title="Nothing to show" text="There are no expenses for this filter." />}
      <NativeAdCard adUnitId={Platform.OS === 'ios' ? IOS_NATIVE_AD_UNIT_ID_STATISTICS : ANDROID_NATIVE_AD_UNIT_ID_STATISTICS} visible={view === 'insights'} />
    </View>
  );

  return (
    <>
      <FlatList
        data={view === 'history' ? shown : []}
        keyExtractor={e => e.firestoreId ?? `${e.id}`}
        renderItem={({ item }) => <Card style={s.item}><ExpenseRow expense={item} onPress={() => setOpen(item)} /></Card>}
        ListHeaderComponent={header}
        ListEmptyComponent={view === 'insights' ? insights : expenses.length === 0
          ? <Empty icon="receipt" title="No expenses yet" text={solo ? 'Add the first one to see where your money goes.' : 'Add the first one and the app splits it for you.'} action="Add expense" onAction={openAddExpense} />
          : <Empty icon="search" title="Nothing found" text="Try another period, category or search." action="Show all" onAction={() => { setPeriod('all'); setCategory('All'); setSearch(''); }} />}
        ListFooterComponent={view === 'history' && expenses.length > 0 ? (
          <Row style={s.foot}>
            <Btn small kind="outline" icon="download" title="Export PDF" busy={isExporting} onPress={exportPdf} style={s.flex} />
          </Row>
        ) : null}
        contentContainerStyle={s.list}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={10}
      />

      {isGroupOwner && managing === scope && <ManageStorage key={scope} close={() => setManaging(null)} />}
      <Sheet visible={filterOpen} title="Filter" onClose={() => setFilterOpen(false)}
        footer={<Btn title={`Show ${shown.length} ${shown.length === 1 ? 'expense' : 'expenses'}`} onPress={() => setFilterOpen(false)} />}>
        <Label>Period</Label>
        <Chips>{PERIODS.map(p => <Chip key={p.id} label={p.label} selected={period === p.id} onPress={() => setPeriod(p.id)} />)}</Chips>
        {period === 'custom' && <>
          <Label>From</Label><DateField value={from} onChange={setFrom} />
          <Label>To</Label><DateField value={to} onChange={setTo} />
        </>}
        <Label>Category</Label>
        <Chips>{['All', ...categories].map(c => <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />)}</Chips>
      </Sheet>

      {form && <AddExpenseSheet visible source={form.source} editing={form.editing} onClose={() => setForm(null)} />}
      <Sheet visible={!!open} title={open?.description ?? ''} onClose={() => setOpen(null)}
        footer={open?.archived ? <Txt tone="soft">Read-only summary. This keeps balances intact after cleanup.</Txt>
          : isGroupOwner || (!!open?.createdBy && open.createdBy === user?.uid)
          ? <>
            <Row>
              <Btn style={s.flex} disabled={!expensesSynced} title="Edit" onPress={() => { if (open) setForm({ source: open, editing: true }); setOpen(null); }} />
              <Btn style={s.flex} kind="outline" title="Duplicate" onPress={() => { if (open) setForm({ source: open, editing: false }); setOpen(null); }} />
            </Row>
            <Btn disabled={!expensesSynced} kind="danger" icon="trash" title="Delete expense"  onPress={() => { const id = open?.firestoreId; setOpen(null); handleRemoveExpense(id); }} />
          </>
          : <Txt tone="soft" size={14}>Only the group owner or the person who added this can delete it.</Txt>}>
        {open && <>
          <Txt bold size={32}>{formatMoney(Number(open.amount))}</Txt>
          <Txt tone="soft">{categoryEmoji(open.category)} {open.category} · {dateLabel(open.date)}</Txt>
          {!!open.editedAt && <Txt tone="soft">Edited {new Date(open.editedAt).toLocaleDateString()}</Txt>}
          {!solo && <>
          <Txt tone="soft">Paid by {open.paidBy}</Txt>
          <Label>Split between {people.length}</Label>
          {people.map((p, i) => <Row key={p} style={[s.between, s.share]}><Txt>{p}</Txt><Txt bold>{formatMoney(shares[i] / 100)}</Txt></Row>)}
          </>}
        </>}
      </Sheet>
    </>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  list: { padding: 16, paddingBottom: 96, width: '100%', maxWidth: 720, alignSelf: 'center' },
  head: { gap: 12, marginBottom: 12 },
  between: { justifyContent: 'space-between' },
  item: { paddingVertical: 4, marginBottom: 8 },
  foot: { marginTop: 8 },
  top: { marginTop: 12 },
  share: { paddingVertical: 6 },
});

export default ExpensesScreen;
