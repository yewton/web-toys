import type { Ant } from './Ant';

export type ViewMode = 'normal' | 'debug' | 'overlay';

export interface SimState {
  /** Flat 2D voxel grid, row-major: index = vy * GRID_WIDTH + vx. Values are
   *  AIR / SOIL / GRAIN (see constants). Single layer — the sim is a 2D cross
   *  section, so there is no z axis. */
  grid: Uint8Array;
  /** Per-voxel pheromone "activity" field (flat, same layout as grid). Diggers
   *  mark the dig face strongly, carriers lay a weak outbound trail; explorers
   *  are drawn up the gradient toward active zones. */
  pheromone: Float32Array;

  /** Pre-rendered backdrop: sky gradient above the initial surface, dark
   *  excavated-earth below. Blitted each frame; the dark half shows through
   *  wherever the soil mask has been dug away, so tunnels read as tunnels. */
  bgCanvas: HTMLCanvasElement | null;
  /** Binary opaque-white soil mask (white = SOIL|GRAIN, transparent = AIR). */
  soilCanvas: HTMLCanvasElement | null;
  soilCtx: CanvasRenderingContext2D | null;
  /** Shared y-axis colour/alpha gradient. Composited with the mask at render
   *  time so original substrate and every deposit share one depth-tint. */
  gradientCanvas: HTMLCanvasElement | null;
  /** Scratch canvas used to composite mask × gradient each frame. */
  compositeCanvas: HTMLCanvasElement | null;
  compositeCtx: CanvasRenderingContext2D | null;

  ants: Ant[];
  targetAntCount: number;
  simulationSpeed: number;
  highlightedAnt: Ant | null;
  viewMode: ViewMode;
}

export const state: SimState = {
  grid: new Uint8Array(0),
  pheromone: new Float32Array(0),
  bgCanvas: null,
  soilCanvas: null,
  soilCtx: null,
  gradientCanvas: null,
  compositeCanvas: null,
  compositeCtx: null,
  ants: [],
  targetAntCount: 50,
  simulationSpeed: 1,
  highlightedAnt: null,
  viewMode: 'normal',
};
