import { Platform } from 'react-native';
import RNFS from 'react-native-fs';
import { generatePDF } from 'react-native-html-to-pdf';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { savePdfToDownloads, savePdfWithPicker } from '../native/PdfSaver';
import { buildReportHtml, type ReportData } from '../pdf/reportHtml';

export const canSaveToDownloads = Platform.OS === 'android' && Number(Platform.Version) >= 29;

const A4 = { width: 595, height: 842 }; // points

/** Page numbers have to be added afterwards: the phone's HTML printing has no footers. */
export async function addFooters(base64: string): Promise<string> {
  const pdf = await PDFDocument.load(base64);
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const pages = pdf.getPages();
  const draw = { y: 22, size: 9, font, color: rgb(0.39, 0.45, 0.55) };
  pages.forEach((page, i) => {
    const text = `Page ${i + 1} of ${pages.length}`;
    page.drawText('Made with Bill Buddy', { ...draw, x: 31 });
    page.drawText(text, { ...draw, x: page.getWidth() - 31 - font.widthOfTextAtSize(text, draw.size) });
  });
  return pdf.saveAsBase64();
}

/** e.g. BillBuddy_Flat_2026-12-22.pdf */
export const reportFileName = (groupName: string, today: string) =>
  `BillBuddy_${groupName.replace(/[\\/:*?"<>|.\s]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'Group'}_${today}.pdf`;

/** Creates the report and saves it. Resolves with a content:// address (Android) or a file path. */
export async function exportReport(data: ReportData): Promise<string> {
  // The phone's own web view draws it, so every language, emoji and ₹ is printed correctly.
  const made = await generatePDF({ html: buildReportHtml(data), fileName: 'report', base64: true, ...A4 });
  RNFS.unlink(made.filePath).catch(() => {}); // temporary copy
  if (!made.base64) throw new Error('Empty PDF');
  const base64 = await addFooters(made.base64);

  const fileName = reportFileName(data.groupName, data.today);
  if (Platform.OS === 'android') {
    // Before Android 10, Downloads needs a storage permission. Letting the user pick the place does not.
    return canSaveToDownloads ? savePdfToDownloads(base64, fileName) : savePdfWithPicker(base64, fileName);
  }
  const path = `${RNFS.DocumentDirectoryPath}/${fileName}`;
  await RNFS.writeFile(path, base64, 'base64');
  return path;
}

