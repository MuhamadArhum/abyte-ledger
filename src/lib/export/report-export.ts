import ExcelJS from 'exceljs';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { APP_NAME, DEVELOPER_NAME } from '@/constants';
import { formatDateTime } from '@/lib/dates';
import type { ReportCell, ReportResult, ReportRow } from '@/types';

export type CompanyInfo = {
  companyName: string;
  companyLogo: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  currency: string;
  currencySymbol: string;
  timezone: string;
  dateFormat: string;
};

/**
 * Neutralise spreadsheet formula injection: text values that begin with a
 * formula trigger are prefixed with an apostrophe so spreadsheet applications
 * treat them as plain text.
 */
export function sanitizeSpreadsheetText(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) return `'${value}`;
  return value;
}

function parseImageDataUrl(
  dataUrl: string | null,
): { extension: 'png' | 'jpeg'; base64: string; mime: 'PNG' | 'JPEG' } | null {
  if (!dataUrl) return null;
  const match = /^data:image\/(png|jpeg|jpg);base64,([A-Za-z0-9+/=\s]+)$/.exec(dataUrl);
  if (!match) return null;
  const isPng = match[1] === 'png';
  return {
    extension: isPng ? 'png' : 'jpeg',
    base64: match[2].replace(/\s+/g, ''),
    mime: isPng ? 'PNG' : 'JPEG',
  };
}

// ---------------------------------------------------------------------------
// Excel (ExcelJS)
// ---------------------------------------------------------------------------

function columnWidths(report: ReportResult): number[] {
  return report.columns.map((col, idx) => {
    const sampleCells = [...report.rows, ...report.totals].map((r) => r.cells[idx]).filter(Boolean) as ReportCell[];
    const numericKinds = new Set(sampleCells.map((c) => c.numericType));
    if (numericKinds.has('balance') && !numericKinds.has('int')) return 20;
    if (numericKinds.has('money') || numericKinds.has('moneySigned')) {
      if (col.key === 'sr') return 8;
      if (col.key === 'count') return 13;
      return 16;
    }
    if (col.key === 'sr') return report.columns.some((c) => c.key === 'narration') ? 16 : 7;
    if (numericKinds.has('int')) return 13;
    if (col.key === 'date') return 12;
    let maxLen = col.header.length;
    for (const row of report.rows) {
      const cell = row.cells[idx];
      if (!cell) continue;
      const len = Math.max(...cell.text.split('\n').map((l) => l.length));
      if (len > maxLen) maxLen = len;
    }
    if (col.key === 'description') return Math.min(42, Math.max(24, maxLen + 2));
    if (col.key === 'party') return Math.min(34, Math.max(18, maxLen + 2));
    if (col.key === 'number') return 16;
    if (col.key === 'reference') return Math.min(22, Math.max(12, maxLen + 2));
    return Math.min(32, Math.max(10, maxLen + 2));
  });
}

function excelCellValue(cell: ReportCell): ExcelJS.CellValue {
  if (cell.isoDate && cell.isoDate >= '1900-03-01') return new Date(cell.isoDate + 'T00:00:00Z');
  if (cell.numeric !== undefined && cell.numeric !== null && Number.isFinite(cell.numeric)) {
    return cell.numeric;
  }
  if (!cell.text) return null;
  return sanitizeSpreadsheetText(cell.text);
}

function excelNumFmt(cell: ReportCell): string | undefined {
  switch (cell.numericType) {
    case 'money':
      return '#,##0.00';
    case 'moneySigned':
      return '#,##0.00;-#,##0.00';
    case 'balance':
      return '#,##0.00" Dr";#,##0.00" Cr";0.00" Settled"';
    case 'int':
      return '#,##0';
    default:
      return undefined;
  }
}

