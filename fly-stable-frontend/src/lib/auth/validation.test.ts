import { describe, it, expect } from 'vitest';
import { isEmail, isName, isOtp, isPassword, normalizeIdentifier, normalizePhone } from './validation';

describe('normalizePhone', () => {
  it.each([
    ['9876543210', '9876543210'],
    ['98765 43210', '9876543210'],
    ['+91 98765 43210', '9876543210'],
    ['+919876543210', '9876543210'],
    ['919876543210', '9876543210'],
    ['09876543210', '9876543210'],
    ['(987) 654-3210', '9876543210'],
  ])('%s -> %s', (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(['', '12345', '98765432101', 'abcdefghij', '+1 415 555 0100'])('rejects %s', (input) => {
    expect(normalizePhone(input)).toBeNull();
  });
});

describe('normalizeIdentifier', () => {
  it('lower-cases emails and normalises mobile numbers', () => {
    expect(normalizeIdentifier('  Pilot@Example.COM ')).toBe('pilot@example.com');
    expect(normalizeIdentifier('+91 98765 43210')).toBe('9876543210');
  });

  it('rejects anything else', () => {
    expect(normalizeIdentifier('pilot@')).toBeNull();
    expect(normalizeIdentifier('pilot')).toBeNull();
  });
});

describe('field checks', () => {
  it('mirror the backend rules', () => {
    expect(isEmail('a@b.co')).toBe(true);
    expect(isEmail('a@b')).toBe(false);
    expect(isOtp('123456')).toBe(true);
    expect(isOtp('12345')).toBe(false);
    expect(isOtp('12345a')).toBe(false);
    expect(isName('Al')).toBe(true);
    expect(isName('A')).toBe(false);
    expect(isName('12')).toBe(false);
    expect(isPassword('12345678')).toBe(true);
    expect(isPassword('1234567')).toBe(false);
    expect(isPassword('x'.repeat(129))).toBe(false);
  });
});
