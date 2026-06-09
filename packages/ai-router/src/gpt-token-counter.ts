import { countTokens } from 'gpt-tokenizer';
import type { TokenCounter } from './token-budget.js';

export interface GptTokenCounterOptions {
  /**
   * BPE encoder to use. Defaults to the package's o200k_base encoding shipped
   * via the main `gpt-tokenizer` entry point (GPT-4o / o-series family). Pass a
   * model-specific encoder (e.g. `import { countTokens } from
   * 'gpt-tokenizer/model/gpt-4'`) to match an older model's tokenization.
   */
  readonly count?: (text: string) => number;
}

/**
 * Exact, tokenizer-backed {@link TokenCounter} built on the pure-JS
 * `gpt-tokenizer` package (no WASM, no native build step). Drop-in replacement
 * for the chars/4 {@link defaultTokenCounter}: pass the returned function
 * anywhere a `TokenCounter` is accepted (budgeting, trimming, the bench).
 */
export function createGptTokenCounter(options: GptTokenCounterOptions = {}): TokenCounter {
  const count = options.count ?? countTokens;
  return (text: string): number => {
    if (!text) return 0;
    return count(text);
  };
}