export async function buildExcelReport(report: ReportResult, company: CompanyInfo): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = `${APP_NAME} (${DEVELOPER_NAME})`;
  workbook.lastModifiedBy = APP_NAME;
  workbook.created = new Date();
  workbook.modified = new Date();

  const sheetName = report.title.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Report';
  const worksheet = workbook.addWorksheet(sheetName, {
    pageSetup: {
      paperSize: 9,
      orientation: report.orientation,
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
    views: [{ state: 'frozen', ySplit: 6 }],
  });

  const colCount = report.columns.length;
  const lastColLetter = worksheet.getColumn(colCount).letter;
  const widths = columnWidths(report);
  widths.forEach((w, i) => {
    worksheet.getColumn(i + 1).width = w;
  });

  // Company logo (PNG/JPEG only — ExcelJS does not embed WebP).
  const logo = parseImageDataUrl(company.companyLogo);
  let headerStartCol = 1;
  if (logo) {
    try {
      const imageId = workbook.addImage({ base64: logo.base64, extension: logo.extension });
      worksheet.addImage(imageId, {
        tl: { col: 0.1, row: 0.1 },
        ext: { width: 64, height: 64 },
      });
      headerStartCol = 2;
    } catch {
      headerStartCol = 1;
    }
  }

  const headerEndCol = colCount;
  const mergeHeader = (row: number) => {
    if (headerStartCol <= headerEndCol && headerEndCol > headerStartCol) {
      worksheet.mergeCells(row, headerStartCol, row, headerEndCol);
    }
  };

  // Row 1: Company name
  const companyCell = worksheet.getCell(1, headerStartCol);
  companyCell.value = sanitizeSpreadsheetText(company.companyName);
  companyCell.font = { bold: true, size: 16, color: { argb: 'FF0F172A' } };
  companyCell.alignment = { vertical: 'middle', horizontal: 'left' };
  mergeHeader(1);
  worksheet.getRow(1).height = 24;

  // Row 2: Report title
  const titleCell = worksheet.getCell(2, headerStartCol);
  titleCell.value = sanitizeSpreadsheetText(report.title);
  titleCell.font = { bold: true, size: 13, color: { argb: 'FF1D4ED8' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
  mergeHeader(2);
  worksheet.getRow(2).height = 20;

  // Row 3: Date range
  const rangeCell = worksheet.getCell(3, headerStartCol);
  rangeCell.value = sanitizeSpreadsheetText(`Date Range: ${report.dateRangeLabel}`);
  rangeCell.font = { size: 10, color: { argb: 'FF334155' } };
  mergeHeader(3);

  // Row 4: Company contact + generation info
  const contactParts = [
    company.address,
    company.phone ? `Phone: ${company.phone}` : null,
    company.email ? `Email: ${company.email}` : null,
  ].filter(Boolean);
  const infoCell = worksheet.getCell(4, headerStartCol);
  infoCell.value = sanitizeSpreadsheetText(
    `${contactParts.join(' | ')}${contactParts.length ? ' | ' : ''}Generated: ${formatDateTime(report.generatedAt, company.timezone, company.dateFormat)} | Currency: ${company.currency} (${company.currencySymbol})`,
  );
  infoCell.font = { size: 9, color: { argb: 'FF64748B' } };
  mergeHeader(4);

  // Row 5: filters
  const filterCell = worksheet.getCell(5, headerStartCol);
  filterCell.value = sanitizeSpreadsheetText(report.filterSummary.join(' | '));
  filterCell.font = { size: 9, color: { argb: 'FF64748B' } };
  filterCell.alignment = { wrapText: true };
  mergeHeader(5);
  worksheet.getRow(5).height = Math.max(15, 15 * Math.ceil(report.filterSummary.join(' | ').length / 140));

  // Row 6: table header
  const headerRow = worksheet.getRow(6);
  headerRow.height = 22;
  report.columns.forEach((col, idx) => {
    const cell = headerRow.getCell(idx + 1);
    cell.value = col.header;
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } };
    cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
    cell.alignment = { vertical: 'middle', horizontal: col.align, wrapText: true };
    cell.border = {
      top: { style: 'thin', color: { argb: 'FF1E3A8A' } },
      bottom: { style: 'thin', color: { argb: 'FF1E3A8A' } },
      left: { style: 'thin', color: { argb: 'FF3B82F6' } },
      right: { style: 'thin', color: { argb: 'FF3B82F6' } },
    };
  });

  const writeReportRow = (row: ReportRow, rowIndex: number, isTotal: boolean) => {
    const excelRow = worksheet.getRow(rowIndex);
    const kind = isTotal ? 'total' : row.kind;
    report.columns.forEach((col, idx) => {
      const reportCell = row.cells[idx] ?? { text: '', align: col.align };
      const cell = excelRow.getCell(idx + 1);
      cell.value = excelCellValue(reportCell);
      const numFmt = reportCell.isoDate ? company.dateFormat.toLowerCase() : excelNumFmt(reportCell);
      if (numFmt) cell.numFmt = numFmt;
      cell.alignment = {
        vertical: 'middle',
        horizontal: reportCell.align ?? col.align,
        wrapText: false,
      };
      cell.font = {
        size: 10,
        bold: isTotal || kind === 'total',
        italic: kind === 'opening',
        color: { argb: isTotal ? 'FF0F172A' : 'FF1E293B' },
      };
      if (isTotal) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
        cell.border = { top: { style: 'thin', color: { argb: 'FF334155' } } };
      } else if (kind === 'opening') {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEFF6FF' } };
      } else if (rowIndex % 2 === 1) {
        cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF8FAFC' } };
      }
    });
  };

  let currentRow = 7;
  for (const row of report.rows) {
    writeReportRow(row, currentRow, false);
    currentRow += 1;
  }
  const lastDataRow = currentRow - 1;
  for (const total of report.totals) {
    writeReportRow(total, currentRow, true);
    currentRow += 1;
  }

  if (report.rows.length > 0) {
    worksheet.autoFilter = {
      from: { row: 6, column: 1 },
      to: { row: lastDataRow, column: colCount },
    };
  }

  if (report.notes.length > 0) {
    currentRow += 1;
    for (const note of report.notes) {
      const noteCell = worksheet.getCell(currentRow, 1);
      noteCell.value = sanitizeSpreadsheetText(`Note: ${note}`);
      noteCell.font = { size: 9, italic: true, color: { argb: 'FF64748B' } };
      currentRow += 1;
    }
  }

  // Print setup: repeat header rows on each printed page.
  worksheet.pageSetup.printTitlesRow = '1:6';
  void lastColLetter;

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer as ArrayBuffer);
}

