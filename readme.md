# G0692: ISOTOPE INTERFEROMETER

**Phase 01 — Project Foundation & Game Architecture**

A 2D HTML5 Canvas space-puzzle simulation built with pure semantic HTML5, responsive CSS3, and modular vanilla JavaScript with zero external dependencies.

---

## Project Structure

Strict root-level four-file architecture:

- `index.html` — Semantic HTML5 laboratory shell, instrument HUD, Canvas viewport, and pause/error overlays.
- `style.css` — Full-screen responsive laboratory styling (`100dvh`, safe-area insets, deep navy / metallic / cyan / violet design system).
- `game.js` — Centralized configuration, state management, `requestAnimationFrame` delta-time loop, and independent engine systems.
- `readme.md` — Architecture and operational documentation.

---

## Core Architecture (`game.js`)

| Component | Responsibility |
| --- | --- |
| `CONFIG` | Frozen centralized configuration for display scaling, fixed-step timing, palette, physics, particles, and audio. |
| `StateManager` | Validated phase transitions (`boot` → `ready` → `running` / `paused` / `error` / `destroyed`) and observable runtime state. |
| `RenderSystem` | HiDPI (`devicePixelRatio`) canvas scaling, `ResizeObserver` + window resize handling, centered `1280×720` optical bench transform, and pure presentation rendering. |
| `InputSystem` | Unified Pointer Events (mouse, touch, pen), keyboard shortcuts, screen-to-world coordinate conversion, and full listener teardown. |
| `PhysicsSystem` | Fixed-timestep (`1/60s`) clamped accumulator, optical phase oscillator dynamics, and interferometer visibility computation. |
| `ParticleSystem` | Fixed-capacity (`160`) zero-allocation particle pool for ambient laboratory motes and interactive calibration bursts. |
| `CollisionSystem` | Analytical 2D geometry (`pointInRect`, `pointInCircle`, `circleVsCircle`, `circleVsRect`, `rayVsSegment`, `rayVsCircle`, `raycast`). |
| `AudioSystem` | Procedural Web Audio API synthesizer with safe gesture unlock, mute control, and clean teardown. |
| `LevelManager` | Structured optical chamber registry, validation, loading, and reset support (`CHAMBER 00 // CALIBRATION BENCH`). |
| `GameEngine` | Coordinates initialization, single-instance `requestAnimationFrame` loop, `visibilitychange` handling, error boundary, pause/resume, restart, and destroy lifecycle. |

---

## Controls

- **Pointer / Touch**: Move inside the optical chamber to inspect alignment raycasts and perturb ambient field particles; click or drag to emit calibration bursts.
- **`Space` / `P`**: Pause or resume the simulation.
- **`R`**: Recalibrate and restart the active chamber.
- **`M`**: Mute or unmute synthesized laboratory audio.

---

## Running Locally

Open `index.html` directly in any modern desktop or mobile browser, or serve the workspace root via any static HTTP server.
