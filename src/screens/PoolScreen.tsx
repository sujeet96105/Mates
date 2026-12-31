import React, { useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppState } from '../state/AppStateProvider';
import { useAppMessage } from '../ui/AppMessage';
import { useTheme } from '../theme/useTheme';
import { useGroupMoney } from '../state/GroupMoneyProvider';
import { toPaise } from '../domain/balances';
import { todayKey } from '../domain/dates';
import { cleanAmountInput, formatMoney } from '../domain/money';
import { computePoolMonth, monthLabel, shiftMonth } from '../domain/pool';
import { dateLabel } from '../ui/DateField';
import { AmountField, Avatar, Btn, Card, Chip, Chips, Empty, ErrorText, IconBtn, Label, Row, Screen, Sheet, Txt } from '../ui/kit';
import { Bar } from './HomeScreen';
import { useNav } from './nav';

const PoolScreen: React.FC = () => {
  const { colors } = useTheme();
  const { expenses, friends, isGroupOwner } = useAppState();
  const { confirm } = useAppMessage();
  const money = useGroupMoney();
  const { openGroup, openGuide } = useNav();
  const thisMonth = todayKey().slice(0, 7);
  const [month, setMonth] = useState(thisMonth);
  const [adding, setAdding] = useState(false);

  const pool = useMemo(
    () => computePoolMonth(expenses, money.contributions, friends, month),
    [expenses, money.contributions, friends, month],
  );
  const entries = money.contributions.filter(c => c.month === month);
  const closed = money.closedMonths[month];
  const getting = pool.members.filter(m => m.returned > 0);
  const changed = closed && (closed.spent !== pool.spent || closed.contributed !== pool.contributed);

  if (!money.poolEnabled) {
    return (
      <Screen>
        <Empty icon="wallet" title="Common pool" text="Everyone puts money together each month. Expenses are cut from it, and what is left is returned equally."
          action={friends.length ? 'Start common pool' : 'Add friends first'}
          onAction={friends.length ? () => money.setPoolEnabled(true) : openGroup} />
        <Btn kind="outline" icon="help" title="See how it works" onPress={() => openGuide('pool')} />
      </Screen>
    );
  }

  const close = async () => {
    const ok = await confirm({
      title: `Close ${monthLabel(month)}?`,
      message: getting.length
        ? `${getting.map(m => `${m.name}: ${formatMoney(m.returned)}`).join('\n')}\n\nReturn this money, then close the month. The app only keeps the record.`
        : 'Nothing is left to return. The month will be marked as finished.',
      confirmLabel: 'Close month',
    });
    if (ok) money.closeMonth(month, { contributed: pool.contributed, spent: pool.spent, left: pool.left });
  };

  const remove = async (id: string, text: string) => {
    if (await confirm({ title: 'Remove this entry?', message: text, confirmLabel: 'Remove', destructive: true })) money.removeContribution(id);
  };

  const turnOff = async () => {
    if (await confirm({
      title: 'Turn off the pool?', message: 'New expenses will not use the pool. Your pool records stay saved and come back if you turn it on again.',
      confirmLabel: 'Turn off',
    })) money.setPoolEnabled(false);
  };

  return (
    <Screen>
      <Row style={s.between}>
        <IconBtn icon="left" label="Previous month" onPress={() => setMonth(shiftMonth(month, -1))} />
        <Txt bold size={18}>{monthLabel(month)}</Txt>
        <IconBtn icon="right" label="Next month" disabled={month > thisMonth} onPress={() => setMonth(shiftMonth(month, 1))} />
      </Row>

      <Card>
        <Txt tone="soft">{pool.shortage > 0 ? 'Short by' : 'Left in pool'}</Txt>
        <Txt bold size={34} tone={pool.shortage > 0 ? 'error' : 'success'} lines={1}>{formatMoney(pool.shortage || pool.left)}</Txt>
        <Bar part={pool.contributed ? pool.spent / pool.contributed : pool.spent ? 1 : 0}
          color={pool.shortage > 0 ? colors.error : colors.primary} track={`${colors.primary}26`} />
        <Row style={s.between}>
          <Txt size={14} tone="soft">Spent {formatMoney(pool.spent)}</Txt>
          <Txt size={14} tone="soft">Collected {formatMoney(pool.contributed)}</Txt>
        </Row>
      </Card>

      {!closed && <Btn icon="plus" title="Add money to pool" onPress={() => setAdding(true)} />}

      <Card>
        <Txt bold size={16}>Each person</Txt>
        {pool.members.map(m => (
          <Row key={m.name} divider>
            <Avatar name={m.name} />
            <View style={s.flex}>
              <Txt bold lines={1}>{m.name}</Txt>
              <Txt size={13} tone="soft">Gave {formatMoney(m.contributed)} · Used {formatMoney(m.used)}</Txt>
            </View>
            {m.returned > 0 && <View style={s.end}><Txt size={12} tone="soft">Gets back</Txt><Txt bold tone="success">{formatMoney(m.returned)}</Txt></View>}
            {m.extra > 0 && <View style={s.end}><Txt size={12} tone="soft">To add</Txt><Txt bold tone="error">{formatMoney(m.extra)}</Txt></View>}
          </Row>
        ))}
        {pool.left > 0 && <Txt size={13} tone="soft" style={s.note}>What is left is returned equally to everyone who gave money this month.</Txt>}
      </Card>

      {closed ? (
        <Card>
          <Txt bold size={16}>Month closed</Txt>
          <Txt tone="soft">{closed.left > 0 ? `${formatMoney(closed.left)} was returned.` : 'Nothing was left to return.'}</Txt>
          {changed && <Txt tone="error" size={14} style={s.note}>Expenses or contributions changed after closing, so the numbers above are different now.</Txt>}
          {isGroupOwner && <Btn small kind="outline" title="Reopen month" style={s.top} onPress={() => money.reopenMonth(month)} />}
        </Card>
      ) : month <= thisMonth && pool.contributed > 0 && pool.shortage === 0 ? (
        isGroupOwner ? <Btn kind="outline" icon="check" title="Return money and close month" onPress={close} />
          : <Txt tone="soft">The group owner can close this month.</Txt>
      ) : null}

      {entries.length > 0 && (
        <Card>
          <Txt bold size={16}>Money added</Txt>
          {entries.map(c => (
            <Row key={c.id} divider>
              <View style={s.flex}><Txt bold lines={1}>{c.name}</Txt><Txt size={13} tone="soft">{dateLabel(c.date)}</Txt></View>
              <Txt bold>{formatMoney(c.amount)}</Txt>
              {!closed && <IconBtn icon="trash" label={`Remove ${c.name} ${formatMoney(c.amount)}`} color={colors.error}
                onPress={() => remove(c.id, `${c.name}, ${formatMoney(c.amount)}`)} />}
            </Row>
          ))}
        </Card>
      )}

      <Btn small kind="outline" title="Turn off pool" onPress={turnOff} style={s.off} />
      <AddMoneySheet visible={adding} month={month} onClose={() => setAdding(false)} />
    </Screen>
  );
};

