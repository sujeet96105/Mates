import React from 'react';
import ReactTestRenderer, { act } from 'react-test-renderer';
import { Text } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { runTransaction, setDoc } from 'firebase/firestore';
import { todayKey } from '../src/domain/dates';

const month = todayKey().slice(0, 7);
const friends = ['Aman', 'Rahul', 'Sahil', 'Vikas'];
const mockAddExpense = jest.fn((_: any) => Promise.resolve({ ok: true, pendingSync: false }));
let mockApp: any;
let mockMoney: any;
let mockSharing: any;

jest.mock('../src/services/firebase', () => ({ db: {}, auth: {} }));
jest.mock('../src/state/AuthProvider', () => ({ useAuth: () => ({ user: { uid: 'u1', displayName: 'Aman K' } }) }));
jest.mock('../src/state/AppStateProvider', () => ({ useAppState: () => mockApp }));
jest.mock('../src/ui/AppMessage', () => ({ useAppMessage: () => ({ showMessage: jest.fn(), confirm: jest.fn(() => Promise.resolve(true)) }) }));
jest.mock('../src/state/GroupMoneyProvider', () => ({
  ...jest.requireActual('../src/state/GroupMoneyProvider'),
  useGroupMoney: () => mockMoney,
}));

jest.mock('../src/state/SharingProvider', () => ({ useSharing: () => mockSharing }));

import HomeScreen from '../src/screens/HomeScreen';
import PoolScreen from '../src/screens/PoolScreen';
import BorrowScreen from '../src/screens/BorrowScreen';
import BalancesScreen from '../src/screens/BalancesScreen';
import ExpensesScreen from '../src/screens/ExpensesScreen';
import { AddExpenseSheet } from '../src/screens/AddExpenseSheet';
import { GroupPage } from '../src/screens/GroupPage';
import { GuidePage } from '../src/screens/GuidePage';
import { GUIDE } from '../src/guide/content';
import { GroupMoneyProvider, parseGroupMoney } from '../src/state/GroupMoneyProvider';

