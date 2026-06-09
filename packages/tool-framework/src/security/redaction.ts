/**
 * Secret-redaction helper for logs. Best-effort masking of common
 * credential shapes (provider API keys, bearer tokens, JWTs, and
 * `key=value`/`"key": "value"` pairs whose key name looks sensitive).
 * This is defense-in-depth for log streams, not a guarantee.
 */

export const DEFAULT_REDACTION = '«redacted»';

const SECRET_KEY_NAMES =
  'password|passwd|pwd|secret|token|api[_-]?key|access[_-]?key|secret[_-]?key|client[_-]?secret|authorization|auth|credential|private[_-]?key';

const PATTERNS: ReadonlyArray<RegExp> = [
  // Authorization: Bearer <token> / Basic <token>
  /\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  // Provider-specific keys.
  /\bsk-[A-Za-z0-9-_]{16,}\b/g, // OpenAI-style
  /\bAKIA[0-9A-Z]{16}\b/g, // AWS access key id
  /\bASIA[0-9A-Z]{16}\b/g, // AWS temp access key id
  /\bAIza[0-9A-Za-z_-]{30,}\b/g, // Google API key
  /\bghp_[0-9A-Za-z]{20,}\b/g, // GitHub PAT
  /\bgithub_pat_[0-9A-Za-z_]{20,}\b/g,
  /\bxox[baprs]-[0-9A-Za-z-]{10,}\b/g, // Slack token
  // JWT (header.payload.signature)
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g,
];

const KV_PATTERN = new RegExp(
  // key = "value" | key: value | "key": "value"
  `("?(?:${SECRET_KEY_NAMES})"?\\s*[:=]\\s*)("[^"]*"|'[^']*'|[^\\s,;&}]+)`,
  'gi',
);

/**
 * Redact secrets found in `input`. Non-string inputs are coerced to string.
 */
export function redactSecrets(input: unknown, replacement = DEFAULT_REDACTION): string {
  let text = typeof input === 'string' ? input : String(input);
  // Token-shaped secrets first so a sensitive key like `Authorization` does
  // not consume the scheme word (`Bearer`) and leave the token behind.
  for (const re of PATTERNS) text = text.replace(re, replacement);
  text = text.replace(KV_PATTERN, (_m, prefix: string, value: string) => {
    const quote = value.startsWith('"') ? '"' : value.startsWith("'") ? "'" : '';
    return `${prefix}${quote}${replacement}${quote}`;
  });
  return text;
}
