import {
  WIDTH,
  HEIGHT,
  ANT_SPEED,
  SENSOR_DIST_PX,
  DIG_REACH_PX,
  DIG_RADIUS_PX,
  DROP_GRAIN_RADIUS_PX,
  CARRY_CAPACITY,
  CARRY_TIMEOUT,
  DIG_BASE_PROB,
  DIG_PH_GAIN,
  DIG_DEADEND_PROB,
  GEOTAXIS_DOWN,
  CARRY_UP_BIAS,
  PHEROMONE_ATTRACT,
  PHEROMONE_DEPOSIT_DIG,
  OPEN_SPACE_AIR_FRACTION,
  OPEN_SPACE_SAMPLE_RADIUS_PX,
  AIR,
} from './constants';
import { cellAt, digCircle, dropGrains, depositPheromone, getPheromone, dirtColor } from './grid';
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
 * The full excavation loop is emergent from two modes:
 *  - Exploring (not carrying): wander + wall-follow + geotaxis (sink) + follow
 *    the dig-pheromone gradient; bite soil in front with a probability that
 *    rises with local dig-pheromone (autocatalysis → tunnels lengthen/branch).
 *  - Carrying (full load): climb against gravity, lay a weak return trail, and
 *    dump the load when it senses open sky above (the surface, sensed locally)
 *    — the gravity CA then piles the grains into a mound at its angle of repose.
 */
export class Ant {
  x: number;
  y: number;
  angle: number;

  wanderAngle = Math.PI / 2;
  wanderTimer = 0;
  turnCount = 0;

  carrying = false;
  carryAmount = 0;
  /** Steps spent looking for the surface while carrying (deadlock fallback). */
  carryTimer = 0;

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

    const frontSolid = this.senseSolid(this.angle);
    const leftSolid = this.senseSolid(this.angle - Math.PI / 3);
    const rightSolid = this.senseSolid(this.angle + Math.PI / 3);

    if (this.carrying) {
      this.returnAndDeposit(frontSolid, leftSolid, rightSolid);
    } else if (frontSolid) {
      this.tryDig(leftSolid, rightSolid);
    } else {
      this.explore(leftSolid, rightSolid);
    }

