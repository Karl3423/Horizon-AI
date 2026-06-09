import type { AIRouter } from '@horizon/ai-router';
import type { Task } from '@horizon/domain';
import type { WorkspacePort } from '@horizon/tool-framework';
import { z } from 'zod';
import { PROMPTS } from './prompts.js';
import { collectCompletion, tryParseJson } from './stream-utils.js';

export type ValidationStatus = 'success' | 'warning' | 'failure';

const ValidationSchema = z.object({
  status: z.enum(['success', 'warning', 'failure']),
  reason: z.string(),
});

const LegacySchema = z.object({
  ok: z.boolean(),
  reason: z.string(),
});

export interface ValidationOutput {
  readonly status: ValidationStatus;
  readonly reason: string;
}

export class ValidationAgent {
  constructor(private readonly aiRouter: AIRouter) {}

  async validate(input: {
    task: Task;
    result: unknown;
    workspace?: WorkspacePort;
  }): Promise<ValidationOutput> {
    // Build a deliverable-centric view of the workspace, excluding files we
    // staged ourselves (e.g. `_prior/image.png` for image refinement) — those
    // are inputs to the task, not deliverables.
    const codeProject = readCodeProjectContext(input.task);
    const filesSummary = await this.buildWorkspaceSummary(input.workspace, codeProject?.entrypoint);

    if (input.workspace && filesSummary.totalDeliverables === 0) {
      return {
        status: 'failure',
        reason: 'no deliverables produced in workspace',
      };
    }

    // Short-circuit for code-generation tasks: when the agent has produced
    // a code project (set via task.context.codeProject) and the entrypoint
    // file exists and is non-empty, that is a successful project — even if
    // a code.run step failed at runtime (the user can still inspect, edit
    // and re-run the source). Mirrors the image-validator short-circuit
    // because the LLM cannot meaningfully judge running code from a 2 KB
    // text sample.
    const code = codeProject;
    if (code && filesSummary.codeEntrypointBytes !== null) {
      if (filesSummary.codeEntrypointBytes === 0) {
        return {
          status: 'failure',
          reason: `code entrypoint ${code.entrypoint} is empty`,
        };
      }
      const exitCode = code.executionOutput?.exitCode;
      if (typeof exitCode === 'number' && exitCode !== 0) {
        return {
          status: 'warning',
          reason: `code project produced (exit code ${exitCode} at runtime — user can review and rerun)`,
        };
      }
      return {
        status: 'success',
        reason: 'code project generated and entrypoint is non-empty',
      };
    }

    // Short-circuit for image-style tasks: the validator LLM cannot read
    // pixel content, so it routinely hallucinates failures ("the image is
    // not a real airplane, it looks like a drawing"). If the user asked for
    // an image and the agent produced a non-empty image, that IS success.
    if (
      filesSummary.totalDeliverables > 0 &&
      filesSummary.allDeliverablesAreImages &&
      filesSummary.largestImageBytes >= 1024
    ) {
      const isImageGoal = looksLikeImageGoal(input.task.goal);
      const isRefinement = hasImageRefinementContext(input.task);
      if (isImageGoal || isRefinement) {
        return {
          status: 'success',
          reason: isRefinement
            ? 'image refinement produced a new image deliverable'
            : 'image deliverable produced (visual quality not text-validatable)',
        };
      }
    }

    const refinementHint = hasImageRefinementContext(input.task)
      ? '\n\nNOTE: This task is an IMAGE REFINEMENT follow-up. The previous turn already produced an image; the user is asking for a stylistic edit. Producing another non-empty image at the same `outputPath` IS success — never use "failure" because you "cannot tell if the image is realistic enough" from binary content; you cannot read pixels.'
      : '';

    const userMsg = `Goal:\n${input.task.goal}${refinementHint}

Workspace contents (${filesSummary.totalDeliverables} deliverable files; ${filesSummary.totalStagedInputs} pre-staged input files):
${filesSummary.listing}

File samples (first ~2KB each):
${filesSummary.samples}

Last step output (context only — DO NOT base your decision on this alone):
${truncate(JSON.stringify(input.result, null, 2), 2_000)}

Decide the verdict. Bias toward delivering something useful:
- "success" if the deliverables clearly answer the goal at reasonable quality.
- "warning" if the deliverables answer the goal but quality is below ideal.
- "failure" only if the deliverable is missing, empty, or clearly wrong topic/type.
- For BINARY deliverables (images, audio, video, archives), you cannot read content — assume the producing tool succeeded if the file is non-empty and the file type matches the goal. Do NOT speculate about visual realism, style fidelity, or composition from text alone.

Return strict JSON {"status":"success"|"warning"|"failure","reason":"<one short sentence>"}.`;

    const stream = this.aiRouter.complete(
      { policy: 'reasoning' },
      {
        messages: [
          { role: 'system', content: PROMPTS.validation },
          { role: 'user', content: userMsg },
        ],
        jsonMode: true,
        maxTokens: 400,
        temperature: 0,
      },
    );
    const r = await collectCompletion(stream);
    const parsed = tryParseJson(r.text);
    const v = ValidationSchema.safeParse(parsed);
    if (v.success) return v.data;

    const legacy = LegacySchema.safeParse(parsed);
    if (legacy.success) {
      return {
        status: legacy.data.ok ? 'success' : 'warning',
        reason: legacy.data.reason,
      };
    }
    // Files exist (checked above) — release them with a warning rather than blocking.
    return {
      status: 'warning',
      reason: 'validator output unparseable; releasing deliverables anyway',
    };
  }

