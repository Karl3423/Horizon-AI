import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { type EmlMessage, buildEml } from './doc-builders.js';

const Input = z
  .object({
    from: z.string().email(),
    to: z.array(z.string().email()).min(1).max(100),
    subject: z.string().max(2000),
    text: z.string().max(5_000_000).optional(),
    html: z.string().max(5_000_000).optional(),
    cc: z.array(z.string().email()).max(100).optional(),
    bcc: z.array(z.string().email()).max(100).optional(),
    replyTo: z.string().email().optional(),
    date: z.string().max(64).optional(),
    outputPath: z.string().min(1).max(512).default('message.eml'),
  })
  .strict()
  .refine((v) => v.text !== undefined || v.html !== undefined, {
    message: 'Provide `text` and/or `html` for the email body.',
  });

const Output = z
  .object({
    outputPath: z.string(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const DocumentEmlCreateTool = defineTool({
  id: 'document.eml.create',
  name: 'Create Email (.eml)',
  description:
    'Creates an RFC 5322 email message file (.eml) with From/To/Cc/Bcc/Subject headers and a plain-text and/or HTML body (multipart/alternative when both are given). Saves to the workspace; openable in any mail client. Non-ASCII headers are RFC 2047 encoded.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const eml = buildEml({
      from: input.from,
      to: input.to,
      subject: input.subject,
      ...(input.text !== undefined && { text: input.text }),
      ...(input.html !== undefined && { html: input.html }),
      ...(input.cc && { cc: input.cc }),
      ...(input.bcc && { bcc: input.bcc }),
      ...(input.replyTo && { replyTo: input.replyTo }),
      ...(input.date && { date: input.date }),
    } as EmlMessage);
    const buf = Buffer.from(eml, 'utf8');
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return { outputPath: input.outputPath, sizeBytes: buf.byteLength };
  },
});
