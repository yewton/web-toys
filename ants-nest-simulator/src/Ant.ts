import {
  WIDTH,
  HEIGHT,
  ANT_SPEED,
  SENSOR_DIST_PX,
  AIR,
} from './constants';
import { cellAt, dirtColor } from './grid';
import { rng, rngSigned } from './rng';

function wrapAngle(diff: number): number {
  while (diff < -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  return diff;
}

/**
 * A single ant. Every decision is local: it senses only the cells a short reach
 * ahead (front / left / right) plus the local pheromone field, and the global
 * gravity vector (down = +y). There are no absolute-position rules — the ant
 * never asks "am I above ground"; behaviour differences emerge from what it
 * senses and whether it is carrying soil.
 *
 * This foundation revision implements locomotion only: wandering through air,
 * wall-following (thigmotaxis), and a mild downward settle so ants hug the
 * substrate instead of drifting off into open sky. Digging and carrying are
 * layered on in later revisions.
 */
export class Ant {
  x: number;
  y: number;
  angle: number;

  wanderAngle = Math.PI / 2;
  wanderTimer = 0;
  turnCount = 0;

  // Reserved for the digging/carrying revisions; unused while ants only walk.
  carrying = false;
  carryAmount = 0;

  drawX: number;
  drawY: number;
  drawAngle: number;
  presentationTargetAngle: number;
  walkCycle: number;

  prevX: number;
  prevY: number;
  accumDx = 0;
  accumDy = 0;

  constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
    this.angle = rng() * Math.PI * 2;

    this.drawX = x;
    this.drawY = y;
    this.drawAngle = this.angle;
    this.presentationTargetAngle = this.angle;
    this.walkCycle = rng() * Math.PI * 2;

    this.prevX = x;
    this.prevY = y;
  }

  update(): void {
    this.angle = ((this.angle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);

    const leftAngle = this.angle - Math.PI / 3;
    const rightAngle = this.angle + Math.PI / 3;
    const frontSolid = cellAt(this.x + Math.cos(this.angle) * SENSOR_DIST_PX, this.y + Math.sin(this.angle) * SENSOR_DIST_PX) !== AIR;
    const leftSolid = cellAt(this.x + Math.cos(leftAngle) * SENSOR_DIST_PX, this.y + Math.sin(leftAngle) * SENSOR_DIST_PX) !== AIR;
    const rightSolid = cellAt(this.x + Math.cos(rightAngle) * SENSOR_DIST_PX, this.y + Math.sin(rightAngle) * SENSOR_DIST_PX) !== AIR;

    if (frontSolid) {
      this.avoidObstacle(leftSolid, rightSolid);
    } else {
      this.freeMove(leftSolid, rightSolid);
    }

    this.clampToBounds();
  }

  private avoidObstacle(leftSolid: boolean, rightSolid: boolean): void {
    this.turnCount++;
    if (this.turnCount > 3) {
      // Cornered — pick a fresh direction rather than jittering in place.
      this.angle += (rng() > 0.5 ? 1 : -1) * (Math.PI / 2 + rng() * (Math.PI / 2));
      this.turnCount = 0;
      return;
    }
    if (!leftSolid && rightSolid) {
      this.angle -= 0.3;
    } else if (!rightSolid && leftSolid) {
      this.angle += 0.3;
    } else {
      this.angle += (rng() > 0.5 ? 1 : -1) * (Math.PI / 2 + rng() * 0.5);
    }
    this.x += Math.cos(this.angle) * ANT_SPEED * 0.5;
    this.y += Math.sin(this.angle) * ANT_SPEED * 0.5;
  }

  private freeMove(leftSolid: boolean, rightSolid: boolean): void {
    this.turnCount = 0;

    if (--this.wanderTimer <= 0) {
      this.wanderAngle = this.angle + rngSigned(Math.PI * 0.6);
      this.wanderTimer = 60 + rng() * 120;
    }
    this.angle += wrapAngle(this.wanderAngle - this.angle) * 0.05;

    // Thigmotaxis: with a wall on exactly one side, steer gently toward it so
    // the ant traces substrate edges. This is what keeps future tunnels tube-
    // shaped instead of ballooning.
    if (leftSolid && !rightSolid) this.angle -= 0.08;
    else if (rightSolid && !leftSolid) this.angle += 0.08;

    // Mild geotaxis: if open air is directly below, drift down toward the
    // substrate. Uses only the gravity vector, no absolute "ground" line.
    if (cellAt(this.x, this.y + 3) === AIR) this.y += 0.5;

    this.x += Math.cos(this.angle) * ANT_SPEED;
    this.y += Math.sin(this.angle) * ANT_SPEED;
  }

  private clampToBounds(): void {
    this.x = Math.max(0, Math.min(WIDTH, this.x));
    this.y = Math.max(0, Math.min(HEIGHT, this.y));
    if (this.x === 0) this.angle = 0;
    if (this.x === WIDTH) this.angle = Math.PI;
    if (this.y === 0) this.angle = Math.PI / 2;
    if (this.y === HEIGHT) this.angle = -Math.PI / 2;
  }

  updateAnimation(): void {
    // Minimum divergence between actual and drawn position before the sprite
    // reorients — suppresses spin-in-place jitter.
    const DRAW_THRESHOLD = 3.0;

    const dx = this.x - this.prevX;
    const dy = this.y - this.prevY;
    if (Math.hypot(dx, dy) > 15) {
      this.accumDx = 0;
      this.accumDy = 0;
    } else {
      this.accumDx += dx;
      this.accumDy += dy;
    }
    if (Math.hypot(this.accumDx, this.accumDy) > 3.0) {
      this.presentationTargetAngle = Math.atan2(this.accumDy, this.accumDx);
      this.accumDx = 0;
      this.accumDy = 0;
    }
    this.prevX = this.x;
    this.prevY = this.y;

    const drawDx = this.x - this.drawX;
    const drawDy = this.y - this.drawY;
    const drawDist = Math.hypot(drawDx, drawDy);
    let stepDx = 0;
    let stepDy = 0;
    if (drawDist > 15) {
      this.drawX = this.x;
      this.drawY = this.y;
      this.drawAngle = this.presentationTargetAngle;
    } else if (drawDist > DRAW_THRESHOLD) {
      stepDx = drawDx * 0.4;
      stepDy = drawDy * 0.4;
      this.drawX += stepDx;
      this.drawY += stepDy;
      this.drawAngle += wrapAngle(this.presentationTargetAngle - this.drawAngle) * 0.15;
    }
    this.walkCycle += Math.hypot(stepDx, stepDy) * 0.6;
  }

  draw(ctx: CanvasRenderingContext2D, isHighlighted = false): void {
    ctx.save();
    ctx.translate(this.drawX, this.drawY);

    if (isHighlighted) {
      const pulse = 0.5 + 0.5 * Math.sin(Date.now() / 150);
      const r = 14 + pulse * 4;
      ctx.shadowBlur = 10;
      ctx.shadowColor = 'rgba(255, 220, 0, 0.9)';
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(255, 220, 0, ${0.75 + pulse * 0.25})`;
      ctx.lineWidth = 2.5;
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.beginPath();
      ctx.moveTo(0, -r - 3);
      ctx.lineTo(-5, -r - 11);
      ctx.lineTo(5, -r - 11);
      ctx.closePath();
      ctx.fillStyle = `rgba(255, 220, 0, ${0.85 + pulse * 0.15})`;
      ctx.fill();
    }

    ctx.rotate(this.drawAngle);

    const w = Math.sin(this.walkCycle) * 2;

    ctx.strokeStyle = '#2d3748';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(1, 0); ctx.lineTo(3, -4 + w);
    ctx.moveTo(1, 0); ctx.lineTo(3, 4 - w);
    ctx.moveTo(-1, 0); ctx.lineTo(-1, -4 - w);
    ctx.moveTo(-1, 0); ctx.lineTo(-1, 4 + w);
    ctx.moveTo(-3, 0); ctx.lineTo(-5, -4 + w);
    ctx.moveTo(-3, 0); ctx.lineTo(-5, 4 - w);
    ctx.stroke();

    ctx.fillStyle = '#1a202c';
    ctx.beginPath(); ctx.ellipse(-2, 0, 2.5, 1.5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(1, 0, 1.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(4, 0, 1.8, 0, Math.PI * 2); ctx.fill();

    ctx.beginPath();
    ctx.moveTo(5, 0); ctx.lineTo(7, -2);
    ctx.moveTo(5, 0); ctx.lineTo(7, 2);
    ctx.stroke();

    if (this.carrying) {
      ctx.fillStyle = `rgba(0, ${dirtColor(this.drawY)}, 0.9)`;
      ctx.beginPath();
      ctx.arc(6, 0, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}
