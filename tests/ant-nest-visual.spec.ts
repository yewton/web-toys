import { test, expect } from '@playwright/test';
import { mkdirSync } from 'fs';
import { join } from 'path';

/**
 * Acceptance test: a tunnelled nest with a surface mound forms, and soil is
 * conserved. This replaces the old "ask an LLM whether it looks like a nest"
 * check — that gated on a flaky PASS/FAIL and even failed on good runs. The
 * assertions here are deterministic structural metrics on a fixed seed; a
 * screenshot is still saved for human review.
 */
const SEED = 42;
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

const screenshotsDir = join(process.cwd(), 'tests', 'screenshots');

test('a tunnelled nest with a surface mound forms and conserves soil', async ({ page }) => {
  test.setTimeout(120_000);

  await page.goto(`/ants-nest-simulator/?seed=${SEED}`);
  await page.waitForFunction(
    () => typeof (window as { __antSimAdvance?: unknown }).__antSimAdvance === 'function',
  );

  // Stop the rAF loop so only our __antSimAdvance calls step the sim (otherwise
  // the frame loop interleaves a timing-dependent number of steps). Baseline is
  // captured as soil + carry so any steps that slipped through before this still
  // balance against the end-state total.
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

  mkdirSync(screenshotsDir, { recursive: true });
  await page.locator('#simCanvas').screenshot({ path: join(screenshotsDir, 'ant-nest-latest.png') });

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

  // Soil is only ever moved, so grid soil + what ants are carrying must equal
  // the amount we started with, exactly.
  expect(metrics.soilCount + carry, 'soil is conserved').toBe(baseline);
  // A tunnel network was excavated underground...
  expect(metrics.undergroundVoid, 'tunnels formed').toBeGreaterThan(2000);
  expect(metrics.largestCavity, 'a connected cavity network').toBeGreaterThan(300);
  // ...and the excavated soil piled into a surface mound.
  expect(metrics.moundMass, 'surface mound formed').toBeGreaterThan(800);
});