  private async buildWorkspaceSummary(
    workspace?: WorkspacePort,
    codeEntrypoint?: string,
  ): Promise<{
    totalDeliverables: number;
    totalStagedInputs: number;
    allDeliverablesAreImages: boolean;
    largestImageBytes: number;
    /**
     * Size in bytes of `codeEntrypoint` (if provided), or `null` when the
     * entrypoint is unknown / not in the workspace. Used by the code
     * short-circuit.
     */
    codeEntrypointBytes: number | null;
    listing: string;
    samples: string;
  }> {
    if (!workspace) {
      return {
        totalDeliverables: 0,
        totalStagedInputs: 0,
        allDeliverablesAreImages: false,
        largestImageBytes: 0,
        codeEntrypointBytes: null,
        listing: '(no workspace)',
        samples: '(no workspace)',
      };
    }
    const entries = await workspace.listFiles();
    const files = entries.filter((e) => !e.isDir);
    const deliverables = files.filter((f) => !isStagedInput(f.path));
    const stagedInputs = files.filter((f) => isStagedInput(f.path));
    const imageBytes = deliverables.filter((f) => isImagePath(f.path)).map((f) => f.sizeBytes);
    const allDeliverablesAreImages =
      deliverables.length > 0 && deliverables.every((f) => isImagePath(f.path));
    const largestImageBytes = imageBytes.length > 0 ? Math.max(...imageBytes) : 0;
    let codeEntrypointBytes: number | null = null;
    if (codeEntrypoint) {
      const norm = codeEntrypoint.replace(/^\.?\/+/, '').toLowerCase();
      const match = deliverables.find((f) => f.path.replace(/^\.?\/+/, '').toLowerCase() === norm);
      codeEntrypointBytes = match ? match.sizeBytes : null;
    }

    const lines: string[] = [];
    if (deliverables.length > 0) {
      lines.push('Deliverables:');
      for (const f of deliverables) lines.push(`- ${f.path} (${formatBytes(f.sizeBytes)})`);
    }
    if (stagedInputs.length > 0) {
      lines.push('Pre-staged inputs (NOT deliverables — ignore for verdict):');
      for (const f of stagedInputs) lines.push(`- ${f.path} (${formatBytes(f.sizeBytes)})`);
    }
    const listing = lines.length > 0 ? lines.join('\n') : '(empty)';

    const samples: string[] = [];
    const SAMPLE_LIMIT = 5;
    for (const f of deliverables.slice(0, SAMPLE_LIMIT)) {
      if (looksBinary(f.path)) {
        samples.push(
          `--- ${f.path} (binary, ${formatBytes(f.sizeBytes)}) ---\n[binary content omitted]`,
        );
        continue;
      }
      try {
        const sample = await workspace.readSample(f.path, 2048);
        samples.push(`--- ${f.path} ---\n${sample.slice(0, 2048)}`);
      } catch (e) {
        samples.push(`--- ${f.path} ---\n[unreadable: ${String(e)}]`);
      }
    }
    if (deliverables.length > SAMPLE_LIMIT) {
      samples.push(`… and ${deliverables.length - SAMPLE_LIMIT} more files not sampled.`);
    }
    return {
      totalDeliverables: deliverables.length,
      totalStagedInputs: stagedInputs.length,
      allDeliverablesAreImages,
      largestImageBytes,
      codeEntrypointBytes,
      listing,
      samples: samples.join('\n\n') || '(no samples)',
    };
  }
}

