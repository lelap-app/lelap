// `sitemap.xml`, rendered at build time.
import type { APIRoute } from 'astro';

import { sitemapPaths, sitemapXml } from '../lib/sitemap';

const pages = Object.keys(import.meta.glob('./**/*.astro'));

export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error('Set `site` in astro.config.mjs for the sitemap');
  return new Response(sitemapXml(sitemapPaths(pages), site), {
    headers: { 'Content-Type': 'application/xml; charset=utf-8' },
  });
};
