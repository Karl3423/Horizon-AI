/**
 * Type shims for dependency entrypoints that ship JS without matching
 * declarations on the imported subpath.
 */

// `pdf-parse` exposes its real implementation at `lib/pdf-parse.js`. We import
// that directly (instead of the package root) to avoid the package's debug
// harness, which reads a bundled sample PDF at import time when `module.parent`
// is falsy. The published `@types/pdf-parse` only declares the package root, so
// we mirror the relevant surface here for the subpath.
declare module 'pdf-parse/lib/pdf-parse.js' {
  interface PdfParseResult {
    numpages: number;
    numrender: number;
    info: unknown;
    metadata: unknown;
    version: string;
    text: string;
  }
  interface PdfParseOptions {
    max?: number;
    version?: string;
  }
  function pdfParse(dataBuffer: Buffer, options?: PdfParseOptions): Promise<PdfParseResult>;
  export = pdfParse;
}
