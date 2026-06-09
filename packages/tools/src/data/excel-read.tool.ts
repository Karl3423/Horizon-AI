import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import ExcelJS from 'exceljs';
import { z } from 'zod';

const Input = z
  .object({
    sourcePath: z.string().min(1).max(512),
    /** Restrict to a single worksheet by name; omit to read all sheets. */
    sheet: z.string().min(1).max(120).optional(),
    /** Treat the first row as headers and emit row objects keyed by header. */
    headerRow: z.boolean().default(true),
    maxRows: z.number().int().positive().max(1_000_000).default(100_000),
    outputPath: z.string().min(1).max(512).optional(),
  })
  .strict();

const SheetSchema = z
  .object({
    name: z.string(),
    rowCount: z.number().int().nonnegative(),
    headers: z.array(z.string()),
    rows: z.array(z.unknown()),
  })
  .strict();

const Output = z
  .object({
    sheets: z.array(SheetSchema),
    outputPath: z.string().nullable(),
    sizeBytes: z.number().int().nonnegative().nullable(),
  })
  .strict();

function normalizeCell(value: ExcelJS.CellValue): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    const obj = value as unknown as Record<string, unknown>;
    if ('result' in obj) return normalizeCell(obj.result as ExcelJS.CellValue);
    if ('text' in obj && typeof obj.text === 'string') return obj.text;
    if ('richText' in obj && Array.isArray(obj.richText)) {
      return (obj.richText as Array<{ text?: string }>).map((p) => p.text ?? '').join('');
    }
    if ('hyperlink' in obj && typeof obj.hyperlink === 'string') return obj.hyperlink;
    return JSON.stringify(value);
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return String(value);
}

export const DataExcelReadTool = defineTool({
  id: 'data.excel.read',
  name: 'Read Excel Workbook',
  description:
    'Reads an Excel .xlsx workbook from the workspace and returns its contents as JSON. With `headerRow` (default true) each sheet becomes an array of row objects keyed by the first-row headers; otherwise rows are returned as raw cell arrays. Restrict to one sheet via `sheet`. Optionally writes the parsed JSON to `outputPath`.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const fs = await import('node:fs/promises');
    const bytes = await fs.readFile(ctx.workspace.resolve(assertSafeRelPath(input.sourcePath)));
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(bytes as unknown as Parameters<typeof wb.xlsx.load>[0]);

    const sheets: Array<z.infer<typeof SheetSchema>> = [];
    for (const ws of wb.worksheets) {
      if (input.sheet && ws.name !== input.sheet) continue;

      const matrix: Array<Array<string | number | boolean | null>> = [];
      ws.eachRow({ includeEmpty: false }, (row) => {
        if (matrix.length >= input.maxRows + (input.headerRow ? 1 : 0)) return;
        const values = Array.isArray(row.values) ? row.values.slice(1) : [];
        matrix.push(values.map((v) => normalizeCell(v as ExcelJS.CellValue)));
      });

      let headers: string[] = [];
      let rows: unknown[] = [];
      if (input.headerRow && matrix.length > 0) {
        headers = (matrix[0] ?? []).map((h, i) =>
          h == null || h === '' ? `column${i + 1}` : String(h),
        );
        rows = matrix.slice(1).map((r) => {
          const obj: Record<string, unknown> = {};
          headers.forEach((h, i) => {
            obj[h] = r[i] ?? null;
          });
          return obj;
        });
      } else {
        rows = matrix;
      }

      sheets.push({ name: ws.name, rowCount: rows.length, headers, rows });
    }

    let outputPath: string | null = null;
    let sizeBytes: number | null = null;
    if (input.outputPath) {
      const buf = Buffer.from(JSON.stringify({ sheets }, null, 2), 'utf8');
      await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
      outputPath = input.outputPath;
      sizeBytes = buf.byteLength;
    }

    return { sheets, outputPath, sizeBytes };
  },
});
