import { describe, expect, it } from 'vitest';

import { needsHttps, plainHttpAllowed, plainHttpHosts } from './plainHttp';

describe('plain http', () => {
  const hosts = new Set(
    plainHttpHosts([
      'http://192.168.1.20:8096',
      'https://jellyfin.example.org',
      'http://NAS.local/dav/',
      'smb://10.0.0.5/books',
      'http://[fd00::5]:4533',
    ]),
  );

  it('keeps only the home network hosts, lower case and without brackets', () => {
    expect([...hosts]).toEqual(['10.0.0.5', '192.168.1.20', 'fd00::5', 'nas.local']);
  });

  it('lets http reach only those hosts', () => {
    expect(plainHttpAllowed('http://192.168.1.20:8096/Items', hosts)).toBe(true);
    expect(plainHttpAllowed('http://nas.local/dav/a.mp3', hosts)).toBe(true);
    expect(plainHttpAllowed('http://[fd00::5]:4533/rest/ping', hosts)).toBe(true);
    expect(plainHttpAllowed('http://192.168.1.21/', hosts)).toBe(false);
    expect(plainHttpAllowed('http://feeds.example.org/rss', hosts)).toBe(false);
    expect(plainHttpAllowed('http://jellyfin.example.org/', hosts)).toBe(false);
  });

  it('leaves https and other schemes alone', () => {
    expect(plainHttpAllowed('https://feeds.example.org/rss', hosts)).toBe(true);
    expect(plainHttpAllowed('file:///data/cover.jpg', hosts)).toBe(true);
    expect(plainHttpAllowed('smb://10.0.0.9/x', hosts)).toBe(true);
  });

  it('never trusts a public host, even when it was listed', () => {
    expect(plainHttpAllowed('http://example.org/', new Set(['example.org']))).toBe(false);
  });

  it('says which typed addresses need https', () => {
    expect(needsHttps('http://192.168.1.20:8080')).toBe(false);
    expect(needsHttps('http://nas:8080')).toBe(false);
    expect(needsHttps('http://audiobooks.example.org')).toBe(true);
    expect(needsHttps('https://audiobooks.example.org')).toBe(false);
  });
});
