// Builds the PDF report as HTML. Pure (no React Native), so it can be tested and previewed anywhere.
// Order: the total, each person's result, where the money went, then every expense.
import { computeBalances, dedupeExpenses, getParticipants, isPoolExpense, toPaise } from '../domain/balances';
import { normalizeDateKey } from '../domain/dates';
import { byNewest, categoryEmoji } from '../domain/expenseList';
import { loanRemaining, loanRepaid, sortLoans, type Loan } from '../domain/loans';
import { formatMoney } from '../domain/money';
import { computePoolMonth, monthLabel, monthOf, type Contribution, type PoolMonth } from '../domain/pool';
import type { Expense, Payment } from '../domain/types';
import { LOGO_DATA_URI } from './logo';

export interface ReportData {
  groupName: string;
  friends: string[];
  expenses: Expense[];
  paymentHistory?: Payment[];
  contributions: Contribution[];
  loans: Loan[];
  /** YYYY-MM-DD */
  today: string;
  /** One person's own expenses: nothing about paying or sharing is shown. */
  solo?: boolean;
}

/** Names and descriptions are typed by people, also by other members: never put them in as HTML. */
const esc = (v: unknown) => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const money = (n: number) => `<span class="nw">${formatMoney(n)}</span>`;
const sumPaise = (list: Expense[]) => list.reduce((sum, e) => sum + (toPaise(e.amount) || 0), 0);

const dayMonth = (date: unknown) => {
  const key = normalizeDateKey(date);
  return key ? `${Number(key.slice(8))} ${monthLabel(key.slice(0, 7)).slice(0, 3)}` : '';
};
const fullDate = (date: unknown) => {
  const key = normalizeDateKey(date);
  return key ? `${dayMonth(key)} ${key.slice(0, 4)}` : '';
};

const avatar = (name: string) => `<span class="av">${esc(Array.from(name.trim())[0]?.toUpperCase() ?? '?')}</span>`;
const section = (title: string, help: string, body: string) =>
  `<section><h2>${title}</h2>${help ? `<p class="help">${help}</p>` : ''}${body}</section>`;

function eachPerson(expenses: Expense[], friends: string[], hasPool: boolean, history: Payment[]) {
  const people = Object.entries(computeBalances(expenses, friends, history));
  if (people.length === 0) return '';
  return section('Each person', `${history.some(p => !p.voidedAt) ? 'Result includes recorded repayments. Payments do not increase spending.' : 'Paid minus own share gives the result.'}${hasPool ? ' Pool expenses are not counted here.' : ''}`, `<table class="people">
    <thead><tr><th>Name</th><th class="r">Paid</th><th class="r">Own share</th><th class="r">Result</th></tr></thead>
    <tbody>${people.map(([name, b]) => `<tr>
      <td><div class="who">${avatar(name)}<b>${esc(name)}</b></div></td>
      <td class="r">${money(b.paid)}</td><td class="r">${money(b.owes)}</td>
      <td class="r">${b.balance > 0 ? `<span class="tag good">Gets back ${money(b.balance)}</span>`
        : b.balance < 0 ? `<span class="tag bad">Has to pay ${money(-b.balance)}</span>` : '<span class="tag">Settled</span>'}</td>
    </tr>`).join('')}</tbody></table>`);
}

function whereItWent(expenses: Expense[], total: number) {
  const byCategory = new Map<string, number>();
  expenses.forEach(e => byCategory.set(e.category || 'Other', (byCategory.get(e.category || 'Other') ?? 0) + (toPaise(e.amount) || 0)));
  const rows = [...byCategory].sort((a, b) => b[1] - a[1]);
  if (total <= 0) return '';
  return section('Where the money went', '', `<div class="card">${rows.map(([name, paise]) => {
    const share = (paise / total) * 100;
    return `<div class="cat"><div class="line"><span>${categoryEmoji(name)} &nbsp;${esc(name)}</span><span><b>${money(paise / 100)}</b> <em>${share < 1 ? '&lt;1' : Math.round(share)}%</em></span></div>
      <div class="bar"><i style="width:${Math.max(1.5, share).toFixed(1)}%"></i></div></div>`;
  }).join('')}</div>`);
}

function poolCard(p: PoolMonth) {
  const members = p.members.filter(m => m.contributed || m.used);
  return `<div class="card pool"><h3>${esc(monthLabel(p.month))}</h3>
    <div class="trio"><div><small>Collected</small><b>${money(p.contributed)}</b></div><div><small>Spent</small><b>${money(p.spent)}</b></div>
      <div class="${p.shortage ? 'bad' : 'good'}"><small>${p.shortage ? 'Short by' : 'Left'}</small><b>${money(p.shortage || p.left)}</b></div></div>
    <table><thead><tr><th>Name</th><th class="r">Gave</th><th class="r">Used</th><th class="r">${p.shortage ? 'Still to add' : 'Gets back'}</th></tr></thead>
    <tbody>${members.map(m => `<tr><td><b>${esc(m.name)}</b></td><td class="r">${money(m.contributed)}</td><td class="r">${money(m.used)}</td>
      <td class="r"><b>${money(p.shortage ? m.extra : m.returned)}</b></td></tr>`).join('')}</tbody></table></div>`;
}

