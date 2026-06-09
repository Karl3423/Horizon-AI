import { type TokenCounter, createGptTokenCounter } from '@horizon/ai-router';
import { type PlannerPromptContext, buildPlannerPrompt } from './planner-prompt.js';
import { PROMPTS } from './prompts.js';

export interface BenchCase {
  readonly label: string;
  readonly goal: string;
  readonly context?: PlannerPromptContext;
}

export interface BenchRow {
  readonly label: string;
  readonly monolithTokens: number;
  readonly dynamicTokens: number;
  readonly savedTokens: number;
  /** Fraction of monolith tokens removed, in [0, 1]. */
  readonly savedFraction: number;
}

export interface BenchResult {
  readonly monolithTokens: number;
  readonly rows: readonly BenchRow[];
  readonly averageSavedFraction: number;
}

/**
 * Representative goals spanning the planner's main routing branches: a report,
 * an interactive web tool (calculator), a pure image goal, an image-refinement
 * follow-up (context flag), and a code-project follow-up (context flag).
 */
export const BENCH_CASES: readonly BenchCase[] = [
  { label: 'report', goal: 'Create a report about Frankfurt Airport' },
  { label: 'calculator/web', goal: 'programiere mir einen Taschenrechner als Web-App' },
  { label: 'logo/image', goal: 'Create a logo for a coffee shop called Beanly' },
  {
    label: 'image-refinement',
    goal: 'make it photorealistic',
    context: { imageRefinement: true },
  },
  {
    label: 'code-followup',
    goal: 'add a multiplication button',
    context: { codeProject: { kind: 'web', intent: 'edit' } },
  },
];

/**
 * Measure planner prompt size (monolith vs dynamic builder) for each bench case
 * using the supplied EXACT tokenizer. Defaults to {@link createGptTokenCounter}.
 */
export function runPlannerTokenBench(
  counter: TokenCounter = createGptTokenCounter(),
  cases: readonly BenchCase[] = BENCH_CASES,
): BenchResult {
  const monolithTokens = counter(PROMPTS.planner);
  const rows: BenchRow[] = cases.map((c) => {
    const dynamicTokens = counter(buildPlannerPrompt(c.goal, c.context));
    const savedTokens = monolithTokens - dynamicTokens;
    return {
      label: c.label,
      monolithTokens,
      dynamicTokens,
      savedTokens,
      savedFraction: monolithTokens === 0 ? 0 : savedTokens / monolithTokens,
    };
  });
  const averageSavedFraction =
    rows.length === 0 ? 0 : rows.reduce((acc, r) => acc + r.savedFraction, 0) / rows.length;
  return { monolithTokens, rows, averageSavedFraction };
}

/** Render a fixed-width summary table for human inspection / CI logs. */
export function formatBenchTable(result: BenchResult): string {
  const pad = (s: string, n: number): string => s.padEnd(n);
  const padL = (s: string, n: number): string => s.padStart(n);
  const header = `${pad('case', 18)} ${padL('monolith', 9)} ${padL('dynamic', 9)} ${padL('saved', 7)} ${padL('saved%', 7)}`;
  const sep = '-'.repeat(header.length);
  const lines = result.rows.map(
    (r) =>
      `${pad(r.label, 18)} ${padL(String(r.monolithTokens), 9)} ${padL(String(r.dynamicTokens), 9)} ` +
      `${padL(String(r.savedTokens), 7)} ${padL(`${(r.savedFraction * 100).toFixed(1)}%`, 7)}`,
  );
  const avg = `avg saved: ${(result.averageSavedFraction * 100).toFixed(1)}% (exact gpt-tokenizer / o200k_base)`;
  return [
    'Planner prompt token bench — monolith vs buildPlannerPrompt()',
    header,
    sep,
    ...lines,
    sep,
    avg,
  ].join('\n');
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1] && import.meta.url === `file://${process.argv[1]}`);
  } catch {
    return false;
  }
})();

if (isMain) {
}
