import type { AIRouter } from '@horizon/ai-router';
import { z } from 'zod';
import { PROMPTS } from './prompts.js';
import { collectCompletion, tryParseJson } from './stream-utils.js';

export type ChatMode = 'chat' | 'task';

export interface RouterDecision {
  readonly mode: ChatMode;
  readonly reason: string;
  readonly via: 'heuristic' | 'llm';
}

/**
 * Conversation-level signals that bias the router beyond the latest user
 * text. The most important signal today: did the previous assistant turn
 * produce an image? If so, short refinement-style follow-ups
 * ("make it more realistic", "different colors") are image-refinement
 * tasks, NOT chat replies.
 */
export interface RouterPriorContext {
  readonly previousResponseHadImage?: boolean;
  readonly previousImagePrompt?: string;
  /**
   * The previous assistant turn produced a code project (python/node/web).
   * When set, follow-ups like "run it", "execute", "open it" and edit
   * verbs ("add a button", "change colors") are forced into task mode so
   * the worker can rehydrate the prior workspace and run / edit / preview.
   */
  readonly previousResponseCodeProject?: {
    readonly kind: 'python' | 'node' | 'web' | 'shell';
    readonly entrypoint: string;
    readonly priorTaskId: string;
  };
}

const RouterSchema = z.object({
  mode: z.enum(['chat', 'task']),
  reason: z.string(),
});

const TASK_KEYWORDS = [
  'erstelle',
  'erstell mir',
  'schreibe',
  'schreib mir',
  'baue',
  'generiere',
  'recherchiere',
  'analysiere',
  'übersetze',
  'konvertiere',
  'verarbeite',
  'mache mir ein',
  'mach mir ein',
  'plan ',
  'pdf',
  'docx',
  'csv',
  'xlsx',
  'report',
  'bericht',
  'präsentation',
  'website',
  'lade.*herunter',
  'scrape',
  'crawl',
  'fasse.*zusammen',
  'create',
  'write',
  'build',
  'generate',
  'research',
  'translate',
  'convert',
  'transcribe',
  'render',
  'produce',
  'compose',
  'analyze',
  'compile',
  'export',
  'download',
  'summari[sz]e',
  'extract',
  'fetch',
  'plot ',
  'visuali[sz]e',
];

const CHAT_KEYWORDS = [
  'hallo',
  'hi',
  'hey',
  'guten morgen',
  'guten tag',
  'guten abend',
  'danke',
  'tschüss',
  'wer bist du',
  'wie heißt du',
  'was kannst du',
  'how are you',
  'who are you',
  'what is your name',
  'thanks',
  'thank you',
  'bye',
];

/**
 * Refinement keywords. When the previous assistant turn produced an image,
 * messages matching these are image-edit follow-ups and must route to task.
 * Short messages (≤120 chars) after an image are also treated as refinement
 * even without keyword match — modern image-gen products iterate freely.
 */
const IMAGE_REFINEMENT_HINTS = [
  // English
  'realistic',
  'photorealistic',
  'photoreal',
  'real ',
  'cartoon',
  'anime',
  'sketch',
  'drawing',
  'painting',
  'watercolor',
  'oil painting',
  'pixel art',
  'different style',
  'change style',
  'new style',
  'another style',
  'change color',
  'different color',
  'recolor',
  'recolour',
  'colors',
  'background',
  'remove background',
  'transparent',
  'larger',
  'bigger',
  'smaller',
  'wider',
  'taller',
  'zoom in',
  'zoom out',
  'professional',
  'cleaner',
  'simpler',
  'minimalist',
  'detailed',
  'more detail',
  'less detail',
  'darker',
  'lighter',
  'brighter',
  'softer',
  'sharper',
  'add ',
  'remove ',
  'without ',
  'with ',
  'replace ',
  'instead of ',
  'angle',
  'perspective',
  'side view',
  'front view',
  'top view',
  'close up',
  'closeup',
  'wide shot',
  'try again',
  'redo',
  'regenerate',
  'another version',
  'variation',
  // German
  'realistisch',
  'fotorealistisch',
  'echte',
  'echtes',
  'echter',
  'cartoon',
  'zeichnung',
  'gemälde',
  'aquarell',
  'anderer stil',
  'anderen stil',
  'neuer stil',
  'farbe ändern',
  'andere farbe',
  'andere farben',
  'hintergrund',
  'kein hintergrund',
  'transparent',
  'größer',
  'kleiner',
  'breiter',
  'höher',
  'professioneller',
  'sauberer',
  'minimalistisch',
  'detaillierter',
  'dunkler',
  'heller',
  'weicher',
  'schärfer',
  'füge',
  'entferne',
  'ohne ',
  'mit ',
  'ersetze ',
  'nochmal',
  'nochmals',
  'erneut',
  'andere version',
  'variation',
];

