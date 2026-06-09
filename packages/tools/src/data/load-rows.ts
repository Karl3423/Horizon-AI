/**
 * Shared row-loading helper for the Wave-2 data tools. Resolves a dataset from
 * one of three sources — inline `data` (JSON), inline `csv` text, or a
 * workspace file (`sourcePath`, auto-detected by extension) — into coerced row
 * objects. Path access is validated through the Wave-1 path-safety guard.
 */
import { type ToolContext, assertSafeRelPath } from '@horizon/tool-framework';
import { type Row, csvToRows, toRows } from './dataset-utils.js';

export interface RowSource {
  readonly data?: unknown;
  readonly csv?: string;
  readonly sourcePath?: string;
  readonly delimiter?: string;
  readonly format?: 'auto' | 'csv' | 'json';
}

function detectFormat(source: RowSource): 'csv' | 'json' {
  if (source.format && source.format !== 'auto') return source.format;
  if (source.csv !== undefined) return 'csv';
  if (source.data !== undefined) return 'json';
  if (source.sourcePath) {
    return /\.csv$/i.test(source.sourcePath) || /\.tsv$/i.test(source.sourcePath) ? 'csv' : 'json';
  }
  return 'json';
}

export async function loadRows(ctx: ToolContext, source: RowSource): Promise<Row[]> {
  const format = detectFormat(source);
  const delimiter =
    source.delimiter ?? (source.sourcePath && /\.tsv$/i.test(source.sourcePath) ? '\t' : ',');

  if (source.csv !== undefined) return csvToRows(source.csv, delimiter);
  if (source.data !== undefined) return toRows(source.data);
  if (source.sourcePath) {
    const { content } = await ctx.workspace.readFile(assertSafeRelPath(source.sourcePath));
    if (format === 'csv') return csvToRows(content, delimiter);
    return toRows(JSON.parse(content));
  }
  throw new Error('Provide one of `data`, `csv`, or `sourcePath`.');
}
