import { WIDTH, HEIGHT, VOXEL_SIZE } from './constants';
import { state } from './state';
import { Ant } from './Ant';
import { resetGrid, stepGravity, evaporatePheromone, syncSoilMaskAll, flushMask } from './grid';
import { INITIAL_SURFACE_ROW } from './metrics';
import { rng } from './rng';
import { drawDebugFrame, drawDebugOverlay } from './debugView';

let _ctx: CanvasRenderingContext2D | null = null;

function physicsStep(): void {
  for (const ant of state.ants) ant.update();
  stepGravity();
  evaporatePheromone();
}

const SURFACE_Y = INITIAL_SURFACE_ROW * VOXEL_SIZE;

function renderNormal(ctx: CanvasRenderingContext2D): void {
  flushMask(); // fold all soil changes since the last frame into the mask once

  // Backdrop: sky above the surface, dark excavated earth below. Wherever the
  // soil mask has been dug away, this dark earth shows through as the visible
  // tunnel — without it, air and soil read as nearly the same colour.
  if (state.bgCanvas) ctx.drawImage(state.bgCanvas, 0, 0);

  const { gradientCanvas, compositeCanvas, compositeCtx, soilCanvas } = state;
  if (gradientCanvas && compositeCanvas && compositeCtx && soilCanvas) {
    // Compose mask × gradient into the scratch canvas, then blit. `source-in`
    // keeps the gradient (and its alpha) only where the mask is opaque, so every
    // soil pixel — original substrate, tunnel fill, surface mound — takes the
    // same depth-tint sampled at its own y. A light blur softens per-voxel circle
    // seams so dense excavation reads as flowing soil, not a speckle texture.
    compositeCtx.globalCompositeOperation = 'source-over';
    compositeCtx.clearRect(0, 0, WIDTH, HEIGHT);
    compositeCtx.filter = 'blur(1px)';
    compositeCtx.drawImage(soilCanvas, 0, 0);
    compositeCtx.filter = 'none';
    compositeCtx.globalCompositeOperation = 'source-in';
    compositeCtx.drawImage(gradientCanvas, 0, 0);
    compositeCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(compositeCanvas, 0, 0);
  } else if (soilCanvas) {
    ctx.drawImage(soilCanvas, 0, 0);
  }

  for (const ant of state.ants) ant.draw(ctx, ant === state.highlightedAnt);
}

function renderFrame(): void {
  if (!_ctx) return;
  for (const ant of state.ants) ant.updateAnimation();
  _ctx.clearRect(0, 0, WIDTH, HEIGHT);

  switch (state.viewMode) {
    case 'normal':
      renderNormal(_ctx);
      break;
    case 'debug':
      drawDebugFrame(_ctx);
      break;
    case 'overlay':
      renderNormal(_ctx);
      drawDebugOverlay(_ctx);
      break;
  }
}

export function initSimulation(): void {
  resetGrid();

  // Shared y-axis colour/alpha gradient. Anchored to the full canvas height so
  // both mound (above the initial surface) and deep tunnel fill get a colour;
  // the alpha ramp reproduces the "deeper looks more solid" depth cue.
  const gCanvas = document.createElement('canvas');
  gCanvas.width = WIDTH;
  gCanvas.height = HEIGHT;
  const gCtx = gCanvas.getContext('2d')!;
  const gradient = gCtx.createLinearGradient(0, SURFACE_Y, 0, HEIGHT);
  gradient.addColorStop(0, 'rgba(150, 104, 62, 0.98)');
  gradient.addColorStop(1, 'rgba(96, 66, 40, 0.98)');
  gCtx.fillStyle = gradient;
  gCtx.fillRect(0, 0, WIDTH, HEIGHT);
  state.gradientCanvas = gCanvas;

  const cCanvas = document.createElement('canvas');
  cCanvas.width = WIDTH;
  cCanvas.height = HEIGHT;
  state.compositeCanvas = cCanvas;
  state.compositeCtx = cCanvas.getContext('2d')!;

  // Static backdrop, rendered once: a soft sky fading to the surface, then the
  // dark earth interior that shows through excavated tunnels.
  const bg = document.createElement('canvas');
  bg.width = WIDTH;
  bg.height = HEIGHT;
  const bgCtx = bg.getContext('2d')!;
  const sky = bgCtx.createLinearGradient(0, 0, 0, SURFACE_Y);
  sky.addColorStop(0, '#eaf6ff');
  sky.addColorStop(1, '#cfe8fb');
  bgCtx.fillStyle = sky;
  bgCtx.fillRect(0, 0, WIDTH, SURFACE_Y);
  bgCtx.fillStyle = '#2b1e12';
  bgCtx.fillRect(0, SURFACE_Y, WIDTH, HEIGHT - SURFACE_Y);
  state.bgCanvas = bg;

  const sCanvas = document.createElement('canvas');
  sCanvas.width = WIDTH;
  sCanvas.height = HEIGHT;
  state.soilCanvas = sCanvas;
  state.soilCtx = sCanvas.getContext('2d', { willReadFrequently: true })!;
  syncSoilMaskAll();

  state.ants = [];
  state.highlightedAnt = null;
  adjustAnts();
}

export function adjustAnts(): void {
  while (state.ants.length < state.targetAntCount) {
    // Spawn on the surface (in the initial air band, just above the substrate).
    state.ants.push(new Ant(rng() * WIDTH, rngSpawnY()));
  }
  while (state.ants.length > state.targetAntCount) {
    const removed = state.ants.pop();
    if (removed === state.highlightedAnt) state.highlightedAnt = null;
  }
}

function rngSpawnY(): number {
  const surfaceY = INITIAL_SURFACE_ROW * VOXEL_SIZE;
  return Math.max(2, surfaceY - 2 - rng() * 8);
}

/** Run physics immediately (no rAF) for `steps` steps, then render once. */
export function advanceSimulation(steps: number): void {
  adjustAnts();
  for (let i = 0; i < steps; i++) physicsStep();
  renderFrame();
}

export function startLoop(canvas: HTMLCanvasElement): void {
  _ctx = canvas.getContext('2d')!;
  function tick(): void {
    adjustAnts();
    for (let step = 0; step < state.simulationSpeed; step++) physicsStep();
    renderFrame();
    requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}