interface CodeProjectExecution {
  readonly exitCode?: number;
  readonly stdout?: string;
  readonly stderr?: string;
  readonly durationMs?: number;
  readonly language?: string;
}

interface CodeProjectContext {
  readonly kind: string;
  readonly entrypoint: string;
  readonly executionOutput?: CodeProjectExecution;
}

function readCodeProjectContext(task: Task): CodeProjectContext | null {
  const ctx = task.context as { codeProject?: unknown } | null;
  const cp = ctx?.codeProject;
  if (!cp || typeof cp !== 'object') return null;
  const r = cp as Record<string, unknown>;
  if (typeof r.kind !== 'string' || typeof r.entrypoint !== 'string') return null;
  const exec =
    r.executionOutput && typeof r.executionOutput === 'object'
      ? (r.executionOutput as CodeProjectExecution)
      : undefined;
  return {
    kind: r.kind,
    entrypoint: r.entrypoint,
    ...(exec && { executionOutput: exec }),
  };
}

const IMAGE_GOAL_KEYWORDS = [
  // English
  'image',
  'picture',
  'photo',
  'photograph',
  'logo',
  'icon',
  'poster',
  'banner',
  'illustration',
  'drawing',
  'painting',
  'render',
  'concept art',
  'avatar',
  'wallpaper',
  'thumbnail',
  'sticker',
  'cover',
  // German
  'bild',
  'foto',
  'fotografie',
  'fotos',
  'logo',
  'icon',
  'poster',
  'illustration',
  'zeichnung',
  'gemälde',
  'grafik',
  'plakat',
  'banner',
  'flugzeug',
  'fahrzeug',
  'auto',
  'tier',
  'landschaft',
  'porträt',
  'portrait',
  // Refinement signals (any of these implies an image-shaped goal)
  'realistic',
  'photorealistic',
  'realistisch',
  'fotorealistisch',
  'echtes',
  'echte',
  'cartoon',
  'anime',
  'sketch',
  'aquarell',
  'oil painting',
];

function looksLikeImageGoal(goal: string): boolean {
  const g = goal.toLowerCase();
  return IMAGE_GOAL_KEYWORDS.some((k) => g.includes(k));
}

function hasImageRefinementContext(task: Task): boolean {
  const ctx = task.context as { imageRefinement?: unknown } | null;
  return !!ctx?.imageRefinement;
}

function isImagePath(p: string): boolean {
  return /\.(png|jpg|jpeg|gif|webp|bmp|svg)$/i.test(p);
}

function isStagedInput(p: string): boolean {
  // Files we (the worker / orchestrator) copied into the workspace before
  // the task ran are namespaced under leading-underscore folders.
  return p.startsWith('_prior/') || p === '_prior';
}

function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max)}\n…[truncated ${s.length - max} chars]`;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

const BINARY_EXTS = new Set([
  'pdf',
  'png',
  'jpg',
  'jpeg',
  'gif',
  'webp',
  'mp3',
  'mp4',
  'mov',
  'wav',
  'zip',
  'tar',
  'gz',
  'docx',
  'xlsx',
  'pptx',
  'sqlite',
  'db',
]);

function looksBinary(path: string): boolean {
  const dot = path.lastIndexOf('.');
  if (dot < 0) return false;
  return BINARY_EXTS.has(path.slice(dot + 1).toLowerCase());
}
