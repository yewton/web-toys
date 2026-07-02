import {
  WIDTH, HEIGHT, GRID_WIDTH, GRID_HEIGHT, VOXEL_SIZE,
  AIR, GRAIN, MIN_VOXEL_SIZE_FOR_GRID_LINES, SENSOR_DIST_PX,
} from './constants';
import { state } from './state';
import { cellAt, getPheromone } from './grid';
import { INITIAL_SURFACE_ROW } from './metrics';

// Cached across frames to reduce GC pressure.
let _gridImgData: ImageData | null = null;
let _gridCanvas: HTMLCanvasElement | null = null;
let _gridCtx: CanvasRenderingContext2D | null = null;
let _phCanvas: HTMLCanvasElement | null = null;
let _phCtx: CanvasRenderingContext2D | null = null;

function ensureGridCanvas(): void {
  if (_gridCanvas) return;
  _gridCanvas = document.createElement('canvas');
  _gridCanvas.width = WIDTH;
  _gridCanvas.height = HEIGHT;
  _gridCtx = _gridCanvas.getContext('2d')!;
}
function ensurePhCanvas(): void {
  if (_phCanvas) return;
  _phCanvas = document.createElement('canvas');
  _phCanvas.width = WIDTH;
  _phCanvas.height = HEIGHT;
  _phCtx = _phCanvas.getContext('2d')!;
}

// ─── GRID PIXELS ────────────────────────────────────────────────────────────
/** Colour every voxel by cell state so the discrete world is directly legible:
 *  excavated cavities glow, packed soil is a depth-ramped brown, loose grains
 *  read as a lighter tumbling tone. */
function fillGridPixels(data: Uint8ClampedArray): void {
  const grid = state.grid;
  for (let vy = 0; vy < GRID_HEIGHT; vy++) {
    const aboveSurface = vy < INITIAL_SURFACE_ROW;
    const d = (vy * VOXEL_SIZE) / HEIGHT;
    const row = vy * GRID_WIDTH;
    for (let vx = 0; vx < GRID_WIDTH; vx++) {
      const v = grid[row + vx];
      let r: number, g: number, b: number;
      if (v === AIR) {
        if (aboveSurface) { r = 10; g = 12; b = 26; }          // sky
        else { r = 60; g = 150; b = 200; }                     // excavated cavity
      } else if (v === GRAIN) {
        r = (200 - d * 40) | 0; g = (150 - d * 40) | 0; b = (90 - d * 20) | 0;
      } else { // SOIL
        r = (105 + d * 45) | 0; g = (62 + d * 28) | 0; b = (22 + d * 18) | 0;
      }
      const px0 = vx * VOXEL_SIZE;
      const py0 = vy * VOXEL_SIZE;
      for (let py = py0; py < py0 + VOXEL_SIZE; py++) {
        let idx = (py * WIDTH + px0) * 4;
        for (let px = 0; px < VOXEL_SIZE; px++) {
          data[idx] = r; data[idx + 1] = g; data[idx + 2] = b; data[idx + 3] = 255;
          idx += 4;
        }
      }
    }
  }
}

// ─── PHEROMONE ──────────────────────────────────────────────────────────────
function fillPheromoneCanvas(phCtx: CanvasRenderingContext2D): void {
  phCtx.clearRect(0, 0, WIDTH, HEIGHT);
  const BASE_R = 13;
  const STEP_PX = 4;
  for (let y = 0; y < HEIGHT; y += STEP_PX) {
    for (let x = 0; x < WIDTH; x += STEP_PX) {
      const ph = getPheromone(x, y);
      if (ph < 0.0005) continue;
      const t = Math.min(1, Math.sqrt(ph * 20));
      const r = (BASE_R * t + 3) | 0;
      const g = (210 - t * 60) | 0;
      phCtx.fillStyle = `rgba(255,${g},0,${(t * 0.9).toFixed(2)})`;
      phCtx.beginPath();
      phCtx.arc(x, y, r, 0, Math.PI * 2);
      phCtx.fill();
    }
  }
}

function drawPheromoneLayer(ctx: CanvasRenderingContext2D, overlay = false): void {
  ensurePhCanvas();
  fillPheromoneCanvas(_phCtx!);
  ctx.save();
  if (overlay) ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = overlay ? 0.85 : 0.72;
  ctx.drawImage(_phCanvas!, 0, 0);
  ctx.restore();
}

