import { PDFDocument } from 'pdf-lib';
jest.mock('react-native-fs', () => ({ unlink: jest.fn() }));
jest.mock('react-native-html-to-pdf', () => ({ generatePDF: jest.fn() }));
import { buildReportHtml, type ReportData } from '../src/pdf/reportHtml';
import { addFooters, reportFileName } from '../src/services/pdfExport';

const friends = ['Aman', 'Riya', 'Sahil'];
const expense = (id: number, over = {}) => ({ id, createdAt: id, description: 'Milk', amount: 300, paidBy: 'Aman', splitWith: friends, date: '2026-12-10', time: '', category: 'Groceries', ...over });
const data = (over: Partial<ReportData> = {}): ReportData => ({ groupName: 'Flat', friends, expenses: [expense(1)], contributions: [], loans: [], today: '2026-12-22', ...over });
/** Visible text only. */
const text = (d: ReportData) => buildReportHtml(d).replace(/<style>.*<\/style>/s, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

it('shows the total, the result per person and how each expense is shared, but no payment list', () => {
  const t = text(data());
  expect(t).toContain('Total spent ₹300');
  expect(t).not.toContain('Who pays whom');
  expect(t).toContain('Gets back ₹200');
  expect(t).toContain('Everyone (3) ₹100 each');
  expect(t).not.toContain('Common pool');
  expect(t).not.toContain('Borrowed money');
});

it('shows only the money, nothing about sharing, for one person', () => {
  const t = text(data({ groupName: 'My expenses', friends: ['Me'], expenses: [expense(1, { paidBy: 'Me', splitWith: ['Me'] })], solo: true }));
  expect(t).toContain('Total spent ₹300');
  expect(t).toContain('Milk');
  expect(t).not.toMatch(/Paid by|Shared by|Each person|People|Only Me/);
});

it('counts an expense stored twice only once', () => {
  expect(text(data({ expenses: [expense(1), expense(1)] }))).toContain('Total spent ₹300');
});

it('adds the pool and borrowed money when the group uses them', () => {
  const t = text(data({
    expenses: [expense(1, { paidBy: 'Common Pool' })],
    contributions: [{ id: 'c', name: 'Riya', amount: 500, month: '2026-12', date: '2026-12-01', createdAt: 1 }],
    loans: [{ id: 'l', borrower: 'Sahil', lender: 'Riya', amount: 900, note: '', date: '2026-12-02', createdAt: 1, repayments: [{ id: 'r', amount: 400, date: '', createdAt: 1 }] }],
  }));
  expect(t).toContain('Pool expenses are not counted here');
  expect(t).toContain('Collected ₹500');
  expect(t).toContain('Left ₹200');
  expect(t).toContain('₹900 ₹400 ₹500');
});

it('never treats typed text as HTML', () => {
  const html = buildReportHtml(data({ groupName: '<script>x</script>', expenses: [expense(1, { description: '<img src=x>', category: '<i>दूध</i>' })] }));
  expect(html).not.toMatch(/<script|<img src=x|<i>दूध/);
  expect(html).toContain('दूध');
});

it('adds a page number to every page and makes a safe file name', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage(); pdf.addPage();
  const done = await PDFDocument.load(await addFooters(await pdf.saveAsBase64()));
  expect(done.getPages().every(p => p.node.Contents())).toBe(true);
  expect(reportFileName('Goa / घर: 2026', '2026-12-22')).toBe('BillBuddy_Goa-घर-2026_2026-12-22.pdf');
  expect(reportFileName('///', '2026-12-22')).toBe('BillBuddy_Group_2026-12-22.pdf');
});
