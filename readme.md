# G0692: ISOTOPE INTERFEROMETER

**Phase 02 — Premium Main Menu & Interface**

A 2D HTML5 Canvas space-puzzle simulation built with pure semantic HTML5, responsive CSS3, and modular vanilla JavaScript with zero external dependencies.

---

## Project Structure

Strict root-level four-file architecture:

- `index.html` — Semantic HTML5 facility shell, cinematic Main Menu command deck, sub-panels (`Level Selection`, `How to Play`, `Settings`, `Credits`), gameplay instrument HUD, Canvas viewport, and pause/error overlays.
- `style.css` — Full-screen responsive styling (`100dvh`, safe-area insets, glassmorphic metallic panels, animated title typography, deep navy / cyan / violet lighting system).
- `game.js` — Centralized configuration, state management, `requestAnimationFrame` delta-time loop, cyclotron containment facility renderer, persistent settings, and independent engine systems.
- `readme.md` — Architecture and operational documentation.

---

## Core Architecture (`game.js`)

| Component | Responsibility |
| --- | --- |
| `CONFIG` | Frozen centralized configuration for display scaling, fixed-step timing, palette, physics, particles, facility starfield, audio, and default settings. |
| `SettingsStore` | Safe `localStorage` persistence for audio enable/gain, optical FX quality (`high` / `balanced`), calibration grid visibility, and reduced motion. |
| `StateManager` | Validated phase transitions (`boot` → `menu` → `running` / `paused` / `error` / `destroyed`) and active menu panel tracking. |
| `RenderSystem` | HiDPI (`devicePixelRatio`) canvas scaling, moving parallax starfield, animated cyclotron containment ring with energy streams, and optical chamber rendering. |
| `InputSystem` | Unified Pointer Events (mouse, touch, pen), keyboard shortcuts (`Space`/`P`, `R`, `M`, `Esc`), screen-to-world conversion, and clean listener teardown. |
| `PhysicsSystem` | Fixed-timestep (`1/60s`) clamped accumulator, optical phase oscillator dynamics, cyclotron angular rotation, and pointer parallax smoothing. |
| `ParticleSystem` | Fixed-capacity (`160`) particle pool plus `96`-star parallax starfield pool scaled cleanly by FX quality setting. |
| `CollisionSystem` | Analytical 2D geometry (`pointInRect`, `pointInCircle`, `circleVsCircle`, `circleVsRect`, `rayVsSegment`, `rayVsCircle`, `raycast`). |
| `AudioSystem` | Procedural Web Audio API synthesizer with gesture unlock, master gain scaling, UI hover/click ticks, and chamber pulses. |
| `LevelManager` | Six optical containment chambers (`CHAMBER 00` – `CHAMBER 05`) with distinct laser wavelengths (`405–633 nm`) and harmonic frequencies. |
| `GameEngine` | Coordinates lifecycle (`init`, `startGame`, `enterMainMenu`, `openMenuPanel`, `pause`, `resume`, `restart`, `destroy`), single-instance `requestAnimationFrame` loop, and error boundary. |

---

## Controls

- **Main Menu**: Click or tap `Start Game`, `Level Selection`, `How to Play`, `Settings`, or `Credits`; move pointer across the backdrop to perturb the containment field or click to emit pulses; press `Esc` to close sub-panels.
- **In Chamber**: Move pointer/touch to inspect alignment raycasts and perturb energy motes; click or drag to emit calibration pulses.
- **`Space` / `P`**: Pause or resume active chamber simulation.
- **`R`**: Recalibrate and restart the active chamber.
- **`M`**: Mute or unmute synthesized laboratory audio.
- **`Esc`**: Close active menu sub-panel or toggle pause inside a chamber.

---

## Running Locally

Open `index.html` directly in any modern desktop or mobile browser, or serve the workspace root via any static HTTP server.
