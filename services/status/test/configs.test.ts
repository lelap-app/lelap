// Where each Worker answers, read from every service's cloudflare.config.ts as a deploy reads it.
import { afterEach, describe, expect, it, vi } from 'vitest';

type Worker = { name: string; domains?: string[]; workersDev: boolean; previewUrls: boolean };
type Config = { worker: Worker } | ((ctx: { mode?: string }) => { worker: Worker });

const load = async (config: Promise<unknown>, mode?: string): Promise<Worker> => {
  const { default: value } = (await config) as { default: Config };
  return (typeof value === 'function' ? value(mode ? { mode } : {}) : value).worker;
};

const services: [string, string, () => Promise<Worker>][] = [
  ['lelap-catalog', 'CATALOG_DOMAIN', () => load(import('../../catalog/cloudflare.config'))],
  ['lelap-proxy', 'PROXY_DOMAIN', () => load(import('../../proxy/cloudflare.config'))],
  ['lelap-updates', 'UPDATES_DOMAIN', () => load(import('../../updates/cloudflare.config'))],
  ['lelap-status', 'STATUS_DOMAIN', () => load(import('../cloudflare.config'))],
  ['lelap-sync', 'SYNC_DOMAIN', () => load(import('../../sync/cloudflare.config'))],
  [
    'lelap-sync-staging',
    'SYNC_STAGING_DOMAIN',
    () => load(import('../../sync/cloudflare.config'), 'staging'),
  ],
];

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe.each(services)('%s', (name, variable, worker) => {
  it('answers on its own domain only when it has one', async () => {
    vi.stubEnv(variable, 'service.example.org');
    expect(await worker()).toMatchObject({
      name,
      domains: ['service.example.org'],
      workersDev: false,
      previewUrls: false,
    });
  });

  it('answers on workers.dev without a domain', async () => {
    vi.stubEnv(variable, '');
    const config = await worker();
    expect(config).toMatchObject({ name, workersDev: true, previewUrls: true });
    expect(config.domains).toBeUndefined();
  });
});
