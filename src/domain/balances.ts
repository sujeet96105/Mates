// Pure balance / settlement calculations. No React or Firebase imports, so they are unit-testable.
import type { Balance, Expense, SettlementItem, SummaryData } from './types';

const expenseKey = (e: Expense): string =>
  e.firestoreId || (e.id ? `id-${e.id}` : `${e.date}-${e.time}-${e.description}-${e.amount}-${e.paidBy}`);

/** Removes duplicate expenses (same Firestore ID, local ID, or identical content), keeping the first. */
export function dedupeExpenses(expenses: Expense[]): Expense[] {
  const uniqueMap = new Map<string, Expense>();
  expenses.forEach((e) => {
    const key = expenseKey(e);
    if (!uniqueMap.has(key)) {
      uniqueMap.set(key, e);
    }
  });
  return Array.from(uniqueMap.values());
}

/**
 * Computes paid / owes / balance per friend.
 * Each expense is split equally among the payer plus `splitWith`; an empty `splitWith`
 * means "everyone except the payer" (matching how expenses are stored).
 */
export function computeBalances(expenses: Expense[], friends: string[]): SummaryData {
  const balances: { [key: string]: Balance } = {};
  friends.forEach((mate) => {
    balances[mate] = { paid: 0, owes: 0, balance: 0 };
  });

  dedupeExpenses(expenses).forEach((expense) => {
    // Normalize names to avoid silent mismatches from leading/trailing whitespace
    const payer = expense.paidBy?.trim();
    const amount = Number(expense.amount);
    if (!payer || isNaN(amount) || amount <= 0) return;

    const splitWithRaw = ((expense.splitWith?.length ?? 0) > 0
      ? expense.splitWith
      : friends.filter((f) => f !== payer)
    ).map((name) => name?.trim()).filter(Boolean);

    const allParticipants = Array.from(new Set([payer, ...splitWithRaw]));
    const splitAmount = amount / allParticipants.length;

    // Credit the payer for the full amount they fronted
    if (balances[payer] !== undefined) {
      balances[payer].paid += amount;
    }

    // Every participant (including the payer) owes their equal share
    allParticipants.forEach((mate) => {
      if (balances[mate] !== undefined) {
        balances[mate].owes += splitAmount;
      }
    });
  });

  friends.forEach((mate) => {
    if (balances[mate]) {
      balances[mate].balance = balances[mate].paid - balances[mate].owes;
    }
  });
  return balances;
}

/**
 * Greedy settlement: largest debtor pays largest creditor until everyone is within 1 cent.
 * Returns a header item followed by payment items (amounts rounded to 2 decimals).
 */
export function computeSettlements(summaryData: SummaryData, friends: string[]): SettlementItem[] {
  const creditors: { name: string; amount: number }[] = [];
  const debtors: { name: string; amount: number }[] = [];
  friends.forEach((mate) => {
    if (summaryData[mate]?.balance > 0) {
      creditors.push({ name: mate, amount: summaryData[mate].balance });
    } else if (summaryData[mate]?.balance < 0) {
      debtors.push({ name: mate, amount: -summaryData[mate].balance });
    }
  });
  creditors.sort((a, b) => b.amount - a.amount);
  debtors.sort((a, b) => b.amount - a.amount);

  const settlementItems: SettlementItem[] = [];
  if (creditors.length > 0 && debtors.length > 0) {
    settlementItems.push({ text: 'Recommended Settlements', key: 'header' });
  } else {
    settlementItems.push({ text: 'No settlements needed at this time', key: 'no-settlements' });
  }

  let creditorIndex = 0;
  let debtorIndex = 0;
  while (creditorIndex < creditors.length && debtorIndex < debtors.length) {
    const creditor = creditors[creditorIndex];
    const debtor = debtors[debtorIndex];
    const amount = Math.min(creditor.amount, debtor.amount);
    const roundedAmount = Math.round(amount * 100) / 100;
    if (roundedAmount > 0) {
      settlementItems.push({
        key: `payment-${debtorIndex}-${creditorIndex}`,
        from: debtor.name,
        to: creditor.name,
        amount: roundedAmount,
      });
    }
    creditor.amount -= amount;
    debtor.amount -= amount;
    if (creditor.amount < 0.01) {
      creditorIndex++;
    }
    if (debtor.amount < 0.01) {
      debtorIndex++;
    }
  }
  return settlementItems;
}
