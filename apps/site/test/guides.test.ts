// The topic pages exist, and the header and footer (Base.astro) and the home page's cards reach them.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { guides } from '../src/lib/guides';

const read = (path: string) => readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

describe('guides', () => {
  it('links to the comparison from every page and the home page', () => {
    expect(read('layouts/Base.astro')).toContain("href: '/compare/'");
    expect(read('components/Home.astro')).toContain('href="/compare/"');
  });

  it.each(guides.map((g) => [g.href, g.label]))('%s has a page and links to it', (href, label) => {
    expect(existsSync(new URL(`../src/pages${href.slice(0, -1)}.astro`, import.meta.url))).toBe(
      true,
    );
    for (const file of ['layouts/Base.astro', 'components/Home.astro']) {
      expect(read(file), file).toContain(`href: '${href}'`);
      expect(read(file), file).toContain(`t(lang, '${label}')`);
    }
  });
});
