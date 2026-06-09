import { EgressBlockedError, type ToolContext } from '@horizon/tool-framework';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserTool } from '../internet/browser.tool.js';
import { WebScraperTool } from '../internet/web-scraper.tool.js';

function makeCtx(): ToolContext {
  return { log() {} } as unknown as ToolContext;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('WebScraperTool SSRF guard', () => {
  it('blocks a loopback URL before any fetch', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    await expect(
      WebScraperTool.execute(makeCtx(), {
        url: 'http://127.0.0.1:9000/secret',
        maxBytes: 1000,
      }),
    ).rejects.toBeInstanceOf(EgressBlockedError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('blocks a private RFC-1918 host', async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    await expect(
      WebScraperTool.execute(makeCtx(), {
        url: 'http://192.168.0.10/admin',
        maxBytes: 1000,
      }),
    ).rejects.toBeInstanceOf(EgressBlockedError);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('re-validates redirect hops and blocks a redirect to a private host', async () => {
    const fetchSpy = vi.fn(async (input: URL | string) => {
      const u = typeof input === 'string' ? input : input.toString();
      if (u.startsWith('https://example.com')) {
        return new Response(null, {
          status: 302,
          headers: { location: 'http://169.254.169.254/latest/meta-data/' },
        });
      }
      throw new Error(`unexpected fetch to ${u}`);
    });
    vi.stubGlobal('fetch', fetchSpy as unknown as typeof fetch);
    await expect(
      WebScraperTool.execute(makeCtx(), {
        url: 'https://example.com/start',
        maxBytes: 1000,
      }),
    ).rejects.toBeInstanceOf(EgressBlockedError);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('allows a public host and returns extracted text', async () => {
    const fetchSpy = vi.fn(
      async () =>
        new Response('<html><body><h1>Hi</h1><p>Body text</p></body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
    );
    vi.stubGlobal('fetch', fetchSpy as unknown as typeof fetch);
    const out = await WebScraperTool.execute(makeCtx(), {
      url: 'https://example.com/page',
      maxBytes: 100_000,
    });
    expect(out.status).toBe(200);
    expect(out.textContent).toContain('Body text');
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe('BrowserTool SSRF guard', () => {
  it('blocks a loopback URL before touching the sandbox', async () => {
    await expect(
      BrowserTool.execute(makeCtx(), {
        url: 'http://localhost:3000/',
        timeoutMs: 1000,
        fullPage: false,
      }),
    ).rejects.toBeInstanceOf(EgressBlockedError);
  });

  it('blocks the cloud metadata endpoint', async () => {
    await expect(
      BrowserTool.execute(makeCtx(), {
        url: 'http://169.254.169.254/latest/meta-data/',
        timeoutMs: 1000,
        fullPage: false,
      }),
    ).rejects.toBeInstanceOf(EgressBlockedError);
  });
});
