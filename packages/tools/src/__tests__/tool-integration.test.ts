import { EgressBlockedError, type ToolContext, type WorkspacePort } from '@horizon/tool-framework';
import { describe, expect, it } from 'vitest';
import { TemplateRenderTool } from '../documents/template.tool.js';
import { HttpRequestTool } from '../internet/http.tool.js';
import { WebhookTool } from '../system/workflow.tools.js';

function fakeWorkspace(seed: Record<string, string> = {}): {
  ws: WorkspacePort;
  files: Map<string, string>;
} {
  const files = new Map<string, string>(Object.entries(seed));
  const ws = {
    rootDir: '/tmp/ws',
    async init() {},
    async writeFile(p: string, c: string | Uint8Array) {
      files.set(p, typeof c === 'string' ? c : Buffer.from(c).toString('utf8'));
    },
    async appendFile(p: string, c: string | Uint8Array) {
      files.set(
        p,
        (files.get(p) ?? '') + (typeof c === 'string' ? c : Buffer.from(c).toString('utf8')),
      );
    },
    async readFile(p: string) {
      const content = files.get(p) ?? '';
      return { content, sizeBytes: Buffer.byteLength(content) };
    },
    async readSample(p: string) {
      return files.get(p) ?? '';
    },
    async deleteFile(p: string) {
      files.delete(p);
    },
    async listFiles() {
      return [];
    },
    async mkdir() {},
    async move() {},
    async zip() {},
    resolve(p: string) {
      return `/tmp/ws/${p}`;
    },
    async destroy() {},
  } as WorkspacePort;
  return { ws, files };
}

function makeCtx(ws: WorkspacePort): ToolContext {
  return { workspace: ws, log() {} } as unknown as ToolContext;
}

describe('egress guard integration', () => {
  it('blocks HttpRequestTool against loopback before any fetch', async () => {
    await expect(
      HttpRequestTool.execute(makeCtx(fakeWorkspace().ws), {
        url: 'http://127.0.0.1:8080/admin',
        method: 'GET',
        headers: {},
        maxBytes: 1000,
        timeoutMs: 1000,
      }),
    ).rejects.toBeInstanceOf(EgressBlockedError);
  });

  it('blocks WebhookTool against a private range', async () => {
    await expect(
      WebhookTool.execute(makeCtx(fakeWorkspace().ws), {
        url: 'http://169.254.169.254/latest/meta-data/',
        method: 'POST',
        headers: {},
        timeoutMs: 1000,
      }),
    ).rejects.toBeInstanceOf(EgressBlockedError);
  });
});

describe('TemplateRenderTool end-to-end', () => {
  it('reads a workspace template and writes the rendered file', async () => {
    const { ws, files } = fakeWorkspace({ 'tpl.md': 'Dear {{name}}, total: {{order.total}}' });
    const out = await TemplateRenderTool.execute(makeCtx(ws), {
      sourcePath: 'tpl.md',
      outputPath: 'letter.md',
      data: { name: 'Sam', order: { total: 99 } },
      onMissing: 'keep',
    });
    expect(out.replaced).toBe(2);
    expect(files.get('letter.md')).toBe('Dear Sam, total: 99');
  });
});
