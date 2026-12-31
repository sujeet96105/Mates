import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useAppState } from '../state/AppStateProvider';
import { useAppMessage } from '../ui/AppMessage';
import { useTheme } from '../theme/useTheme';
import { useGroupMoney } from '../state/GroupMoneyProvider';
import { toPaise } from '../domain/balances';
import { todayKey } from '../domain/dates';
import { loanRemaining, loanRepaid, sortLoans, totalPending, type Loan } from '../domain/loans';
import { cleanAmountInput, formatMoney } from '../domain/money';
import { SOLO_NAME } from '../domain/types';
import { DateField, dateLabel } from '../ui/DateField';
import { AmountField, Avatar, Btn, Card, Chip, Chips, Empty, ErrorText, Field, IconBtn, Label, Row, Screen, Segments, Sheet, Txt } from '../ui/kit';

/** In "Just me" mode the user is addressed as "you". */
const describe = (l: Loan, solo: boolean) => {
  const iBorrowed = solo && l.borrower === SOLO_NAME;
  const to = solo && l.lender === SOLO_NAME ? 'you' : l.lender;
  const from = iBorrowed ? 'You' : l.borrower;
  return { from, to, other: iBorrowed ? l.lender : l.borrower, status: `${from} ${loanRemaining(l) > 0 ? `${iBorrowed ? 'have' : 'has'} to return to` : 'returned to'} ${to}` };
};

const BorrowScreen: React.FC = () => {
  const { solo } = useAppState();
  const { colors } = useTheme();
  const { confirm } = useAppMessage();
  const { loans, removeLoan } = useGroupMoney();
  const [view, setView] = useState('pending');
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<Loan | null>(null);

  const sorted = useMemo(() => sortLoans(loans), [loans]);
  const shown = sorted.filter(l => (loanRemaining(l) > 0) === (view === 'pending'));

  const remove = async (l: Loan) => {
    if (await confirm({
      title: 'Delete this record?', message: `${describe(l, solo).from} borrowed ${formatMoney(l.amount)} from ${describe(l, solo).to}.`,
      confirmLabel: 'Delete', destructive: true,
    })) removeLoan(l.id);
  };

  return (
    <Screen>
      {solo ? (
        <Card>
          <Row style={s.between}><Txt tone="soft" style={s.flex}>You will get back</Txt><Txt bold size={22} tone="success">{formatMoney(totalPending(loans.filter(l => l.lender === SOLO_NAME)))}</Txt></Row>
          <Row style={s.between} divider><Txt tone="soft" style={s.flex}>You have to return</Txt><Txt bold size={22} tone="error">{formatMoney(totalPending(loans.filter(l => l.borrower === SOLO_NAME)))}</Txt></Row>
        </Card>
      ) : (
        <Card>
          <Txt tone="soft">Still to be returned</Txt>
          <Txt bold size={34} lines={1}>{formatMoney(totalPending(loans))}</Txt>
          <Txt size={13} tone="soft">Kept separate from shared expenses and the pool.</Txt>
        </Card>
      )}
      <Btn icon="plus" title="Add borrowed money" onPress={() => setAdding(true)} />

      {loans.length === 0 ? (
        <Empty icon="handshake" title="No records yet" text={solo ? 'When you lend or borrow money, note it here so you do not forget.' : 'When a friend borrows money, note it here so nobody forgets.'} />
      ) : <>
        <Segments value={view} onChange={setView} items={[{ id: 'pending', label: 'Pending' }, { id: 'done', label: 'Returned' }]} />
        {shown.length === 0 && (
          <Card><Txt tone="soft" style={s.center}>{view === 'pending' ? 'All money has been returned.' : 'Nothing returned in full yet.'}</Txt></Card>
        )}
        {shown.map(l => {
          const left = loanRemaining(l);
          const repaid = loanRepaid(l);
          return (
            <Card key={l.id}>
              <Row>
                <Avatar name={describe(l, solo).other} />
                <View style={s.flex}>
                  <Txt bold>{describe(l, solo).status}</Txt>
                  <Txt size={13} tone="soft">{dateLabel(l.date)}{l.note ? ` · ${l.note}` : ''}</Txt>
                </View>
                <IconBtn icon="trash" label="Delete record" color={colors.error} onPress={() => remove(l)} />
              </Row>
              <Row style={s.between} divider>
                <View>
                  <Txt bold size={20} tone={left > 0 ? 'error' : 'success'}>{formatMoney(left > 0 ? left : l.amount)}</Txt>
                  {left > 0 && repaid > 0 && <Txt size={13} tone="soft">{formatMoney(repaid)} of {formatMoney(l.amount)} returned</Txt>}
                </View>
                {left > 0 && <Btn small icon="check" title="Returned" onPress={() => setPaying(l)} />}
              </Row>
              {l.repayments.map(r => (
                <Txt key={r.id} size={13} tone="soft" style={s.repay}>{formatMoney(r.amount)} returned, {dateLabel(r.date)}</Txt>
              ))}
            </Card>
          );
        })}
      </>}
      <AddLoanSheet visible={adding} onClose={() => setAdding(false)} />
      <RepaySheet loan={paying} onClose={() => setPaying(null)} />
    </Screen>
  );
};

