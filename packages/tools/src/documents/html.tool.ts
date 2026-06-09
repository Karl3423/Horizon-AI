import { defineTool } from '@horizon/tool-framework';
import { assertSafeRelPath } from '@horizon/tool-framework';
import { z } from 'zod';
import { type DocBlock, parseMarkdownToBlocks } from './markdown-blocks.js';

const Input = z
  .object({
    title: z.string().max(200).default('Document'),
    outputPath: z.string().min(1).max(512).default('document.html'),
    bodyHtml: z.string().max(2_000_000).optional(),
    markdown: z.string().max(2_000_000).optional(),
    sourcePath: z.string().min(1).max(512).optional(),
    lang: z.string().max(16).default('en'),
    css: z.string().max(100_000).optional(),
  })
  .strict();

const Output = z
  .object({
    outputPath: z.string(),
    sizeBytes: z.number().int().nonnegative(),
  })
  .strict();

const DEFAULT_CSS = `:root{color-scheme:light dark}
body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;line-height:1.6;max-width:48rem;margin:2rem auto;padding:0 1rem;color:#1a1a1a}
h1,h2,h3{line-height:1.25}
pre{background:#f4f4f5;padding:1rem;border-radius:.5rem;overflow:auto}
code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
blockquote{border-left:4px solid #d4d4d8;margin:0;padding-left:1rem;color:#52525b}`;

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Render inline `**bold**`, `*italic*`, `` `code` ``, and `[text](url)`. */
function inlineMd(s: string): string {
  return escapeHtml(s)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, '<a href="$2">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

export function blocksToHtml(blocks: DocBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === 'heading') parts.push(`<h${b.level}>${inlineMd(b.text)}</h${b.level}>`);
    else if (b.type === 'paragraph') parts.push(`<p>${inlineMd(b.text)}</p>`);
    else if (b.type === 'bullets')
      parts.push(`<ul>${b.items.map((it) => `<li>${inlineMd(it)}</li>`).join('')}</ul>`);
    else if (b.type === 'numbered')
      parts.push(`<ol>${b.items.map((it) => `<li>${inlineMd(it)}</li>`).join('')}</ol>`);
    else if (b.type === 'quote') parts.push(`<blockquote>${inlineMd(b.text)}</blockquote>`);
    else if (b.type === 'code') parts.push(`<pre><code>${escapeHtml(b.text)}</code></pre>`);
    else if (b.type === 'pageBreak') parts.push('<hr/>');
  }
  return parts.join('\n');
}

export const CreateHtmlTool = defineTool({
  id: 'document.html.create',
  name: 'Create HTML Document',
  description:
    'Builds a standalone, styled HTML document and saves it to the workspace. Provide content as `markdown` (or a workspace `sourcePath` markdown file) which is converted to HTML, or as raw `bodyHtml`. Optional custom `css` overrides the built-in stylesheet.',
  category: 'documents',
  inputSchema: Input,
  outputSchema: Output,
  permissions: ['fs.read', 'fs.write'],
  async execute(ctx, input) {
    let body: string;
    if (input.bodyHtml !== undefined) {
      body = input.bodyHtml;
    } else {
      let md = input.markdown;
      if (md === undefined && input.sourcePath) {
        ({ content: md } = await ctx.workspace.readFile(assertSafeRelPath(input.sourcePath)));
      }
      if (md === undefined) {
        throw new Error('Provide `bodyHtml`, `markdown`, or `sourcePath`.');
      }
      body = blocksToHtml(parseMarkdownToBlocks(md));
    }

    const html = `<!doctype html>
<html lang="${escapeHtml(input.lang)}">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(input.title)}</title>
<style>${input.css ?? DEFAULT_CSS}</style>
</head>
<body>
${body}
</body>
</html>
`;
    const buf = Buffer.from(html, 'utf8');
    await ctx.workspace.writeFile(assertSafeRelPath(input.outputPath), buf);
    return { outputPath: input.outputPath, sizeBytes: buf.byteLength };
  },
});