const metrics = { frame: { x: 0, y: 0, width: 390, height: 800 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
let tree: ReactTestRenderer.ReactTestRenderer;
const show = async (el: React.ReactElement) => {
  await act(async () => { tree = ReactTestRenderer.create(<SafeAreaProvider initialMetrics={metrics}>{el}</SafeAreaProvider>); });
};
const flat = (c: any): string => (Array.isArray(c) ? c.map(flat).join('') : typeof c === 'string' || typeof c === 'number' ? String(c) : '');
const texts = () => tree.root.findAllByType(Text).map(t => flat(t.props.children)).join('\n');
const press = async (label: string, which: 'first' | 'last' = 'first') => {
  const all = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onPress === 'function');
  const node = which === 'first' ? all[0] : all[all.length - 1];
  if (!node) throw new Error(`No button "${label}"`);
  await act(async () => { await node.props.onPress(); });
};
const type = async (label: string, value: string) => {
  const node = tree.root.findAll(n => n.props.accessibilityLabel === label && typeof n.props.onChangeText === 'function')[0];
  await act(async () => { node.props.onChangeText(value); });
};

beforeEach(() => {
  jest.clearAllMocks();
  mockApp = {
    friends, categories: ['Groceries', 'Other'], summaryData: {}, settlements: [], activeSessionId: 's1',
    sessions: [{ sessionId: 's1', sessionName: 'Flat 302', sessionType: 'Personal', createdDate: 1 }],
    expenses: [{ firestoreId: 'e1', id: 1, description: 'Vegetables', amount: 17000, paidBy: 'Common Pool', splitWith: friends, date: todayKey(), time: '', category: 'Groceries', createdAt: 1 }],
    addExpense: mockAddExpense, addCategory: jest.fn(), addFriend: jest.fn(() => null), handleRemoveExpense: jest.fn(),
    handleRemoveFriend: jest.fn(), insertSession: jest.fn(), deleteSession: jest.fn(), setActiveSessionId: jest.fn(),
  };
  Object.assign(mockApp, { isGroupOwner: true, activeOwnerId: 'u1', members: {}, solo: false, setSolo: jest.fn(), isLoading: false, groupName: 'Flat 302', monthTotals: { solo: 250, group: 17000 } });
  mockApp.sessions[0].userId = 'u1';
  mockSharing = {
    received: [], sent: [], invite: jest.fn(() => Promise.resolve(null)), openMail: jest.fn(),
    cancelInvite: jest.fn(() => Promise.resolve(null)), accept: jest.fn(() => Promise.resolve()), decline: jest.fn(), leave: jest.fn(),
  };
  mockMoney = {
    poolEnabled: true, closedMonths: {}, loans: [],
    contributions: friends.map((name, i) => ({ id: `${i}`, name, amount: 5000, month, date: `${month}-01`, createdAt: i })),
    setPoolEnabled: jest.fn(), addContributions: jest.fn(), removeContribution: jest.fn(), closeMonth: jest.fn(),
    reopenMonth: jest.fn(), addLoan: jest.fn(), addRepayment: jest.fn(), removeLoan: jest.fn(),
  };
});
afterEach(() => act(() => tree.unmount()));

it('home shows what is left in the pool', async () => {
  await show(<HomeScreen />);
  expect(texts()).toContain('₹3,000');
  expect(texts()).toContain('Vegetables');
});

it('pool shows equal returns and closes the month with its totals', async () => {
  await show(<PoolScreen />);
  expect(texts().match(/₹750/g)).toHaveLength(4);
  await press('Return money and close month');
  expect(mockMoney.closeMonth).toHaveBeenCalledWith(month, { contributed: 20000, spent: 17000, left: 3000 });
});

it('keeps member contributions available but reserves month controls for the owner', async () => {
  mockApp.isGroupOwner = false;
  await show(<PoolScreen />);
  expect(texts()).toContain('Add money to pool');
  expect(texts()).not.toContain('Return money and close month');
  expect(texts()).toContain('The group owner can close this month.');
  act(() => tree.unmount());
  mockMoney.closedMonths[month] = { contributed: 20000, spent: 17000, left: 3000, closedAt: 1 };
  await show(<PoolScreen />);
  expect(texts()).toContain('Month closed');
  expect(texts()).not.toContain('Reopen month');
});

it('adds the same contribution for everyone', async () => {
  await show(<PoolScreen />);
  await press('Add money to pool');
  await type('Amount in rupees', '1500');
  await press('Save');
  expect(mockMoney.addContributions).toHaveBeenCalledWith(friends, 1500, month);
});

it('add expense defaults to the pool and everyone, and only needs an amount', async () => {
  await show(<AddExpenseSheet visible onClose={jest.fn()} />);
  await press('Save expense');
  expect(texts()).toContain('Enter the amount.');
  await type('Amount in rupees', '400');
  await press('Vikas', 'last'); // the "Split between" chip, not "Who paid?"
  await press('Save expense');
  expect(mockAddExpense).toHaveBeenCalledWith(expect.objectContaining({
    amount: '400', paidBy: 'Common Pool', splitWith: ['Aman', 'Rahul', 'Sahil'], description: 'Groceries', date: todayKey(),
  }));
});

it('keeps a paying friend in the split', async () => {
  mockMoney.poolEnabled = false;
  await show(<AddExpenseSheet visible onClose={jest.fn()} />);
  await type('Amount in rupees', '100');
  await press('Save expense');
  expect(texts()).toContain('Choose who paid.');
  await press('Everyone'); // clears the split
  await press('Rahul'); // first match is "Who paid?"
  await press('Save expense');
  expect(mockAddExpense).toHaveBeenCalledWith(expect.objectContaining({ paidBy: 'Rahul', splitWith: ['Rahul'] }));
});

describe('just me mode', () => {
  beforeEach(() => {
    Object.assign(mockApp, {
      solo: true, friends: ['Me'], activeSessionId: 'solo',
      expenses: [{ firestoreId: 'e1', id: 1, description: 'Lunch', amount: 120, paidBy: 'Me', splitWith: ['Me'], date: todayKey(), time: '', category: 'Groceries', createdAt: 1 }],
    });
    mockMoney.poolEnabled = false;
  });

  it('adds an expense with only an amount', async () => {
    await show(<AddExpenseSheet visible onClose={jest.fn()} />);
    expect(texts()).not.toMatch(/Who paid|Split between/);
    await type('Amount in rupees', '80');
    await press('Save expense');
    expect(mockAddExpense).toHaveBeenCalledWith(expect.objectContaining({ amount: '80', paidBy: 'Me', splitWith: ['Me'], description: 'Groceries' }));
  });

  it('brings the other card to the front from both sides', async () => {
    await show(<HomeScreen />);
    await press('Switch to Flat 302, Last seen ₹17,000 this month');
    expect(mockApp.setSolo).toHaveBeenLastCalledWith(false);
    act(() => tree.unmount());
    Object.assign(mockApp, { solo: false, isLoading: true, expenses: [] }); // just switched: total first, list later
    await show(<HomeScreen />);
    expect(texts()).toContain('₹17,000');
    expect(texts()).not.toContain('Get started');
    await press('Switch to My expenses, Last seen ₹250 this month');
    expect(mockApp.setSolo).toHaveBeenLastCalledWith(true);
  });

  it('shows nothing about friends on Home, Expenses and the guide', async () => {
    await show(<HomeScreen />);
    expect(texts()).toContain('₹120');
    expect(texts()).not.toMatch(/Who pays whom|Add your friends|Me paid/);
    act(() => tree.unmount());
    await show(<ExpensesScreen />);
    expect(texts()).toContain('Lunch');
    expect(texts()).not.toContain('Me paid');
    act(() => tree.unmount());
    await show(<GuidePage topic="" onClose={jest.fn()} onOpen={jest.fn()} />);
    expect(texts()).not.toContain('Common pool');
  });

  it('shows lent and borrowed money from the user\'s side', async () => {
    const loan = { note: '', date: todayKey(), createdAt: 1, repayments: [] };
    mockMoney.loans = [{ ...loan, id: 'a', borrower: 'Ravi', lender: 'Me', amount: 500 }, { ...loan, id: 'b', borrower: 'Me', lender: 'Neha', amount: 200 }];
    await show(<BorrowScreen />);
    expect(texts()).toContain('Ravi has to return to you');
    expect(texts()).toContain('You have to return to Neha');
    expect(texts()).toMatch(/You will get back\n₹500\nYou have to return\n₹200/);
  });
});

it('offers just me mode when the group has no friends, and hides that space from the group list', async () => {
  Object.assign(mockApp, { friends: [], setSolo: jest.fn() });
  await show(<AddExpenseSheet visible onClose={jest.fn()} />);
  await press('Track only my expenses');
  expect(mockApp.setSolo).toHaveBeenCalledWith(true);
  act(() => tree.unmount());
  mockApp.sessions.push({ sessionId: 'solo', sessionName: 'My expenses', sessionType: 'Solo', createdDate: 2, userId: 'u1' });
  await show(<GroupPage visible onClose={jest.fn()} />);
  expect(texts()).not.toContain('My expenses');
});

it('records borrowed money and a part repayment', async () => {
  mockMoney.loans = [{ id: 'l1', borrower: 'Vikas', lender: 'Aman', amount: 900, note: '', date: todayKey(), createdAt: 1, repayments: [] }];
  await show(<BorrowScreen />);
  await press('Returned'); // the button on the record (the tab has no onPress label)
  await type('Amount in rupees', '1000');
  await press('Save');
  expect(texts()).toContain('Only ₹900 is left to return.');
  await type('Amount in rupees', '400');
  await press('Save');
  expect(mockMoney.addRepayment).toHaveBeenCalledWith('l1', 400);

  await press('Add borrowed money');
  await type('Amount in rupees', '250');
  await press('Sahil');
  await press('Save record');
  expect(texts()).toContain('Choose who gave the money.');
  await press('Rahul'); // still the borrower picker: Rahul replaces Sahil
  expect(mockMoney.addLoan).not.toHaveBeenCalled();
});

it('renders expenses, balances, group and every guide topic in both languages', async () => {
  await show(<ExpensesScreen />);
  expect(texts()).toContain('Vegetables');
  act(() => tree.unmount());
  mockApp.settlements = [{ key: 'p', from: 'Rahul', to: 'Aman', amount: 100 }];
  mockApp.summaryData = { Aman: { paid: 200, owes: 100, balance: 100 }, Rahul: { paid: 0, owes: 100, balance: -100 } };
  await show(<BalancesScreen />);
  expect(texts()).toContain('Has to pay');
  expect(texts()).not.toMatch(/Simplified|Use one list only/);
  act(() => tree.unmount());
  await show(<GroupPage visible onClose={jest.fn()} />);
  expect(texts()).toContain('Flat 302');
  act(() => tree.unmount());
  await show(<GuidePage topic="pool" onClose={jest.fn()} onOpen={jest.fn()} />);
  expect(texts()).toContain('Tap Start common pool.');
  GUIDE.forEach(t => expect(t.hi.steps).toHaveLength(t.en.steps.length));
});

it('reads group documents safely', () => {
  expect(parseGroupMoney(undefined)).toEqual({ poolEnabled: false, contributions: [], closedMonths: {}, loans: [] });
  const r = parseGroupMoney({ pool: { enabled: true, contributions: { a: { id: 'a', name: 'X', month, amount: 5, createdAt: 1 }, bad: {} } }, loans: { l: { id: 'l', borrower: 'A', lender: 'B', amount: 9 } } });
  expect(r.contributions).toHaveLength(1);
  expect(r.loans[0].repayments).toEqual([]);
});

it('does not write anything just by mounting the provider', async () => {
  await show(<GroupMoneyProvider><Text>x</Text></GroupMoneyProvider>);
  expect(setDoc).not.toHaveBeenCalled();
});

it('invites a friend by email', async () => {
  mockApp.members = { u2: { name: 'Rahul' } };
  await show(<GroupPage visible onClose={jest.fn()} />);
  expect(texts()).toContain('You'); // Aman is the signed-in owner
  expect(texts()).toContain('Joined');
  await press('Invite'); // first friend left to invite: Sahil
  await type("Friend's Gmail", 'sahil@gmail.com');
  await press('Write invitation email');
  expect(mockSharing.invite).toHaveBeenCalledWith('Sahil', 'sahil@gmail.com');
});

it('shows an invitation on Home and joins', async () => {
  const invite = { id: 'g_a', groupId: 'g', groupName: 'Goa trip', ownerUid: 'o', ownerName: 'Sahil', friendName: 'Aman', email: 'a@gmail.com', createdAt: 1 };
  mockSharing.received = [invite];
  await show(<HomeScreen />);
  expect(texts()).toContain('Join Goa trip?');
  await press('Join');
  expect(mockSharing.accept).toHaveBeenCalledWith(invite);
});

it('a member can leave but not remove friends or delete the group', async () => {
  Object.assign(mockApp, { isGroupOwner: false, activeOwnerId: 'o', members: { u1: { name: 'Aman' } } });
  mockApp.sessions[0].userId = 'o';
  await show(<GroupPage visible onClose={jest.fn()} />);
  await expect(press('Remove Rahul')).rejects.toThrow('No button');
  await expect(press('Delete Flat 302')).rejects.toThrow('No button');
  await press('Leave');
  expect(mockSharing.leave).toHaveBeenCalledWith('s1');
});

it('previews cleanup only for owners and keeps pool expenses protected', async () => {
  mockApp.expensesSynced = true;
  await show(<ExpensesScreen />);
  await press('Manage storage');
  await press('All time');
  expect(texts()).toContain('No eligible entries');
  expect(texts()).not.toContain('Delete all');
  act(() => tree.unmount());
  mockApp.isGroupOwner = false;
  await show(<ExpensesScreen />);
  expect(texts()).not.toContain('Manage storage');
});

it('requires sync and review before clearing and cancels if PDF export fails', async () => {
  mockApp.expensesSynced = false;
  mockApp.expenses = [1, 2].map(id => ({ ...mockApp.expenses[0], id, firestoreId: 'x' + id,
    userId: 'u1', sessionId: 's1', paidBy: 'Aman', date: '2022-01-04' }));
  await show(<ExpensesScreen />);
  await press('Manage storage');
  expect(texts()).toContain('wait for all expenses to sync');
  act(() => tree.unmount());
  mockApp.expensesSynced = true;
  await show(<ExpensesScreen />);
  await press('Manage storage');
  expect(texts()).toContain('2 entries will become 1');
  await press('Review cleanup');
  expect(texts()).toContain('Confirm cleanup');
  await press('Export PDF & clear');
  expect(texts()).toContain('Nothing was cleared');
  expect(runTransaction).not.toHaveBeenCalled();
});
