import { PLANNER_EXAMPLES, PlannerAgent, type PlannerOutput } from '@horizon/agents';
import {
  AIRouter,
  type ModelProvider,
  type OpenAIImagesProvider,
  type RoutingPolicy,
} from '@horizon/ai-router';
import { Task } from '@horizon/domain';
import { newUserId } from '@horizon/shared-utils';
import {
  type Permission,
  PermissionDeniedError,
  ToolRegistry,
  executeTool,
} from '@horizon/tool-framework';
import { registerAllTools } from '@horizon/tools';
import { afterEach, describe, expect, it } from 'vitest';
import { MockProvider } from './harness/mock-provider.js';
import { type HarnessContext, makeHarnessContext } from './harness/tool-context.js';

const ALL_POLICIES: readonly RoutingPolicy[] = [
  'reasoning',
  'coding',
  'summarization',
  'vision',
  'embedding',
  'cheap',
];

function mockChains(): Record<RoutingPolicy, ReadonlyArray<ModelProvider['id']>> {
  return Object.fromEntries(
    ALL_POLICIES.map((p) => [p, ['mock'] as ReadonlyArray<ModelProvider['id']>]),
  ) as Record<RoutingPolicy, ReadonlyArray<ModelProvider['id']>>;
}

/** Stub images provider so `image.generate` registers (hasImageGeneration). */
const fakeImagesProvider = {
  isConfigured: true,
  async generate() {
    return { fileName: 'image.png', mime: 'image/png', bytes: Buffer.alloc(0) };
  },
  async edit() {
    return { fileName: 'image.png', mime: 'image/png', bytes: Buffer.alloc(0) };
  },
} as unknown as OpenAIImagesProvider;

function buildFullRegistry(responder?: () => string): {
  registry: ToolRegistry;
  router: AIRouter;
  provider: MockProvider;
} {
  const provider = new MockProvider(responder ? { responder } : {});
  const router = new AIRouter({
    providers: [provider],
    chains: mockChains(),
    imagesProvider: fakeImagesProvider,
  });
  const registry = new ToolRegistry();
  registerAllTools(registry, { aiRouter: router, tavilyApiKey: 'test-key' });
  return { registry, router, provider };
}

function makeTask(goal: string, context?: Record<string, unknown>) {
  return Task.create({
    userId: newUserId(),
    goal,
    ...(context && { context }),
  });
}

const VALID_PLAN = JSON.stringify({
  rationale: 'gather, write, render, verify',
  steps: [
    { description: 'Search the web', toolId: 'internet.search', input: { query: 'FRA airport' } },
    {
      description: 'Write the report',
      toolId: 'writer.report',
      input: { kind: 'report', topic: 'Frankfurt Airport', outputPath: 'report.md' },
    },
    {
      description: 'Render PDF',
      toolId: 'document.pdf.create',
      input: { sourcePath: 'report.md', outputPath: 'report.pdf' },
    },
    { description: 'Verify', toolId: 'workspace.list_files', input: {} },
  ],
});

describe('Planner — parsing & schema enforcement', () => {
  it('parses a clean plan and maps steps to toolCalls', async () => {
    const { registry, router } = buildFullRegistry(() => VALID_PLAN);
    const planner = new PlannerAgent(router, registry);
    const out = await planner.plan({ task: makeTask('Create a report about Frankfurt Airport') });
    expect(out.steps).toHaveLength(4);
    expect(out.steps[0]!.toolCall.toolId).toBe('internet.search');
    expect(out.steps[0]!.toolCall.input).toEqual({ query: 'FRA airport' });
  });

  it('recovers a near-JSON plan via json-repair (trailing commas, single quotes)', async () => {
    const nearJson =
      "{'rationale':'r','steps':[{'description':'write','toolId':'writer.report','input':{'topic':'x',},},],}";
    const { registry, router } = buildFullRegistry(() => nearJson);
    const planner = new PlannerAgent(router, registry);
    const out = await planner.plan({ task: makeTask('write a report') });
    expect(out.steps).toHaveLength(1);
    expect(out.steps[0]!.toolCall.toolId).toBe('writer.report');
  });

  it('recovers a plan truncated by the token cap (missing closing brackets)', async () => {
    const truncated =
      '{"rationale":"r","steps":[{"description":"d","toolId":"workspace.list_files","input":{}}';
    const { registry, router } = buildFullRegistry(() => truncated);
    const planner = new PlannerAgent(router, registry);
    const out = await planner.plan({ task: makeTask('list files') });
    expect(out.steps[0]!.toolCall.toolId).toBe('workspace.list_files');
  });

  it('falls back to a reply.text step when the output is not a valid plan', async () => {
    const { registry, router } = buildFullRegistry(() => 'I cannot help with that.');
    const planner = new PlannerAgent(router, registry);
    const out = await planner.plan({ task: makeTask('do something impossible') });
    expect(out.steps).toHaveLength(1);
    expect(out.steps[0]!.toolCall.toolId).toBe('reply.text');
  });

  it('enforces the 1..12 step bound (a 0-step plan is rejected → fallback)', async () => {
    const emptySteps = JSON.stringify({ rationale: 'none', steps: [] });
    const { registry, router } = buildFullRegistry(() => emptySteps);
    const planner = new PlannerAgent(router, registry);
    const out = await planner.plan({ task: makeTask('x') });
    expect(out.steps[0]!.toolCall.toolId).toBe('reply.text');
  });
});

