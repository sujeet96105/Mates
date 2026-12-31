import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppState } from '../state/AppStateProvider';
import { useTheme } from '../theme/useTheme';
import { useGroupMoney } from '../state/GroupMoneyProvider';
import { useAuth } from '../state/AuthProvider';
import { dedupeExpenses, totalsFor } from '../domain/balances';
import { todayKey } from '../domain/dates';
import { totalPending } from '../domain/loans';
import { formatMoney } from '../domain/money';
import { computePoolMonth, monthLabel, shiftMonth } from '../domain/pool';
import { Icon, type IconName } from '../ui/Icon';
import { Btn, Card, Row, Screen, Txt } from '../ui/kit';
import { byNewest } from '../domain/expenseList';
import { ExpenseRow } from './ExpenseRow';
import { InviteCards } from './InviteCards';
import { UpdateNotice } from '../ui/UpdateNotice';
import { useNav } from './nav';
import { WalletCards } from './WalletCards';
import { monthSpent } from '../state/useMonthSpent';
import { ScreenSkeleton } from '../ui/Skeleton';

/** Small progress bar used on the coloured card and on the Pool screen. */
export const Bar: React.FC<{ part: number; color: string; track: string }> = ({ part, color, track }) => (
  <View style={[s.bar, { backgroundColor: track }]}>
    <View style={[s.fill, { backgroundColor: color, width: `${Math.min(100, Math.max(0, Math.round(part * 100)))}%` }]} />
  </View>
);

