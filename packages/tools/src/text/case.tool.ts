import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import { type CaseStyle, convertCase } from './text-transform-utils.js';

const STYLES = [
  'camel',
  'pascal',
  'snake',
  'kebab',
  'constant',
  'title',
  'sentence',
  'lower',
  'upper',
] as const;

const Input = z
  .object({
    text: z.string().min(1).max(1_000_000),
    style: z.enum(STYLES),
  })
  .strict();

const Output = z
  .object({
    result: z.string(),
    style: z.enum(STYLES),
  })
  .strict();

export const TextCaseTool = defineTool({
  id: 'text.case',
  name: 'Convert Text Case',
  description:
    'Re-cases an identifier or phrase to camelCase, PascalCase, snake_case, kebab-case, CONSTANT_CASE, Title Case, Sentence case, lowercase, or UPPERCASE. Tokenizes on separators AND camelCase boundaries, so any input style converts cleanly. Use for renaming variables, generating keys, or normalizing headings.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    return { result: convertCase(input.text, input.style as CaseStyle), style: input.style };
  },
});
