import { describe, it, expect } from 'vitest';
import { BigNum } from '../bignum';

describe('BigNum.normalize', () => {
  it('keeps 1 <= m < 10', () => {
    const n = new BigNum(123, 0);
    expect(n.m).toBeCloseTo(1.23, 8);
    expect(n.e).toBe(2);
  });

  it('treats 0 as exponent 0', () => {
    const n = new BigNum(0, 50);
    expect(n.m).toBe(0);
    expect(n.e).toBe(0);
  });

  it('falls back to 0 for NaN inputs', () => {
    const n = new BigNum(NaN, NaN);
    expect(n.isZero()).toBe(true);
  });
});

describe('BigNum.cmp', () => {
  it('orders by exponent then mantissa', () => {
    expect(new BigNum(1, 10).cmp(new BigNum(9, 9))).toBe(1);
    expect(new BigNum(2, 5).cmp(new BigNum(3, 5))).toBe(-1);
    expect(new BigNum(5, 5).cmp(new BigNum(5, 5))).toBe(0);
  });

  it('treats zero as smallest', () => {
    expect(new BigNum(0, 0).cmp(new BigNum(1, 0))).toBe(-1);
    expect(new BigNum(1, 0).cmp(new BigNum(0, 0))).toBe(1);
    expect(new BigNum(0, 0).cmp(new BigNum(0, 0))).toBe(0);
  });
});