const HomeScreen: React.FC = () => {
  const { colors } = useTheme();
  const { expenses, friends, settlements: payments, solo, setSolo, isLoading, groupName, monthTotals, isGroupOwner, members, summaryData, outbox } = useAppState();
  const { contributions, closedMonths, loans, ...money } = useGroupMoney();
  const poolEnabled = money.poolEnabled && !solo;
  const nav = useNav();
  const month = todayKey().slice(0, 7);
  const lastMonth = shiftMonth(month, -1);

  const pool = useMemo(() => computePoolMonth(expenses, contributions, friends, month), [expenses, contributions, friends, month]);
  const lastPool = useMemo(() => computePoolMonth(expenses, contributions, friends, lastMonth), [expenses, contributions, friends, lastMonth]);
  const recent = useMemo(() => dedupeExpenses(expenses).filter(e => !e.archived).sort(byNewest).slice(0, 4), [expenses]);
  // Right after switching, the total is known before the list has arrived.
  const counted = useMemo(() => monthSpent(expenses), [expenses]);
  const spent = isLoading ? (solo ? monthTotals.solo : monthTotals.group) : counted;

  const pending = totalPending(loans);
  const { user } = useAuth();
  const name = user?.displayName?.trim().toLowerCase();
  const linked = Object.values(members).map(m => m.name);
  const matches = isGroupOwner ? friends.filter(f => !linked.includes(f) &&
    (f.toLowerCase() === name || f.toLowerCase() === name?.split(' ')[0])) : [];
  const me = members[user?.uid ?? '']?.name ?? (matches.length === 1 ? matches[0] : undefined);
  const personal = me && !solo && summaryData[me] ? totalsFor(payments, me) : null;

  const steps = solo ? [
    { done: expenses.length > 0, title: 'Add your first expense', text: 'Only the amount is needed', go: nav.openAddExpense },
  ] : [
    { done: friends.length > 0, title: 'Add your friends', text: 'Everyone who shares the bills, you too', go: nav.openGroup },
    { done: poolEnabled, title: 'Start a common pool (optional)', text: 'If you all put money together each month', go: () => nav.goTo('pool') },
    { done: expenses.length > 0, title: 'Add your first expense', text: 'The app splits it for you', go: nav.openAddExpense },
  ];

  const link = (icon: IconName, title: string, text: string, onPress: () => void) => (
    <Card onPress={onPress} label={`${title}. ${text}`}>
      <Row>
        <View style={[s.linkIcon, { backgroundColor: `${colors.primary}1F` }]}><Icon name={icon} color={colors.primary} /></View>
        <View style={s.flex}><Txt bold size={16}>{title}</Txt><Txt tone="soft" size={14}>{text}</Txt></View>
        <Icon name="right" size={18} color={colors.textTertiary} />
      </Row>
    </Card>
  );

  if (spent === null) return <ScreenSkeleton tab="home" />;

  return (
    <Screen>
      <UpdateNotice />
      <InviteCards />

      <WalletCards solo={solo} groupName={groupName} soloSpent={solo ? spent : monthTotals.solo} groupSpent={solo ? monthTotals.group : spent}
        label={!poolEnabled ? `Spent in ${monthLabel(month)}` : pool.shortage > 0 ? 'Pool is short this month' : 'Left in pool this month'}
        amount={poolEnabled ? pool.shortage || pool.left : spent}
        onSwitch={() => setSolo(!solo)} onOpenGroup={nav.openGroup}>
        {poolEnabled && <>
          <Bar part={pool.contributed ? pool.spent / pool.contributed : pool.spent ? 1 : 0} color="#FFFFFF" track="rgba(255,255,255,0.3)" />
          <Row style={s.between}>
            <Txt size={13} style={s.white}>Spent {formatMoney(pool.spent)}</Txt>
            <Txt size={13} style={s.white}>Collected {formatMoney(pool.contributed)}</Txt>
          </Row>
        </>}
      </WalletCards>

      {!isLoading && <>
      {outbox?.pending.length > 0 && <Card>
        <Txt bold>{outbox.pending.length} waiting to sync</Txt>
        <Txt tone="soft">Saved on this device. Keep this wallet open while online.</Txt>
        <Btn kind="outline" small title="Retry sync" onPress={outbox.retrySync} />
      </Card>}
      {personal && me && <Card onPress={() => nav.goTo('balances')} label="Your outstanding balances">
        <Row style={s.between}><Txt bold>{me} · All time</Txt><Icon name="right" color={colors.textSecondary} size={18} /></Row>
        <Row style={s.overview}>
          <View style={s.flex}><Txt tone="soft" size={13}>You get</Txt><Txt bold tone="success" size={17}>{formatMoney(personal.incoming)}</Txt></View>
          <View style={s.flex}><Txt tone="soft" size={13}>You owe</Txt><Txt bold tone="error" size={17}>{formatMoney(personal.outgoing)}</Txt></View>
          <View style={s.flex}><Txt tone="soft" size={13}>Your share</Txt><Txt bold size={17}>{formatMoney(summaryData[me].owes)}</Txt></View>
        </Row>
      </Card>}
      {steps.some((x, i) => (solo || i !== 1) && !x.done) && (
        <Card>
          <Txt bold size={16}>Get started</Txt>
          {steps.map((x, i) => (
            <Row key={x.title} divider>
              <View style={[s.step, { backgroundColor: x.done ? colors.success : `${colors.primary}1F` }]}>
                {x.done ? <Icon name="check" size={16} color="#FFFFFF" strokeWidth={3} /> : <Txt bold tone="primary" size={14}>{i + 1}</Txt>}
              </View>
              <View style={s.flex}><Txt bold>{x.title}</Txt><Txt tone="soft" size={13}>{x.text}</Txt></View>
              {!x.done && <Btn small kind="outline" title="Start" onPress={x.go} />}
            </Row>
          ))}
        </Card>
      )}

      {poolEnabled && lastPool.left > 0 && !closedMonths[lastMonth] &&
        link('wallet', `${formatMoney(lastPool.left)} left from ${monthLabel(lastMonth)}`, isGroupOwner ? 'Return it, then close the month' : 'View the pool breakdown', () => nav.goTo('pool'))}

      {recent.length > 0 && (
        <Card>
          <Row style={s.between}>
            <Txt bold size={16}>Recent expenses</Txt>
            <Btn small kind="outline" title="See all" onPress={() => nav.goTo('expenses')} />
          </Row>
          {recent.map(e => <ExpenseRow key={e.firestoreId ?? e.id} expense={e} />)}
        </Card>
      )}

      {!solo && link('scale', 'Who pays whom', payments.length === 0 ? 'Everyone is settled'
        : payments.length === 1 ? `${payments[0].from} pays ${payments[0].to} ${formatMoney(payments[0].amount)}`
        : `${payments.length} payments to settle`, () => nav.goTo('balances'))}
      {link('handshake', 'Borrowed money', pending > 0 ? `${formatMoney(pending)} still to be returned` : solo ? 'Note what you lent or borrowed' : 'Note who borrowed from whom', () => nav.goTo('borrow'))}
      {link('help', 'How the app works', 'What each feature does', () => nav.openGuide())}
      </>}
    </Screen>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  overview: { marginTop: 10 },
  white: { color: '#FFFFFF' },
  between: { justifyContent: 'space-between' },
  bar: { height: 8, borderRadius: 4, overflow: 'hidden', marginVertical: 10 },
  fill: { height: '100%', borderRadius: 4 },
  linkIcon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  step: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});

export default HomeScreen;