// ─── ANT OVERLAYS ───────────────────────────────────────────────────────────
function drawAnts(ctx: CanvasRenderingContext2D, fullDetail: boolean): void {
  const ARROW_LEN = 15;
  for (const ant of state.ants) {
    const { drawX: ax, drawY: ay, angle, wanderAngle, carrying } = ant;
    const sc = carrying ? '#ff8c42' : '#50c878';
    ctx.save();

    const tx = ax + Math.cos(angle) * ARROW_LEN;
    const ty = ay + Math.sin(angle) * ARROW_LEN;
    ctx.strokeStyle = sc;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(tx, ty);
    ctx.stroke();
    ctx.fillStyle = sc;
    ctx.beginPath();
    ctx.moveTo(tx, ty);
    ctx.lineTo(tx - Math.cos(angle - 0.42) * 5, ty - Math.sin(angle - 0.42) * 5);
    ctx.lineTo(tx - Math.cos(angle + 0.42) * 5, ty - Math.sin(angle + 0.42) * 5);
    ctx.closePath();
    ctx.fill();

    if (fullDetail) {
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = carrying ? 'rgba(255,180,100,0.5)' : 'rgba(130,220,160,0.5)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(ax + Math.cos(wanderAngle) * 11, ay + Math.sin(wanderAngle) * 11);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const da of [0, -Math.PI / 3, Math.PI / 3]) {
        const sa = angle + da;
        const sx = ax + Math.cos(sa) * SENSOR_DIST_PX;
        const sy = ay + Math.sin(sa) * SENSOR_DIST_PX;
        ctx.fillStyle = cellAt(sx, sy) !== AIR ? '#ff4466' : '#44ff88';
        ctx.beginPath();
        ctx.arc(sx, sy, 1.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.fillStyle = sc;
    ctx.beginPath();
    ctx.arc(ax, ay, fullDetail ? 3 : 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// ─── LEGEND ─────────────────────────────────────────────────────────────────
const LEGEND: [string, string][] = [
  ['#50c878', 'Exploring'],
  ['#ff8c42', 'Carrying soil'],
  ['#e8c040', 'Pheromone'],
  ['#3c96c8', 'Excavated cavity'],
  ['#7a5230', 'Soil'],
  ['#c89632', 'Loose grain'],
  ['#0a0c1a', 'Sky'],
];

const _L = { px: 5, py: 5, w: 118, headerH: 14, lh: 12 };
let _legendExpanded = true;
export function toggleLegend(): void { _legendExpanded = !_legendExpanded; }
export function hitTestLegend(cx: number, cy: number): boolean {
  const h = _legendExpanded ? _L.headerH + LEGEND.length * _L.lh + 4 : _L.headerH;
  return cx >= _L.px && cx <= _L.px + _L.w && cy >= _L.py && cy <= _L.py + h;
}
function drawLegend(ctx: CanvasRenderingContext2D): void {
  const { px, py, w, headerH, lh } = _L;
  const boxH = _legendExpanded ? headerH + LEGEND.length * lh + 4 : headerH;
  ctx.fillStyle = 'rgba(15,15,20,0.95)';
  ctx.fillRect(px, py, w, boxH);
  ctx.font = '8px monospace';
  ctx.fillStyle = '#aaaaaa';
  ctx.fillText(`${_legendExpanded ? '▼' : '▶'} Legend`, px + 4, py + 10);
  if (!_legendExpanded) return;
  LEGEND.forEach(([color, label], i) => {
    const iy = py + headerH + 6 + i * lh;
    ctx.fillStyle = color;
    ctx.fillRect(px + 4, iy - 4, 7, 7);
    ctx.fillStyle = '#cccccc';
    ctx.fillText(label, px + 15, iy + 3);
  });
}

// ─── GRID LINES + SURFACE REFERENCE ───────────────────────────────────────────
function drawVoxelGridLines(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(255,255,255,0.06)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let vx = 1; vx < GRID_WIDTH; vx++) {
    const x = vx * VOXEL_SIZE + 0.5;
    ctx.moveTo(x, 0); ctx.lineTo(x, HEIGHT);
  }
  for (let vy = 1; vy < GRID_HEIGHT; vy++) {
    const y = vy * VOXEL_SIZE + 0.5;
    ctx.moveTo(0, y); ctx.lineTo(WIDTH, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawSurfaceLine(ctx: CanvasRenderingContext2D): void {
  const y = INITIAL_SURFACE_ROW * VOXEL_SIZE;
  ctx.save();
  ctx.strokeStyle = 'rgba(80,220,80,0.4)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(0, y); ctx.lineTo(WIDTH, y);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(80,220,80,0.7)';
  ctx.font = '8px monospace';
  ctx.fillText('── initial surface ──', 128, y - 2);
  ctx.restore();
}

// ─── PUBLIC API ───────────────────────────────────────────────────────────────
export function drawDebugFrame(ctx: CanvasRenderingContext2D): void {
  ensureGridCanvas();
  if (!_gridImgData) _gridImgData = _gridCtx!.createImageData(WIDTH, HEIGHT);
  fillGridPixels(_gridImgData.data);
  _gridCtx!.putImageData(_gridImgData, 0, 0);
  ctx.drawImage(_gridCanvas!, 0, 0);
  if (VOXEL_SIZE >= MIN_VOXEL_SIZE_FOR_GRID_LINES) drawVoxelGridLines(ctx);
  drawSurfaceLine(ctx);
  drawAnts(ctx, true);
  drawPheromoneLayer(ctx);
  drawLegend(ctx);
}

export function drawDebugOverlay(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.globalAlpha = 0.8;
  drawAnts(ctx, false);
  ctx.restore();
  drawPheromoneLayer(ctx, true);
}
