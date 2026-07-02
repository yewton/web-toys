import { describe, it, expect, beforeEach } from 'vitest';
import { GRID_WIDTH, GRID_HEIGHT, VOXEL_SIZE, AIR } from '../constants';
import { state } from '../state';
import { resetGrid, digCircle, dropGrains } from '../grid';
import { computeMetrics, INITIAL_SURFACE_ROW } from '../metrics';

beforeEach(() => {
  state.soilCtx = null;
  resetGrid();
});

describe('computeMetrics', () => {
  it('a fresh world has no mound and no underground void', () => {
    const m = computeMetrics();
    expect(m.moundMass).toBe(0);
    expect(m.undergroundVoid).toBe(0);
    expect(m.cavityCount).toBe(0);
    // soilCount equals the pre-filled substrate (rows from surface to bottom).
    expect(m.soilCount).toBe((GRID_HEIGHT - INITIAL_SURFACE_ROW) * GRID_WIDTH);
  });

  it('excavating below the surface registers a cavity and underground void', () => {
    const cy = (INITIAL_SURFACE_ROW + 20) * VOXEL_SIZE;
    digCircle(100, cy, 6);
    const m = computeMetrics();
    expect(m.undergroundVoid).toBeGreaterThan(0);
    expect(m.cavityCount).toBeGreaterThanOrEqual(1);
    expect(m.largestCavity).toBeGreaterThan(0);
  });

  it('grains placed above the surface count as mound mass', () => {
    // Place grains just above the initial surface line (still air there).
    const y = (INITIAL_SURFACE_ROW - 2) * VOXEL_SIZE;
    const placed = dropGrains(100, y, 4);
    expect(placed).toBeGreaterThan(0);
    const m = computeMetrics();
    expect(m.moundMass).toBe(placed);
  });

  it('void fraction is reported per depth band and stays within [0,1]', () => {
    digCircle(100, (INITIAL_SURFACE_ROW + 10) * VOXEL_SIZE, 8);
    const m = computeMetrics();
    expect(m.voidFractionByBand.length).toBe(4);
    for (const f of m.voidFractionByBand) {
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThanOrEqual(1);
    }
    // The shallowest band (where we dug) should have more void than the deepest.
    expect(m.voidFractionByBand[0]).toBeGreaterThan(m.voidFractionByBand[3]);
  });

  it('the open sky above the surface is never counted as a cavity', () => {
    // Whole top band is air by construction; cavityCount must ignore it.
    let skyAir = 0;
    for (let vy = 0; vy < INITIAL_SURFACE_ROW; vy++) {
      for (let vx = 0; vx < GRID_WIDTH; vx++) {
        if (state.grid[vy * GRID_WIDTH + vx] === AIR) skyAir++;
      }
    }
    expect(skyAir).toBeGreaterThan(0);
    expect(computeMetrics().cavityCount).toBe(0);
  });
});
