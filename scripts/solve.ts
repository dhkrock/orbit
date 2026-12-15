// Brute-forces every launch for each level and reports how solvable it is.
//   npm run solve             all levels
//   npm run solve -- binary   one level
//   SUGGEST=1 npm run solve   also suggest star positions
//
// The stored solution is the middle of the widest run of winning angles at a
// comfortable power, so it isn't a knife-edge. Suggested stars sit on the most
// roundabout winning flight, so getting all of them takes some thought.
import { LEVELS } from "../src/levels";
import { WORLD_H, WORLD_W, simulate, type Vec } from "../src/physics";

const ANGLES = Number(process.env.ANGLES ?? 720);
const POWERS = 40;
const only = process.argv[2];

const angleOf = (ai: number) => (ai / ANGLES) * 2 * Math.PI - Math.PI;

for (const level of LEVELS) {
  if (only && level.id !== only) continue;
  const t0 = Date.now();
  let wins = 0;
  let best: { angle: number; power: number; score: number } | null = null;
  let allStars: { angle: number; power: number } | null = null;
  let roundabout: { trail: Vec[]; len: number; angle: number; power: number } | null = null;
  const byQuarter = [0, 0, 0, 0];

  for (let pi = 1; pi <= POWERS; pi++) {
    const power = pi / POWERS;
    let run = 0;
    for (let ai = 0; ai < ANGLES; ai++) {
      const f = simulate(level, angleOf(ai), power);
      if (f.outcome !== "goal") { run = 0; continue; }
      wins++;
      run++;
      byQuarter[Math.min(3, Math.floor((pi - 1) / (POWERS / 4)))]++;
      // prefer launches between 35% and 85% power: they feel better to play
      const comfort = power >= 0.35 && power <= 0.85 ? 1 : 0.4;
      const score = run * comfort;
      if (!best || score > best.score) best = { angle: angleOf(ai - (run - 1) / 2), power, score };
      if (!allStars && level.stars.length && f.stars.every(Boolean)) allStars = { angle: angleOf(ai), power };
      let len = 0;
      for (let i = 1; i < f.trail.length; i++) {
        const a = f.trail[i - 1], b = f.trail[i];
        if (!Number.isNaN(a.x) && !Number.isNaN(b.x)) len += Math.hypot(b.x - a.x, b.y - a.y);
      }
      const onScreen = f.trail.every((p) => Number.isNaN(p.x) || (p.x > 20 && p.x < WORLD_W - 20 && p.y > 20 && p.y < WORLD_H - 20));
      if (run >= 3 && onScreen && (!roundabout || len > roundabout.len)) roundabout = { trail: f.trail, len, angle: angleOf(ai), power };
    }
  }

  const pct = ((100 * wins) / (ANGLES * POWERS)).toFixed(2);
  console.log(
    `${level.id.padEnd(16)} win ${pct.padStart(5)}%  ` +
      (best ? `solution: { angle: ${best.angle.toFixed(4)}, power: ${best.power.toFixed(3)} }` : "UNSOLVABLE") +
      `  all-stars: ${allStars ? `${allStars.angle.toFixed(3)}/${allStars.power.toFixed(3)}` : "NO"}` +
      `  by power: ${byQuarter.join("/")}  ${Date.now() - t0}ms`,
  );
  if (process.env.SUGGEST && roundabout) {
    const pts = roundabout.trail.filter((p) => !Number.isNaN(p.x));
    const at = (f: number) => pts[Math.floor(pts.length * f)];
    const fmt = (p: Vec) => `{ x: ${Math.round(p.x)}, y: ${Math.round(p.y)} }`;
    console.log(`    roundabout (${Math.round(roundabout.len)}u at ${roundabout.angle.toFixed(3)}/${roundabout.power}): stars [${fmt(at(0.35))}, ${fmt(at(0.7))}]`);
  }
}
