// Drawn to look like a plate from an old star atlas: ink lines on navy,
// hatched planets, hand-lettered labels. No sprites, everything is paths.
import { WORLD_H, WORLD_W, bodyPos, type Flight, type Level, type Vec } from "./physics";

export const INK = "#efe6d2";
export const GOLD = "#d9a441";
export const RED = "#d8603f";
export const NAVY = "#14213a";
const FAINT = "rgba(239, 230, 210, 0.16)";
const SERIF = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';

export interface Scene {
  level: Level;
  t: number; // simulation time for moving bodies
  flight: Flight | null;
  ghosts: Vec[][];
  aim: { angle: number; power: number; preview: Vec[] } | null;
  collected: boolean[];
  flash: number; // 0..1 fades after a result
}

/** Cheap seeded random, so each level's background stars stay put. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const bgCache = new Map<string, HTMLCanvasElement>();

function background(level: Level, scale: number): HTMLCanvasElement {
  const key = `${level.id}@${scale}`;
  const hit = bgCache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = WORLD_W * scale;
  c.height = WORLD_H * scale;
  const g = c.getContext("2d")!;
  g.scale(scale, scale);
  g.fillStyle = NAVY;
  g.fillRect(0, 0, WORLD_W, WORLD_H);

  // coordinate grid, like right ascension / declination lines
  g.strokeStyle = "rgba(239, 230, 210, 0.07)";
  g.lineWidth = 1;
  for (let x = 50; x < WORLD_W; x += 100) line(g, x, 0, x, WORLD_H);
  for (let y = 50; y < WORLD_H; y += 100) line(g, 0, y, WORLD_W, y);
  g.fillStyle = "rgba(239, 230, 210, 0.28)";
  g.font = `italic 10px ${SERIF}`;
  for (let x = 150; x < WORLD_W; x += 200) g.fillText(`${(x / 50) | 0}h`, x + 3, 12);
  for (let y = 150; y < WORLD_H; y += 200) g.fillText(`${30 - ((y / 20) | 0)}°`, 4, y - 3);

  // faint field stars
  let seed = 0;
  for (const ch of level.id) seed = seed * 31 + ch.charCodeAt(0);
  const rnd = seeded(seed);
  for (let i = 0; i < 170; i++) {
    const x = rnd() * WORLD_W, y = rnd() * WORLD_H, m = rnd();
    g.fillStyle = `rgba(239, 230, 210, ${0.15 + m * 0.4})`;
    g.beginPath();
    g.arc(x, y, m > 0.93 ? 1.6 : 0.7, 0, Math.PI * 2);
    g.fill();
  }

  // plate border
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.strokeRect(6.5, 6.5, WORLD_W - 13, WORLD_H - 13);
  g.strokeRect(10.5, 10.5, WORLD_W - 21, WORLD_H - 21);

  bgCache.set(key, c);
  return c;
}

function line(g: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number) {
  g.beginPath();
  g.moveTo(x1, y1);
  g.lineTo(x2, y2);
  g.stroke();
}

function hatchedCircle(g: CanvasRenderingContext2D, x: number, y: number, r: number, repel: boolean) {
  g.save();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.fillStyle = NAVY;
  g.fill();
  g.clip();
  g.strokeStyle = repel ? "rgba(216, 96, 63, 0.75)" : "rgba(239, 230, 210, 0.55)";
  g.lineWidth = 1;
  const gap = repel ? 7 : 5;
  for (let d = -r * 2; d < r * 2; d += gap) line(g, x + d - r, y - r, x + d + r, y + r);
  if (repel) for (let d = -r * 2; d < r * 2; d += gap) line(g, x + d + r, y - r, x + d - r, y + r);
  // shade the lower-right limb with extra strokes
  g.strokeStyle = "rgba(239, 230, 210, 0.35)";
  for (let k = 0; k < 4; k++) {
    g.beginPath();
    g.arc(x - r * 0.25, y - r * 0.25, r * (1.05 + k * 0.06), -0.1, Math.PI * 0.6);
    g.stroke();
  }
  g.restore();
  g.beginPath();
  g.arc(x, y, r, 0, Math.PI * 2);
  g.strokeStyle = repel ? RED : INK;
  g.lineWidth = 1.5;
  if (repel) g.setLineDash([6, 4]);
  g.stroke();
  g.setLineDash([]);
}

function label(g: CanvasRenderingContext2D, text: string, x: number, y: number, r: number, color = INK) {
  // leader line out to the upper right, then italic text
  const ax = x + r * 0.72, ay = y - r * 0.72;
  const bx = ax + 16, by = ay - 16;
  g.strokeStyle = color;
  g.globalAlpha = 0.7;
  g.lineWidth = 0.75;
  line(g, ax, ay, bx, by);
  line(g, bx, by, bx + 8, by);
  g.globalAlpha = 1;
  g.fillStyle = color;
  g.font = `italic 13px ${SERIF}`;
  g.fillText(text, bx + 11, by + 4);
}

function sparkle(g: CanvasRenderingContext2D, x: number, y: number, s: number, filled: boolean) {
  g.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const rr = i % 2 === 0 ? s : s * 0.32;
    g.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr);
  }
  g.closePath();
  if (filled) {
    g.fillStyle = GOLD;
    g.fill();
  } else {
    g.strokeStyle = "rgba(217, 164, 65, 0.6)";
    g.lineWidth = 1;
    g.stroke();
  }
}

function path(g: CanvasRenderingContext2D, pts: Vec[]) {
  g.beginPath();
  let pen = false;
  for (const p of pts) {
    if (Number.isNaN(p.x)) { pen = false; continue; }
    if (pen) g.lineTo(p.x, p.y);
    else { g.moveTo(p.x, p.y); pen = true; }
  }
  g.stroke();
}

export function draw(g: CanvasRenderingContext2D, scene: Scene, scale: number, now: number) {
  const { level } = scene;
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.drawImage(background(level, scale), 0, 0);
  g.setTransform(scale, 0, 0, scale, 0, 0);
  g.lineCap = "round";
  g.lineJoin = "round";

  // orbits of moons
  for (const b of level.bodies) {
    if (!b.orbit) continue;
    g.strokeStyle = FAINT;
    g.setLineDash([2, 5]);
    g.lineWidth = 1;
    g.beginPath();
    g.arc(b.orbit.cx, b.orbit.cy, b.orbit.radius, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
  }

  // wormholes
  for (const w of level.wormholes ?? []) {
    g.strokeStyle = "rgba(217, 164, 65, 0.25)";
    g.setLineDash([3, 6]);
    g.lineWidth = 1;
    g.beginPath();
    const mx = (w.a.x + w.b.x) / 2, my = Math.min(w.a.y, w.b.y) - 120;
    g.moveTo(w.a.x, w.a.y);
    g.quadraticCurveTo(mx, my, w.b.x, w.b.y);
    g.stroke();
    g.setLineDash([]);
    for (const end of [w.a, w.b]) {
      for (let k = 0; k < 3; k++) {
        const pulse = (now / 1600 + k / 3) % 1;
        g.strokeStyle = `rgba(217, 164, 65, ${0.9 - pulse * 0.8})`;
        g.beginPath();
        g.arc(end.x, end.y, w.r * (0.35 + pulse * 0.75), 0, Math.PI * 2);
        g.stroke();
      }
    }
    label(g, "fold", w.a.x, w.a.y, w.r, GOLD);
    label(g, "fold", w.b.x, w.b.y, w.r, GOLD);
  }

  // ghost trails from earlier attempts
  g.lineWidth = 1;
  scene.ghosts.forEach((gh, i) => {
    g.strokeStyle = `rgba(239, 230, 210, ${0.06 + (0.1 * (i + 1)) / scene.ghosts.length})`;
    path(g, gh);
  });

  // goal
  const gl = level.goal;
  g.strokeStyle = GOLD;
  g.lineWidth = 1.5;
  g.beginPath();
  g.arc(gl.x, gl.y, gl.r, 0, Math.PI * 2);
  g.stroke();
  g.lineWidth = 1;
  g.beginPath();
  g.arc(gl.x, gl.y, gl.r * 0.55, 0, Math.PI * 2);
  g.stroke();
  line(g, gl.x - gl.r - 8, gl.y, gl.x - gl.r * 0.3, gl.y);
  line(g, gl.x + gl.r * 0.3, gl.y, gl.x + gl.r + 8, gl.y);
  line(g, gl.x, gl.y - gl.r - 8, gl.x, gl.y - gl.r * 0.3);
  line(g, gl.x, gl.y + gl.r * 0.3, gl.x, gl.y + gl.r + 8);
  g.fillStyle = GOLD;
  g.font = `italic 13px ${SERIF}`;
  g.fillText("target", gl.x + gl.r + 6, gl.y + gl.r + 10);

  // collectible stars
  level.stars.forEach((s, i) => {
    const got = scene.flight?.stars[i] || scene.collected[i];
    const wob = got ? 0 : Math.sin(now / 400 + i) * 1.2;
    sparkle(g, s.x, s.y, 9 + wob, !got);
  });

  // bodies
  for (const b of level.bodies) {
    const p = bodyPos(b, scene.t);
    hatchedCircle(g, p.x, p.y, b.r, b.mass < 0);
    label(g, b.name, p.x, p.y, b.r, b.mass < 0 ? RED : INK);
  }

  // launch mark
  const st = level.start;
  g.strokeStyle = INK;
  g.lineWidth = 1;
  g.beginPath();
  g.arc(st.x, st.y, 12, 0, Math.PI * 2);
  g.stroke();

  // aiming
  if (scene.aim) {
    const { angle, power, preview } = scene.aim;
    g.strokeStyle = GOLD;
    g.lineWidth = 1.5;
    const len = 20 + power * 70;
    line(g, st.x, st.y, st.x + Math.cos(angle) * len, st.y + Math.sin(angle) * len);
    // arrowhead
    const hx = st.x + Math.cos(angle) * len, hy = st.y + Math.sin(angle) * len;
    line(g, hx, hy, hx - Math.cos(angle - 0.45) * 9, hy - Math.sin(angle - 0.45) * 9);
    line(g, hx, hy, hx - Math.cos(angle + 0.45) * 9, hy - Math.sin(angle + 0.45) * 9);
    preview.forEach((p, i) => {
      g.fillStyle = `rgba(217, 164, 65, ${1 - i / preview.length})`;
      g.beginPath();
      g.arc(p.x, p.y, 1.6, 0, Math.PI * 2);
      g.fill();
    });
    g.fillStyle = GOLD;
    g.font = `12px ${SERIF}`;
    g.fillText(`${Math.round(power * 100)}%`, st.x - 14, st.y + 30);
  }

  // flight
  const f = scene.flight;
  if (f) {
    g.strokeStyle = f.outcome === "crashed" ? RED : INK;
    g.lineWidth = 1.25;
    path(g, [...f.trail, f.pos]);
    if (f.outcome === "crashed") {
      g.strokeStyle = RED;
      g.lineWidth = 2;
      line(g, f.pos.x - 7, f.pos.y - 7, f.pos.x + 7, f.pos.y + 7);
      line(g, f.pos.x - 7, f.pos.y + 7, f.pos.x + 7, f.pos.y - 7);
    } else {
      g.fillStyle = INK;
      g.beginPath();
      g.arc(f.pos.x, f.pos.y, 3.5, 0, Math.PI * 2);
      g.fill();
    }
    // off-plate indicator
    const cx = Math.min(Math.max(f.pos.x, 18), WORLD_W - 18);
    const cy = Math.min(Math.max(f.pos.y, 18), WORLD_H - 18);
    if (f.outcome === "flying" && (cx !== f.pos.x || cy !== f.pos.y)) {
      g.fillStyle = INK;
      g.beginPath();
      const a = Math.atan2(f.pos.y - cy, f.pos.x - cx);
      g.moveTo(cx + Math.cos(a) * 8, cy + Math.sin(a) * 8);
      g.lineTo(cx + Math.cos(a + 2.5) * 6, cy + Math.sin(a + 2.5) * 6);
      g.lineTo(cx + Math.cos(a - 2.5) * 6, cy + Math.sin(a - 2.5) * 6);
      g.fill();
    }
  } else {
    g.fillStyle = INK;
    g.beginPath();
    g.arc(st.x, st.y, 3.5, 0, Math.PI * 2);
    g.fill();
  }

  if (scene.flash > 0) {
    g.fillStyle = `rgba(217, 164, 65, ${scene.flash * 0.12})`;
    g.fillRect(0, 0, WORLD_W, WORLD_H);
  }
}
