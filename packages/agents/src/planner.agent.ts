import type { AIRouter } from '@horizon/ai-router';
import type { Task } from '@horizon/domain';
import type { ToolRegistry } from '@horizon/tool-framework';
import { z } from 'zod';
import { buildPlannerPrompt } from './planner-prompt.js';
import { collectCompletion, tryParseJson } from './stream-utils.js';

const PlanSchema = z.object({
  rationale: z.string(),
  steps: z
    .array(
      z.object({
        description: z.string(),
        toolId: z.string(),
        input: z.record(z.unknown()).default({}),
      }),
    )
    .min(1)
    .max(12),
});

export interface PlannerOutput {
  readonly rationale: string;
  readonly steps: Array<{
    description: string;
    toolCall: { toolId: string; input: Record<string, unknown> };
  }>;
}

export class PlannerAgent {
  constructor(
    private readonly aiRouter: AIRouter,
    private readonly toolRegistry: ToolRegistry,
  ) {}

  async plan(input: { task: Task; errorContext?: string }): Promise<PlannerOutput> {
    const tools = this.toolRegistry.describe();
    const refinement = readImageRefinement(input.task.context);
    const codeProject = readCodeProjectFollowUp(input.task.context);

    const plannerBase = buildPlannerPrompt(input.task.goal, {
      imageRefinement: !!refinement,
      ...(codeProject && {
        codeProject: {
          kind: codeProject.kind,
          intent: classifyFollowUpIntent(input.task.goal, codeProject.kind),
        },
      }),
    });

    const system = `${plannerBase}

Available tools. For each, the JSON schema of the required input is given.
You MUST provide an "input" object that matches the tool's schema exactly,
including ALL required properties. Never invoke a tool with an empty "input"
unless the tool's schema explicitly accepts {}.

${tools
  .map(
    (t) =>
      `### ${t.id}\n${t.description}\nInput schema:\n${JSON.stringify(t.inputSchemaJson, null, 2)}`,
  )
  .join('\n\n')}

