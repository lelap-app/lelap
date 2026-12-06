import { readdirSync } from 'node:fs';

import { describe, expect, it } from 'vitest';

import { pagePath, sitemapPaths, sitemapXml } from '../src/lib/sitemap';

const pagesDir = new URL('../src/pages/', import.meta.url);
const files = readdirSync(pagesDir, { recursive: true, encoding: 'utf8' })
  .filter((name) => name.endsWith('.astro'))
  .map((name) => `./${name.replaceAll('\\', '/')}`);

describe('sitemap', () => {
  const paths = sitemapPaths(files);
  const xml = sitemapXml(paths, new URL('https://lelap.app'));

  it('maps files to the trailing-slash URLs the host serves', () => {
    expect(pagePath('./index.astro')).toBe('/');
    expect(pagePath('./ms/index.astro')).toBe('/ms/');
    expect(pagePath('./help.astro')).toBe('/help/');
    expect(pagePath('./docs/index.astro')).toBe('/docs/');
    expect(pagePath('./docs/sdk.astro')).toBe('/docs/sdk/');
  });

  it('lists the pages and leaves out the 404 page', () => {
    for (const path of ['/', '/ms/', '/changelog/', '/docs/', '/help/', '/privacy/', '/terms/']) {
      expect(paths).toContain(path);
    }
    expect(paths).not.toContain('/404/');
    expect(xml).not.toContain('404');
  });

  it('pairs the English and Malay home pages', () => {
    const home = xml
      .split('<url>')
      .filter((entry) => entry.includes('<loc>https://lelap.app/ms/</loc>'))[0];
    expect(home).toContain('hreflang="en" href="https://lelap.app/"');
    expect(home).toContain('hreflang="ms" href="https://lelap.app/ms/"');
    expect(home).toContain('hreflang="x-default" href="https://lelap.app/"');
  });
});