    this.clampToBounds();
  }

  private senseSolid(a: number): boolean {
    return cellAt(this.x + Math.cos(a) * SENSOR_DIST_PX, this.y + Math.sin(a) * SENSOR_DIST_PX) !== AIR;
  }

  /** Air fraction in a small disc centred on (cx, cy) — pure density sensing.
   *  Sampled at the *dig target* (ahead of the ant), so it answers "is the
   *  space I'm about to dig into already open?". Centring it on the ant instead
   *  would wrongly suppress digging the floor of an open chamber (the disc would
   *  be full of the chamber's own air), and the nest could never deepen. */
  private airFractionAt(cx: number, cy: number): number {
    let air = 0;
    let total = 0;
    const r = OPEN_SPACE_SAMPLE_RADIUS_PX;
    const step = 4; // coarse sample — this runs on every dig contact
    for (let dy = -r; dy <= r; dy += step) {
      for (let dx = -r; dx <= r; dx += step) {
        if (dx * dx + dy * dy > r * r) continue;
        total++;
        if (cellAt(cx + dx, cy + dy) === AIR) air++;
      }
    }
    return total > 0 ? air / total : 0;
  }

  // ─── Exploring ─────────────────────────────────────────────────────────────
  private explore(leftSolid: boolean, rightSolid: boolean): void {
    this.turnCount = 0;

    if (--this.wanderTimer <= 0) {
      this.wanderAngle = this.angle + rngSigned(Math.PI * 0.6);
      this.wanderTimer = 60 + rng() * 120;
    }
    this.angle += wrapAngle(this.wanderAngle - this.angle) * 0.05;

    // Follow the dig-pheromone gradient toward active faces (trail following).
    const lp = getPheromone(this.x + Math.cos(this.angle - Math.PI / 3) * SENSOR_DIST_PX, this.y + Math.sin(this.angle - Math.PI / 3) * SENSOR_DIST_PX);
    const rp = getPheromone(this.x + Math.cos(this.angle + Math.PI / 3) * SENSOR_DIST_PX, this.y + Math.sin(this.angle + Math.PI / 3) * SENSOR_DIST_PX);
    this.angle -= (lp - rp) * PHEROMONE_ATTRACT;

    // Geotaxis: steer gently toward "down" so tunnels sink into the substrate.
    this.angle += wrapAngle(Math.PI / 2 - this.angle) * GEOTAXIS_DOWN;

    this.wallFollow(leftSolid, rightSolid);
    if (cellAt(this.x, this.y + 3) === AIR) this.y += 0.5; // settle onto substrate
    this.stepForward(ANT_SPEED);
  }

  // ─── Digging ─────────────────────────────────────────────────────────────────
  private tryDig(leftSolid: boolean, rightSolid: boolean): void {
    const digX = this.x + Math.cos(this.angle) * DIG_REACH_PX;
    const digY = this.y + Math.sin(this.angle) * DIG_REACH_PX;

    let digProb = 0;
    if (this.airFractionAt(digX, digY) <= OPEN_SPACE_AIR_FRACTION) {
      const ph = getPheromone(digX, digY);
      digProb = Math.min(1, DIG_BASE_PROB + ph * DIG_PH_GAIN);
      if (leftSolid && rightSolid) digProb = Math.max(digProb, DIG_DEADEND_PROB); // dead-end
    }

    if (rng() < digProb) this.dig();
    else this.avoidObstacle(leftSolid, rightSolid);
  }

  private dig(): void {
    const dx = Math.cos(this.angle);
    const dy = Math.sin(this.angle);
    const digX = this.x + dx * DIG_REACH_PX;
    const digY = this.y + dy * DIG_REACH_PX;
    const dug = digCircle(digX, digY, DIG_RADIUS_PX);
    this.carryAmount += dug;
    // Mark the dig face — the autocatalytic cue that draws more diggers here.
    depositPheromone(digX, digY, PHEROMONE_DEPOSIT_DIG);

    // Advance into the freshly cleared space by roughly one bite so the next
    // bite hits new soil ahead — this is what turns local hollowing into a
    // forward-driven tunnel instead of a round pocket around the ant.
    this.x += dx * DIG_RADIUS_PX;
    this.y += dy * DIG_RADIUS_PX;
    this.angle += rngSigned(0.15); // wobble → organic, non-straight tunnels
    // Geotaxis while digging: curve the face downward so tunnels descend into
    // the substrate instead of scraping along near the surface.
    this.angle += wrapAngle(Math.PI / 2 - this.angle) * GEOTAXIS_DOWN;

    if (this.carryAmount >= CARRY_CAPACITY) {
      this.carrying = true;
      this.carryTimer = 0;
      this.angle += Math.PI; // turn around, head back out
    }
  }

  // ─── Carrying out & depositing ────────────────────────────────────────────────
  private returnAndDeposit(frontSolid: boolean, leftSolid: boolean, rightSolid: boolean): void {
    this.carryTimer++;
    // NOTE: carriers deliberately lay no pheromone. The only attractant is the
    // dig face itself, so explorers are pulled to active tunnel ends (deep)
    // rather than to the busy surface where carriers congregate — that surface
    // build-up is what flattened the nest into a shallow crust.

    // Climb against gravity only while still buried. Once the head pokes into
    // open air, stop pushing up — otherwise carriers jam against the mound top
    // and pile it all the way to the ceiling (mound runaway).
    const headBuried = cellAt(this.x, this.y - SENSOR_DIST_PX) !== AIR;
    if (headBuried) this.angle += wrapAngle(-Math.PI / 2 - this.angle) * CARRY_UP_BIAS;

    // Dump when it has surfaced (open air above, ground below — the grains then
    // fall and pile at the surface), or it is boxed into a dead-end, or jammed
    // at the top edge, or the search has simply timed out.
    const emerged = !headBuried && cellAt(this.x, this.y + 3) !== AIR;
    const deadEnd = frontSolid && leftSolid && rightSolid;
    const atCeiling = this.y <= SENSOR_DIST_PX;
    if (emerged || deadEnd || atCeiling || this.carryTimer > CARRY_TIMEOUT) {
      this.deposit();
      return;
    }

    if (frontSolid) {
      this.avoidObstacle(leftSolid, rightSolid);
    } else {
      this.wallFollow(leftSolid, rightSolid);
      this.stepForward(ANT_SPEED);
    }
  }

  private deposit(): void {
    // Prefer to drop just above (surface mound); if that is blocked (a stuck
    // underground carrier) fall back to the air behind the ant so a load is
    // never dropped onto its own cell (which would bury it). Mass is conserved:
    // carryAmount only ever decreases by what was actually placed — nothing is
    // discarded, so soilCount + Σ carryAmount stays invariant.
    let placed = dropGrains(this.x, this.y - DROP_GRAIN_RADIUS_PX, DROP_GRAIN_RADIUS_PX, this.carryAmount);
    if (placed === 0) {
      const bx = this.x - Math.cos(this.angle) * DROP_GRAIN_RADIUS_PX * 2;
      const by = this.y - Math.sin(this.angle) * DROP_GRAIN_RADIUS_PX * 2;
      placed = dropGrains(bx, by, DROP_GRAIN_RADIUS_PX, this.carryAmount);
    }
    this.carryAmount -= placed;

    if (this.carryAmount <= 0) {
      this.carryAmount = 0;
      this.carrying = false;
      this.angle += Math.PI; // head back in to dig again
    } else if (placed === 0) {
      this.stepForward(ANT_SPEED); // nowhere to dump here — relocate and retry
    }
  }

  // ─── Shared locomotion helpers ────────────────────────────────────────────────
  private avoidObstacle(leftSolid: boolean, rightSolid: boolean): void {
    this.turnCount++;
    if (this.turnCount > 3) {
      this.angle += (rng() > 0.5 ? 1 : -1) * (Math.PI / 2 + rng() * (Math.PI / 2));
      this.turnCount = 0;
      return;
    }
    if (!leftSolid && rightSolid) this.angle -= 0.3;
    else if (!rightSolid && leftSolid) this.angle += 0.3;
    else this.angle += (rng() > 0.5 ? 1 : -1) * (Math.PI / 2 + rng() * 0.5);
    this.stepForward(ANT_SPEED * 0.5);
  }

  /** Thigmotaxis: with a wall on exactly one side, hug it so tunnels stay
   *  tube-shaped instead of ballooning. */
  private wallFollow(leftSolid: boolean, rightSolid: boolean): void {
    if (leftSolid && !rightSolid) this.angle -= 0.08;
    else if (rightSolid && !leftSolid) this.angle += 0.08;
  }

  private stepForward(speed: number): void {
    this.x += Math.cos(this.angle) * speed;
    this.y += Math.sin(this.angle) * speed;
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
