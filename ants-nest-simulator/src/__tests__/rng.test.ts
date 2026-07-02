import { describe, it, expect, afterEach } from 'vitest';
import { rng, rngRange, rngSigned, setSeed } from '../rng';

afterEach(() => setSeed(null)); // restore Math.random for other suites

describe('seeded rng', () => {
  it('produces an identical stream for the same seed', () => {
    setSeed(42);
    const a = Array.from({ length: 20 }, () => rng());
    setSeed(42);
    const b = Array.from({ length: 20 }, () => rng());
    expect(a).toEqual(b);
  });

  it('produces different streams for different seeds', () => {
    setSeed(1);
    const a = Array.from({ length: 20 }, () => rng());
    setSeed(2);
    const b = Array.from({ length: 20 }, () => rng());
    expect(a).not.toEqual(b);
  });

  it('stays within [0, 1)', () => {
    setSeed(7);
    for (let i = 0; i < 1000; i++) {
      const v = rng();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it('rngRange and rngSigned respect their bounds', () => {
    setSeed(99);
    for (let i = 0; i < 1000; i++) {
      const r = rngRange(10, 20);
      expect(r).toBeGreaterThanOrEqual(10);
      expect(r).toBeLessThan(20);
      const s = rngSigned(5);
      expect(s).toBeGreaterThanOrEqual(-5);
      expect(s).toBeLessThan(5);
    }
  });

  it('setSeed(null) restores a non-deterministic source', () => {
    setSeed(null);
    // Just verify it runs and returns valid numbers.
    const v = rng();
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThan(1);
  });
});