Return STRICT JSON matching:
{
  "rationale": "why this plan",
  "steps": [
    { "description": "imperative sentence", "toolId": "<one of above>", "input": { ... } }
  ]
}
`;
    const refinementBlock = refinement ? buildRefinementContext(refinement, input.task.goal) : '';
    const codeProjectBlock = codeProject
      ? buildCodeProjectContext(codeProject, input.task.goal)
      : '';
    const userMsg = `Goal:\n${input.task.goal}\n\n${refinementBlock}${codeProjectBlock}${
      input.errorContext
        ? `Previous attempt failed: ${input.errorContext}\nProduce a revised plan that addresses the failure.`
        : 'Produce the plan now.'
    }`;

    const stream = this.aiRouter.complete(
      {
        policy: 'reasoning',
        ...(input.task.modelHint && { preferredProvider: input.task.modelHint as never }),
      },
      {
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userMsg },
        ],
        jsonMode: true,
        temperature: 0.2,
        maxTokens: 1500,
      },
    );
    const completion = await collectCompletion(stream);
    const parsed = tryParseJson(completion.text);
    const validated = PlanSchema.safeParse(parsed);
    if (!validated.success) {
      return {
        rationale:
          'fallback: replied directly because the planner could not produce structured steps',
        steps: [
          {
            description: 'Reply directly to the user',
            toolCall: {
              toolId: 'reply.text',
              input: { text: completion.text || 'Unable to generate a plan.' },
            },
          },
        ],
      };
    }
    return {
      rationale: validated.data.rationale,
      steps: validated.data.steps.map((s) => ({
        description: s.description,
        toolCall: { toolId: s.toolId, input: s.input },
      })),
    };
  }
}

interface ImageRefinementContext {
  readonly priorImageFileId?: string;
  readonly priorImageMime?: string;
  readonly priorPrompt?: string;
  /** Set by the worker after pre-staging the prior image into the new workspace. */
  readonly priorImagePath?: string;
}

function readImageRefinement(ctx: Record<string, unknown> | null): ImageRefinementContext | null {
  if (!ctx) return null;
  const r = (ctx as { imageRefinement?: unknown }).imageRefinement;
  if (!r || typeof r !== 'object') return null;
  const raw = r as Record<string, unknown>;
  const out: ImageRefinementContext = {
    ...(typeof raw.priorImageFileId === 'string' && {
      priorImageFileId: raw.priorImageFileId as string,
    }),
    ...(typeof raw.priorImageMime === 'string' && {
      priorImageMime: raw.priorImageMime as string,
    }),
    ...(typeof raw.priorPrompt === 'string' && {
      priorPrompt: raw.priorPrompt as string,
    }),
    ...(typeof raw.priorImagePath === 'string' && {
      priorImagePath: raw.priorImagePath as string,
    }),
  };
  return out;
}

type CodeProjectKind = 'python' | 'node' | 'web' | 'shell';
type CodeFollowUpIntent = 'run' | 'edit' | 'preview';

interface CodeProjectFollowUpContext {
  readonly kind: CodeProjectKind;
  readonly entrypoint: string;
  readonly files: readonly string[];
  readonly priorTaskId?: string;
  /** Classified by buildCodeProjectContext, passed to the LLM as a hint. */
  readonly intent: CodeFollowUpIntent;
}

function readCodeProjectFollowUp(
  ctx: Record<string, unknown> | null,
): CodeProjectFollowUpContext | null {
  if (!ctx) return null;
  const cp = (ctx as { codeProject?: unknown }).codeProject;
  if (!cp || typeof cp !== 'object') return null;
  const r = cp as Record<string, unknown>;

  // Two shapes are possible:
  //   - "fresh after scaffold": { kind, entrypoint, files: string[] }
  //   - "seeded on follow-up":  { priorTaskId, priorKind, priorEntrypoint }
  // We treat the second one as a follow-up signal; the first one is the
  // current project's own metadata and not a follow-up — only return a
  // context block when priorTaskId is present OR the goal text doesn't
  // match a fresh scaffold request.
  const priorTaskId = typeof r.priorTaskId === 'string' ? (r.priorTaskId as string) : undefined;
  const priorKind = typeof r.priorKind === 'string' ? (r.priorKind as string) : undefined;
  const priorEntrypoint =
    typeof r.priorEntrypoint === 'string' ? (r.priorEntrypoint as string) : undefined;
  const kind = typeof r.kind === 'string' ? (r.kind as string) : priorKind;
  const entrypoint = typeof r.entrypoint === 'string' ? (r.entrypoint as string) : priorEntrypoint;
  if (!priorTaskId) return null;
  if (!kind || !entrypoint) return null;
  if (kind !== 'python' && kind !== 'node' && kind !== 'web' && kind !== 'shell') {
    return null;
  }

  const filesRaw = Array.isArray(r.files) ? (r.files as unknown[]) : [];
  const files = filesRaw.filter((x): x is string => typeof x === 'string');

  return {
    kind: kind as CodeProjectKind,
    entrypoint,
    files,
    ...(priorTaskId && { priorTaskId }),
    intent: 'run', // placeholder; overwritten by buildCodeProjectContext
  };
}

/** Cheap keyword-based intent classifier. The router already validated
 *  that this is a code-project follow-up before we get here. */
function classifyFollowUpIntent(goal: string, kind: CodeProjectKind): CodeFollowUpIntent {
  const t = goal.trim().toLowerCase();

  const previewHints = [
    'open it',
    'open the',
    'open ',
    'preview',
    'show it',
    'show me',
    'in browser',
    'im browser',
    'öffne',
    'starte es',
    'starte das',
    'starte',
    'zeig es',
    'zeig mir',
    'vorschau',
  ];
  const runHints = [
    'run it',
    'run the',
    'run ',
    'execute',
    'launch',
    'test it',
    'try it',
    'play it',
    'führe aus',
    'ausführen',
    'lass es laufen',
    'teste',
    'probier',
    'starte den',
  ];
  const editHints = [
    'add ',
    'add a ',
    'include ',
    'remove ',
    'delete ',
    'change ',
    'replace ',
    'rename ',
    'fix ',
    'refactor',
    'improve ',
    'support ',
    'handle ',
    'make it ',
    'make the ',
    'füge',
    'ergänze',
    'erweitere',
    'entferne',
    'lösche',
    'ändere',
    'ersetze',
    'tausche',
    'repariere',
    'verbessere',
    'verwende',
    'nutze',
    'mach es',
    'mach das',
    'mache es',
  ];

  // Edit verbs win over everything because they describe a code change.
  for (const k of editHints) if (t.includes(k)) return 'edit';

  // Preview only makes sense for web — even if the user says "open it"
  // for a python project, route to run.
  if (kind === 'web') {
    for (const k of previewHints) if (t.includes(k)) return 'preview';
  }
  for (const k of runHints) if (t.includes(k)) return 'run';

  // No verb matched → default by kind: web=preview, others=run.
  return kind === 'web' ? 'preview' : 'run';
}

function buildCodeProjectContext(cp: CodeProjectFollowUpContext, goal: string): string {
  const intent = classifyFollowUpIntent(goal, cp.kind);
  const parts: string[] = [];
  parts.push('CODE PROJECT CONTEXT');
  parts.push(
    "The previous assistant turn produced a code project; its source files have been rehydrated into THIS task's workspace. Plan against that existing project — do NOT re-scaffold from scratch unless the user explicitly asks for a new project.",
  );
  parts.push(`- kind: ${cp.kind}`);
  parts.push(`- entrypoint: ${cp.entrypoint}`);
  if (cp.priorTaskId) parts.push(`- priorTaskId: ${cp.priorTaskId}`);
  if (cp.files.length > 0) {
    parts.push(
      `- files (already in workspace): ${cp.files.slice(0, 20).join(', ')}${cp.files.length > 20 ? ', …' : ''}`,
    );
  }
  parts.push(`- classified intent: ${intent}`);
  parts.push('');
  if (intent === 'run') {
    parts.push(
      `Plan EXACTLY 1 step: { toolId: "code.run", input: { entrypoint: "${cp.entrypoint}" } }. Nothing else.`,
    );
  } else if (intent === 'edit') {
    parts.push(
      `Plan: 1) \`code.scaffold\` with editMode=true, kind=${cp.kind}, entrypoint="${cp.entrypoint}", goal=<the user\'s edit instruction>. 2) For python/node only: follow up with a \`code.run\` step using the same entrypoint. For web, do NOT add a run step — the UI renders the preview.`,
    );
  } else {
    parts.push(
      `Plan EXACTLY 1 step: { toolId: "preview.web.start", input: { entrypoint: "${cp.entrypoint}" } }. Nothing else.`,
    );
  }
  parts.push('');
  return parts.join('\n');
}

