// The web app's Content-Security-Policy and other security headers, for fix-web-export.mjs and the
// test that keeps the add-on sandbox working under them.
import { createHash } from 'node:crypto';

import { defaultAddons, downloadsBase, proxyBase, syncBase } from '../src/config.ts';
import { WEB_SANDBOX_SCRIPT } from '../src/sandbox/page.ts';

const sandboxHash = `sha256-${createHash('sha256').update(WEB_SANDBOX_SCRIPT).digest('base64')}`;

/** A URL's origin, or null. */
export const origin = (url) => {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
};

/**
 * Add-ons, WebDAV servers, S3 buckets, covers and audio can be on any https host the user picks,
 * so those directives allow `https:`; the configured hosts are listed too, for plain-http ones
 * during development. The policy's real work is scripts: only this origin's files, no inline
 * code, no eval (WebAssembly for sql.js excepted), no plugins, no framing.
 *
 * One inline script is allowed, by its hash: the add-on sandbox's. Its `srcdoc` frame inherits
 * this policy, and the script does nothing outside such a frame (`src/sandbox/page.ts`).
 */
export function securityHeaders() {
  const hosts = [
    ...new Set([proxyBase, syncBase, downloadsBase, ...defaultAddons].map(origin).filter(Boolean)),
  ];
  const csp = [
    "default-src 'self'",
    `script-src 'self' 'wasm-unsafe-eval' '${sandboxHash}'`,
    // react-native-web adds its styles as <style> elements at run time.
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https: ${origin(proxyBase)}`,
    "media-src 'self' blob: https:",
    "font-src 'self' data:",
    `connect-src 'self' ${hosts.join(' ')} https:`,
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
  return {
    'Content-Security-Policy': csp,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy':
      'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
    'Cross-Origin-Opener-Policy': 'same-origin',
  };
}
