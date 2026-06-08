import type { AIRouter } from '@horizon/ai-router';
import { PROMPTS } from './prompts.js';
import { collectCompletion } from './stream-utils.js';

export type CodeLanguage = 'typescript' | 'javascript' | 'python' | 'rust' | 'go';
export type CodeProjectKind = 'python' | 'node' | 'web';

export interface CodingInput {
  readonly language: CodeLanguage;
  readonly task: string;
  readonly context?: string;
}

export interface CodingOutput {
  readonly code: string;
  readonly explanation: string;
}

export interface ProjectFile {
  readonly path: string;
  readonly content: string;
}

export interface ProjectInput {
  readonly kind: CodeProjectKind;
  readonly goal: string;
  /**
   * Optional explicit entrypoint. If omitted, the agent picks the canonical
   * default (`main.py`, `app.js`, `index.html`) and includes it in the
   * generated files.
   */
  readonly entrypoint?: string;
  /** Free-form additional instructions (libraries to use, style, etc.). */
  readonly extraInstructions?: string;
}

export interface ProjectOutput {
  readonly kind: CodeProjectKind;
  readonly entrypoint: string;
  readonly files: ReadonlyArray<ProjectFile>;
  readonly explanation: string;
}

export interface EditProjectInput {
  readonly kind: CodeProjectKind;
  readonly entrypoint: string;
  readonly instruction: string;
  /**
   * The full current project source. The agent must return every file
   * back (modified or verbatim) so the workspace ends up consistent.
   */
  readonly currentFiles: ReadonlyArray<ProjectFile>;
}

const DEFAULT_ENTRYPOINTS: Record<CodeProjectKind, string> = {
  python: 'main.py',
  node: 'app.js',
  web: 'index.html',
};

export class CodingAgent {
  constructor(private readonly aiRouter: AIRouter) {}

  /**
   * Single-file code generation (legacy single-block API). Kept for
   * backwards compatibility; new code paths should prefer `generateProject`.
   */
  async generate(input: CodingInput): Promise<CodingOutput> {
    const stream = this.aiRouter.complete(
      { policy: 'coding' },
      {
        messages: [
          { role: 'system', content: PROMPTS.coding },
          {
            role: 'user',
            content:
              `Language: ${input.language}\n` +
              `Task:\n${input.task}\n` +
              (input.context ? `\nContext:\n${input.context}\n` : '') +
              `\nReturn the final code only inside one fenced code block, followed by 1-2 sentences of explanation.`,
          },
        ],
        temperature: 0.1,
        maxTokens: 4000,
      },
    );
    const r = await collectCompletion(stream);
    const match = /```[a-z]*\n([\s\S]*?)```/.exec(r.text);
    const code = match?.[1] ?? r.text;
    const explanation = r.text.replace(/```[\s\S]*?```/g, '').trim();
    return { code, explanation };
  }