function buildRefinementContext(ref: ImageRefinementContext, newInstruction: string): string {
  const parts: string[] = [];
  parts.push('IMAGE REFINEMENT MODE');
  parts.push(
    'The previous assistant turn generated an image. The current goal is a follow-up edit/refinement of that image, not a fresh request.',
  );
  if (ref.priorPrompt) {
    parts.push(`Previous image prompt: "${ref.priorPrompt}"`);
  }
  parts.push(`User refinement instruction: "${newInstruction}"`);
  if (ref.priorImagePath) {
    parts.push(
      `The previous image has been staged in the workspace at "${ref.priorImagePath}". When calling \`image.generate\`, pass it as \`referenceImagePath: "${ref.priorImagePath}"\` so the model EDITS the existing image rather than starting from scratch.`,
    );
  } else {
    parts.push(
      'No reference image is available in the workspace. Combine the previous prompt with the new instruction into a single rich text-to-image prompt and call `image.generate` with that merged prompt.',
    );
  }
  parts.push(
    'Plan exactly ONE step: a single `image.generate` call with the same `outputPath` ("image.png" or matching the prior file extension) so the new image visibly replaces the previous one. Do NOT add `internet.search`, `writer.report`, or `workspace.list_files` steps for refinement.',
  );
  parts.push('');
  return parts.join('\n');
}
