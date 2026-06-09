import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { type VCardContact, buildVCard } from './doc-builders.js';

const ContactSchema = z
  .object({
    fullName: z.string().min(1).max(300),
    firstName: z.string().max(150).optional(),
    lastName: z.string().max(150).optional(),
    organization: z.string().max(300).optional(),
    title: z.string().max(300).optional(),
    emails: z
      .array(z.object({ value: z.string().email(), type: z.string().max(40).optional() }).strict())
      .max(20)
      .optional(),
    phones: z
      .array(
        z
          .object({ value: z.string().min(3).max(60), type: z.string().max(40).optional() })
          .strict(),
      )
      .max(20)
      .optional(),
    url: z.string().url().max(2000).optional(),
    note: z.string().max(20_000).optional(),
    birthday: z.string().max(40).optional(),
    address: z
      .object({
        street: z.string().max(300).optional(),
        city: z.string().max(150).optional(),
        region: z.string().max(150).optional(),
        postalCode: z.string().max(40).optional(),
        country: z.string().max(150).optional(),
      })
      .strict()
      .optional(),
  })
  .strict();

const Input = z
  .object({
    contacts: z.array(ContactSchema).min(1).max(1000),
    outputPath: z.string().min(1).max(512).default('contacts.vcf'),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    contactCount: z.number().int().positive(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

export const DocumentVCardCreateTool = defineTool({
  id: 'document.vcard.create',
  name: 'Create vCard (.vcf)',
  description:
    'Creates a vCard 3.0 (.vcf) contact file with one or more contacts and saves it to the workspace. Each contact needs a `fullName` plus optional name parts, organization, title, emails, phones, URL, address, birthday, and note. Importable into phones and address books.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.write'],
  async execute(ctx, input) {
    const vcf = input.contacts.map((c) => buildVCard(c as VCardContact)).join('');
    const buf = Buffer.from(vcf, 'utf8');
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return {
      outputPath: input.outputPath,
      contactCount: input.contacts.length,
      sizeBytes: buf.byteLength,
    };
  },
});
