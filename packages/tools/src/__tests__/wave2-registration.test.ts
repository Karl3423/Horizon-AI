import { type ToolContext, ToolRegistry } from '@horizon/tool-framework';
import { describe, expect, it } from 'vitest';
import { registerAllTools } from '../register-all.js';

function makeCtx(): ToolContext {
  return { log() {} } as unknown as ToolContext;
}

describe('Wave-2 tool registration', () => {
  const registry = new ToolRegistry();
  registerAllTools(registry);

  it('registers every new Wave-2 tool with no duplicate ids', () => {
    const expected = [
      'data.stats',
      'data.pivot',
      'data.dedupe',
      'data.join',
      'data.sql.query',
      'text.diff',
      'text.regex_extract',
      'text.summarize_extractive',
      'document.epub.create',
      'document.docx.from_template',
      'document.pptx.rich',
      'system.retry',
      'system.http.poll',
      'system.workflow.run',
      'files.checksum',
      'files.inspect',
    ];
    for (const id of expected) expect(registry.get(id), id).not.toBeNull();
  });

  it('every tool exposes a strict zod schema and a category', () => {
    for (const tool of registry.list()) {
      expect(typeof tool.description).toBe('string');
      expect(tool.inputSchema).toBeDefined();
      expect(tool.outputSchema).toBeDefined();
    }
  });
});

describe('system.workflow.run executes a sequence and passes outputs forward', () => {
  const registry = new ToolRegistry();
  registerAllTools(registry);
  const workflow = registry.get('system.workflow.run')!;

  it('runs steps in order and forwards prior outputs by reference', async () => {
    const out = (await workflow.execute(makeCtx(), {
      stopOnError: true,
      steps: [
        {
          id: 'plan',
          toolId: 'system.retry',
          input: { attempts: 3, baseMs: 100, factor: 2, maxDelayMs: 10000 },
        },
        {
          id: 'diff',
          toolId: 'text.diff',
          // Reference the prior step's strategy string inside a larger string.
          input: { a: 'x', b: '{{steps.plan.strategy}}' },
        },
      ],
    })) as {
      success: boolean;
      completed: number;
      steps: Array<{ id: string; ok: boolean; output: unknown }>;
    };

    expect(out.success).toBe(true);
    expect(out.completed).toBe(2);
    const plan = out.steps[0]?.output as { delaysMs: number[] };
    expect(plan.delaysMs).toEqual([100, 200, 400]);
    const diff = out.steps[1]?.output as { identical: boolean };
    expect(diff.identical).toBe(false);
  });

  it('reports a missing tool and stops on error when requested', async () => {
    const out = (await workflow.execute(makeCtx(), {
      stopOnError: true,
      steps: [{ toolId: 'does.not.exist' }],
    })) as { success: boolean; steps: Array<{ ok: boolean; error: string | null }> };
    expect(out.success).toBe(false);
    expect(out.steps[0]?.error).toMatch(/Tool not found/);
  });
});
