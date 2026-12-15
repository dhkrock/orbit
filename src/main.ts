import "./style.css";
import { LEVELS } from "./levels";
import { DT, WORLD_H, WORLD_W, launch, preview, step, type Flight, type Vec } from "./physics";
import { draw, type Scene } from "./render";

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"];
const PREVIEW_SECONDS = 0.45; // enough to see the launch line, not enough to solve the puzzle
const DRAG_FULL = 200; // drag distance (world units) for 100% power
const SAVE_KEY = "orbit.progress.v1";

const $ = <T extends HTMLElement>(s: string) => document.querySelector(s) as T;
const canvas = $<HTMLCanvasElement>("#plate");
const g = canvas.getContext("2d")!;
const titleEl = $<HTMLElement>("#title");
const hintEl = $<HTMLElement>("#hint");
const statusEl = $<HTMLElement>("#status");
const levelList = $<HTMLOListElement>("#levels");
const retryBtn = $<HTMLButtonElement>("#retry");
const nextBtn = $<HTMLButtonElement>("#next");
const attemptsEl = $<HTMLElement>("#attempts");

type Progress = Record<string, { done: boolean; stars: number; attempts: number }>;
const progress: Progress = (() => {
  // a save from an old version, or edited by hand, shouldn't stop the game from starting
  const out: Progress = {};
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) ?? "{}");
    for (const l of LEVELS) {
      const r = raw?.[l.id];
      if (!r || typeof r !== "object") continue;
      const stars = Math.max(0, Math.min(l.stars.length, Math.floor(Number(r.stars)) || 0));
      out[l.id] = { done: r.done === true, stars, attempts: Math.max(0, Math.floor(Number(r.attempts)) || 0) };
    }
  } catch {
    /* unreadable or storage turned off: start fresh */
  }
  return out;
})();
const save = () => {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  } catch {
    /* storage full or turned off: progress lasts until the tab closes */
  }
};

let levelIndex = 0;
let scene: Scene;
let aimAngle = 0;
let aimPower = 0.5;
let dragging = false;
let attempts = 0;
let acc = 0;
let fast = false;
let scale = 1;

// ---------- level flow ----------
function loadLevel(i: number) {
  levelIndex = (i + LEVELS.length) % LEVELS.length;
  const level = LEVELS[levelIndex];
  scene = { level, t: 0, flight: null, ghosts: [], aim: null, collected: level.stars.map(() => false), flash: 0 };
  attempts = 0;
  // start aimed at the target so the first frame isn't blank
  aimAngle = Math.atan2(level.goal.y - level.start.y, level.goal.x - level.start.x);
  aimPower = 0.5;
  titleEl.innerHTML = `<span class="plate-no">Plate ${ROMAN[levelIndex]}.</span> ${level.title}`;
  hintEl.textContent = level.hint;
  setStatus("Drag anywhere to aim. Release to launch.");
  nextBtn.hidden = true;
  renderList();
  updateAttempts();
  history.replaceState(null, "", `#${level.id}`);
}

function setStatus(text: string) {
  statusEl.textContent = text;
}

function updateAttempts() {
  attemptsEl.textContent = attempts === 0 ? "" : `${attempts} ${attempts === 1 ? "launch" : "launches"}`;
}

function renderList() {
  levelList.innerHTML = "";
  LEVELS.forEach((l, i) => {
    const li = document.createElement("li");
    const a = document.createElement("a");
    a.href = `#${l.id}`;
    const p = progress[l.id];
    const stars = l.stars.length ? ` ${"✦".repeat(p?.stars ?? 0)}${"✧".repeat(l.stars.length - (p?.stars ?? 0))}` : "";
    a.innerHTML = `<span class="num">${ROMAN[i]}</span> ${l.title}<span class="stars">${p?.done ? stars : ""}</span>`;
    if (i === levelIndex) a.setAttribute("aria-current", "true");
    if (p?.done) a.classList.add("done");
    a.addEventListener("click", (e) => {
      e.preventDefault();
      loadLevel(i);
      // the list was redrawn; a keyboard user stays on the plate they picked
      if (e.detail === 0) levelList.querySelectorAll("a")[i]?.focus();
    });
    li.append(a);
    levelList.append(li);
  });
}

