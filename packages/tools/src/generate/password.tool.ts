import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import { generatePassword } from './generate-utils.js';

const Input = z
  .object({
    length: z.number().int().min(4).max(256).default(20),
    count: z.number().int().min(1).max(100).default(1),
    lowercase: z.boolean().default(true),
    uppercase: z.boolean().default(true),
    digits: z.boolean().default(true),
    symbols: z.boolean().default(false),
    excludeAmbiguous: z.boolean().default(false),
  })
  .strict();

const Output = z
  .object({
    passwords: z.array(z.string()),
    length: z.number().int(),
  })
  .strict();

export const GeneratePasswordTool = defineTool({
  id: 'generate.password',
  name: 'Generate Password',
  description:
    'Generates one or more cryptographically random passwords using the OS CSPRNG. Toggle character classes (lowercase/uppercase/digits/symbols) and optionally exclude ambiguous characters (l, I, 1, O, 0, o). Guarantees at least one character from each enabled class.',
  category: 'system',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    const passwords: string[] = [];
    for (let i = 0; i < input.count; i++) {
      passwords.push(
        generatePassword({
          length: input.length,
          lowercase: input.lowercase,
          uppercase: input.uppercase,
          digits: input.digits,
          symbols: input.symbols,
          excludeAmbiguous: input.excludeAmbiguous,
        }),
      );
    }
    return { passwords, length: input.length };
  },
});
