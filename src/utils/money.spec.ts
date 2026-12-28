import { describe, expect, it } from 'vitest';
import { bachsAmountToKobo, formatNgn, fromKobo, koboToBachsAmount, percentOfKobo, toKobo } from './money.js';

describe('money invariants', () => {
  it('converts NGN to integer kobo without floats in storage', () => {
    expect(toKobo(10000)).toBe(1_000_000);
    expect(toKobo('10000.00')).toBe(1_000_000);
    expect(toKobo(0.01)).toBe(1);
    expect(Number.isInteger(toKobo(19999.99))).toBe(true);
  });

  it('rounds half-up at kobo boundary', () => {
    expect(toKobo(10.005)).toBe(1001);
    expect(toKobo('10.004')).toBe(1000);
  });

  it('formats and round-trips Bachs decimal amounts as kobo integers', () => {
    expect(koboToBachsAmount(1_000_000)).toBe('10000.00');
    expect(bachsAmountToKobo('10000.00')).toBe(1_000_000);
    expect(bachsAmountToKobo(10000)).toBe(1_000_000);
    expect(formatNgn(1_000_000)).toContain('10,000.00');
  });

  it('computes percentage splits as integer kobo', () => {
    expect(percentOfKobo(10_000, 10)).toBe(1000);
    expect(Number.isInteger(percentOfKobo(10_001, 10))).toBe(true);
  });
});
