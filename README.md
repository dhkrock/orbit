# Orbit

A small gravity-slingshot puzzle game. You fling a probe from the launch ring and try to get it into the target,
using planets, moons, things that push instead of pull, and a pair of folded-space holes to bend the path.

**Play it:** https://dhkrock.github.io/orbit/

![Plate VII, Folded Space, solved with both stars](docs/screenshot.png)

Ten plates, each a little harder. Stars are optional; every plate has a shot that gets all of them.

## Controls

- Drag anywhere on the chart and pull back, like a slingshot. Longer pull means more power.
- Or aim with the arrow keys (hold Shift for fine steps) and launch with Space.
- Hold <kbd>F</kbd> to fast-forward a flight, <kbd>R</kbd> to retry, <kbd>Enter</kbd> for the next plate.

Your last few attempts stay on the chart as faint lines, which turns out to be most of the fun:
you're always adjusting from the shot before.

## How it works

**Physics** (`src/physics.ts`) is a fixed-step simulation (120 steps per second) using velocity Verlet
integration, which keeps orbits stable instead of slowly spiralling like plain Euler steps do. Gravity
is softened near each body's centre so a close pass can't fling the probe at infinite speed.
Moons follow fixed circular orbits as a function of time, and the clock only starts when you launch,
so the same aim always produces exactly the same flight.

**That determinism is what makes the levels testable.** `scripts/solve.ts` brute-forces every launch
(720 angles × 40 power levels) for each plate and reports:

- what fraction of launches win, as a rough difficulty number
- the most forgiving solution: the middle of the widest band of winning angles, at a power that
  feels good to play
- whether one shot can collect every star

The chosen solutions are stored with each level and `npm test` replays them, so if I tweak a planet
and accidentally make a plate impossible, the tests fail. Building levels this way also caught a
few that were broken in ways I wouldn't have noticed by playing: one where a straight shot skipped
the whole puzzle, and one that was physically impossible because the target sat in the "shadow"
behind a repelling body, where nothing can ever reach.

```
$ npm run solve
first-light   win  1.13%  solution: { angle: -0.2880, power: 0.350 }  all-stars: -0.323/0.125
bend          win  1.01%  solution: { angle: -1.4704, power: 0.175 }  all-stars: 1.065/0.200
...
gauntlet      win  0.44%  solution: { angle: 1.3701, power: 0.125 }   all-stars: 1.388/0.125
```

**Rendering** (`src/render.ts`) is plain Canvas 2D, drawn to look like a plate from an old star atlas:
hatched planets, leader-line labels, a coordinate grid. The background for each plate is drawn once
and cached; everything else is redrawn every frame.

## Running it locally

```sh
npm install
npm run dev     # http://localhost:5173
npm test        # physics tests + replay every level's solution
npm run solve   # brute-force solver (takes about a minute)
npm run build
```

No game engine and no runtime dependencies; TypeScript and Vite only.

MIT licensed.
