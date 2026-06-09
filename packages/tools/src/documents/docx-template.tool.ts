import { PassThrough } from 'node:stream';
import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import archiver from 'archiver';
import unzipper from 'unzipper';
import { z } from 'zod';
import { type OnMissing, fillPlaceholders, isTextPart } from './docx-template-utils.js';

const Input = z
  .object({
    templatePath: z.string().min(1).max(512),
    data: z.record(z.string(), z.unknown()),
    outputPath: z.string().min(1).max(512).default('filled.docx'),
    onMissing: z.enum(['keep', 'empty', 'error']).default('keep'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    replaced: z.number().int().nonnegative(),
    missing: z.array(z.string()),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const DocxFromTemplateTool = defineTool({
  id: 'document.docx.from_template',
  name: 'Fill DOCX Template',
  description:
    'Fills `{{placeholder}}` tokens (dotted paths like `{{customer.name}}` supported) in an existing .docx template from the workspace with values from `data`, and writes a new .docx. All other formatting is preserved. Placeholders must be contiguous text (not split across styled runs). `onMissing` controls keep/empty/error behavior.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    const fs = await import('node:fs/promises');
    const bytes = await fs.readFile(ctx.workspace.resolve(assertSafeRelPath(input.templatePath)));
    const dir = await unzipper.Open.buffer(bytes);

    const onMissing = input.onMissing as OnMissing;
    let totalReplaced = 0;
    const missingSet = new Set<string>();

    const out = new PassThrough();
    const chunks: Buffer[] = [];
    out.on('data', (c: Buffer) => chunks.push(c));
    const archive = archiver('zip', { zlib: { level: 9 } });
    archive.pipe(out);

    for (const file of dir.files) {
      if (file.type === 'Directory') continue;
      const content = await file.buffer();
      if (isTextPart(file.path)) {
        const result = fillPlaceholders(content.toString('utf8'), input.data, onMissing);
        totalReplaced += result.replaced;
        for (const m of result.missing) missingSet.add(m);
        archive.append(Buffer.from(result.xml, 'utf8'), { name: file.path });
      } else {
        archive.append(content, { name: file.path });
      }
    }

    await archive.finalize();
    await new Promise<void>((resolve) => out.on('end', resolve));
    const body = Buffer.concat(chunks);
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), body);
    return {
      outputPath: input.outputPath,
      replaced: totalReplaced,
      missing: [...missingSet],
      sizeBytes: body.byteLength,
    };
  },
});