// ---------------------------------------------------------------------------
// PDF (jsPDF + jsPDF-AutoTable)
// ---------------------------------------------------------------------------

const PDF_COLORS = {
  navy: [15, 23, 42] as [number, number, number],
  blue: [29, 78, 216] as [number, number, number],
  slate: [71, 85, 105] as [number, number, number],
  light: [241, 245, 249] as [number, number, number],
  border: [203, 213, 225] as [number, number, number],
  white: [255, 255, 255] as [number, number, number],
};

export async function buildPdfReport(report: ReportResult, company: CompanyInfo): Promise<Buffer> {
  const doc = new jsPDF({ orientation: report.orientation, unit: 'mm', format: 'a4', compress: true });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 9;
  const contentWidth = pageWidth - margin * 2;
  const generatedLabel = formatDateTime(report.generatedAt, company.timezone, company.dateFormat);
  const logo = parseImageDataUrl(company.companyLogo);
  const headerBottom = 40;

  const drawPageHeader = (pageNumber: number) => {
    doc.setPage(pageNumber);
    if (pageNumber === 1) {
      let textX = margin;
      if (logo) {
        try {
          doc.addImage(logo!.base64, logo!.mime, margin, 8, 15, 15);
          textX = margin + 18;
        } catch {
          textX = margin;
        }
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(14);
      doc.setTextColor(...PDF_COLORS.navy);
      doc.text(company.companyName.slice(0, 70), textX, 13);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...PDF_COLORS.slate);
      const contact = [
        company.address,
        company.phone ? `Phone: ${company.phone}` : null,
        company.email ? `Email: ${company.email}` : null,
      ]
        .filter(Boolean)
        .join('  |  ');
      if (contact) doc.text(contact.slice(0, 140), textX, 17.5);
      doc.text(`${report.title}  |  Currency: ${company.currency} (${company.currencySymbol})`, textX, 22);

      doc.setDrawColor(...PDF_COLORS.blue);
      doc.setLineWidth(0.5);
      doc.line(margin, 25.5, pageWidth - margin, 25.5);

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(13);
      doc.setTextColor(...PDF_COLORS.navy);
      doc.text(report.title.slice(0, 90), margin, 31);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...PDF_COLORS.slate);
      doc.text(`Date Range: ${report.dateRangeLabel}`, margin, 35.5);
      doc.text(`Generated: ${generatedLabel}`, pageWidth - margin, 35.5, { align: 'right' });
      const filtersLine = report.filterSummary.join('  |  ');
      doc.setFontSize(7);
      doc.text(filtersLine.slice(0, 220), margin, 39);
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.setTextColor(...PDF_COLORS.navy);
      doc.text(company.companyName.slice(0, 60), margin, 10);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...PDF_COLORS.slate);
      doc.text(report.title.slice(0, 70), pageWidth - margin, 10, { align: 'right' });
      doc.setDrawColor(...PDF_COLORS.border);
      doc.setLineWidth(0.2);
      doc.line(margin, 12.5, pageWidth - margin, 12.5);
      doc.setFontSize(7.5);
      doc.text(`Date Range: ${report.dateRangeLabel}`, margin, 16.5);
      doc.text(`Currency: ${company.currency} (${company.currencySymbol})`, pageWidth - margin, 16.5, {
        align: 'right',
      });
    }
  };

  // Prepare table body: data rows followed by totals rows.
  const bodyRows = [...report.rows, ...(report.rows.length > 0 ? report.totals : [])];
  const dataRowCount = report.rows.length;
  const openingRowFlags = report.rows.map((r) => r.kind === 'opening' || r.kind === 'section');

  const head = [report.columns.map((c) => c.header)];
  const body = bodyRows.map((row) =>
    report.columns.map((col, idx) => {
      const cell = row.cells[idx];
      return cell ? cell.text : '';
    }),
  );

  const columnStyles: Record<number, { halign: 'left' | 'right' | 'center' }> = {};
  report.columns.forEach((col, idx) => {
    columnStyles[idx] = { halign: col.align };
  });

  // Estimate font size: wider tables use smaller text.
  const fontSize = report.columns.length >= 10 ? 6.8 : report.columns.length >= 8 ? 7.2 : 8;

  drawPageHeader(1);

  let tableEndY = headerBottom;

  if (body.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(10);
    doc.setTextColor(...PDF_COLORS.slate);
    doc.text(report.emptyMessage, pageWidth / 2, headerBottom + 12, { align: 'center' });
    tableEndY = headerBottom + 16;
  } else {
    autoTable(doc, {
      head,
      body,
      startY: headerBottom + 1.5,
      theme: 'grid',
      margin: { top: headerBottom + 2, left: margin, right: margin, bottom: 16 },
      styles: {
        font: 'helvetica',
        fontSize,
        cellPadding: { top: 1.5, bottom: 1.5, left: 1.6, right: 1.6 },
        overflow: 'linebreak',
        valign: 'middle',
        lineColor: PDF_COLORS.border,
        lineWidth: 0.15,
        textColor: PDF_COLORS.navy,
        minCellHeight: 5.5,
      },
      headStyles: {
        fillColor: PDF_COLORS.blue,
        textColor: PDF_COLORS.white,
        fontStyle: 'bold',
        fontSize,
        halign: 'left',
        valign: 'middle',
        lineColor: PDF_COLORS.blue,
        lineWidth: 0.15,
      },
      alternateRowStyles: { fillColor: [248, 250, 252] },
      columnStyles,
      showHead: 'everyPage',
      didParseCell: (data) => {
        if (data.section === 'body') {
          const rowIndex = data.row.index;
          if (rowIndex >= dataRowCount) {
            data.cell.styles.fontStyle = 'bold';
            data.cell.styles.fillColor = PDF_COLORS.light;
            data.cell.styles.lineColor = [100, 116, 139];
            data.cell.styles.lineWidth = { top: 0.3, bottom: 0.15, left: 0.15, right: 0.15 };
          } else if (openingRowFlags[rowIndex]) {
            data.cell.styles.fontStyle = 'italic';
            data.cell.styles.fillColor = [239, 246, 255];
          }
        }
      },
      didDrawPage: (data) => {
        if (data.pageNumber > 1) drawPageHeader(data.pageNumber);
      },
    });
    const last = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable;
    tableEndY = last?.finalY ?? headerBottom;
    if (tableEndY > pageHeight - 16) tableEndY = pageHeight - 16;
  }

  // Summary block
  if (report.summary.length > 0) {
    const columns = 2;
    const perRow = Math.ceil(report.summary.length / columns);
    const boxHeight = perRow * 5.2 + 8;
    let y = tableEndY + 6;
    if (y + boxHeight > pageHeight - 14) {
      doc.addPage();
      drawPageHeader(doc.getNumberOfPages());
      y = 24;
    }
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(...PDF_COLORS.border);
    doc.setLineWidth(0.2);
    doc.roundedRect(margin, y, contentWidth, boxHeight, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(...PDF_COLORS.navy);
    doc.text('Summary', margin + 3, y + 5);
    const colWidth = (contentWidth - 6) / columns;
    report.summary.forEach((item, idx) => {
      const col = Math.floor(idx / perRow);
      const row = idx % perRow;
      const x = margin + 3 + col * colWidth;
      const itemY = y + 10 + row * 5.2;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...PDF_COLORS.slate);
      doc.text(`${item.label}:`, x, itemY);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...PDF_COLORS.navy);
      doc.text(item.value.slice(0, 48), x + colWidth - 4, itemY, { align: 'right' });
    });
  }

  // Notes
  if (report.notes.length > 0) {
    let y = Math.min(tableEndY + 6 + Math.ceil(report.summary.length / 2) * 5.2 + 14, pageHeight - 24);
    if (report.rows.length === 0) y = tableEndY + 6;
    const needed = report.notes.length * 4 + 4;
    if (y + needed > pageHeight - 12) {
      doc.addPage();
      drawPageHeader(doc.getNumberOfPages());
      y = 24;
    }
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7);
    doc.setTextColor(...PDF_COLORS.slate);
    report.notes.forEach((note, idx) => {
      const lines = doc.splitTextToSize(`• ${note}`, contentWidth);
      doc.text(lines.slice(0, 2), margin, y + idx * 4);
    });
  }

  // Footers on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i += 1) {
    doc.setPage(i);
    doc.setDrawColor(...PDF_COLORS.border);
    doc.setLineWidth(0.2);
    doc.line(margin, pageHeight - 11, pageWidth - margin, pageHeight - 11);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...PDF_COLORS.slate);
    doc.text(`${APP_NAME} by ${DEVELOPER_NAME}  |  Generated: ${generatedLabel}`, margin, pageHeight - 6.5);
    doc.text(`Page ${i} of ${totalPages}`, pageWidth - margin, pageHeight - 6.5, { align: 'right' });
  }

  const arrayBuffer = doc.output('arraybuffer');
  return Buffer.from(arrayBuffer);
}
