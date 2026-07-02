import { test } from '@playwright/test';
import { mkdirSync, readdirSync, unlinkSync } from 'fs';
import { join } from 'path';

/**
 * Time-series screenshots for human visual review while tuning behaviour. Not an
 * assertion — it just captures the nest at increasing step counts on a fixed
 * seed so successive tuning attempts can be compared side by side.
 * Set APPROACH_LABEL to tag the filenames and SEED to change the run.
 */
const CHECKPOINTS = [30_000, 60_000, 90_000, 120_000, 150_000];
const CHUNK = 30_000;

test('nest evolution screenshots', async ({ page }) => {
  test.setTimeout(120_000);

  const label = process.env.APPROACH_LABEL ?? 'baseline';
  const seed = process.env.SEED ?? '42';
  const screenshotsDir = join(process.cwd(), 'tests', 'screenshots');
  mkdirSync(screenshotsDir, { recursive: true });

  // Clear this label's previous screenshots so the run starts from a known state.
  const prefix = `evolution-${label}-`;
  for (const file of readdirSync(screenshotsDir)) {
    if (file.startsWith(prefix) && file.endsWith('.png')) unlinkSync(join(screenshotsDir, file));
  }

  await page.goto(`/ants-nest-simulator/?seed=${seed}`);
  await page.waitForFunction(
    () => typeof (window as { __antSimAdvance?: unknown }).__antSimAdvance === 'function',
  );
  // Stop the rAF loop so screenshots depend only on our step count, not timing.
  await page.evaluate(() => {
    (window as unknown as { __antSimState: { simulationSpeed: number } }).__antSimState.simulationSpeed = 0;
  });

  let done = 0;
  for (const target of CHECKPOINTS) {
    while (done < target) {
      const n = Math.min(CHUNK, target - done);
      await page.evaluate((s) => {
        (window as unknown as { __antSimAdvance: (n: number) => void }).__antSimAdvance(s);
      }, n);
      done += n;
    }
    const fileName = `evolution-${label}-${String(target).padStart(6, '0')}.png`;
    await page.locator('#simCanvas').screenshot({ path: join(screenshotsDir, fileName) });
    console.log(`step ${target}: ${fileName}`);
  }
});
