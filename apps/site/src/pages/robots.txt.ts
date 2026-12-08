// `robots.txt`, as an endpoint so the sitemap's host follows `PUBLIC_LELAP_DOMAIN`.
import type { APIRoute } from 'astro';

// An endpoint rather than a file in public/, so the sitemap's host follows PUBLIC_LELAP_DOMAIN.
export const GET: APIRoute = ({ site }) => {
  if (!site) throw new Error('Set `site` in astro.config.mjs for robots.txt');
  const body = `User-agent: *\nAllow: /\n\nSitemap: ${new URL('/sitemap.xml', site).href}\n`;
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
