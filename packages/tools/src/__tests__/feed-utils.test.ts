import { describe, expect, it } from 'vitest';
import { parseFeed, parseSitemap } from '../internet/feed-utils.js';

describe('parseFeed', () => {
  it('parses RSS items', () => {
    const xml = `<rss><channel><title>My Blog</title>
      <item><title>Post 1</title><link>https://x.io/1</link><pubDate>Mon, 01 Jan 2024</pubDate><description>hello</description></item>
      <item><title><![CDATA[Post & 2]]></title><link>https://x.io/2</link></item>
    </channel></rss>`;
    const out = parseFeed(xml);
    expect(out.title).toBe('My Blog');
    expect(out.items).toHaveLength(2);
    expect(out.items[0]).toMatchObject({
      title: 'Post 1',
      link: 'https://x.io/1',
      summary: 'hello',
    });
    expect(out.items[1]?.title).toBe('Post & 2');
  });

  it('parses Atom entries with href links', () => {
    const xml = `<feed><title>Atom</title>
      <entry><title>E1</title><link rel="alternate" href="https://a.io/1"/><updated>2024</updated></entry>
    </feed>`;
    const out = parseFeed(xml);
    expect(out.items[0]?.link).toBe('https://a.io/1');
  });

  it('respects maxItems', () => {
    const xml = `<rss>${'<item><title>x</title><link>y</link></item>'.repeat(5)}</rss>`;
    expect(parseFeed(xml, 2).items).toHaveLength(2);
  });
});

describe('parseSitemap', () => {
  it('extracts urls and lastmod', () => {
    const xml = `<urlset>
      <url><loc>https://x.io/a</loc><lastmod>2024-01-01</lastmod></url>
      <url><loc>https://x.io/b</loc></url>
    </urlset>`;
    const out = parseSitemap(xml);
    expect(out.urls).toHaveLength(2);
    expect(out.urls[0]).toEqual({ loc: 'https://x.io/a', lastmod: '2024-01-01' });
    expect(out.sitemaps).toHaveLength(0);
  });

  it('extracts child sitemaps from an index', () => {
    const xml = `<sitemapindex>
      <sitemap><loc>https://x.io/s1.xml</loc></sitemap>
      <sitemap><loc>https://x.io/s2.xml</loc></sitemap>
    </sitemapindex>`;
    const out = parseSitemap(xml);
    expect(out.sitemaps).toEqual(['https://x.io/s1.xml', 'https://x.io/s2.xml']);
  });
});
