import React from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import type { Expense } from '../domain/types';
import { isPoolExpense } from '../domain/balances';
import { categoryEmoji } from '../domain/expenseList';
import { formatMoney } from '../domain/money';
import { dateLabel } from '../ui/DateField';
import { Txt } from '../ui/kit';
import { useAppState } from '../state/AppStateProvider';
import { useTheme } from '../theme/useTheme';

export const ExpenseRow: React.FC<{ expense: Expense; onPress?: () => void }> = ({ expense, onPress }) => {
  const { colors } = useTheme();
  const { solo } = useAppState();
  return (
    <TouchableOpacity style={s.row} onPress={onPress} disabled={!onPress} activeOpacity={0.6} accessibilityRole="button">
      <View style={[s.icon, { backgroundColor: `${colors.primary}1F` }]}><Txt size={18}>{categoryEmoji(expense.category)}</Txt></View>
      <View style={s.flex}>
        <Txt bold lines={1}>{expense.description}</Txt>
        <Txt tone="soft" size={13} lines={1}>
          {solo ? expense.category : isPoolExpense(expense) ? 'From pool' : `${expense.paidBy} paid`} · {dateLabel(expense.date)}
        </Txt>
      </View>
      <Txt bold>{formatMoney(Number(expense.amount))}</Txt>
    </TouchableOpacity>
  );
};

const s = StyleSheet.create({
  flex: { flex: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  icon: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
