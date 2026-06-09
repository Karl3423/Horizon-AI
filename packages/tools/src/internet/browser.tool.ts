import { defineTool } from '@horizon/tool-framework';
import { assertEgressAllowed } from '@horizon/tool-framework';
import { z } from 'zod';

const Input = z.object({
  url: z.string().url(),
  waitForSelector: z.string().optional(),
  timeoutMs: z.number().int().positive().max(60_000).default(20_000),
  fullPage: z.boolean().default(false),
});

const Output = z.object({
  title: z.string(),
  textContent: z.string(),
  screenshotFileId: z.string().nullable(),
});

/**
 * Headless browser via Playwright. Runs inside the web-browsing sandbox
 * (which has Chromium pre-installed).
 */
export const BrowserTool = defineTool({
  id: 'internet.browser',
  name: 'Headless Browser',
  description: 'Opens a URL in headless Chromium, returns title + visible text + screenshot.',
  category: 'internet',
  inputSchema: Input,
  outputSchema: Output,
  requiresSandbox: true,
  sandboxProfile: 'web-browsing',
  permissions: ['sandbox.exec', 'network.egress', 'storage.write'],
  async execute(ctx, input) {
    const target = assertEgressAllowed(input.url);
    if (!ctx.sandbox) throw new Error('No sandbox available');
    const script = `
import { chromium } from 'playwright';
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
try {
  await page.goto(${JSON.stringify(target.toString())}, { timeout: ${input.timeoutMs}, waitUntil: 'domcontentloaded' });
  ${input.waitForSelector ? `await page.waitForSelector(${JSON.stringify(input.waitForSelector)}, { timeout: ${input.timeoutMs} });` : ''}
  const title = await page.title();
  const text = await page.evaluate(() => document.body.innerText);
  await page.screenshot({ path: 'screenshot.png', fullPage: ${input.fullPage} });
  console.log(JSON.stringify({ title, text }));
} finally {
  await browser.close();
}
`;
    await ctx.sandbox.writeFile('browse.mjs', script);
    const res = await ctx.sandbox.exec(['node', 'browse.mjs']);
    if (res.exitCode !== 0) throw new Error(`Browser failed: ${res.stderr.slice(-400)}`);
    let title = '';
    let text = '';
    try {
      const parsed = JSON.parse(res.stdout.trim().split('\n').pop() ?? '{}') as {
        title?: string;
        text?: string;
      };
      title = parsed.title ?? '';
      text = parsed.text ?? '';
    } catch {
      /* ignore parsing errors */
    }
    let screenshotId: string | null = null;
    try {
      const png = await ctx.sandbox.readFile('screenshot.png');
      const reg = await ctx.registerOutputFile({
        name: 'screenshot.png',
        mime: 'image/png',
        body: png,
      });
      screenshotId = reg.fileId;
    } catch {
      /* ignore */
    }
    return { title, textContent: text.slice(0, 100_000), screenshotFileId: screenshotId };
  },
});
