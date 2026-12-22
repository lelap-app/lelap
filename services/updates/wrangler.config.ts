// Bundler settings for `cf` (it calls Wrangler to bundle src/index.ts). No account or host here.
import { defineWranglerConfig } from 'wrangler/experimental-config';

export default defineWranglerConfig({
  sendMetrics: false,
});
