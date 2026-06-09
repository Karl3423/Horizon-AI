import {
  type Permission,
  PermissionDeniedError,
  type Tool,
  type ToolContext,
} from '@horizon/tool-framework';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_GRANTED_PERMISSIONS, PermissionedToolRegistry } from '../permissioned-registry.js';

function makeTool(id: string, permissions: readonly Permission[], execute: Tool['execute']): Tool {
  return {
    id,
    name: id,
    description: '',
    category: 'system',
    inputSchema: {} as never,
    outputSchema: {} as never,
    requiresSandbox: false,
    permissions,
    execute,
  } as unknown as Tool;
}

const ctx = {} as unknown as ToolContext;

describe('PermissionedToolRegistry', () => {
  it('runs a tool whose declared permissions are all granted (allow path)', async () => {
    const exec = vi.fn(async () => ({ ok: true }));
    const registry = new PermissionedToolRegistry(() => ['network.egress']);
    registry.register(makeTool('net.tool', ['network.egress'], exec));

    const tool = registry.get('net.tool');
    expect(tool).not.toBeNull();
    await expect(tool!.execute(ctx, { foo: 1 })).resolves.toEqual({ ok: true });
    expect(exec).toHaveBeenCalledOnce();
  });

  it('denies a tool requiring a permission outside the granted set (deny path)', async () => {
    const exec = vi.fn(async () => ({ ok: true }));
    const registry = new PermissionedToolRegistry(() => ['fs.read']);
    registry.register(makeTool('net.tool', ['network.egress'], exec));

    const tool = registry.get('net.tool');
    await expect(tool!.execute(ctx, {})).rejects.toBeInstanceOf(PermissionDeniedError);
    expect(exec).not.toHaveBeenCalled();
  });

  it('preserves non-execute tool metadata through the wrapper', () => {
    const registry = new PermissionedToolRegistry();
    registry.register(makeTool('sandboxed', ['sandbox.exec'], async () => ({})));
    const tool = registry.get('sandboxed')!;
    expect(tool.id).toBe('sandboxed');
    expect(tool.permissions).toEqual(['sandbox.exec']);
  });

  it('grants the full operational set by default so existing tools keep working', async () => {
    const exec = vi.fn(async () => 'done');
    const registry = new PermissionedToolRegistry();
    registry.register(
      makeTool('heavy', ['sandbox.exec', 'network.egress', 'storage.write', 'ai.complete'], exec),
    );
    const tool = registry.get('heavy')!;
    await expect(tool.execute(ctx, {})).resolves.toBe('done');
    expect(DEFAULT_GRANTED_PERMISSIONS.has('network.egress')).toBe(true);
  });

  it('returns null for unknown tools', () => {
    const registry = new PermissionedToolRegistry();
    expect(registry.get('nope')).toBeNull();
  });
});
