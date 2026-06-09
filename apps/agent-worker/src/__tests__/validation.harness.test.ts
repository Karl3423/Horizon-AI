import { ValidationAgent } from '@horizon/agents';
import { Task } from '@horizon/domain';
import { newUserId } from '@horizon/shared-utils';
import type { WorkspaceFileEntry, WorkspacePort } from '@horizon/tool-framework';
import { describe, expect, it } from 'vitest';
import { MockProvider, makeMockRouter } from './harness/mock-provider.js';

interface FakeFile {
  readonly path: string;
  readonly sizeBytes: number;
  readonly content?: string;
}

function fakeWorkspace(files: readonly FakeFile[]): WorkspacePort {
  const entries: WorkspaceFileEntry[] = files.map((f) => ({
    path: f.path,
    sizeBytes: f.sizeBytes,
    isDir: false,
  }));
  return {
    rootDir: '/tmp/fake',
    async init() {},
    async writeFile() {},
    async appendFile() {},
    async readFile(p: string) {
      const f = files.find((x) => x.path === p);
      return { content: f?.content ?? '', sizeBytes: f?.sizeBytes ?? 0 };
    },
    async readSample(p: string) {
      return files.find((x) => x.path === p)?.content ?? '';
    },
    async deleteFile() {},
    async listFiles() {
      return entries;
    },
    async mkdir() {},
    async move() {},
    async zip() {},
    resolve(p: string) {
      return p;
    },
    async destroy() {},
  };
}

function makeTask(goal: string, context?: Record<string, unknown>) {
  return Task.create({ userId: newUserId(), goal, ...(context && { context }) });
}

describe('ValidationAgent — deterministic short-circuits (no LLM call)', () => {
  it('returns failure when the workspace has no deliverables', async () => {
    const provider = new MockProvider();
    const agent = new ValidationAgent(makeMockRouter(provider));
    const out = await agent.validate({
      task: makeTask('write a report'),
      result: {},
      workspace: fakeWorkspace([]),
    });
    expect(out.status).toBe('failure');
    expect(provider.calls.length).toBe(0);
  });

  it('marks a non-empty code entrypoint as success', async () => {
    const provider = new MockProvider();
    const agent = new ValidationAgent(makeMockRouter(provider));
    const out = await agent.validate({
      task: makeTask('build a python script', {
        codeProject: { kind: 'python', entrypoint: 'main.py' },
      }),
      result: {},
      workspace: fakeWorkspace([{ path: 'main.py', sizeBytes: 120, content: 'print(1)' }]),
    });
    expect(out.status).toBe('success');
    expect(provider.calls.length).toBe(0);
  });

  it('marks an empty code entrypoint as failure', async () => {
    const provider = new MockProvider();
    const agent = new ValidationAgent(makeMockRouter(provider));
    const out = await agent.validate({
      task: makeTask('build a python script', {
        codeProject: { kind: 'python', entrypoint: 'main.py' },
      }),
      result: {},
      workspace: fakeWorkspace([{ path: 'main.py', sizeBytes: 0, content: '' }]),
    });
    expect(out.status).toBe('failure');
  });

  it('downgrades to warning when code ran with a non-zero exit code', async () => {
    const provider = new MockProvider();
    const agent = new ValidationAgent(makeMockRouter(provider));
    const out = await agent.validate({
      task: makeTask('build a python script', {
        codeProject: {
          kind: 'python',
          entrypoint: 'main.py',
          executionOutput: { exitCode: 1 },
        },
      }),
      result: {},
      workspace: fakeWorkspace([{ path: 'main.py', sizeBytes: 120, content: 'boom' }]),
    });
    expect(out.status).toBe('warning');
  });

  it('short-circuits image goals with a non-empty image to success', async () => {
    const provider = new MockProvider();
    const agent = new ValidationAgent(makeMockRouter(provider));
    const out = await agent.validate({
      task: makeTask('Create a logo for my coffee shop'),
      result: {},
      workspace: fakeWorkspace([{ path: 'logo.png', sizeBytes: 4096 }]),
    });
    expect(out.status).toBe('success');
    expect(provider.calls.length).toBe(0);
  });
});

describe('ValidationAgent — LLM verdict path (mock provider)', () => {
  const textDeliverable = [
    { path: 'report.md', sizeBytes: 3000, content: '# Report\n\nSome content about the topic.' },
  ];

  it('honours a clean three-state verdict from the model', async () => {
    const provider = new MockProvider({
      responder: () => '{"status":"warning","reason":"a bit thin"}',
    });
    const agent = new ValidationAgent(makeMockRouter(provider));
    const out = await agent.validate({
      task: makeTask('write a report about X'),
      result: {},
      workspace: fakeWorkspace(textDeliverable),
    });
    expect(out.status).toBe('warning');
    expect(provider.calls.length).toBe(1);
  });

  it('recovers a near-JSON verdict via json-repair', async () => {
    const provider = new MockProvider({
      responder: () => "{status:'success', reason:'looks good',}",
    });
    const agent = new ValidationAgent(makeMockRouter(provider));
    const out = await agent.validate({
      task: makeTask('write a report about X'),
      result: {},
      workspace: fakeWorkspace(textDeliverable),
    });
    expect(out.status).toBe('success');
  });

  it('accepts the legacy {ok,reason} schema (ok:false → warning)', async () => {
    const provider = new MockProvider({
      responder: () => '{"ok":false,"reason":"could be better"}',
    });
    const agent = new ValidationAgent(makeMockRouter(provider));
    const out = await agent.validate({
      task: makeTask('write a report about X'),
      result: {},
      workspace: fakeWorkspace(textDeliverable),
    });
    expect(out.status).toBe('warning');
  });

  it('releases deliverables with a warning when the verdict is unparseable', async () => {
    const provider = new MockProvider({ responder: () => 'no json here at all' });
    const agent = new ValidationAgent(makeMockRouter(provider));
    const out = await agent.validate({
      task: makeTask('write a report about X'),
      result: {},
      workspace: fakeWorkspace(textDeliverable),
    });
    expect(out.status).toBe('warning');
    expect(out.reason).toContain('unparseable');
  });
});