function pool(expenses: Expense[], contributions: Contribution[], friends: string[]) {
  const months = new Set([...contributions.map(c => c.month), ...expenses.filter(isPoolExpense).map(e => monthOf(e.date))]);
  const cards = [...months].filter((m): m is string => !!m).sort().reverse()
    .map(m => computePoolMonth(expenses, contributions, friends, m)).filter(p => p.contributed || p.spent);
  if (cards.length === 0) return '';
  return section('Common pool', 'Money everyone put together. What is left at the end of a month is given back equally to those who gave.', cards.map(poolCard).join(''));
}

function borrowed(loans: Loan[], solo?: boolean) {
  if (loans.length === 0) return '';
  return section('Borrowed money', solo ? 'Not counted in the total above.' : 'Kept apart from shared expenses.', `<table>
    <thead><tr><th>Date</th><th>Who borrowed</th><th class="r">Amount</th><th class="r">Returned</th><th class="r">Still to return</th></tr></thead>
    <tbody>${sortLoans(loans).map(l => `<tr><td class="nw">${fullDate(l.date)}</td>
      <td><b>${esc(l.borrower)}</b> from <b>${esc(l.lender)}</b>${l.note ? `<small>${esc(l.note)}</small>` : ''}</td>
      <td class="r">${money(l.amount)}</td><td class="r">${money(loanRepaid(l))}</td>
      <td class="r">${loanRemaining(l) ? `<b>${money(loanRemaining(l))}</b>` : '<span class="tag good">Returned</span>'}</td></tr>`).join('')}</tbody></table>`);
}

function sharedBy(e: Expense, friends: string[]) {
  const people = getParticipants(e, friends);
  if (people.length === 0) return '';
  const everyone = friends.length > 1 && people.length === friends.length && friends.every(f => people.includes(f.trim()));
  const paise = toPaise(e.amount) || 0;
  const names = everyone ? `Everyone (${people.length})` : people.length === 1 ? `Only ${esc(people[0])}` : people.map(esc).join(', ');
  return people.length === 1 ? names : `${names}<small>${paise % people.length ? 'about ' : ''}${money(paise / people.length / 100)} each</small>`;
}

function allExpenses(expenses: Expense[], friends: string[], solo?: boolean) {
  const months = new Map<string, Expense[]>();
  expenses.forEach(e => {
    const key = monthOf(e.date) ?? '';
    months.set(key, [...(months.get(key) ?? []), e]);
  });
  return section('All expenses', expenses.some(e => e.archived) ? 'Monthly summaries replace cleared bills and show the last included date.' : 'Newest first.', [...months].map(([month, list]) => `<table class="list">
    <colgroup><col style="width:62px"><col>${solo ? '' : '<col style="width:105px"><col style="width:165px">'}<col style="width:104px"></colgroup>
    <thead><tr class="month"><th colspan="${solo ? 2 : 4}">${month ? monthLabel(month) : 'No date'}</th><th class="r">${money(sumPaise(list) / 100)}</th></tr>
      <tr><th>Date</th><th>What for</th>${solo ? '' : '<th>Paid by</th><th>Shared by</th>'}<th class="r">Amount</th></tr></thead>
    <tbody>${list.map(e => `<tr><td class="nw">${dayMonth(e.date)}</td>
      <td><b>${esc(e.description)}</b><small>${categoryEmoji(e.category)} ${esc(e.category || 'Other')}</small></td>
      ${solo ? '' : `<td>${esc(e.paidBy)}</td><td>${sharedBy(e, friends)}</td>`}<td class="r"><b>${money((toPaise(e.amount) || 0) / 100)}</b></td></tr>`).join('')}</tbody></table>`).join(''));
}

