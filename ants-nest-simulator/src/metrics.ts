import {
  GRID_WIDTH,
  GRID_HEIGHT,
  INITIAL_AIR_FRACTION,
  AIR,
} from './constants';
import { state } from './state';

/**
 * Structural metrics computed straight from the voxel grid. These replace the
 * old flaky "ask an LLM if it looks like a nest" check with numbers a test can
 * assert on deterministically (given a fixed seed): is soil conserved, did
 * tunnels open up with depth, did the excavated soil pile into a mound, is the
 * void a branching network rather than one blown-out cavern.
 */

/** Voxel row where the initial AIR/SOIL boundary sits. Used only as a fixed
 *  reference line for "above surface = mound", never as a behaviour input. */
export const INITIAL_SURFACE_ROW = Math.round(GRID_HEIGHT * INITIAL_AIR_FRACTION);

export interface NestMetrics {
  /** SOIL + GRAIN voxel count. With ant carry added back, this is invariant. */
  soilCount: number;
  /** Solid voxels sitting above the initial surface line — the surface mound. */
  moundMass: number;
  /** AIR fraction in each equal-height band below the initial surface, top→bottom. */
  voidFractionByBand: number[];
  /** Number of disconnected air cavities below the initial surface (branching). */
  cavityCount: number;
  /** Largest connected air cavity size, in voxels (blow-out guard). */
  largestCavity: number;
  /** Total excavated air below the initial surface, in voxels. */
  undergroundVoid: number;
}

const DEPTH_BANDS = 4;

export function computeMetrics(): NestMetrics {
  const grid = state.grid;
  let soilCount = 0;
  let moundMass = 0;

  for (let vy = 0; vy < GRID_HEIGHT; vy++) {
    const row = vy * GRID_WIDTH;
    const aboveSurface = vy < INITIAL_SURFACE_ROW;
    for (let vx = 0; vx < GRID_WIDTH; vx++) {
      if (grid[row + vx] !== AIR) {
        soilCount++;
        if (aboveSurface) moundMass++;
      }
    }
  }

  const { voidFractionByBand, undergroundVoid } = bandVoid();
  const { cavityCount, largestCavity } = cavityStats();

  return { soilCount, moundMass, voidFractionByBand, cavityCount, largestCavity, undergroundVoid };
}

function bandVoid(): { voidFractionByBand: number[]; undergroundVoid: number } {
  const bandRows = Math.max(1, Math.floor((GRID_HEIGHT - INITIAL_SURFACE_ROW) / DEPTH_BANDS));
  const air = new Array<number>(DEPTH_BANDS).fill(0);
  const total = new Array<number>(DEPTH_BANDS).fill(0);
  let undergroundVoid = 0;

  const grid = state.grid;
  for (let vy = INITIAL_SURFACE_ROW; vy < GRID_HEIGHT; vy++) {
    const band = Math.min(DEPTH_BANDS - 1, Math.floor((vy - INITIAL_SURFACE_ROW) / bandRows));
    const row = vy * GRID_WIDTH;
    for (let vx = 0; vx < GRID_WIDTH; vx++) {
      total[band]++;
      if (grid[row + vx] === AIR) {
        air[band]++;
        undergroundVoid++;
      }
    }
  }
  return {
    voidFractionByBand: air.map((a, i) => (total[i] > 0 ? a / total[i] : 0)),
    undergroundVoid,
  };
}

/** Flood-fill connected AIR cavities strictly below the initial surface (so the
 *  open sky above is never counted). */
function cavityStats(): { cavityCount: number; largestCavity: number } {
  const grid = state.grid;
  const seen = new Uint8Array(GRID_WIDTH * GRID_HEIGHT);
  const stack: number[] = [];
  let cavityCount = 0;
  let largestCavity = 0;

  for (let vy = INITIAL_SURFACE_ROW; vy < GRID_HEIGHT; vy++) {
    for (let vx = 0; vx < GRID_WIDTH; vx++) {
      const start = vy * GRID_WIDTH + vx;
      if (grid[start] !== AIR || seen[start]) continue;

      cavityCount++;
      let size = 0;
      stack.push(start);
      seen[start] = 1;
      while (stack.length > 0) {
        const i = stack.pop()!;
        size++;
        const cx = i % GRID_WIDTH;
        const cy = (i / GRID_WIDTH) | 0;
        // 4-connected flood; stay at/below the surface row.
        if (cx > 0) push(i - 1);
        if (cx < GRID_WIDTH - 1) push(i + 1);
        if (cy > INITIAL_SURFACE_ROW) push(i - GRID_WIDTH);
        if (cy < GRID_HEIGHT - 1) push(i + GRID_WIDTH);
      }
      if (size > largestCavity) largestCavity = size;
    }
  }

  function push(i: number): void {
    if (!seen[i] && grid[i] === AIR) {
      seen[i] = 1;
      stack.push(i);
    }
  }

  return { cavityCount, largestCavity };
}
