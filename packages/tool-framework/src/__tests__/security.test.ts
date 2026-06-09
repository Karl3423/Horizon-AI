import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { enforcePermissions, executeTool } from '../executor.js';
import { defineTool } from '../helpers.js';
import { PermissionDeniedError } from '../permissions.js';
import { ToolRegistry } from '../registry.js';
import { DecompressionGuard, DecompressionLimitError } from '../security/decompression-guard.js';
import {
  EgressBlockedError,
  assertEgressAllowed,
  isEgressAllowed,
} from '../security/egress-guard.js';
import { UnsafePathError, assertSafeRelPath, isSafeRelPath } from '../security/path-safety.js';
import { redactSecrets } from '../security/redaction.js';

describe('enforcePermissions', () => {
  it('passes when all required permissions are granted', () => {
    expect(() =>
      enforcePermissions(['fs.write', 'network.egress'], ['fs.write', 'network.egress', 'fs.read']),
    ).not.toThrow();
  });

  it('throws PermissionDeniedError for the first missing permission', () => {
    expect(() => enforcePermissions(['fs.write', 'network.egress'], ['fs.write'])).toThrowError(
      PermissionDeniedError,
    );
    try {
      enforcePermissions(['network.egress'], []);
    } catch (e) {
      expect((e as PermissionDeniedError).permission).toBe('network.egress');
    }
  });

  it('accepts a Set as granted permissions', () => {
    expect(() => enforcePermissions(['ai.complete'], new Set(['ai.complete']))).not.toThrow();
  });
});

describe('executeTool', () => {
  const Echo = defineTool({
    id: 'echo',
    name: 'Echo',
    description: 'echoes',
    category: 'system',
    inputSchema: z.object({ v: z.string() }),
    outputSchema: z.object({ v: z.string() }),
    permissions: ['fs.write'],
    async execute(_ctx, input) {
      return { v: input.v };
    },
  });

  function makeRegistry(): ToolRegistry {
    const r = new ToolRegistry();
    r.register(Echo);
    return r;
  }

  const ctx = {} as never;

  it('runs the tool when permissions are granted', async () => {
    const r = makeRegistry();
    const out = await executeTool(r, ctx, 'echo', { v: 'hi' }, ['fs.write']);
    expect(out).toEqual({ v: 'hi' });
  });

  it('blocks execution when a permission is missing', async () => {
    const r = makeRegistry();
    await expect(executeTool(r, ctx, 'echo', { v: 'hi' }, [])).rejects.toBeInstanceOf(
      PermissionDeniedError,
    );
  });

  it('throws for unknown tool id', async () => {
    const r = makeRegistry();
    await expect(executeTool(r, ctx, 'nope', {}, ['fs.write'])).rejects.toThrow(/not found/);
  });
});

describe('assertSafeRelPath', () => {
  it('accepts normal relative paths', () => {
    expect(assertSafeRelPath('out/report.pdf')).toBe('out/report.pdf');
    expect(isSafeRelPath('a/b/c.txt')).toBe(true);
  });

  it('rejects traversal, absolute, drive, null byte, home', () => {
    for (const bad of [
      '../etc/passwd',
      'a/../../b',
      '/etc/passwd',
      '\\\\server\\x',
      'C:\\x',
      '~/x',
      'a\0b',
    ]) {
      expect(isSafeRelPath(bad)).toBe(false);
      expect(() => assertSafeRelPath(bad)).toThrowError(UnsafePathError);
    }
  });

  it('rejects empty and non-strings', () => {
    expect(isSafeRelPath('')).toBe(false);
    expect(isSafeRelPath(42)).toBe(false);
  });
});

describe('assertEgressAllowed', () => {
  it('allows public hosts over http/https', () => {
    expect(assertEgressAllowed('https://example.com/x').hostname).toBe('example.com');
    expect(isEgressAllowed('http://93.184.216.34/')).toBe(true);
  });

  it('blocks loopback, private, link-local, and metadata addresses', () => {
    for (const bad of [
      'http://localhost/',
      'http://127.0.0.1/',
      'http://127.5.5.5/',
      'http://10.0.0.1/',
      'http://172.16.0.1/',
      'http://192.168.1.1/',
      'http://169.254.169.254/latest/meta-data/',
      'http://[::1]/',
      'http://[fe80::1]/',
      'http://[fc00::1]/',
      'http://0.0.0.0/',
    ]) {
      expect(isEgressAllowed(bad)).toBe(false);
      expect(() => assertEgressAllowed(bad)).toThrowError(EgressBlockedError);
    }
  });

  it('blocks non-http protocols', () => {
    expect(isEgressAllowed('file:///etc/passwd')).toBe(false);
    expect(isEgressAllowed('ftp://example.com')).toBe(false);
  });

  it('honors the allowlist', () => {
    expect(isEgressAllowed('http://localhost:8080/', { allowlist: ['localhost'] })).toBe(true);
  });
});

describe('DecompressionGuard', () => {
  it('allows entries within limits', () => {
    const g = new DecompressionGuard({ maxEntries: 5, maxTotalBytes: 1000 });
    g.addEntry(100);
    g.addEntry(200);
    expect(g.stats).toEqual({ entries: 2, totalBytes: 300 });
  });

  it('throws on too many entries', () => {
    const g = new DecompressionGuard({ maxEntries: 1 });
    g.addEntry(1);
    expect(() => g.addEntry(1)).toThrowError(DecompressionLimitError);
  });

  it('throws on total bytes and per-entry bytes', () => {
    expect(() => new DecompressionGuard({ maxTotalBytes: 100 }).addEntry(101)).toThrowError(
      DecompressionLimitError,
    );
    expect(() => new DecompressionGuard({ maxEntryBytes: 50 }).addEntry(51)).toThrowError(
      DecompressionLimitError,
    );
  });

  it('throws on excessive compression ratio', () => {
    const g = new DecompressionGuard({ maxRatio: 10 }, 100);
    expect(() => g.addEntry(2000)).toThrowError(DecompressionLimitError);
  });
});

describe('redactSecrets', () => {
  it('redacts bearer tokens and provider keys', () => {
    expect(redactSecrets('Authorization: Bearer abcdef1234567890')).not.toContain(
      'abcdef1234567890',
    );
    expect(redactSecrets('key sk-ABCDEFGHIJKLMNOacd1234')).not.toContain(
      'sk-ABCDEFGHIJKLMNOacd1234',
    );
    expect(redactSecrets('AKIAIOSFODNN7EXAMPLE')).not.toContain('AKIAIOSFODNN7EXAMPLE');
  });

  it('redacts sensitive key=value pairs but keeps the key name', () => {
    const out = redactSecrets('password=hunter2 and api_key: "topsecretvalue"');
    expect(out).toContain('password=');
    expect(out).not.toContain('hunter2');
    expect(out).not.toContain('topsecretvalue');
  });

  it('leaves harmless text untouched', () => {
    expect(redactSecrets('just a normal log line')).toBe('just a normal log line');
  });
});
