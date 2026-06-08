import { z } from 'zod';
import ExcelJS from 'exceljs';
import { defineTool } from '@horizon/tool-framework';

const CellValue = z.union([z.string(), z.number(), z.boolean(), z.null()]);

const ColumnSpec = z.object({
  header: z.string().min(1).max(120),
  /**
   * Cell number-format string (Excel format codes). Examples:
   *   "#,##0.00"        → 1,234.56
   *   "$#,##0.00"       → $1,234.56
   *   "0.00%"           → 12.34%
   *   "yyyy-mm-dd"      → 2026-06-07
   * Leave empty for plain text/number.
   */
  numFmt: z.string().optional(),
  width: z.number().int().min(4).max(80).optional(),
});

const SheetSpec = z.object({
  name: z.string().min(1).max(31),
  columns: z.array(ColumnSpec).min(1).optional(),
  /** Backwards-compatible: when `columns` is missing, `headers` is used. */
  headers: z.array(z.string()).optional(),
  rows: z.array(z.array(CellValue)).default([]),
  /**
   * Per-column totals. Each entry is `{ column: <0-based index>, formula: 'SUM' | 'AVG' | 'MIN' | 'MAX' | 'COUNT' }`.
   * The total row is added below the data with the formula evaluated by Excel.
   */
  totals: z
    .array(
      z.object({
        column: z.number().int().nonnegative(),
        formula: z.enum(['SUM', 'AVG', 'MIN', 'MAX', 'COUNT']).default('SUM'),
        label: z.string().optional(),
      }),
    )
    .optional(),
  freezeHeader: z.boolean().default(true),
});

const Input = z.object({
  outputPath: z.string().min(1).max(512).default('workbook.xlsx'),
  sheets: z.array(SheetSpec).min(1).max(20),
});

const Output = z.object({
  outputPath: z.string(),
  sizeBytes: z.number().int().nonnegative(),
});

function colLetter(n: number): string {
  let s = '';
  let i = n;
  do {
    s = String.fromCharCode(65 + (i % 26)) + s;
    i = Math.floor(i / 26) - 1;
  } while (i >= 0);
  return s;
}

export const CreateExcelTool = defineTool({
  id: 'document.xlsx.create',
  name: 'Create Excel Workbook',
  description:
    'Creates an Excel .xlsx workbook from one or more sheets and saves it into the workspace. Supports column number formats (currency, percentage, date), column widths, and per-column totals (SUM/AVG/MIN/MAX/COUNT) that Excel evaluates as formulas. Use for budgets, financial plans, project trackers, calculations.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Horizon AI';

    for (const s of input.sheets) {
      const ws = wb.addWorksheet(s.name);

      const headers: string[] = s.columns
        ? s.columns.map((c) => c.header)
        : (s.headers ?? []);
      if (headers.length > 0) {
        ws.addRow(headers);
        ws.getRow(1).font = { bold: true };
        if (s.freezeHeader) ws.views = [{ state: 'frozen', ySplit: 1 }];
      }

      for (const r of s.rows) ws.addRow(r);

      if (s.columns) {
        s.columns.forEach((spec, idx) => {
          const col = ws.getColumn(idx + 1);
          if (spec.numFmt) col.numFmt = spec.numFmt;
          if (spec.width) col.width = spec.width;
        });
      }

      if (s.totals && s.totals.length > 0 && s.rows.length > 0) {
        const headerRows = headers.length > 0 ? 1 : 0;
        const firstRow = headerRows + 1;
        const lastRow = headerRows + s.rows.length;
        const totalsRowIdx = lastRow + 1;
        const totalsRow: (string | { formula: string })[] = [];
        const totalsByCol = new Map<number, { formula: string; label?: string }>();
        for (const t of s.totals) totalsByCol.set(t.column, t);
        const numCols = Math.max(
          headers.length,
          ...s.rows.map((r) => r.length),
        );
        for (let i = 0; i < numCols; i++) {
          const t = totalsByCol.get(i);
          if (!t) {
            totalsRow.push(i === 0 ? 'Total' : '');
            continue;
          }
          const letter = colLetter(i);
          const range = `${letter}${firstRow}:${letter}${lastRow}`;
          const fnName = t.formula === 'AVG' ? 'AVERAGE' : t.formula;
          totalsRow.push({ formula: `${fnName}(${range})` });
        }
        ws.addRow(totalsRow);
        ws.getRow(totalsRowIdx).font = { bold: true };
      }

      ws.columns.forEach((col, idx) => {
        if (col.width != null && col.width >= 4) return;
        let max = 10;
        col.eachCell?.({ includeEmpty: false }, (cell) => {
          const len = String(cell.value ?? '').length;
          if (len > max) max = len;
        });
        col.width = Math.min(max + 2, 60);
        if (s.columns) {
          const spec = s.columns[idx];
          if (spec?.width) col.width = spec.width;
        }
      });
    }

    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    await ctx.workspace.writeFile(input.outputPath, buf);
    return { outputPath: input.outputPath, sizeBytes: buf.byteLength };
  },
});
