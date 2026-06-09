import { defineTool } from '@horizon/tool-framework';
import { z } from 'zod';
import { DEFAULT_PII_TYPES, type PiiType, redactPii } from './pii-utils.js';

const PiiTypeSchema = z.enum(['email', 'phone', 'credit_card', 'iban', 'ip', 'ssn', 'secret']);

const Input = z
  .object({
    text: z.string().max(20_000_000),
    strategy: z.enum(['mask', 'hash', 'remove']).default('mask'),
    types: z.array(PiiTypeSchema).min(1).optional(),
  })
  .strict();

const Output = z
  .object({
    text: z.string(),
    found: z.array(
      z.object({
        type: PiiTypeSchema,
        count: z.number().int().positive(),
      }),
    ),
  })
  .strict();

export const TextRedactPiiTool = defineTool({
  id: 'text.redact_pii',
  name: 'Redact PII',
  description:
    'Detects and redacts personally identifiable information from text. Handles emails, phone numbers, Luhn-validated credit-card numbers, IBANs, IP addresses, optional US SSNs, and secret-like tokens (API keys, bearer tokens, JWTs). Strategy `mask` replaces each hit with a `[TYPE]` placeholder, `hash` with a stable `[TYPE:sha256]` token, `remove` deletes it. Defaults to all types except SSN; pass `types` to restrict. Returns the redacted text and per-type hit counts.',
  category: 'data',
  inputSchema: Input,
  outputSchema: Output,
  permissions: [],
  async execute(_ctx, input) {
    const types: readonly PiiType[] = input.types ?? DEFAULT_PII_TYPES;
    return redactPii(input.text, input.strategy, types);
  },
});
