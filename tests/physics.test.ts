import { describe, expect, it } from "./harness";
import { LEVELS } from "../src/levels";
import { DT, bodyPos, launch, simulate, step } from "../src/physics";

describe("levels", () => {
  for (const level of LEVELS) {
    it(`${level.id} can be beaten with its stored solution`, () => {
      const f = simulate(level, level.solution.angle, level.solution.power);
      expect(f.outcome).toBe("goal");
    });
  }

  it("have unique ids", () => {
    expect(new Set(LEVELS.map((l) => l.id)).size).toBe(LEVELS.length);
  });

  it("don't start the probe inside a body", () => {
    for (const level of LEVELS) {
      for (const b of level.bodies) {
        const p = bodyPos(b, 0);
        expect(Math.hypot(p.x - level.start.x, p.y - level.start.y) > b.r + 10).toBe(true);
      }
    }
  });
});

describe("physics", () => {
  it("is deterministic", () => {
    const level = LEVELS.find((l) => l.id === "binary")!;
    const a = simulate(level, 0.3, 0.6);
    const b = simulate(level, 0.3, 0.6);
    expect(a.pos.x).toBe(b.pos.x);
    expect(a.pos.y).toBe(b.pos.y);
    expect(a.t).toBe(b.t);
  });

  it("flies straight with nothing around", () => {
    const level = { ...LEVELS[0], bodies: [], goal: { x: -1e9, y: 0, r: 1 } };
    const f = launch(level, 0, 0.5);
    for (let i = 0; i < 120; i++) step(level, f);
    expect(Math.abs(f.pos.y - level.start.y) < 1e-9).toBe(true);
    expect(Math.abs(f.pos.x - (level.start.x + 230)) < 1e-6).toBe(true);
  });

  it("roughly conserves energy in a close pass", () => {
    const level = {
      ...LEVELS[0],
      start: { x: 300, y: 200 },
      goal: { x: -1e9, y: 0, r: 1 },
      bodies: [{ name: "P", x: 500, y: 300, r: 10, mass: 3000 }],
    };
    const G = 1000, soft = 40;
    const energy = (f: ReturnType<typeof launch>) => {
      const d = Math.hypot(f.pos.x - 500, f.pos.y - 300);
      return 0.5 * (f.vel.x ** 2 + f.vel.y ** 2) - (G * 3000) / Math.sqrt(d * d + soft * soft);
    };
    const f = launch(level, 0.2, 0.6);
    const e0 = energy(f);
    for (let i = 0; i < 2 / DT && f.outcome === "flying"; i++) step(level, f);
    expect(Math.abs((energy(f) - e0) / e0) < 0.01).toBe(true);
  });

  it("moves moons along their orbits", () => {
    const moon = { name: "m", x: 0, y: 0, r: 5, mass: 1, orbit: { cx: 100, cy: 100, radius: 50, period: 4, phase: 0 } };
    const p0 = bodyPos(moon, 0), p1 = bodyPos(moon, 1);
    expect(Math.round(p0.x)).toBe(150);
    expect(Math.round(p1.x)).toBe(100);
    expect(Math.round(p1.y)).toBe(150);
  });

  it("reports crashes with the body's name", () => {
    const level = LEVELS.find((l) => l.id === "bend")!;
    const f = simulate(level, 0, 1);
    expect(f.outcome).toBe("crashed");
    expect(f.crashedInto).toBe("Tessaly");
  });
});