const AddMoneySheet: React.FC<{ visible: boolean; month: string; onClose: () => void }> = ({ visible, month, onClose }) => {
  const { friends } = useAppState();
  const { addContributions } = useGroupMoney();
  const [amount, setAmount] = useState('');
  const [names, setNames] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (visible) { setAmount(''); setNames(friends); setError(null); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const all = names.length === friends.length;
  const paise = toPaise(amount);
  const save = () => {
    if (!(paise > 0)) return setError('Enter the amount.');
    if (names.length === 0) return setError('Choose who gave the money.');
    addContributions(names, paise / 100, month);
    onClose();
  };

  return (
    <Sheet visible={visible} title={`Add money, ${monthLabel(month)}`} onClose={onClose}
      footer={<><ErrorText text={error} /><Btn title="Save" onPress={save} /></>}>
      <Label>Amount from each person</Label>
      <AmountField value={amount} onChangeText={t => { setAmount(cleanAmountInput(t)); setError(null); }} autoFocus />
      <Label>Who gave it?</Label>
      <Chips>
        <Chip label="Everyone" selected={all} onPress={() => setNames(all ? [] : friends)} />
        {friends.map(f => (
          <Chip key={f} label={f} selected={names.includes(f)}
            onPress={() => setNames(p => (p.includes(f) ? p.filter(n => n !== f) : [...p, f]))} />
        ))}
      </Chips>
      <Txt size={14} tone="soft" style={s.note}>
        {paise > 0 && names.length > 0 ? `Total ${formatMoney((paise * names.length) / 100)} from ${names.length}. ` : ''}
        If someone gave a different amount, add them separately.
      </Txt>
    </Sheet>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  between: { justifyContent: 'space-between' },
  end: { alignItems: 'flex-end' },
  note: { marginTop: 12 },
  top: { marginTop: 12, alignSelf: 'flex-start' },
  off: { alignSelf: 'center', marginTop: 8 },
});

export default PoolScreen;
