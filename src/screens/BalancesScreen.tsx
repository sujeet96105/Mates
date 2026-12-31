import React, { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppState } from '../state/AppStateProvider';
import { useAppMessage } from '../ui/AppMessage';
import { useGroupMoney } from '../state/GroupMoneyProvider';
import { db } from '../services/firebase';
import { recordPayment, undoPayment } from '../data/payments';
import { breakdown, toPaise, totalsFor } from '../domain/balances';
import type { Payment, SettlementItem } from '../domain/types';
import { todayKey } from '../domain/dates';
import { cleanAmountInput, formatMoney } from '../domain/money';
import { dateLabel, DateField } from '../ui/DateField';
import { AmountField, Avatar, Btn, Card, Chip, Chips, Empty, ErrorText, Label, Row, Screen, Sheet, Txt } from '../ui/kit';
import { useNav } from './nav';

const BalancesScreen: React.FC = () => {
  const { summaryData, settlements, friends, expenses, expensesSynced, paymentHistory = [],
    activeOwnerId, activeSessionId, isGroupOwner } = useAppState();
  const { poolEnabled } = useGroupMoney();
  const { confirm, showMessage } = useAppMessage();
  const { openGroup } = useNav();
  const [selected, select] = useState<SettlementItem | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState<Payment['method']>('UPI');
  const [date, setDate] = useState(todayKey());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [expanded, expand] = useState(false);
  const lock = useRef(false);
  const ready = isGroupOwner && expensesSynced && activeOwnerId && activeSessionId;
  const current = settlements.find(p => p.key === selected?.key);
  const changed = !current || current.from !== selected?.from || current.amount !== selected?.amount;

  async function save() {
    if (!ready || !activeOwnerId || !activeSessionId || !selected || changed || lock.current) return;
    const paise = toPaise(amount);
    if (!(paise > 0 && paise <= toPaise(selected.amount))) return setError('Enter an amount up to the outstanding balance.');
    lock.current = true;
    setBusy(true);
    try {
      await recordPayment(db, activeOwnerId, activeSessionId, expenses, selected, paise, method, date);
      select(null);
      showMessage({ title: 'Payment recorded', message: formatMoney(paise / 100) + ' received by ' + selected.to, variant: 'success' });
    } catch {
      setError('Check the latest balance and connection before retrying.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function undo(p: Payment) {
    if (!ready || !activeOwnerId || !activeSessionId || lock.current) return;
    if (!(await confirm({ title: 'Undo this payment?', message: 'This restores ' + formatMoney(p.paise / 100) +
      ' to the balance between ' + p.from + ' and ' + p.to + '. No money moves.', confirmLabel: 'Undo' }))) return;
    lock.current = true;
    setBusy(true);
    try {
      await undoPayment(db, activeOwnerId, activeSessionId, p.id);
    } catch {
      showMessage({ title: 'Could not undo', message: 'Check the latest payment history.', variant: 'error' });
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  if (!friends.length && !Object.keys(summaryData).length && !paymentHistory.length) {
    return <Screen><Empty icon="scale" title="Nothing to settle yet" text="Add friends and expenses to see who pays whom." action="Add friends" onAction={openGroup} /></Screen>;
  }
  return (
    <Screen>
      <Card>
        <Txt bold size={16}>Who pays whom</Txt>
        {!settlements.length ? <Txt tone="success" bold style={s.top}>Everyone is settled ✓</Txt> : settlements.map(p => (
          <Row key={p.key} divider>
            <Avatar name={p.from} />
            <View style={s.flex}>
              <Txt><Txt bold>{p.from}</Txt> pays <Txt bold>{p.to}</Txt></Txt>
              <Txt bold size={17}>{formatMoney(p.amount)}</Txt>
            </View>
            <Btn small title={isGroupOwner ? 'Settle up' : 'Details'} kind="outline" onPress={() => {
              select(p); setAmount(String(p.amount)); setDate(todayKey()); setMethod('UPI'); setError('');
            }} />
          </Row>
        ))}
        {poolEnabled && <Txt tone="soft" size={13} style={s.top}>Pool spending is handled separately.</Txt>}
      </Card>
      <Card>
        <Txt bold size={16}>Each person</Txt>
        <Txt size={13} tone="soft">All time · after recorded payments</Txt>
        {Object.entries(summaryData).map(([name, b]) => {
          const { incoming, outgoing } = totalsFor(settlements, name);
          return <View key={name} style={s.top}>
            <Row><Avatar name={name} /><View style={s.flex}>
              <Txt bold>{name}</Txt>
              <Txt size={13} tone="soft">Paid {formatMoney(b.paid)} · Share {formatMoney(b.owes)}</Txt>
            </View></Row>
            <Row style={s.totals}>
              <View style={s.flex}><Txt tone="soft" size={12}>Gets</Txt><Txt bold tone="success">{formatMoney(incoming)}</Txt></View>
              <View style={s.flex}><Txt tone="soft" size={12}>Has to pay</Txt><Txt bold tone="error">{formatMoney(outgoing)}</Txt></View>
              <View style={s.flex}><Txt tone="soft" size={12}>{b.balance > 0 ? 'Net credit' : b.balance < 0 ? 'Net due' : incoming || outgoing ? 'Net' : 'Settled'}</Txt><Txt bold>{formatMoney(Math.abs(b.balance))}</Txt></View>
            </Row>
          </View>;
        })}
      </Card>
      {paymentHistory.length > 0 && <Card>
        <Txt bold size={16}>Payment history</Txt>
        {paymentHistory.slice(0, expanded ? undefined : 5).map(p => <Row key={p.id} divider>
          <View style={s.flex}>
            <Txt bold>{p.from} → {p.to} · {formatMoney(p.paise / 100)}</Txt>
            <Txt size={13} tone="soft">{p.method} · {dateLabel(p.date)}{p.voidedAt ? ' · Undone' : ''}</Txt>
          </View>
          {isGroupOwner && !p.voidedAt && <Btn small kind="outline" disabled={!ready || busy} title="Undo" onPress={() => undo(p)} />}
        </Row>)}
        {paymentHistory.length > 5 && <Btn kind="outline" title={expanded ? 'Show less' : 'Show all payments'} onPress={() => expand(!expanded)} />}
      </Card>}
      <Sheet visible={!!selected} title="Payment details" onClose={() => { if (!busy) select(null); }}
        footer={isGroupOwner && <>
          <ErrorText text={changed ? 'Balance changed. Reopen to review.' : !ready ? 'Wait for expenses to sync.' : error} />
          <Btn title="Record payment" busy={busy} disabled={changed || !ready} onPress={save} />
        </>}>
        {selected && <>
          <Txt bold size={18}>{selected.from} → {selected.to}</Txt>
          <Txt bold size={28}>{formatMoney(selected.amount)}</Txt>
          <Txt tone="soft">{isGroupOwner ? 'Record only money already received. This does not transfer funds.' : 'Only the group owner can record payments.'}</Txt>
          {isGroupOwner && <>
            <Label>Full or partial payment</Label>
            <AmountField value={amount} onChangeText={v => { setAmount(cleanAmountInput(v)); setError(''); }} />
            <Chips>{(['UPI', 'Cash', 'Bank'] as const).map(m => <Chip key={m} label={m} selected={m === method} onPress={() => setMethod(m)} />)}</Chips>
            <DateField value={date} onChange={setDate} />
          </>}
          <Label>How this adds up</Label>
          {breakdown(expenses, friends, paymentHistory, selected.from, selected.to).map((line, i) => <Row key={i} divider>
            <View style={s.flex}><Txt>{line.title}</Txt><Txt size={12} tone="soft">{dateLabel(line.date)}</Txt></View>
            <Txt bold>{line.paise < 0 ? '−' : '+'}{formatMoney(Math.abs(line.paise) / 100)}</Txt>
          </Row>)}
        </>}
      </Sheet>
    </Screen>
  );
};
const s = StyleSheet.create({ flex: { flex: 1 }, top: { marginTop: 16 }, totals: { marginTop: 8 } });
export default BalancesScreen;
