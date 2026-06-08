import { z } from 'zod';
import { createWorker, type WorkerOptions } from 'tesseract.js';
import { defineTool } from '@horizon/tool-framework';

const Input = z.object({
  fileBase64: z.string(),
  language: z.string().default('eng'),
});

const Output = z.object({
  text: z.string(),
  confidence: z.number(),
  blockCount: z.number(),
});

export const OcrTool = defineTool({
  id: 'image.ocr',
  name: 'OCR',
  description: 'Extracts text from an image using Tesseract OCR.',
  category: 'images',
  inputSchema: Input,
  outputSchema: Output,
  weight: 3,
  permissions: ['storage.read'],
  async execute(_ctx, input) {
    const buf = Buffer.from(input.fileBase64, 'base64');
    const opts: Partial<WorkerOptions> = { logger: () => {} };
    const worker = await createWorker(input.language, 1, opts);
    try {
      const res = await worker.recognize(buf);
      return {
        text: res.data.text,
        confidence: res.data.confidence,
        blockCount: res.data.blocks?.length ?? 0,
      };
    } finally {
      await worker.terminate();
    }
  },
});
