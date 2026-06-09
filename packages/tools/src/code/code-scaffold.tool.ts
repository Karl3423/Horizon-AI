import { type CodeProjectKind, CodingAgent, type ProjectFile } from '@horizon/agents';
import type { AIRouter } from '@horizon/ai-router';
import { defineTool } from '@horizon/tool-framework';
import type { Tool } from '@horizon/tool-framework';
import { z } from 'zod';

const InputSchema = z.object({
  kind: z.enum(['python', 'node', 'web']),
  goal: z.string().min(3).max(4000),
  /**
   * Optional explicit entrypoint workspace-path. Defaults to `main.py`,
   * `app.js`, or `index.html` based on `kind`.
   */
  entrypoint: z.string().min(1).max(512).optional(),
  extraInstructions: z.string().max(4000).optional(),
  /**
   * When true, the agent treats this call as an EDIT on the existing
   * project that is already present in the workspace. All current source
   * files (excluding `_prior/` and zip archives) are loaded and passed
   * to `CodingAgent.editProject`. `goal` is interpreted as the edit
   * instruction (e.g. "add a multiplication button"). Use this for
   * follow-up tasks where `task.context.codeProject.priorTaskId` is set.
   */
  editMode: z.boolean().optional(),
});

const OutputSchema = z.object({
  kind: z.enum(['python', 'node', 'web']),
  entrypoint: z.string(),
  files: z.array(
    z.object({
      path: z.string(),
      sizeBytes: z.number().int().nonnegative(),
    }),
  ),
  explanation: z.string(),
});

/**
 * `code.scaffold` — generates a multi-file code project via the
 * CodingAgent and writes the files into the task workspace. Sets
 * `task.context.codeProject = { kind, entrypoint }` so downstream steps
 * (`code.run`) and the UI can render the result as a project artifact.
 */
export function makeCodeScaffoldTool(aiRouter: AIRouter): Tool {
  const agent = new CodingAgent(aiRouter);
  return defineTool({
    id: 'code.scaffold',
    name: 'Scaffold Code Project',
    description:
      'Generate a complete code project (one or more files) and save it to the task workspace. `kind` selects the runtime template: "python" (Python 3.12 CLI/script, entrypoint main.py), "node" (Node.js 22 CLI/script, entrypoint app.js), or "web" (static HTML/CSS/JS that runs in a browser without build steps; entrypoint index.html — use this for landing pages, browser games, dashboards, anything that should render in a preview iframe). After this tool, call `code.run` with the same entrypoint for python/node goals; for web goals, no run step is needed (the UI renders the preview).',
    category: 'code',
    inputSchema: InputSchema,
    outputSchema: OutputSchema,
    permissions: ['fs.write', 'ai.complete'],
    requiresSandbox: false,
    weight: 5,
    async execute(ctx, raw) {
      const input = raw as z.infer<typeof InputSchema>;

      let project:
        | Awaited<ReturnType<typeof agent.editProject>>
        | Awaited<ReturnType<typeof agent.generateProject>>;
      if (input.editMode) {
        const currentFiles = await loadCurrentProjectFiles(ctx);
        const fallbackEntrypoint = input.entrypoint ?? guessEntrypoint(input.kind, currentFiles);
        ctx.log(
          'system',
          `Editing ${input.kind} project (${currentFiles.length} files) — instruction: ${input.goal.slice(0, 120)}`,
        );
        project = await agent.editProject({
          kind: input.kind as CodeProjectKind,
          entrypoint: fallbackEntrypoint,
          instruction:
            input.extraInstructions && input.extraInstructions.length > 0
              ? `${input.goal}\n\n${input.extraInstructions}`
              : input.goal,
          currentFiles,
        });
      } else {
        ctx.log('system', `Scaffolding ${input.kind} project for: ${input.goal.slice(0, 120)}`);
        project = await agent.generateProject({
          kind: input.kind as CodeProjectKind,
          goal: input.goal,
          ...(input.entrypoint && { entrypoint: input.entrypoint }),
          ...(input.extraInstructions && { extraInstructions: input.extraInstructions }),
        });
      }

      const written: Array<{ path: string; sizeBytes: number }> = [];
      for (const f of project.files) {
        const path = sanitizePath(f.path);
        if (!path) {
          ctx.log('system', `skipping invalid path "${f.path}"`);
          continue;
        }
        await ctx.workspace.writeFile(path, f.content);
        const sizeBytes = Buffer.byteLength(f.content, 'utf8');
        written.push({ path, sizeBytes });
        ctx.log('system', `wrote ${path} (${sizeBytes} bytes)`);
      }

      if (ctx.mergeTaskContext) {
        ctx.mergeTaskContext({
          codeProject: {
            kind: input.kind,
            entrypoint: project.entrypoint,
            files: written.map((w) => w.path),
            ...(input.editMode && { lastEditInstruction: input.goal }),
          },
        });
      }

      return {
        kind: input.kind,
        entrypoint: project.entrypoint,
        files: written,
        explanation: project.explanation,
      };
    },
  }) as Tool;
}

interface WorkspaceFileEntryLike {
  readonly path: string;
  readonly isDir: boolean;
}

async function loadCurrentProjectFiles(ctx: {
  workspace: {
    listFiles: () => Promise<ReadonlyArray<WorkspaceFileEntryLike>>;
    readFile: (p: string) => Promise<{ content: string; sizeBytes: number }>;
  };
}): Promise<ProjectFile[]> {
  const entries = await ctx.workspace.listFiles();
  const out: ProjectFile[] = [];
  for (const e of entries) {
    if (e.isDir) continue;
    if (e.path.startsWith('_prior/')) continue;
    if (e.path.toLowerCase().endsWith('.zip')) continue;
    if (e.path.startsWith('_preview') || e.path.endsWith('.log')) continue;
    try {
      const file = await ctx.workspace.readFile(e.path);
      out.push({ path: e.path, content: file.content });
    } catch {
      // Binary/unreadable file — skip (we only edit source).
    }
  }
  return out;
}

function guessEntrypoint(
  kind: 'python' | 'node' | 'web',
  files: ReadonlyArray<ProjectFile>,
): string {
  const canonical = kind === 'python' ? 'main.py' : kind === 'node' ? 'app.js' : 'index.html';
  if (files.some((f) => f.path === canonical)) return canonical;
  // Fall back to first file matching the language extension.
  const ext = kind === 'python' ? '.py' : kind === 'node' ? '.js' : '.html';
  const first = files.find((f) => f.path.toLowerCase().endsWith(ext));
  return first ? first.path : canonical;
}

function sanitizePath(p: string): string {
  const cleaned = p.trim().replace(/^\/+/, '').replace(/\\/g, '/');
  if (cleaned.length === 0) return '';
  if (cleaned.includes('..')) return '';
  return cleaned;
}
