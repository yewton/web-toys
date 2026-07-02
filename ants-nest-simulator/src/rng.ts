/**
 * Seeded pseudo-random number generator.
 *
 * The whole simulation (ant decisions, dig jitter, grain angle-of-repose) draws
 * from `rng()`. By default it is `Math.random`, so production behaviour is
 * unchanged. Tests and manual A/B runs call `setSeed(n)` to switch to a
 * deterministic stream: two runs with the same seed produce byte-identical
 * structural metrics, which is what makes regression comparison possible.
 *
 * Determinism is a hard requirement of the verification strategy — every code
 * path that consumes randomness MUST go through this module, never `Math.random`
 * directly.
 */

let _impl: () => number = Math.random.bind(Math);

/** mulberry32 — small, fast, well-distributed 32-bit PRNG. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Switch the global stream. `setSeed(n)` makes the run deterministic;
 * `setSeed(null)` restores `Math.random`. Call before `initSimulation()`.
 */
export function setSeed(seed: number | null): void {
  _impl = seed === null ? Math.random.bind(Math) : mulberry32(seed);
}

/** Uniform in [0, 1). Drop-in replacement for `Math.random`. */
export function rng(): number {
  return _impl();
}

/** Uniform in [min, max). */
export function rngRange(min: number, max: number): number {
  return min + _impl() * (max - min);
}

/** Signed uniform in [-mag, +mag). */
export function rngSigned(mag: number): number {
  return (_impl() * 2 - 1) * mag;
}
