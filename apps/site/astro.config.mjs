// Astro for the landing page; the site's domain comes from `PUBLIC_LELAP_DOMAIN`.
import { defineConfig } from 'astro/config';

const domain = process.env.PUBLIC_LELAP_DOMAIN ?? 'lelap.app';

export default defineConfig({
  site: `https://${domain}`,
});
