/**
 * Pure PII detection + redaction helpers for `text.redact_pii`. Detects emails,
 * phone numbers, credit-card numbers (Luhn-validated), IBANs, IP addresses and
 * (opt-in) US SSNs. Three strategies: mask (type placeholder), hash (stable
 * sha256 token) or remove. Secret-like tokens are delegated to the shared
 * `redactSecrets` helper. Uses only `node:crypto` so it stays unit-testable.
 */
import { createHash } from 'node:crypto';
import { redactSecrets } from '@horizon/tool-framework';

export type PiiType = 'email' | 'phone' | 'credit_card' | 'iban' | 'ip' | 'ssn' | 'secret';
export type RedactStrategy = 'mask' | 'hash' | 'remove';

export const DEFAULT_PII_TYPES: readonly PiiType[] = [
  'email',
  'ip',
  'iban',
  'credit_card',
  'phone',
  'secret',
];

interface PiiPattern {
  readonly type: Exclude<PiiType, 'secret'>;
  readonly regex: RegExp;
  readonly validate?: (match: string) => boolean;
}

function luhnValid(value: string): boolean {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) return false;
  let sum = 0;
  let alt = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (alt) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    alt = !alt;
  }
  return sum % 10 === 0;
}

// Order matters: more specific / structured patterns run before generic phone.
const PATTERNS: readonly PiiPattern[] = [
  { type: 'email', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g },
  {
    type: 'ip',
    regex: /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g,
  },
  { type: 'iban', regex: /\b[A-Z]{2}\d{2}[A-Z0-9]{11,30}\b/g },
  {
    type: 'credit_card',
    regex: /\b(?:\d[ -]?){13,19}\b/g,
    validate: luhnValid,
  },
  { type: 'ssn', regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  {
    type: 'phone',
    regex: /\+?\d(?:[\d\s().-]{6,18})\d/g,
    validate: (m) => {
      const digits = m.replace(/\D/g, '');
      return digits.length >= 7 && digits.length <= 15;
    },
  },
];

function replacement(type: PiiType, match: string, strategy: RedactStrategy): string {
  if (strategy === 'remove') return '';
  const tag = type.toUpperCase();
  if (strategy === 'hash') {
    const h = createHash('sha256').update(match).digest('hex').slice(0, 12);
    return `[${tag}:${h}]`;
  }
  return `[${tag}]`;
}

export interface RedactPiiResult {
  readonly text: string;
  readonly found: Array<{ type: PiiType; count: number }>;
}

export function redactPii(
  input: string,
  strategy: RedactStrategy,
  types: readonly PiiType[] = DEFAULT_PII_TYPES,
): RedactPiiResult {
  const active = new Set(types);
  const counts = new Map<PiiType, number>();
  let text = input;

  for (const pattern of PATTERNS) {
    if (!active.has(pattern.type)) continue;
    text = text.replace(pattern.regex, (match) => {
      if (pattern.validate && !pattern.validate(match)) return match;
      counts.set(pattern.type, (counts.get(pattern.type) ?? 0) + 1);
      return replacement(pattern.type, match, strategy);
    });
  }

  if (active.has('secret')) {
    const marker = '\u0000SECRET\u0000';
    const masked = redactSecrets(text, marker);
    const n = masked.split(marker).length - 1;
    if (n > 0) {
      counts.set('secret', n);
      const repl = strategy === 'remove' ? '' : strategy === 'hash' ? '[SECRET]' : '[SECRET]';
      text = masked.split(marker).join(repl);
    }
  }

  const found = [...counts.entries()].map(([type, count]) => ({ type, count }));
  return { text, found };
}