function fire() {
  if (scene.flight?.outcome === "flying") return;
  if (scene.flight) archive();
  scene.t = 0;
  scene.aim = null;
  scene.flight = launch(scene.level, aimAngle, aimPower);
  attempts++;
  updateAttempts();
  setStatus("In flight… (hold F to speed up)");
  acc = 0;
}

function archive() {
  if (!scene.flight) return;
  scene.ghosts.push(scene.flight.trail);
  if (scene.ghosts.length > 6) scene.ghosts.shift();
}

function reset() {
  archive();
  scene.flight = null;
  scene.t = 0;
  nextBtn.hidden = true;
  setStatus("Drag anywhere to aim. Release to launch.");
}

function finish(f: Flight) {
  const level = scene.level;
  const got = f.stars.filter(Boolean).length;
  const rec = (progress[level.id] ??= { done: false, stars: 0, attempts: 0 });
  rec.attempts += 1;
  if (f.outcome === "goal") {
    scene.flash = 1;
    rec.done = true;
    rec.stars = Math.max(rec.stars, got);
    f.stars.forEach((s, i) => s && (scene.collected[i] = true));
    const starText = level.stars.length ? ` ${got} of ${level.stars.length} stars.` : "";
    setStatus(`Arrived.${starText} ${levelIndex < LEVELS.length - 1 ? "Enter for the next plate." : "That was the last plate."}`);
    nextBtn.hidden = levelIndex >= LEVELS.length - 1;
  } else if (f.outcome === "crashed") {
    setStatus(`Crashed into ${f.crashedInto}. R to try again.`);
  } else if (f.outcome === "escaped") {
    setStatus("Lost off the edge of the chart. R to try again.");
  } else {
    setStatus("Ran out of fuel drifting. R to try again.");
  }
  save();
  renderList();
}

// ---------- input ----------
function toWorld(e: PointerEvent): Vec {
  const r = canvas.getBoundingClientRect();
  return { x: ((e.clientX - r.left) / r.width) * WORLD_W, y: ((e.clientY - r.top) / r.height) * WORLD_H };
}

let dragFrom: Vec | null = null;
let dragPointer = -1; // the finger or mouse doing the aiming; a second finger is ignored

canvas.addEventListener("pointerdown", (e) => {
  if (dragging || scene.flight?.outcome === "flying") return;
  if (scene.flight) reset();
  canvas.setPointerCapture(e.pointerId);
  dragging = true;
  dragPointer = e.pointerId;
  dragFrom = toWorld(e);
});

canvas.addEventListener("pointermove", (e) => {
  if (!dragging || !dragFrom || e.pointerId !== dragPointer) return;
  const p = toWorld(e);
  // slingshot: pull back, fly forward
  const dx = dragFrom.x - p.x;
  const dy = dragFrom.y - p.y;
  const d = Math.hypot(dx, dy);
  if (d < 4) return;
  aimAngle = Math.atan2(dy, dx);
  aimPower = Math.min(1, d / DRAG_FULL);
});

const endDrag = (e: PointerEvent) => {
  if (!dragging || !dragFrom || e.pointerId !== dragPointer) return;
  dragging = false;
  const p = toWorld(e);
  if (Math.hypot(p.x - dragFrom.x, p.y - dragFrom.y) < 8) {
    // a click without a drag doesn't launch
    dragFrom = null;
    return;
  }
  dragFrom = null;
  fire();
};
canvas.addEventListener("pointerup", endDrag);
canvas.addEventListener("pointercancel", (e) => { if (e.pointerId === dragPointer) { dragging = false; dragFrom = null; } });

