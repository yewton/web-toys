import { describe, it, expect, beforeEach } from 'vitest';
import {
  GRID_WIDTH,
  GRID_HEIGHT,
  VOXEL_SIZE,
  AIR,
  SOIL,
  GRAIN,
} from '../constants';
import { state } from '../state';
import {
  resetGrid,
  cellAtVoxel,
  cellAt,
  isSolid,
  digCircle,
  dropGrains,
  settleToRest,
  activateCell,
  activeCellCount,
} from '../grid';

function solidCount(): number {
  let n = 0;
  for (let i = 0; i < state.grid.length; i++) if (state.grid[i] !== AIR) n++;
  return n;
}
function setCell(vx: number, vy: number, v: number): void {
  state.grid[vy * GRID_WIDTH + vx] = v;
}
function getCell(vx: number, vy: number): number {
  return state.grid[vy * GRID_WIDTH + vx];
}

beforeEach(() => {
  // No canvas in the node env: leaving soilCtx null makes mask sync a no-op.
  state.soilCtx = null;
  resetGrid();
});

describe('grid initialisation & access', () => {
  it('fills the top as air and the rest as soil', () => {
    expect(getCell(0, 0)).toBe(AIR); // top row is sky
    expect(getCell(0, GRID_HEIGHT - 1)).toBe(SOIL); // bottom row is substrate
  });

  it('treats out-of-bounds as air above and solid to the sides/below', () => {
    expect(cellAtVoxel(0, -1)).toBe(AIR);
    expect(cellAtVoxel(-1, 10)).toBe(SOIL);
    expect(cellAtVoxel(GRID_WIDTH, 10)).toBe(SOIL);
    expect(cellAtVoxel(10, GRID_HEIGHT)).toBe(SOIL);
  });

  it('maps pixel coordinates to the right voxel', () => {
    const yDeep = (GRID_HEIGHT - 1) * VOXEL_SIZE + 1;
    expect(cellAt(1, yDeep)).toBe(SOIL);
    expect(isSolid(1, yDeep)).toBe(true);
    expect(isSolid(1, 1)).toBe(false);
  });
});

describe('dig & drop', () => {
  it('digCircle removes solid and returns the count removed', () => {
    const before = solidCount();
    const cy = (GRID_HEIGHT - 5) * VOXEL_SIZE;
    const dug = digCircle(20, cy, 5);
    expect(dug).toBeGreaterThan(0);
    expect(solidCount()).toBe(before - dug);
    expect(cellAt(20, cy)).toBe(AIR);
  });

  it('dropGrains fills air with GRAIN and returns the count placed', () => {
    const placed = dropGrains(20, 4, 4); // high in the sky
    expect(placed).toBeGreaterThan(0);
    let grains = 0;
    for (let i = 0; i < state.grid.length; i++) if (state.grid[i] === GRAIN) grains++;
    expect(grains).toBe(placed);
  });

  it('digging never touches out-of-range cells (no throw at edges)', () => {
    expect(() => digCircle(0, 0, 10)).not.toThrow();
    expect(() => digCircle(GRID_WIDTH * VOXEL_SIZE, GRID_HEIGHT * VOXEL_SIZE, 10)).not.toThrow();
  });

  it('dropGrains never places more than the maxCells budget', () => {
    // A radius-1.5 circle covers several voxels, but a carrier holding 2 must
    // only ever place 2 — otherwise deposition would create soil from nothing.
    const placed = dropGrains(30, 4, 1.5, 2);
    expect(placed).toBeLessThanOrEqual(2);
    expect(placed).toBeGreaterThan(0);
  });
});

describe('gravity automaton', () => {
  it('a lone grain falls until it rests on the floor, then becomes soil', () => {
    // Carve an empty shaft down to the floor, then place one grain at the top.
    const vx = 5;
    for (let vy = 0; vy < GRID_HEIGHT; vy++) setCell(vx, vy, AIR);
    setCell(vx, 2, GRAIN);
    activateCell(vx, 2);

    const before = solidCount();
    const ticks = settleToRest();
    expect(ticks).toBeGreaterThan(0);
    expect(activeCellCount()).toBe(0); // came to rest
    // The grain settled at the bottom of the shaft and hardened into soil.
    expect(getCell(vx, GRID_HEIGHT - 1)).toBe(SOIL);
    expect(getCell(vx, 2)).toBe(AIR);
    expect(solidCount()).toBe(before); // mass conserved
  });

  it('grains piled on a point spread into a mound wider than one column', () => {
    // Clear a basin above the substrate and pour a stack of grains down one column.
    const cx = 20;
    for (let vy = 0; vy < GRID_HEIGHT - 1; vy++) {
      for (let vx = cx - 6; vx <= cx + 6; vx++) setCell(vx, vy, AIR);
    }
    for (let k = 0; k < 12; k++) {
      setCell(cx, 2 + k, GRAIN);
      activateCell(cx, 2 + k);
    }
    const before = solidCount();
    settleToRest();

    // Measure the width of the settled pile near the floor.
    let filledCols = 0;
    for (let vx = cx - 6; vx <= cx + 6; vx++) {
      if (getCell(vx, GRID_HEIGHT - 1) !== AIR || getCell(vx, GRID_HEIGHT - 2) !== AIR) filledCols++;
    }
    expect(filledCols).toBeGreaterThan(1); // angle of repose spread it laterally
    expect(solidCount()).toBe(before); // mass conserved
    expect(activeCellCount()).toBe(0);
  });

  it('an isolated floating soil cell collapses instead of hovering', () => {
    // Surround a single soil cell with air, high up.
    const vx = 30;
    const vy = 6;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) setCell(vx + dx, vy + dy, AIR);
    }
    setCell(vx, vy, SOIL);
    activateCell(vx, vy);

    settleToRest();
    // It should no longer be a floating soil cell at its origin.
    expect(getCell(vx, vy)).toBe(AIR);
  });
});

describe('dig → carry → drop mass conservation', () => {
  it('grains are counted as solid, so dropped-back soil is conserved', () => {
    const before = solidCount();
    const cy = (GRID_HEIGHT - 8) * VOXEL_SIZE;
    const dug = digCircle(40, cy, 4);
    expect(solidCount()).toBe(before - dug);

    let placed = 0;
    let guard = 0;
    while (placed < dug && guard < 50) {
      placed += dropGrains(40, cy, 3);
      guard++;
    }
    expect(solidCount()).toBe(before - dug + placed);
  });
});
