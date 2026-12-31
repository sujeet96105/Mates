import React, { useEffect, useMemo, useState } from 'react';
import { useAppState } from '../state/AppStateProvider';
import { useAppMessage } from '../ui/AppMessage';
import { useGroupMoney } from '../state/GroupMoneyProvider';
import { splitPaise, toPaise } from '../domain/balances';
import { cleanAmountInput, formatMoney } from '../domain/money';
import { todayKey } from '../domain/dates';
import { POOL_NAME, SOLO_NAME, type Expense } from '../domain/types';
import { DateField } from '../ui/DateField';
import { AmountField, Btn, Chip, Chips, Empty, ErrorText, Field, Label, Row, Sheet, Txt } from '../ui/kit';
import { categoryEmoji } from '../domain/expenseList';
import { useNav } from './nav';

export const AddExpenseSheet: React.FC<{ visible: boolean; onClose: () => void; source?: Expense; editing?: boolean }> = ({ visible, onClose, source, editing }) => {
  const { friends: groupFriends, categories, addExpense, addCategory, solo, setSolo } = useAppState();
  const friends = useMemo(() => {
    if (solo) return [SOLO_NAME];
    if (!source) return groupFriends;
    return [...new Set([...source.splitWith, source.paidBy, ...groupFriends])].filter(n => n !== POOL_NAME);
  }, [solo, groupFriends, source]);
  const poolEnabled = useGroupMoney().poolEnabled && !solo;
  const { showMessage } = useAppMessage();
  const { openGroup } = useNav();

  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [paidBy, setPaidBy] = useState('');
  const [split, setSplit] = useState<string[]>([]);
  const [category, setCategory] = useState('');
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [date, setDate] = useState(todayKey());
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = React.useRef(false);
  const title = editing ? 'Edit expense' : source ? 'Duplicate expense' : 'Add expense';

  // Fresh form with everything pre-selected each time it opens: usually only the amount is needed.
  useEffect(() => {
    if (!visible) return;
    setAmount(source ? String(source.amount) : ''); setDescription(source?.description ?? '');
    setNewCategory(null); setDate(editing && source ? source.date : todayKey()); setError(null); setSaving(false);
    setPaidBy(source?.paidBy ?? (solo ? SOLO_NAME : poolEnabled ? POOL_NAME : ''));
    setSplit(source?.splitWith.length ? source.splitWith : friends);
    setCategory(source?.category ?? categories[0] ?? 'Other');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, source, editing]);

  const fromPool = paidBy === POOL_NAME;
  // Someone who pays from their own pocket is always part of the split.
  const people = useMemo(
    () => friends.filter(f => split.includes(f) || (!fromPool && f === paidBy)),
    [friends, split, fromPool, paidBy],
  );
  const paise = toPaise(amount);
  const each = people.length > 0 && paise > 0 ? splitPaise(paise, people.length)[0] / 100 : 0;
  const everyone = people.length === friends.length;

  const toggle = (name: string) => setSplit(prev => (prev.includes(name) ? prev.filter(n => n !== name) : [...prev, name]));

  const save = async () => {
    if (lock.current) return;
    if (!(paise > 0)) return setError('Enter the amount.');
    if (!paidBy) return setError('Choose who paid.');
    if (people.length === 0) return setError('Choose at least one person to split with.');
    setError(null);
    lock.current = true;
    setSaving(true);
    const chosen = newCategory?.trim() ? addCategory(newCategory) ?? category : category;
    const input = { description: description.trim() || chosen, amount, paidBy, splitWith: people, category: chosen, date };
    const result = await (editing && source ? addExpense(input, source) : addExpense(input));
    lock.current = false;
    setSaving(false);
    if (!result.ok) return setError(result.error);
    onClose();
    showMessage(editing ? { title: 'Expense updated', message: 'Balances recalculated.', variant: 'success' } : result.pendingSync
      ? { title: 'Saved on device', message: 'Pending sync. Reopen this wallet when online.', variant: 'info' }
      : { title: 'Expense added', message: solo ? `${formatMoney(Number(amount))} in ${chosen}.` : `${formatMoney(Number(amount))} split between ${people.length}.`, variant: 'success' });
  };

  if (friends.length === 0) {
    return (
      <Sheet visible={visible} title={title} onClose={() => { if (!saving) onClose(); }}>
        <Empty icon="users" title="Add your friends first" text="Expenses are split between the people in your group."
          action="Add friends" onAction={() => { onClose(); openGroup(); }} />
        <Btn kind="outline" icon="user" title="Track only my expenses" onPress={() => { onClose(); setSolo(true); }} style={{ marginTop: 12 }} />
      </Sheet>
    );
  }

  return (
    <Sheet
      visible={visible} title={title} onClose={() => { if (!saving) onClose(); }}
      footer={<>
        <ErrorText text={error} />
        <Btn title={saving ? 'Saving' : editing ? 'Save changes' : 'Save expense'} busy={saving} onPress={save} />
      </>}
    >
      <AmountField value={amount} onChangeText={t => { setAmount(cleanAmountInput(t)); setError(null); }} autoFocus />
      <Field label="What was it for?" placeholder="Vegetables, rent, movie" value={description} onChangeText={setDescription} maxLength={80} />

      {!solo && <>
      <Label>Who paid?</Label>
      <Chips>
        {(poolEnabled || source?.paidBy === POOL_NAME) && <Chip label={POOL_NAME} selected={fromPool} onPress={() => setPaidBy(POOL_NAME)} />}
        {friends.map(f => <Chip key={f} label={f} selected={paidBy === f} onPress={() => { setPaidBy(f); setError(null); }} />)}
      </Chips>

      <Label>Split between</Label>
      <Chips>
        <Chip label="Everyone" selected={everyone} onPress={() => setSplit(everyone ? [] : friends)} />
        {friends.map(f => {
          const payer = !fromPool && f === paidBy;
          return <Chip key={f} label={f} selected={people.includes(f)} locked={payer} onPress={() => toggle(f)} />;
        })}
      </Chips>
      {each > 0 && <Txt bold tone="primary" style={{ marginTop: 10 }}>{paise % people.length ? formatMoney(each - 0.01) + ' – ' : ''}{formatMoney(each)} each, {people.length} {people.length === 1 ? 'person' : 'people'}</Txt>}
      </>}

      <Label>Category</Label>
      <Chips>
        {categories.map(c => (
          <Chip key={c} label={`${categoryEmoji(c)} ${c}`} selected={newCategory === null && category === c} onPress={() => { setCategory(c); setNewCategory(null); }} />
        ))}
        <Chip label="+ New" selected={newCategory !== null} onPress={() => setNewCategory('')} />
      </Chips>
      {newCategory !== null && <Field label="New category name" value={newCategory} onChangeText={setNewCategory} maxLength={30} autoFocus />}

      <Label>Date</Label>
      <Row><DateField value={date} onChange={setDate} /></Row>
    </Sheet>
  );
};