window.addEventListener("keydown", (e) => {
  // leave browser shortcuts (ctrl+R, ctrl+F...) alone, and let Enter and Space press
  // whatever link or button has focus instead of launching
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  const on = e.target as Element;
  if (e.key === "Enter" && on.closest?.("a, button, input, select, textarea")) return;
  if (e.key === " " && on.closest?.("button, input, select, textarea")) return;
  const k = e.key.toLowerCase();
  const flying = scene.flight?.outcome === "flying";
  if (k === "f") fast = true;
  if (k === "r") { reset(); return; }
  if (k === "enter" && scene.flight?.outcome === "goal") { loadLevel(levelIndex + 1); return; }
  if (flying) return;
  const fine = e.shiftKey ? 0.2 : 1;
  if (k === "arrowleft") { aimAngle -= 0.02 * fine; touchAim(); e.preventDefault(); }
  if (k === "arrowright") { aimAngle += 0.02 * fine; touchAim(); e.preventDefault(); }
  if (k === "arrowup") { aimPower = Math.min(1, aimPower + 0.02 * fine); touchAim(); e.preventDefault(); }
  if (k === "arrowdown") { aimPower = Math.max(0.05, aimPower - 0.02 * fine); touchAim(); e.preventDefault(); }
  if (k === " " || k === "enter") { e.preventDefault(); fire(); }
});
window.addEventListener("keyup", (e) => { if (e.key.toLowerCase() === "f") fast = false; });
// if the window loses focus while F is held, the keyup never arrives
window.addEventListener("blur", () => { fast = false; });

function touchAim() {
  if (scene.flight) reset();
}

// after a mouse click, hand the keys back to the game (Space launches); keyboard users keep their place
const letGo = (e: MouseEvent) => { if (e.detail > 0) (e.currentTarget as HTMLElement).blur(); };
retryBtn.addEventListener("click", (e) => { reset(); letGo(e); });
nextBtn.addEventListener("click", (e) => { loadLevel(levelIndex + 1); letGo(e); });

// ---------- loop ----------
// The canvas is sized by CSS (it keeps the plate's 10:6 shape); this only
// matches the backing store to it, so lines stay sharp on any screen.
function resize() {
  const w = canvas.getBoundingClientRect().width;
  if (!w) return;
  scale = (w / WORLD_W) * (window.devicePixelRatio || 1);
  canvas.width = Math.round(WORLD_W * scale);
  canvas.height = Math.round(WORLD_H * scale);
}
new ResizeObserver(resize).observe(canvas);

let last = performance.now();
function frame(now: number) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;

  const f = scene.flight;
  if (f && f.outcome === "flying") {
    acc += dt * (fast ? 4 : 1);
    while (acc >= DT && f.outcome === "flying") {
      step(scene.level, f);
      scene.t = f.t;
      acc -= DT;
    }
    if (f.outcome !== "flying") finish(f);
  }

  const showAim = !scene.flight;
  scene.aim = showAim
    ? { angle: aimAngle, power: aimPower, preview: preview(scene.level, aimAngle, aimPower, PREVIEW_SECONDS) }
    : null;
  scene.flash = Math.max(0, scene.flash - dt * 1.2);

  draw(g, scene, scale, now);
  requestAnimationFrame(frame);
}

const fromHash = LEVELS.findIndex((l) => l.id === location.hash.slice(1));
loadLevel(fromHash >= 0 ? fromHash : 0);
// a plate's address typed or pasted into the address bar
window.addEventListener("hashchange", () => {
  const i = LEVELS.findIndex((l) => l.id === location.hash.slice(1));
  if (i >= 0 && i !== levelIndex) loadLevel(i);
});
// moving the window to a screen with a different pixel density doesn't resize the canvas
const watchDensity = () => matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener("change", () => { resize(); watchDensity(); }, { once: true });
watchDensity();
resize();
requestAnimationFrame(frame);

// Exposed for the README screenshot script and for poking around in devtools.
(window as unknown as { orbit: unknown }).orbit = {
  levels: LEVELS,
  aim(angle: number, power: number) { aimAngle = angle; aimPower = power; },
  fire,
  solve() { const s = LEVELS[levelIndex].solution; aimAngle = s.angle; aimPower = s.power; },
};