const OTHER = '\u0000other';

/** Friend chips plus a free-text name for someone outside the group. */
const PersonPicker: React.FC<{ label: string; value: string; onChange: (v: string) => void; hide?: string }> = ({ label, value, onChange, hide }) => {
  const { friends } = useAppState();
  const [other, setOther] = useState(false);
  useEffect(() => { if (value && friends.includes(value)) setOther(false); }, [value, friends]);
  return (
    <>
      <Label>{label}</Label>
      <Chips>
        {friends.filter(f => f !== hide).map(f => <Chip key={f} label={f} selected={!other && value === f} onPress={() => { setOther(false); onChange(f); }} />)}
        <Chip key={OTHER} label="Someone else" selected={other} onPress={() => { setOther(true); onChange(''); }} />
      </Chips>
      {other && <View style={s.top}><Field placeholder="Name" value={value} onChangeText={onChange} maxLength={40} autoFocus /></View>}
    </>
  );
};

const AddLoanSheet: React.FC<{ visible: boolean; onClose: () => void }> = ({ visible, onClose }) => {
  const { addLoan } = useGroupMoney();
  const [amount, setAmount] = useState('');
  const [borrower, setBorrower] = useState('');
  const [lender, setLender] = useState('');
  const [note, setNote] = useState('');
  const [date, setDate] = useState(todayKey());
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) { setAmount(''); setBorrower(''); setLender(''); setNote(''); setDate(todayKey()); setError(null); }
  }, [visible]);

  const save = () => {
    const paise = toPaise(amount);
    const from = borrower.trim();
    const to = lender.trim();
    if (!(paise > 0)) return setError('Enter the amount.');
    if (!from) return setError('Choose who borrowed.');
    if (!to) return setError('Choose who gave the money.');
    if (from.toLowerCase() === to.toLowerCase()) return setError('Choose two different people.');
    addLoan({ borrower: from, lender: to, amount: paise / 100, note: note.trim(), date });
    onClose();
  };

  return (
    <Sheet visible={visible} title="Add borrowed money" onClose={onClose}
      footer={<><ErrorText text={error} /><Btn title="Save record" onPress={save} /></>}>
      <AmountField value={amount} onChangeText={t => { setAmount(cleanAmountInput(t)); setError(null); }} autoFocus />
      <PersonPicker label="Who borrowed?" value={borrower} onChange={v => { setBorrower(v); if (v && v === lender) setLender(''); setError(null); }} />
      <PersonPicker label="Who gave the money?" value={lender} hide={borrower} onChange={v => { setLender(v); setError(null); }} />
      <Field label="Note (optional)" placeholder="Phone recharge" value={note} onChangeText={setNote} maxLength={80} />
      <Label>Date</Label>
      <DateField value={date} onChange={setDate} />
    </Sheet>
  );
};

const RepaySheet: React.FC<{ loan: Loan | null; onClose: () => void }> = ({ loan, onClose }) => {
  const { addRepayment } = useGroupMoney();
  const { solo } = useAppState();
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = React.useRef(false);
  const left = loan ? loanRemaining(loan) : 0;

  useEffect(() => {
    if (loan) { setAmount(String(loanRemaining(loan))); setError(null); }
  }, [loan]);

  const save = async () => {
    const paise = toPaise(amount);
    if (!loan || lock.current) return;
    if (!(paise > 0)) return setError('Enter the amount.');
    if (paise > toPaise(left)) return setError(`Only ${formatMoney(left)} is left to return.`);
    lock.current = true;
    setSaving(true);
    try {
      await addRepayment(loan.id, paise / 100);
      onClose();
    } catch {
      setError('Could not record repayment. Check your connection and the latest amount left.');
    } finally {
      lock.current = false;
      setSaving(false);
    }
  };

  return (
    <Sheet visible={!!loan} title="Money returned" onClose={() => { if (!saving) onClose(); }}
      footer={<><ErrorText text={error} /><Btn title="Save" busy={saving} onPress={save} /></>}>
      <Txt tone="soft" style={s.lead}>{loan ? `${describe(loan, solo).from} to ${describe(loan, solo).to}. ${formatMoney(left)} left. If only a part came back, change the amount.` : ''}</Txt>
      <AmountField value={amount} onChangeText={t => { setAmount(cleanAmountInput(t)); setError(null); }} />
    </Sheet>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  between: { justifyContent: 'space-between' },
  center: { textAlign: 'center' },
  repay: { marginTop: 6 },
  top: { marginTop: 8 },
  lead: { marginBottom: 12 },
});

export default BorrowScreen;