/** Hard "switch out of refinement" signals. */
const TOPIC_SWITCH_KEYWORDS = [
  'instead, ',
  'instead let',
  'forget',
  'never mind',
  'new topic',
  'now write',
  'now create',
  'now make',
  'now generate',
  'jetzt schreibe',
  'jetzt erstelle',
  'jetzt mache',
  'vergiss',
  'neues thema',
];

/**
 * Code-project follow-up hints. When the previous assistant turn produced
 * a code project, these phrases mean the user wants to RUN / OPEN / EDIT
 * the existing project — not start a new one. Short follow-ups (≤120 chars)
 * are also treated as code follow-ups (like image refinement).
 */
const CODE_RUN_HINTS = [
  // English — execution / launch / open / show
  'run it',
  'run the',
  'run this',
  'execute it',
  'execute the',
  'execute',
  'execute this',
  'start it',
  'start the',
  'start this',
  'launch it',
  'launch the',
  'launch this',
  'launch',
  'open it',
  'open the',
  'open this',
  'open in',
  'show it',
  'show the',
  'show this',
  'show me the',
  'show me',
  'show',
  'preview it',
  'preview the',
  'preview this',
  'preview',
  'test it',
  'try it',
  'play it',
  'play the',
  'use it',
  'fire it up',
  'spin it up',
  'boot it',
  'boot the',
  // German — execution / launch / open / show
  'starte',
  'starte es',
  'starte das',
  'starte mal',
  'starte bitte',
  'führe aus',
  'führe es aus',
  'ausführen',
  'lass laufen',
  'lass es laufen',
  'ausprobieren',
  'probiere es',
  'teste es',
  'spielen',
  'öffne',
  'öffne es',
  'öffne das',
  'öffne mal',
  'mach auf',
  'zeig',
  'zeig es',
  'zeig mir',
  'zeig mal',
  'zeige es',
  'zeige mir',
  'vorschau',
  'preview anzeigen',
];

const CODE_EDIT_HINTS = [
  // English — edit verbs
  'add ',
  'add a ',
  'add another',
  'add support',
  'include ',
  'remove ',
  'delete ',
  'drop ',
  'get rid of ',
  'change ',
  'rename ',
  'replace ',
  'switch ',
  'make it ',
  'make the ',
  'fix ',
  'refactor',
  'improve ',
  'use ',
  'instead use',
  'now use',
  'support ',
  'handle ',
  // German — edit verbs
  'füge ',
  'füge hinzu',
  'ergänze ',
  'erweitere ',
  'entferne ',
  'lösche ',
  'nimm ',
  'weg',
  'ändere ',
  'benenne um',
  'ersetze ',
  'tausche ',
  'mach ',
  'mache ',
  'repariere ',
  'verbessere ',
  'verwende ',
  'nutze ',
  'unterstütze ',
];

function classifyCodeFollowup(text: string): RouterDecision | null {
  const t = text.trim().toLowerCase();
  if (t.length === 0) return null;

  // Explicit topic switch beats follow-up.
  for (const k of TOPIC_SWITCH_KEYWORDS) {
    if (t.includes(k)) return null;
  }

  for (const k of CODE_RUN_HINTS) {
    if (t.includes(k)) {
      return {
        mode: 'task',
        reason: `code project run/preview follow-up: "${k.trim()}"`,
        via: 'heuristic',
      };
    }
  }
  for (const k of CODE_EDIT_HINTS) {
    if (t.includes(k)) {
      return {
        mode: 'task',
        reason: `code project edit follow-up: "${k.trim()}"`,
        via: 'heuristic',
      };
    }
  }

  // Short follow-up after a code project (≤120 chars) → task. The user is
  // most likely iterating on the same project (run / refine / question).
  if (t.length <= 120) {
    return {
      mode: 'task',
      reason: 'short follow-up after code project — treating as run/edit',
      via: 'heuristic',
    };
  }

  return null;
}