  /**
   * Multi-file project generation. Asks the LLM to emit each file inside
   * a `<file path="...">...</file>` block; parses these blocks back into
   * a typed list. Always guarantees that the canonical entrypoint exists
   * in the result.
   */
  async generateProject(input: ProjectInput): Promise<ProjectOutput> {
    const entrypoint = input.entrypoint ?? DEFAULT_ENTRYPOINTS[input.kind];
    const system = `${PROMPTS.coding}

PROJECT MODE — output one or more files using THIS exact format:

<file path="<workspace-relative path>">
<file contents here, no markdown fences>
</file>

Rules:
- Emit a <file> block for EVERY file in the project.
- Paths are workspace-relative (no leading "/"). Use forward slashes.
- File contents are the raw bytes of the file — NO triple backtick fences, NO surrounding markdown.
- The first <file> block MUST be the entrypoint (${entrypoint}).
- After the last </file> close-tag, add 1-2 short sentences explaining the project.
- Do NOT include any other text before the first <file> tag.

Quality rules:
- Production-quality, runnable code with error handling.
- No placeholders ("TODO", "FIXME") in final code.
- Include a short README.md when the project has more than 2 files.`;

    const userMsg = buildProjectUserMessage(input, entrypoint);

    const stream = this.aiRouter.complete(
      { policy: 'coding' },
      {
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userMsg },
        ],
        temperature: 0.15,
        maxTokens: 8000,
      },
    );
    const r = await collectCompletion(stream);
    const { files, explanation } = parseProjectBlocks(r.text);

    const ensured = ensureEntrypoint(files, entrypoint, input.kind);
    return {
      kind: input.kind,
      entrypoint,
      files: ensured,
      explanation: explanation.trim() || `Generated ${ensured.length} files.`,
    };
  }

  /**
   * Edit-mode multi-file generation. The agent receives the FULL current
   * project source plus an edit instruction, and emits the FULL updated
   * project (modified + verbatim files). This is the simplest robust
   * approach — no diff parsing, no file-level dispatch. Survives both
   * tiny edits ("rename the button") and large refactors ("split into
   * controller and view files").
   */
  async editProject(input: EditProjectInput): Promise<ProjectOutput> {
    const system = `${PROMPTS.coding}

EDIT MODE — modify an existing project.

You will receive every file in the current project, then an instruction. You MUST:
- Return the COMPLETE project, every file included (modified or VERBATIM).
- Use the same <file path="..."> format as PROJECT MODE.
- Preserve untouched files byte-for-byte; only change what the instruction requires.
- Keep the entrypoint name stable (${input.entrypoint}) unless the instruction explicitly renames it.
- Do not introduce npm/pip dependencies that were not already in the project unless the instruction asks for them.
- Production-quality output. No "TODO" / "FIXME" placeholders.

Output format (strict):
<file path="<workspace-relative path>">
<file contents, raw, NO markdown fences>
</file>

After the last </file>, add 1–2 short sentences describing what changed.`;

    const currentBlock = input.currentFiles
      .map((f) => `<file path="${f.path}">\n${f.content}\n</file>`)
      .join('\n\n');
    const userMsg = [
      `Project kind: ${input.kind}`,
      `Entrypoint: ${input.entrypoint}`,
      '',
      'Current project files:',
      currentBlock || '(empty project)',
      '',
      `Apply this edit:`,
      input.instruction,
      '',
      'Return the FULL updated project now using the <file path="..."> format.',
    ].join('\n');

    const stream = this.aiRouter.complete(
      { policy: 'coding' },
      {
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: userMsg },
        ],
        temperature: 0.15,
        maxTokens: 8000,
      },
    );
    const r = await collectCompletion(stream);
    const { files, explanation } = parseProjectBlocks(r.text);

    // If the LLM forgot files, fall back to the prior versions so we
    // never delete user code on a botched edit.
    const merged = mergeWithCurrent(files, input.currentFiles);
    const ensured = ensureEntrypoint(merged, input.entrypoint, input.kind);
    return {
      kind: input.kind,
      entrypoint: input.entrypoint,
      files: ensured,
      explanation:
        explanation.trim() ||
        `Applied edit: ${input.instruction.slice(0, 120)}${input.instruction.length > 120 ? '…' : ''}`,
    };
  }
}

function mergeWithCurrent(
  edited: ReadonlyArray<ProjectFile>,
  current: ReadonlyArray<ProjectFile>,
): ProjectFile[] {
  const out = new Map<string, ProjectFile>();
  for (const f of current) out.set(normalizePath(f.path), f);
  for (const f of edited) out.set(normalizePath(f.path), f);
  return [...out.values()];
}

