// The sitemap, with the home page in every language.
import { languages, type Lang } from '../i18n';

// The sitemap lists every .astro page in src/pages, so a new page is found without a list to
// keep. Endpoints (llms.txt, the schema) aren't pages, and the 404 page must not be indexed.

const excluded = new Set(['/404/']);

/** `./docs/index.astro` → `/docs/`, `./help.astro` → `/help/`: the trailing-slash form the host serves. */
export function pagePath(file: string): string {
  const route = file
    .replace(/^\.\//, '')
    .replace(/\.astro$/, '')
    .replace(/(^|\/)index$/, '');
  return route === '' ? '/' : `/${route}/`;
}

export function sitemapPaths(files: string[]): string[] {
  return files
    .map(pagePath)
    .filter((path) => !excluded.has(path) && !path.includes('['))
    .sort();
}

const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** The home page is the only page in every language; its versions name each other and `/` as x-default. */
export function sitemapXml(paths: string[], origin: URL): string {
  const codes = Object.keys(languages) as Lang[];
  const homes = new Set<string>(codes.map((code) => languages[code].home));
  const url = (path: string) => escape(new URL(path, origin).href);
  const entries = paths.map((path) => {
    const alternates = homes.has(path)
      ? [
          ...codes.map(
            (code) =>
              `    <xhtml:link rel="alternate" hreflang="${code}" href="${url(languages[code].home)}"/>`,
          ),
          `    <xhtml:link rel="alternate" hreflang="x-default" href="${url('/')}"/>`,
        ]
      : [];
    return ['  <url>', `    <loc>${url(path)}</loc>`, ...alternates, '  </url>'].join('\n');
  });
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">',
    ...entries,
    '</urlset>',
    '',
  ].join('\n');
}