function classifyImageRefinement(text: string): RouterDecision | null {
  const t = text.trim().toLowerCase();
  if (t.length === 0) return null;

  // Explicit topic switch beats refinement.
  for (const k of TOPIC_SWITCH_KEYWORDS) {
    if (t.includes(k)) return null;
  }

  // Strong refinement keyword → task.
  for (const k of IMAGE_REFINEMENT_HINTS) {
    if (t.includes(k)) {
      return {
        mode: 'task',
        reason: `image refinement follow-up: "${k.trim()}"`,
        via: 'heuristic',
      };
    }
  }

  // Short follow-up after an image (≤120 chars) → task. Iterative
  // image-gen products treat any short message as "refine the last image".
  if (t.length <= 120) {
    return {
      mode: 'task',
      reason: 'short follow-up after image — treating as refinement',
      via: 'heuristic',
    };
  }

  return null;
}

function classifyHeuristic(text: string, prior?: RouterPriorContext): RouterDecision | null {
  const t = text.trim().toLowerCase();
  if (t.length === 0) return { mode: 'chat', reason: 'empty input', via: 'heuristic' };

  // Image-refinement gating BEFORE chat-keyword check: prevents
  // greetings inside a refinement message ("hey, make it realistic") from
  // dropping to chat.
  if (prior?.previousResponseHadImage) {
    const ref = classifyImageRefinement(text);
    if (ref) return ref;
  }

  // Code-project follow-up gating: same idea — when the last response was
  // a code project, "run it" / "add a button" must not be chat.
  if (prior?.previousResponseCodeProject) {
    const code = classifyCodeFollowup(text);
    if (code) return code;
  }

  if (t.length <= 30) {
    for (const k of CHAT_KEYWORDS) {
      if (t === k || t.startsWith(`${k} `) || t.startsWith(`${k}!`) || t.startsWith(`${k}?`)) {
        return { mode: 'chat', reason: `greeting/chit-chat: "${k}"`, via: 'heuristic' };
      }
    }
  }
  for (const k of TASK_KEYWORDS) {
    const re = new RegExp(`\\b${k}\\b`, 'i');
    if (re.test(t)) {
      return { mode: 'task', reason: `task keyword: "${k}"`, via: 'heuristic' };
    }
  }
  if (t.length > 280) {
    return { mode: 'task', reason: 'long request, likely a task', via: 'heuristic' };
  }
  return null;
}

export class ModeRouter {
  constructor(private readonly aiRouter: AIRouter) {}

  async route(input: {
    text: string;
    prior?: RouterPriorContext;
  }): Promise<RouterDecision> {
    const heuristic = classifyHeuristic(input.text, input.prior);
    if (heuristic) return heuristic;

    // Build a context-aware system prompt when the previous turn produced
    // an image or a code project, so even the LLM fallback knows
    // refinement / run / edit → task.
    const priorHints: string[] = [];
    if (input.prior?.previousResponseHadImage) {
      priorHints.push(
        'The previous assistant response GENERATED AN IMAGE. The user is most likely refining or editing that image (change style, colors, background, composition, realism). Default to "task" unless the message is clearly a topic switch (e.g. "now write a report") or pure greeting/thanks.',
      );
    }
    if (input.prior?.previousResponseCodeProject) {
      const cp = input.prior.previousResponseCodeProject;
      priorHints.push(
        `The previous assistant response GENERATED A ${cp.kind.toUpperCase()} CODE PROJECT (entrypoint ${cp.entrypoint}). The user is most likely asking to RUN, OPEN, PREVIEW or EDIT that project. Default to "task" for "run it", "execute", "start it", "open it", "preview", "add X", "change Y", "make it Z", "fix …". Only choose "chat" for clear topic switches or pure greetings/thanks.`,
      );
    }
    const systemPrompt =
      priorHints.length > 0
        ? `${PROMPTS.router}\n\nIMPORTANT CONTEXT:\n- ${priorHints.join('\n- ')}`
        : PROMPTS.router;

    try {
      const stream = this.aiRouter.complete(
        { policy: 'cheap' },
        {
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: input.text },
          ],
          jsonMode: true,
          maxTokens: 80,
          temperature: 0,
        },
      );
      const r = await collectCompletion(stream);
      const parsed = tryParseJson(r.text);
      const v = RouterSchema.safeParse(parsed);
      if (v.success) return { ...v.data, via: 'llm' };
    } catch {
      // fall through to default
    }
    return { mode: 'task', reason: 'fallback default → task', via: 'llm' };
  }
}