function buildProjectUserMessage(input: ProjectInput, entrypoint: string): string {
  const kindHint =
    input.kind === 'python'
      ? [
          'Generate a Python 3.12 program. Use only the standard library unless absolutely necessary.',
          `The entrypoint must be runnable as \`python ${entrypoint}\`.`,
          '',
          'EXECUTION ENVIRONMENT — the program runs in a headless sandbox:',
          '- NO interactive input. NEVER call `input()`, `sys.stdin.read()`, `getpass()` or any other blocking-on-stdin function (the process will time out and be killed).',
          '- NO GUI / tkinter / pygame / curses (no display attached).',
          '- The program MUST run to completion on its own and produce demonstrative output on stdout.',
          '- If the user asks for an "interactive" tool (calculator, REPL, chat, game…), generate a NON-interactive demo: run a hard-coded sequence of representative operations (e.g. 5–10 calls) and print clearly labeled results. Wrap the core logic in classes/functions so the user can reuse it locally.',
          '- Exit 0 on success. Use `sys.exit(0)` if needed.',
        ].join('\n')
      : input.kind === 'node'
        ? [
            'Generate a Node.js 22 program (CommonJS or ESM as appropriate). No external npm dependencies — use only Node built-ins.',
            `The entrypoint must be runnable as \`node ${entrypoint}\` (or \`tsx <file>.ts\` for TypeScript).`,
            '',
            'EXECUTION ENVIRONMENT — the program runs in a headless sandbox:',
            '- NO interactive input. NEVER call `readline` prompts, `process.stdin.once`, `inquirer`, etc. (the process will time out and be killed).',
            '- NO GUI / Electron / browser APIs.',
            '- The program MUST run to completion on its own and produce demonstrative output on stdout.',
            '- If the user asks for an "interactive" tool, generate a NON-interactive demo: run a hard-coded sequence of representative operations and print labeled results.',
            '- Exit 0 on success.',
          ].join('\n')
        : [
            'Generate a static, browser-runnable HTML/CSS/JS project. NO build step, NO npm install, NO bundler.',
            `The entrypoint MUST be ${entrypoint} (default index.html) and link the other files relatively.`,
            '',
            'STRONGLY PREFER VANILLA JAVASCRIPT for calculators, games, dashboards, forms, todo apps, etc. It loads faster, has fewer moving parts, and ALWAYS runs in the browser without a compiler. Use `document.getElementById`, `addEventListener`, template literals, and DOM APIs directly.',
            '',
            'JSX / REACT RULE (CRITICAL):',
            '- If your script.js contains JSX (e.g. `<div className="x">`, `return <Button />`), the browser CANNOT parse it directly — it will throw "Unexpected token <" and the page will be BLANK.',
            '- If you decide to use React + JSX, you MUST do BOTH of these things:',
            '  1. Load Babel Standalone in <head>: `<script src="https://unpkg.com/@babel/standalone/babel.min.js"></script>` together with React (`https://unpkg.com/react@18/umd/react.production.min.js` and `https://unpkg.com/react-dom@18/umd/react-dom.production.min.js`).',
            '  2. Mark your JSX script with `type="text/babel"`: `<script type="text/babel" src="script.js"></script>` (NOT a plain `<script src="...">`).',
            '- If you do not load Babel Standalone, you MUST write pure vanilla JS without any `<...>` syntax inside script.js.',
            '',
            'EXECUTION ENVIRONMENT — the project is served by a local HTTP server and rendered in an iframe:',
            '- All paths in <link>, <script>, <img>, fetch() etc. MUST be relative (no leading "/" or absolute URLs unless they are CDN scripts).',
            '- UI MUST be fully interactive via mouse/keyboard inside the iframe — perfect format for calculators, games, dashboards.',
            '- No server-side code; only client-side HTML/CSS/JS.',
          ].join('\n');
  return [
    `Project kind: ${input.kind}`,
    `Entrypoint: ${entrypoint}`,
    `Goal:\n${input.goal}`,
    input.extraInstructions ? `\nAdditional instructions:\n${input.extraInstructions}` : '',
    '',
    kindHint,
    '',
    'Now produce the project files using the <file path="..."> format.',
  ]
    .filter(Boolean)
    .join('\n');
}

const FILE_BLOCK_RE = /<file\s+path=["']([^"']+)["']\s*>([\s\S]*?)<\/file>/g;

function parseProjectBlocks(text: string): {
  files: ProjectFile[];
  explanation: string;
} {
  const files: ProjectFile[] = [];
  let lastIndex = 0;
  let m: RegExpExecArray | null;
  FILE_BLOCK_RE.lastIndex = 0;
  while ((m = FILE_BLOCK_RE.exec(text)) !== null) {
    const rawPath = (m[1] ?? '').trim();
    const rawContent = m[2] ?? '';
    if (rawPath.length === 0) continue;
    files.push({
      path: rawPath.replace(/^\/+/, ''),
      content: stripWrapperFences(rawContent),
    });
    lastIndex = FILE_BLOCK_RE.lastIndex;
  }
  const explanation = text.slice(lastIndex).trim();
  return { files, explanation };
}

/**
 * Some models still wrap file contents in a single fence even when told
 * not to. Strip exactly one outer fence if it brackets the entire body.
 */
function stripWrapperFences(content: string): string {
  const trimmed = content.replace(/^\n+/, '').replace(/\n+$/, '');
  const fenceRe = /^```[a-zA-Z0-9-]*\n([\s\S]*)\n```$/;
  const m = fenceRe.exec(trimmed);
  return m && m[1] !== undefined ? m[1] : trimmed;
}

function ensureEntrypoint(
  files: ReadonlyArray<ProjectFile>,
  entrypoint: string,
  kind: CodeProjectKind,
): ProjectFile[] {
  const has = files.some((f) => normalizePath(f.path) === normalizePath(entrypoint));
  if (has) return [...files];
  return [...files, { path: entrypoint, content: fallbackEntrypointContent(kind) }];
}

function normalizePath(p: string): string {
  return p.replace(/^\.?\/+/, '').toLowerCase();
}

function fallbackEntrypointContent(kind: CodeProjectKind): string {
  switch (kind) {
    case 'python':
      return `print("Hello from Horizon AI Python project")\n`;
    case 'node':
      return `console.log('Hello from Horizon AI Node project');\n`;
    case 'web':
      return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Horizon AI</title></head>
<body><h1>Horizon AI project</h1></body>
</html>
`;
  }
}
