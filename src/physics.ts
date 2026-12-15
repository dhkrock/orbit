// Deterministic gravity simulation. Everything here is pure so the same launch
// always produces the same flight, which is what lets the tests check that
// every level can actually be solved.

export const WORLD_W = 1000;
export const WORLD_H = 600;
export const DT = 1 / 120; // fixed physics step, seconds
export const MAX_FLIGHT = 14; // seconds before a probe counts as lost in space
export const MAX_SPEED = 460; // launch speed at full power, units/s
const G = 1000;
const SOFTENING = 40; // keeps acceleration finite near a body's centre
const PROBE_R = 4;
const ESCAPE_MARGIN = 260; // how far off-screen before we give up on it

export interface Vec {
  x: number;
  y: number;
}

export interface Orbit {
  cx: number;
  cy: number;
  radius: number;
  period: number; // seconds per revolution; negative = clockwise
  phase: number; // starting angle, radians
}

export interface Body {
  name: string;
  x: number;
  y: number;
  r: number;
  mass: number; // negative mass pushes the probe away
  orbit?: Orbit;
}

export interface Wormhole {
  a: Vec;
  b: Vec;
  r: number;
}

export interface Level {
  id: string;
  title: string;
  hint: string;
  start: Vec;
  goal: Vec & { r: number };
  bodies: Body[];
  stars: Vec[];
  wormholes?: Wormhole[];
  /** A known-good launch: angle in radians and power 0..1. Checked by the tests. */
  solution: { angle: number; power: number };
}

export function bodyPos(b: Body, t: number): Vec {
  if (!b.orbit) return { x: b.x, y: b.y };
  const o = b.orbit;
  const a = o.phase + (2 * Math.PI * t) / o.period;
  return { x: o.cx + Math.cos(a) * o.radius, y: o.cy + Math.sin(a) * o.radius };
}

export type Outcome = "flying" | "goal" | "crashed" | "escaped" | "drifted";

export interface Flight {
  pos: Vec;
  vel: Vec;
  t: number;
  outcome: Outcome;
  crashedInto?: string;
  stars: boolean[];
  trail: Vec[];
  /** Wormhole cooldown so the probe isn't bounced straight back. */
  warpCooldown: number;
  steps: number;
}

export function launch(level: Level, angle: number, power: number): Flight {
  const speed = Math.max(0.05, Math.min(1, power)) * MAX_SPEED;
  return {
    pos: { ...level.start },
    vel: { x: Math.cos(angle) * speed, y: Math.sin(angle) * speed },
    t: 0,
    outcome: "flying",
    stars: level.stars.map(() => false),
    trail: [{ ...level.start }],
    warpCooldown: 0,
    steps: 0,
  };
}

export function accelAt(level: Level, p: Vec, t: number): Vec {
  let ax = 0;
  let ay = 0;
  for (const b of level.bodies) {
    const bp = bodyPos(b, t);
    const dx = bp.x - p.x;
    const dy = bp.y - p.y;
    const d2 = dx * dx + dy * dy + SOFTENING * SOFTENING;
    const inv = (G * b.mass) / (d2 * Math.sqrt(d2));
    ax += dx * inv;
    ay += dy * inv;
  }
  return { x: ax, y: ay };
}

/** Advance one fixed step (velocity Verlet). Mutates and returns the flight. */
export function step(level: Level, f: Flight): Flight {
  if (f.outcome !== "flying") return f;

  const a0 = accelAt(level, f.pos, f.t);
  f.pos.x += f.vel.x * DT + 0.5 * a0.x * DT * DT;
  f.pos.y += f.vel.y * DT + 0.5 * a0.y * DT * DT;
  f.t += DT;
  const a1 = accelAt(level, f.pos, f.t);
  f.vel.x += 0.5 * (a0.x + a1.x) * DT;
  f.vel.y += 0.5 * (a0.y + a1.y) * DT;

  // wormholes
  if (f.warpCooldown > 0) f.warpCooldown -= DT;
  else {
    for (const w of level.wormholes ?? []) {
      for (const [from, to] of [[w.a, w.b], [w.b, w.a]] as const) {
        if (dist(f.pos, from) < w.r) {
          f.trail.push({ ...f.pos }, { x: NaN, y: NaN }); // NaN breaks the drawn line
          f.pos = { x: to.x + (f.pos.x - from.x), y: to.y + (f.pos.y - from.y) };
          f.warpCooldown = 0.4;
          break;
        }
      }
    }
  }

  if (++f.steps % 3 === 0) f.trail.push({ ...f.pos });

  level.stars.forEach((s, i) => {
    if (!f.stars[i] && dist(f.pos, s) < 16) f.stars[i] = true;
  });

  for (const b of level.bodies) {
    if (dist(f.pos, bodyPos(b, f.t)) < b.r + PROBE_R) {
      f.outcome = "crashed";
      f.crashedInto = b.name;
      return f;
    }
  }
  if (dist(f.pos, level.goal) < level.goal.r) {
    f.outcome = "goal";
    f.trail.push({ ...f.pos });
    return f;
  }
  const m = ESCAPE_MARGIN;
  if (f.pos.x < -m || f.pos.x > WORLD_W + m || f.pos.y < -m || f.pos.y > WORLD_H + m) {
    f.outcome = "escaped";
  } else if (f.t >= MAX_FLIGHT) {
    f.outcome = "drifted";
  }
  return f;
}

/** Run a whole launch to the end. Used by tests and the level checker. */
export function simulate(level: Level, angle: number, power: number): Flight {
  const f = launch(level, angle, power);
  while (f.outcome === "flying") step(level, f);
  return f;
}

/** Positions for the aiming preview: the first `seconds` of flight, ignoring collisions after the start. */
export function preview(level: Level, angle: number, power: number, seconds: number): Vec[] {
  const f = launch(level, angle, power);
  const pts: Vec[] = [{ ...f.pos }];
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps && f.outcome === "flying"; i++) {
    step(level, f);
    if (i % 4 === 0) pts.push({ ...f.pos });
  }
  return pts;
}

export function dist(a: Vec, b: Vec): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
