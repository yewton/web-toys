import { test, expect } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'fs';
import { join } from 'path';

/**
 * Structural regression guard, run on several fixed seeds. The point is to catch
 * the failure modes that killed earlier redesigns — soil leaking or being
 * created, the whole substrate collapsing, or nothing tunnelling — using
 * deterministic metrics rather than an eyeball. Each seed is one test so a
 * seed-specific regression is isolated. Metrics are also dumped to
 * tests/results/ for A/B comparison while tuning.
 */
const SEEDS = [42, 1, 7];
const STEPS = 120_000;
const CHUNK = 30_000;

interface Metrics {
  soilCount: number;
  moundMass: number;
  undergroundVoid: number;
  cavityCount: number;
  largestCavity: number;
  voidFractionByBand: number[];
}

const resultsDir = join(process.cwd(), 'tests', 'results');

for (const seed of SEEDS) {
  test(`seed ${seed}: nest structure and soil conservation over ${STEPS} steps`, async ({ page }) => {
    test.setTimeout(120_000);

    await page.goto(`/ants-nest-simulator/?seed=${seed}`);
    await page.waitForFunction(
      () => typeof (window as { __antSimAdvance?: unknown }).__antSimAdvance === 'function',
    );

    // Stop the rAF loop so only our __antSimAdvance calls step the sim, and
    // record the baseline as soil + carry (see visual spec for why).
    const baseline: number = await page.evaluate(() => {
      const w = window as unknown as {
        __antSimMetrics: () => Metrics;
        __antSimState: { simulationSpeed: number; ants: { carryAmount: number }[] };
      };
      w.__antSimState.simulationSpeed = 0;
      return w.__antSimMetrics().soilCount + w.__antSimState.ants.reduce((s, a) => s + a.carryAmount, 0);
    });

    for (let done = 0; done < STEPS; done += CHUNK) {
      await page.evaluate((n) => {
        (window as unknown as { __antSimAdvance: (n: number) => void }).__antSimAdvance(n);
      }, Math.min(CHUNK, STEPS - done));
    }

    const { metrics, carry } = await page.evaluate(() => {
      const w = window as unknown as {
        __antSimMetrics: () => Metrics;
        __antSimState: { ants: { carryAmount: number }[] };
      };
      return {
        metrics: w.__antSimMetrics(),
        carry: w.__antSimState.ants.reduce((s, a) => s + a.carryAmount, 0),
      };
    });

    mkdirSync(resultsDir, { recursive: true });
    writeFileSync(
      join(resultsDir, `result-seed${seed}.json`),
      JSON.stringify({ seed, baseline, carry, metrics }, null, 2),
    );

    // 1. Hard invariant: soil is conserved to the voxel (moved, never created or lost).
    expect(metrics.soilCount + carry, 'soil conservation').toBe(baseline);
    // 2. A tunnel network was excavated.
    expect(metrics.undergroundVoid, 'underground void').toBeGreaterThan(1500);
    // 3. Excavated soil surfaced as a mound.
    expect(metrics.moundMass, 'surface mound').toBeGreaterThan(400);
    // 4. The void is a real (connected) network, not fully shattered into specks.
    expect(metrics.cavityCount).toBeGreaterThanOrEqual(1);
    expect(metrics.largestCavity, 'largest connected cavity').toBeGreaterThan(200);
    // 5. No runaway: the deepest band of the substrate stays mostly intact
    //    (guards against the cohesion CA collapsing the whole world flat).
    expect(metrics.voidFractionByBand[3], 'deepest band stays solid').toBeLessThan(0.5);
  });
}