describe('Planner — toolId validity against the registry', () => {
  it('every toolId in a well-formed plan resolves in the registry', async () => {
    const { registry, router } = buildFullRegistry(() => VALID_PLAN);
    const planner = new PlannerAgent(router, registry);
    const out = await planner.plan({ task: makeTask('Create a report about Frankfurt Airport') });
    for (const step of out.steps) {
      expect(registry.get(step.toolCall.toolId), `tool ${step.toolCall.toolId}`).not.toBeNull();
    }
  });

  it('DOCUMENTS the gap: the planner passes through a hallucinated toolId unchecked', async () => {
    const bogus = JSON.stringify({
      rationale: 'r',
      steps: [{ description: 'search', toolId: 'search_web', input: {} }],
    });
    const { registry, router } = buildFullRegistry(() => bogus);
    const planner = new PlannerAgent(router, registry);
    const out: PlannerOutput = await planner.plan({ task: makeTask('research X') });
    // Planner currently does NOT validate toolIds; the bad id survives and only
    // fails later at StepRunner ("Unknown tool"). See report recommendation P1.
    expect(out.steps[0]!.toolCall.toolId).toBe('search_web');
    expect(registry.get('search_web')).toBeNull();
  });
});

describe('Registry coverage — planner few-shot example toolIds all exist', () => {
  it('resolves every toolId referenced in PLANNER_EXAMPLES', () => {
    const { registry } = buildFullRegistry();
    const referenced = new Set<string>();
    for (const ex of Object.values(PLANNER_EXAMPLES)) {
      for (const m of ex.matchAll(/"toolId":\s*"([^"]+)"/g)) {
        referenced.add(m[1]!);
      }
    }
    expect(referenced.size).toBeGreaterThan(5);
    const missing = [...referenced].filter((id) => registry.get(id) === null);
    expect(missing, `unresolved planner toolIds: ${missing.join(', ')}`).toEqual([]);
  });
});

describe('Tool execution — pure tools against a temp workspace', () => {
  let h: HarnessContext;
  afterEach(async () => {
    if (h) await h.cleanup();
  });

  it('document.json.create writes a JSON deliverable', async () => {
    const { registry } = buildFullRegistry();
    h = await makeHarnessContext();
    const tool = registry.get('document.json.create')!;
    const out = (await tool.execute(h.ctx, {
      outputPath: 'data.json',
      data: { a: 1, b: [2, 3] },
    })) as { outputPath: string; sizeBytes: number };
    expect(out.outputPath).toBe('data.json');
    expect(out.sizeBytes).toBeGreaterThan(0);
    const read = await h.workspace.readFile('data.json');
    expect(JSON.parse(read.content)).toEqual({ a: 1, b: [2, 3] });
  });

  it('workspace.create_file + workspace.list_files round-trip', async () => {
    const { registry } = buildFullRegistry();
    h = await makeHarnessContext();
    await registry.get('workspace.create_file')!.execute(h.ctx, {
      path: 'notes/todo.txt',
      content: 'hello',
    });
    const listed = (await registry.get('workspace.list_files')!.execute(h.ctx, {})) as {
      files: Array<{ path: string; isDir: boolean }>;
    };
    expect(listed.files.some((f) => f.path === 'notes/todo.txt')).toBe(true);
  });

  it('data.stats computes descriptive statistics for inline CSV', async () => {
    const { registry } = buildFullRegistry();
    h = await makeHarnessContext();
    const out = (await registry.get('data.stats')!.execute(h.ctx, {
      csv: 'x,y\n1,10\n2,20\n3,30',
      format: 'csv',
    })) as { rowCount: number; columns: Array<{ column: string; mean: number | null }> };
    expect(out.rowCount).toBe(3);
    const x = out.columns.find((c) => c.column === 'x');
    expect(x?.mean).toBe(2);
  });

  it('workspace adapter rejects path traversal escapes', async () => {
    h = await makeHarnessContext();
    await expect(h.workspace.writeFile('../escape.txt', 'x')).rejects.toThrow(/escapes root/);
  });
});

describe('Permission enforcement via executeTool', () => {
  let h: HarnessContext;
  afterEach(async () => {
    if (h) await h.cleanup();
  });

  it('denies a tool whose declared permission is not granted', async () => {
    const { registry } = buildFullRegistry();
    h = await makeHarnessContext();
    const granted: Permission[] = []; // no fs.write
    await expect(
      executeTool(registry, h.ctx, 'document.json.create', { data: {} }, granted),
    ).rejects.toBeInstanceOf(PermissionDeniedError);
  });

  it('allows the tool when the permission is granted', async () => {
    const { registry } = buildFullRegistry();
    h = await makeHarnessContext();
    const out = (await executeTool(
      registry,
      h.ctx,
      'document.json.create',
      { outputPath: 'ok.json', data: { ok: true } },
      ['fs.write'],
    )) as { outputPath: string };
    expect(out.outputPath).toBe('ok.json');
  });
});
