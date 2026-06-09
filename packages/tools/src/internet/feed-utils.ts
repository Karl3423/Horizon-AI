/**
 * Dependency-free RSS/Atom + sitemap extractors. Regex-based and tolerant of
 * malformed feeds (the same philosophy as the existing web-scraper). Pure +
 * unit-testable.
 */

export interface FeedItem {
  readonly title: string;
  readonly link: string;
  readonly published?: string;
  readonly summary?: string;
}

function decodeEntities(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .trim();
}

function firstTag(block: string, tag: string): string | undefined {
  const m = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i').exec(block);
  return m?.[1] ? decodeEntities(m[1]) : undefined;
}

function atomLink(block: string): string | undefined {
  // <link href="..."/> (prefer rel="alternate" or no rel)
  const links = [...block.matchAll(/<link\b[^>]*>/gi)].map((m) => m[0]);
  let fallback: string | undefined;
  for (const l of links) {
    const href = /href="([^"]+)"/i.exec(l)?.[1];
    if (!href) continue;
    if (/rel="alternate"/i.test(l) || !/rel=/i.test(l)) return decodeEntities(href);
    fallback ??= decodeEntities(href);
  }
  return fallback;
}

export function parseFeed(xml: string, maxItems = 100): { title?: string; items: FeedItem[] } {
  const channelTitle = firstTag(xml, 'title');
  const blocks = [
    ...[...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((m) => m[0]),
    ...[...xml.matchAll(/<entry\b[\s\S]*?<\/entry>/gi)].map((m) => m[0]),
  ];
  const items: FeedItem[] = [];
  for (const block of blocks) {
    if (items.length >= maxItems) break;
    const title = firstTag(block, 'title') ?? '(untitled)';
    const link = firstTag(block, 'link') ?? atomLink(block) ?? '';
    const published =
      firstTag(block, 'pubDate') ?? firstTag(block, 'published') ?? firstTag(block, 'updated');
    const summary = firstTag(block, 'description') ?? firstTag(block, 'summary');
    items.push({
      title,
      link,
      ...(published && { published }),
      ...(summary && { summary }),
    });
  }
  return { ...(channelTitle && { title: channelTitle }), items };
}

export interface SitemapUrl {
  readonly loc: string;
  readonly lastmod?: string;
}

export function parseSitemap(
  xml: string,
  maxUrls = 50_000,
): { urls: SitemapUrl[]; sitemaps: string[] } {
  const urls: SitemapUrl[] = [];
  const sitemaps: string[] = [];
  for (const m of xml.matchAll(/<url\b[\s\S]*?<\/url>/gi)) {
    if (urls.length >= maxUrls) break;
    const block = m[0];
    const loc = firstTag(block, 'loc');
    if (!loc) continue;
    const lastmod = firstTag(block, 'lastmod');
    urls.push({ loc, ...(lastmod && { lastmod }) });
  }
  for (const m of xml.matchAll(/<sitemap\b[\s\S]*?<\/sitemap>/gi)) {
    const loc = firstTag(m[0], 'loc');
    if (loc) sitemaps.push(loc);
  }
  return { urls, sitemaps };
}
