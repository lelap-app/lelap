import { describe, expect, it } from 'vitest';

import { addressKey } from '../src/address';

describe('addressKey', () => {
  it('names an IPv6 caller by its /64', () => {
    expect(addressKey('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:0DB8:0001:2:ffff:1:2:3%eth0')).toBe('2001:db8:1:2::/64');
    expect(addressKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(addressKey('64:ff9b::192.0.2.1')).toBe('64:ff9b:0:0::/64');
  });

  it('keeps an IPv4 address, also when it is written as IPv6', () => {
    expect(addressKey('192.0.2.1')).toBe('192.0.2.1');
    expect(addressKey('::ffff:192.0.2.1')).toBe('192.0.2.1');
  });

  it('keeps what is not an address', () => {
    expect(addressKey('')).toBe('');
    expect(addressKey('1:2:3')).toBe('1:2:3');
  });
});