export function buildReportHtml({ groupName, friends, expenses: raw, contributions, loans, today, solo, paymentHistory: history = [] }: ReportData): string {
  const expenses = dedupeExpenses(raw).sort(byNewest);
  const total = sumPaise(expenses);
  const dates = expenses.map(e => normalizeDateKey(e.date)).filter((d): d is string => !!d).sort();
  const first = fullDate(dates[0]);
  const last = fullDate(dates[dates.length - 1]);
  const people = friends.length || Object.keys(computeBalances(expenses, friends, history)).length;
  const hasPool = expenses.some(isPoolExpense);

  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(groupName)}</title><style>${CSS}</style></head><body>
    <header>
      <div class="brand"><img src="${LOGO_DATA_URI}"><div><b>Bill Buddy</b><small>Expense report</small></div><span>Made on ${fullDate(today)}</span></div>
      <h1>${esc(groupName)}</h1>
      <p>${first === last ? first : `${first} to ${last}`}</p>
      <div class="facts"><div class="main"><small>Total spent</small><b>${money(total / 100)}</b></div>
        <div><small>${expenses.some(e => e.archived) ? 'Records' : 'Expenses'}</small><b>${expenses.length}</b></div>${solo ? '' : `<div><small>People</small><b>${people}</b></div>`}</div>
    </header>
    ${solo ? '' : eachPerson(expenses, friends, hasPool, history)}
    ${whereItWent(expenses, total)}
    ${pool(expenses, contributions, friends)}
    ${borrowed(loans, solo)}
    ${allExpenses(expenses, friends, solo)}
  </body></html>`;
}

// Colours come from the logo (green to blue), darkened where white text sits on them.
// The bottom page margin is where pdfExport.ts prints the page number.
const CSS = `
@page { size: A4; margin: 11mm 11mm 17mm; }
* { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
body { margin: 0; font: 14.5px/1.45 Roboto, "Noto Sans", "Segoe UI", sans-serif; color: #0F172A; }
b { font-weight: 700; } .nw { white-space: nowrap; } .r { text-align: right !important; }
small { display: block; font-size: 13px; color: #475569; font-weight: 400; }
header { background: linear-gradient(120deg, #0A8071, #0F6AA6); color: #fff; border-radius: 20px; padding: 24px 26px; }
header small, header p { color: rgba(255,255,255,.88); }
.brand { display: flex; align-items: center; gap: 12px; }
.brand img { width: 46px; height: 46px; } .brand b { font-size: 17px; line-height: 1.2; } .brand span { margin-left: auto; font-size: 13px; }
h1 { font-size: 30px; line-height: 1.2; margin: 20px 0 2px; overflow-wrap: anywhere; } header p { margin: 0; }
.facts { display: flex; gap: 10px; margin-top: 18px; }
.facts div { flex: 1; background: rgba(255,255,255,.15); border-radius: 14px; padding: 11px 15px; } .facts .main { flex: 2; }
.facts b { font-size: 23px; line-height: 1.25; }
section { margin-top: 26px; }
h2 { font-size: 19px; line-height: 1.3; margin: 0 0 3px; break-after: avoid; break-inside: avoid; }
h2::before { content: ""; display: inline-block; width: 5px; height: 18px; border-radius: 3px; background: #1EC9A9; margin-right: 9px; vertical-align: -2px; }
h3 { font-size: 15px; margin: 0 0 10px; }
.help { color: #475569; margin: 0 0 10px; font-size: 13.5px; break-after: avoid; }
h2 + .card, h2 + table { margin-top: 10px; }
.card { border: 1px solid #DCE5EA; border-radius: 14px; padding: 13px 16px; margin-bottom: 9px; break-inside: avoid; }
.who { display: flex; align-items: center; gap: 10px; min-width: 0; overflow-wrap: anywhere; }
.av { flex: none; width: 32px; height: 32px; border-radius: 16px; background: #DDF5EF; color: #0A7566; font-weight: 700; font-size: 14px; line-height: 32px; text-align: center; }
table { width: 100%; border-collapse: collapse; } thead { display: table-header-group; } tr { break-inside: avoid; }
th { text-align: left; font-size: 13px; font-weight: 700; color: #475569; padding: 7px 9px; border-bottom: 2px solid #CFE3E6; }
td { padding: 9px; border-bottom: 1px solid #E6EDF0; vertical-align: middle; overflow-wrap: anywhere; }
.tag { display: inline-block; border-radius: 20px; padding: 3px 11px; background: #EEF2F5; font-weight: 700; font-size: 13.5px; }
.good.tag { background: #DDF7EC; color: #066B4F; } .bad.tag { background: #FDE8E8; color: #B42318; }
.cat { margin: 5px 0 11px; } .line { display: flex; justify-content: space-between; gap: 12px; } em { font-style: normal; color: #475569; display: inline-block; width: 38px; text-align: right; }
.bar { height: 8px; border-radius: 4px; background: #E9F0F2; margin-top: 5px; } .bar i { display: block; height: 8px; border-radius: 4px; background: linear-gradient(90deg, #1EC9A9, #1592C8); }
.trio { display: flex; gap: 9px; margin-bottom: 8px; } .trio div { flex: 1; background: #F1F6F8; border-radius: 11px; padding: 8px 12px; } .trio b { font-size: 17px; }
.trio .good { background: #DDF7EC; } .trio .bad { background: #FDE8E8; } .pool tbody tr:last-child td { border-bottom: 0; }
.list { table-layout: fixed; margin-bottom: 20px; }
.list .month th { background: #E4F5F3; color: #0A5F55; font-size: 14px; border: 0; padding: 9px 11px; }
.list:last-child { margin-bottom: 0; }
`;
