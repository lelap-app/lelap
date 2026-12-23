import { expect, test } from 'vitest';

import { withoutEndSlashes } from './http';

test('an address loses the slashes at its end, and only those', () => {
  expect(withoutEndSlashes('http://nas:8096/')).toBe('http://nas:8096');
  expect(withoutEndSlashes('http://nas:8096/a//b///')).toBe('http://nas:8096/a//b');
  expect(withoutEndSlashes('http://nas:8096')).toBe('http://nas:8096');
  expect(withoutEndSlashes('///')).toBe('');
  expect(withoutEndSlashes('')).toBe('');
});
