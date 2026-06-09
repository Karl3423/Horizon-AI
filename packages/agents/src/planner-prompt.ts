import {
  PLANNER_CORE,
  PLANNER_EXAMPLES,
  PLANNER_FOOTER,
  type PlannerExampleKey,
} from './prompts.js';

export type PlannerCodeKind = 'python' | 'node' | 'web' | 'shell';
export type PlannerFollowUpIntent = 'run' | 'edit' | 'preview';

export interface PlannerPromptContext {
  /** Set when the goal arrives in IMAGE REFINEMENT MODE. */
  readonly imageRefinement?: boolean;
  /** Set when the goal is a follow-up on an existing code project. */
  readonly codeProject?: {
    readonly kind: PlannerCodeKind;
    readonly intent?: PlannerFollowUpIntent;
  };
}

/** Max few-shot examples to attach to a single planner prompt. */
const MAX_EXAMPLES = 3;

/**
 * Small representative set used when no keyword matches the goal, so the
 * planner always sees at least one strong multi-step example.
 */
const FALLBACK_KEYS: readonly PlannerExampleKey[] = ['report', 'code-web', 'image'];

interface KeywordRule {
  readonly key: PlannerExampleKey;
  readonly patterns: readonly string[];
}

/**
 * Ordered keyword rules. Order matters: the first matching rule's key is the
 * primary example. Patterns are matched case-insensitively as substrings,
 * which keeps German and English triggers in one list.
 */
const KEYWORD_RULES: readonly KeywordRule[] = [
  {
    key: 'image',
    patterns: [
      'logo',
      'icon',
      'poster',
      'banner',
      'illustration',
      'image',
      'picture',
      'photo',
      'avatar',
      'wallpaper',
      'sticker',
      'concept art',
      'bild',
      'foto',
      'grafik',
      'zeichnung',
      'plakat',
      'gemälde',
    ],
  },
  {
    key: 'pptx',
    patterns: [
      'pitch deck',
      'pitchdeck',
      'presentation',
      'slides',
      'präsentation',
      'pptx',
      'powerpoint',
      'folien',
    ],
  },
  {
    key: 'xlsx',
    patterns: ['budget', 'spreadsheet', 'tracker', 'xlsx', 'excel', 'tabelle', 'kalkulation'],
  },
  {
    key: 'business-plan',
    patterns: ['business plan', 'businessplan', 'business-plan', 'geschäftsplan', 'geschaeftsplan'],
  },
  {
    key: 'code-python',
    patterns: ['python', 'pandas', 'numpy'],
  },
  {
    key: 'code-node',
    patterns: ['node.js', 'nodejs', 'node script', 'node-skript'],
  },
  {
    key: 'code-web-game',
    patterns: [
      'snake',
      'game',
      'spiel',
      'landing page',
      'landingpage',
      'react',
      'website',
      'webseite',
      'web app',
      'webapp',
    ],
  },
  {
    key: 'code-web',
    patterns: [
      'calculator',
      'taschenrechner',
      'todo',
      'timer',
      'stopwatch',
      'stoppuhr',
      'quiz',
      'converter',
      'rechner',
      'clock',
      'uhr',
      'dashboard',
      'form',
      'formular',
      'programmiere',
      'programiere',
      'code',
      'app',
      'script',
      'skript',
    ],
  },
  {
    key: 'report-de',
    patterns: [
      'erstelle einen plan',
      'erstelle ein dokument',
      'bericht',
      'analyse',
      'zusammenfassung',
      'steckbrief',
    ],
  },
  {
    key: 'report',
    patterns: [
      'report',
      'analysis',
      'summary',
      'research',
      'document',
      'whitepaper',
      'plan',
      'überblick',
      'recherche',
    ],
  },
];

/**
 * Pick the 1-3 most relevant few-shot example keys for a goal. Context flags
 * (image refinement, code follow-up) take priority over goal-text keywords,
 * because they describe the conversation state the planner must honour.
 */
export function selectPlannerExamples(
  goal: string,
  context?: PlannerPromptContext,
): PlannerExampleKey[] {
  if (context?.imageRefinement) {
    return ['image-refinement'];
  }

  if (context?.codeProject) {
    const intent = context.codeProject.intent;
    if (intent === 'run') return ['code-followup-run'];
    if (intent === 'preview') return ['code-followup-preview'];
    if (intent === 'edit') return ['code-followup-edit'];
    // Unknown intent: edit is the richest pattern and safest default.
    return ['code-followup-edit'];
  }

  const g = goal.toLowerCase();
  const selected: PlannerExampleKey[] = [];
  for (const rule of KEYWORD_RULES) {
    if (selected.length >= MAX_EXAMPLES) break;
    if (rule.patterns.some((p) => g.includes(p)) && !selected.includes(rule.key)) {
      selected.push(rule.key);
    }
  }

  if (selected.length === 0) return [...FALLBACK_KEYS];
  return selected;
}

/**
 * Assemble the planner system prompt: the always-sent CORE, the dynamically
 * selected few-shot examples, and the closing schema instruction. Dramatically
 * smaller than the full monolith for typical goals while preserving behaviour.
 */
export function buildPlannerPrompt(goal: string, context?: PlannerPromptContext): string {
  const keys = selectPlannerExamples(goal, context);
  const examples = keys.map((k) => PLANNER_EXAMPLES[k]).filter(Boolean);
  return [
    PLANNER_CORE,
    'EXAMPLES (study these patterns; follow the closest one):',
    ...examples,
    PLANNER_FOOTER,
  ].join('\n\n');
}
