/* ==========================================================================
   G0692: ISOTOPE INTERFEROMETER
   Phase 01 — Project Foundation & Game Architecture
   Pure Vanilla JavaScript (ES6+), Zero External Dependencies
   ========================================================================== */

(function (globalScope) {
  'use strict';

  /* ------------------------------------------------------------------------
     1. CENTRALIZED CONFIGURATION (Immutable)
     ------------------------------------------------------------------------ */
  const CONFIG = Object.freeze({
    meta: Object.freeze({
      id: 'G0692',
      title: 'ISOTOPE INTERFEROMETER',
      version: '0.1.0',
      phase: 1
    }),
    display: Object.freeze({
      logicalWidth: 1280,
      logicalHeight: 720,
      benchPadding: 56,
      gridSpacing: 40,
      maxDpr: 2,
      minCanvasSize: 16
    }),
    timing: Object.freeze({
      fixedStep: 1 / 60,
      maxDeltaTime: 0.05,
      maxSubSteps: 4,
      telemetryIntervalMs: 200
    }),
    palette: Object.freeze({
      bgVoid: '#040712',
      bgNavy: '#080e21',
      bgChamber: '#0b132b',
      metalDark: '#11182c',
      metalMid: '#1a243e',
      metalBevel: '#33456b',
      metalHighlight: '#6f84ad',
      gridMinor: 'rgba(51, 69, 107, 0.16)',
      gridMajor: 'rgba(111, 132, 173, 0.24)',
      cyanCore: '#00f0ff',
      cyanSoft: 'rgba(0, 240, 255, 0.22)',
      cyanGlow: 'rgba(0, 240, 255, 0.55)',
      violetCore: '#9d4edd',
      violetBright: '#c77dff',
      violetSoft: 'rgba(157, 78, 221, 0.24)',
      textPrimary: '#e4ecff',
      textSecondary: '#8ea2cc',
      textMuted: '#5a6d94',
      statusOk: '#00e6a8'
    }),
    physics: Object.freeze({
      referenceAngularFreq: 1.65,
      sampleAngularFreq: 2.05,
      fieldDamping: 0.985,
      pointerFieldRadius: 180,
      pointerFieldStrength: 240
    }),
    particles: Object.freeze({
      maxCount: 160,
      ambientTargetCount: 44,
      ambientSpawnRate: 14,
      burstCount: 12
    }),
    audio: Object.freeze({
      masterGain: 0.14,
      baseFreqHz: 220
    })
  });

  /* ------------------------------------------------------------------------
     2. MATH & UTILITY HELPERS
     ------------------------------------------------------------------------ */
  const MathUtil = Object.freeze({
    clamp(value, min, max) {
      return value < min ? min : (value > max ? max : value);
    },
    lerp(a, b, t) {
      return a + (b - a) * t;
    },
    dot(ax, ay, bx, by) {
      return ax * bx + ay * by;
    },
    length(x, y) {
      return Math.hypot(x, y);
    },
    normalize(x, y) {
      const len = Math.hypot(x, y);
      if (len <= 1e-8) {
        return { x: 1, y: 0, length: 0 };
      }
      return { x: x / len, y: y / len, length: len };
    },
    reflect(dx, dy, nx, ny) {
      const d = 2 * (dx * nx + dy * ny);
      return { x: dx - d * nx, y: dy - d * ny };
    }
  });

  /* ------------------------------------------------------------------------
     3. STATE MANAGEMENT ARCHITECTURE
     ------------------------------------------------------------------------ */
  const GamePhase = Object.freeze({
    BOOT: 'boot',
    READY: 'ready',
    RUNNING: 'running',
    PAUSED: 'paused',
    ERROR: 'error',
    DESTROYED: 'destroyed'
  });

  const VALID_TRANSITIONS = Object.freeze({
    [GamePhase.BOOT]: [GamePhase.READY, GamePhase.ERROR, GamePhase.DESTROYED],
    [GamePhase.READY]: [GamePhase.RUNNING, GamePhase.PAUSED, GamePhase.ERROR, GamePhase.DESTROYED],
    [GamePhase.RUNNING]: [GamePhase.PAUSED, GamePhase.READY, GamePhase.ERROR, GamePhase.DESTROYED],
    [GamePhase.PAUSED]: [GamePhase.RUNNING, GamePhase.READY, GamePhase.ERROR, GamePhase.DESTROYED],
    [GamePhase.ERROR]: [GamePhase.BOOT, GamePhase.READY, GamePhase.DESTROYED],
    [GamePhase.DESTROYED]: [GamePhase.BOOT]
  });

  class StateManager {
    constructor() {
      this._listeners = new Set();
      this.state = this._createInitialState();
    }

    _createInitialState() {
      return {
        phase: GamePhase.BOOT,
        elapsedTime: 0,
        frameCount: 0,
        fps: 0,
        frameTimeMs: 0,
        audioMuted: false,
        lastError: null,
        viewport: {
          cssWidth: 0,
          cssHeight: 0,
          pixelWidth: 0,
          pixelHeight: 0,
          dpr: 1,
          scale: 1,
          offsetX: 0,
          offsetY: 0
        },
        optics: {
          referencePhase: 0,
          samplePhase: 0,
          phaseDelta: 0,
          visibility: 1,
          probeRayHit: null
        },
        chamber: {
          index: 0,
          id: 'chamber-00',
          code: 'CHAMBER 00',
          name: 'CALIBRATION BENCH'
        }
      };
    }

    get phase() {
      return this.state.phase;
    }

    transition(nextPhase, reason) {
      const current = this.state.phase;
      if (current === nextPhase) {
        return true;
      }
      const allowed = VALID_TRANSITIONS[current] || [];
      if (!allowed.includes(nextPhase)) {
        throw new Error(`Invalid state transition: ${current} -> ${nextPhase}`);
      }
      this.state.phase = nextPhase;
      this.emit('phaseChange', { previous: current, current: nextPhase, reason: reason || '' });
      return true;
    }

    resetSimulationState() {
      this.state.elapsedTime = 0;
      this.state.frameCount = 0;
      this.state.optics.referencePhase = 0;
      this.state.optics.samplePhase = 0;
      this.state.optics.phaseDelta = 0;
      this.state.optics.visibility = 1;
      this.state.optics.probeRayHit = null;
      this.state.lastError = null;
      this.emit('reset', this.state);
    }

    subscribe(listener) {
      if (typeof listener !== 'function') {
        throw new TypeError('StateManager listener must be a function.');
      }
      this._listeners.add(listener);
      return () => this._listeners.delete(listener);
    }

    emit(eventType, payload) {
      this._listeners.forEach((listener) => {
        try {
          listener(eventType, payload, this.state);
        } catch (err) {
          console.error('[StateManager] Listener error:', err);
        }
      });
    }

    destroy() {
      this._listeners.clear();
    }
  }

  /* ------------------------------------------------------------------------
     4. COLLISION DETECTION SYSTEM (Analytical 2D Geometry & Raycasting)
     ------------------------------------------------------------------------ */
  class CollisionSystem {
    pointInRect(px, py, rect) {
      return (
        px >= rect.x &&
        px <= rect.x + rect.width &&
        py >= rect.y &&
        py <= rect.y + rect.height
      );
    }

    pointInCircle(px, py, cx, cy, radius) {
      const dx = px - cx;
      const dy = py - cy;
      return dx * dx + dy * dy <= radius * radius;
    }

    circleVsCircle(ax, ay, ar, bx, by, br) {
      const dx = bx - ax;
      const dy = by - ay;
      const rSum = ar + br;
      const distSq = dx * dx + dy * dy;
      if (distSq > rSum * rSum) {
        return { hit: false };
      }
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-8 ? dx / dist : 1;
      const ny = dist > 1e-8 ? dy / dist : 0;
      return {
        hit: true,
        penetration: rSum - dist,
        normal: { x: nx, y: ny }
      };
    }

    circleVsRect(cx, cy, radius, rect) {
      const closestX = MathUtil.clamp(cx, rect.x, rect.x + rect.width);
      const closestY = MathUtil.clamp(cy, rect.y, rect.y + rect.height);
      const dx = cx - closestX;
      const dy = cy - closestY;
      const distSq = dx * dx + dy * dy;
      if (distSq > radius * radius) {
        return { hit: false };
      }
      const dist = Math.sqrt(distSq);
      const nx = dist > 1e-8 ? dx / dist : 0;
      const ny = dist > 1e-8 ? dy / dist : -1;
      return {
        hit: true,
        penetration: radius - dist,
        point: { x: closestX, y: closestY },
        normal: { x: nx, y: ny }
      };
    }

    rayVsSegment(ox, oy, dx, dy, ax, ay, bx, by) {
      const sx = bx - ax;
      const sy = by - ay;
      const denom = dx * sy - dy * sx;
      if (Math.abs(denom) <= 1e-8) {
        return null;
      }
      const qpx = ax - ox;
      const qpy = ay - oy;
      const t = (qpx * sy - qpy * sx) / denom;
      const u = (qpx * dy - qpy * dx) / denom;
      if (t < 1e-4 || u < 0 || u > 1) {
        return null;
      }
      const segLen = Math.hypot(sx, sy);
      if (segLen <= 1e-8) {
        return null;
      }
      let nx = -sy / segLen;
      let ny = sx / segLen;
      if (nx * dx + ny * dy > 0) {
        nx = -nx;
        ny = -ny;
      }
      return {
        hit: true,
        distance: t,
        u: u,
        point: { x: ox + dx * t, y: oy + dy * t },
        normal: { x: nx, y: ny }
      };
    }

    rayVsCircle(ox, oy, dx, dy, cx, cy, radius) {
      const fx = ox - cx;
      const fy = oy - cy;
      const a = dx * dx + dy * dy;
      const b = 2 * (fx * dx + fy * dy);
      const c = fx * fx + fy * fy - radius * radius;
      const disc = b * b - 4 * a * c;
      if (disc < 0) {
        return null;
      }
      const sqrtDisc = Math.sqrt(disc);
      let t = (-b - sqrtDisc) / (2 * a);
      if (t < 1e-4) {
        t = (-b + sqrtDisc) / (2 * a);
      }
      if (t < 1e-4) {
        return null;
      }
      const hx = ox + dx * t;
      const hy = oy + dy * t;
      const norm = MathUtil.normalize(hx - cx, hy - cy);
      return {
        hit: true,
        distance: t,
        point: { x: hx, y: hy },
        normal: { x: norm.x, y: norm.y }
      };
    }

    raycast(ox, oy, dirX, dirY, colliders, maxDistance) {
      const dir = MathUtil.normalize(dirX, dirY);
      if (dir.length <= 1e-8) {
        return null;
      }
      let closest = null;
      let minDist = typeof maxDistance === 'number' ? maxDistance : Infinity;

      for (let i = 0; i < colliders.length; i++) {
        const col = colliders[i];
        let hit = null;

        if (col.kind === 'segment') {
          hit = this.rayVsSegment(ox, oy, dir.x, dir.y, col.ax, col.ay, col.bx, col.by);
        } else if (col.kind === 'circle') {
          hit = this.rayVsCircle(ox, oy, dir.x, dir.y, col.x, col.y, col.radius);
        } else if (col.kind === 'rect') {
          const edges = [
            [col.x, col.y, col.x + col.width, col.y],
            [col.x + col.width, col.y, col.x + col.width, col.y + col.height],
            [col.x + col.width, col.y + col.height, col.x, col.y + col.height],
            [col.x, col.y + col.height, col.x, col.y]
          ];
          for (let e = 0; e < edges.length; e++) {
            const segHit = this.rayVsSegment(
              ox, oy, dir.x, dir.y,
              edges[e][0], edges[e][1], edges[e][2], edges[e][3]
            );
            if (segHit && (!hit || segHit.distance < hit.distance)) {
              hit = segHit;
            }
          }
        }

        if (hit && hit.distance < minDist) {
          minDist = hit.distance;
          closest = {
            hit: true,
            distance: hit.distance,
            point: hit.point,
            normal: hit.normal,
            collider: col
          };
        }
      }

      return closest;
    }
  }

  /* ------------------------------------------------------------------------
     5. LEVEL / CHAMBER MANAGEMENT SYSTEM
     ------------------------------------------------------------------------ */
  class LevelManager {
    constructor() {
      this._catalog = this._buildCatalog();
      this._activeIndex = 0;
      this._activeChamber = null;
    }

    _buildCatalog() {
      const pad = CONFIG.display.benchPadding;
      const w = CONFIG.display.logicalWidth;
      const h = CONFIG.display.logicalHeight;
      const benchRect = Object.freeze({
        x: pad,
        y: pad,
        width: w - pad * 2,
        height: h - pad * 2
      });

      return [
        Object.freeze({
          id: 'chamber-00',
          code: 'CHAMBER 00',
          name: 'CALIBRATION BENCH',
          benchRect: benchRect,
          emitterOrigin: Object.freeze({ x: w * 0.5, y: h * 0.5 }),
          apertureRadius: 118,
          opticalParams: Object.freeze({
            baseWavelengthNm: 488,
            targetPhaseDelta: 0,
            beamSpreadRad: 0
          }),
          colliders: Object.freeze([
            Object.freeze({
              id: 'bench-perimeter',
              kind: 'rect',
              role: 'boundary',
              x: benchRect.x,
              y: benchRect.y,
              width: benchRect.width,
              height: benchRect.height
            }),
            Object.freeze({
              id: 'core-splitter-ring',
              kind: 'circle',
              role: 'aperture',
              x: w * 0.5,
              y: h * 0.5,
              radius: 26
            })
          ])
        })
      ];
    }

    init() {
      return this.loadChamber(0);
    }

    getCount() {
      return this._catalog.length;
    }

    getActiveChamber() {
      return this._activeChamber;
    }

    loadChamber(indexOrId) {
      let targetIndex = -1;
      if (typeof indexOrId === 'number') {
        targetIndex = indexOrId;
      } else if (typeof indexOrId === 'string') {
        targetIndex = this._catalog.findIndex((c) => c.id === indexOrId);
      }

      if (targetIndex < 0 || targetIndex >= this._catalog.length) {
        throw new Error(`Chamber not found: ${String(indexOrId)}`);
      }

      const template = this._catalog[targetIndex];
      this._validateChamber(template);
      this._activeIndex = targetIndex;
      this._activeChamber = {
        ...template,
        runCount: (this._activeChamber && this._activeChamber.id === template.id)
          ? this._activeChamber.runCount + 1
          : 1
      };
      return this._activeChamber;
    }

    resetChamber() {
      return this.loadChamber(this._activeIndex);
    }

    _validateChamber(chamber) {
      if (!chamber || !chamber.benchRect || !Array.isArray(chamber.colliders)) {
        throw new Error('Malformed chamber definition.');
      }
    }

    destroy() {
      this._activeChamber = null;
    }
  }

  /* ------------------------------------------------------------------------
     6. AUDIO SYSTEM (Procedural Web Audio Laboratory Synthesizer)
     ------------------------------------------------------------------------ */
  class AudioSystem {
    constructor() {
      this._ctx = null;
      this._masterGain = null;
      this._muted = false;
      this._supported = Boolean(globalScope.AudioContext || globalScope.webkitAudioContext);
    }

    get isMuted() {
      return this._muted;
    }

    get isSupported() {
      return this._supported;
    }

    unlock() {
      if (!this._supported) {
        return false;
      }
      try {
        if (!this._ctx) {
          const AudioCtx = globalScope.AudioContext || globalScope.webkitAudioContext;
          this._ctx = new AudioCtx();
          this._masterGain = this._ctx.createGain();
          this._masterGain.gain.value = this._muted ? 0 : CONFIG.audio.masterGain;
          this._masterGain.connect(this._ctx.destination);
        }
        if (this._ctx.state === 'suspended') {
          this._ctx.resume().catch(() => {});
        }
        return true;
      } catch (err) {
        console.warn('[AudioSystem] Web Audio unavailable:', err.message);
        this._supported = false;
        return false;
      }
    }

    setMuted(muted) {
      this._muted = Boolean(muted);
      if (this._masterGain && this._ctx) {
        const now = this._ctx.currentTime;
        this._masterGain.gain.setTargetAtTime(
          this._muted ? 0 : CONFIG.audio.masterGain,
          now,
          0.02
        );
      }
      return this._muted;
    }

    toggleMute() {
      return this.setMuted(!this._muted);
    }

    playTone(frequencyHz, durationSec, waveform, peakGain) {
      if (this._muted || !this._ctx || !this._masterGain || this._ctx.state !== 'running') {
        return;
      }
      try {
        const now = this._ctx.currentTime;
        const osc = this._ctx.createOscillator();
        const env = this._ctx.createGain();

        osc.type = waveform || 'sine';
        osc.frequency.setValueAtTime(frequencyHz, now);

        const gain = typeof peakGain === 'number' ? peakGain : 0.45;
        env.gain.setValueAtTime(0.0001, now);
        env.gain.exponentialRampToValueAtTime(gain, now + 0.012);
        env.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

        osc.connect(env);
        env.connect(this._masterGain);

        osc.start(now);
        osc.stop(now + durationSec + 0.02);
        osc.onended = () => {
          osc.disconnect();
          env.disconnect();
        };
      } catch (_) {
        // Non-fatal audio synthesis error should never interrupt simulation
      }
    }

    playPulse() {
      this.playTone(CONFIG.audio.baseFreqHz * 2, 0.14, 'sine', 0.35);
      this.playTone(CONFIG.audio.baseFreqHz * 3, 0.18, 'triangle', 0.18);
    }

    playToggle(active) {
      this.playTone(active ? 520 : 340, 0.09, 'triangle', 0.28);
    }

    playRestart() {
      this.playTone(330, 0.11, 'sine', 0.28);
      this.playTone(495, 0.16, 'sine', 0.25);
    }

    playError() {
      this.playTone(145, 0.24, 'sawtooth', 0.22);
    }

    destroy() {
      if (this._ctx) {
        try {
          this._ctx.close().catch(() => {});
        } catch (_) {
          // Ignore close errors during teardown
        }
        this._ctx = null;
        this._masterGain = null;
      }
    }
  }

  /* ------------------------------------------------------------------------
     7. INPUT SYSTEM (Unified Pointer + Keyboard + Screen-to-World Mapping)
     ------------------------------------------------------------------------ */
  class InputSystem {
    constructor(canvas, stateManager) {
      this._canvas = canvas;
      this._stateManager = stateManager;
      this._handlers = {};
      this._boundListeners = [];

      this.pointer = {
        active: false,
        down: false,
        pointerId: null,
        clientX: 0,
        clientY: 0,
        worldX: CONFIG.display.logicalWidth * 0.5,
        worldY: CONFIG.display.logicalHeight * 0.5,
        prevWorldX: CONFIG.display.logicalWidth * 0.5,
        prevWorldY: CONFIG.display.logicalHeight * 0.5
      };

      this.keys = new Set();
    }

    init(handlers) {
      this.destroy();
      this._handlers = handlers || {};

      const bind = (target, type, fn, options) => {
        const wrapped = fn.bind(this);
        target.addEventListener(type, wrapped, options);
        this._boundListeners.push({ target, type, fn: wrapped, options });
      };

      bind(this._canvas, 'pointerdown', this._onPointerDown, { passive: false });
      bind(this._canvas, 'pointermove', this._onPointerMove, { passive: false });
      bind(this._canvas, 'pointerup', this._onPointerUp);
      bind(this._canvas, 'pointercancel', this._onPointerUp);
      bind(this._canvas, 'pointerleave', this._onPointerLeave);
      bind(this._canvas, 'contextmenu', this._onContextMenu);
      bind(globalScope, 'keydown', this._onKeyDown);
      bind(globalScope, 'keyup', this._onKeyUp);
    }

    screenToWorld(clientX, clientY) {
      const rect = this._canvas.getBoundingClientRect();
      const vp = this._stateManager.state.viewport;
      const cssX = clientX - rect.left;
      const cssY = clientY - rect.top;
      const scale = vp.scale > 0 ? vp.scale : 1;

      const worldX = (cssX - vp.offsetX) / scale;
      const worldY = (cssY - vp.offsetY) / scale;

      return {
        x: MathUtil.clamp(worldX, 0, CONFIG.display.logicalWidth),
        y: MathUtil.clamp(worldY, 0, CONFIG.display.logicalHeight),
        inBench: (
          worldX >= 0 &&
          worldX <= CONFIG.display.logicalWidth &&
          worldY >= 0 &&
          worldY <= CONFIG.display.logicalHeight
        )
      };
    }

    _updatePointerPosition(event) {
      this.pointer.prevWorldX = this.pointer.worldX;
      this.pointer.prevWorldY = this.pointer.worldY;
      this.pointer.clientX = event.clientX;
      this.pointer.clientY = event.clientY;
      const world = this.screenToWorld(event.clientX, event.clientY);
      this.pointer.worldX = world.x;
      this.pointer.worldY = world.y;
      return world;
    }

    _onPointerDown(event) {
      if (event.button !== undefined && event.button !== 0 && event.pointerType === 'mouse') {
        return;
      }
      event.preventDefault();
      this._canvas.focus({ preventScroll: true });
      this.pointer.active = true;
      this.pointer.down = true;
      this.pointer.pointerId = event.pointerId;
      try {
        if (this._canvas.setPointerCapture) {
          this._canvas.setPointerCapture(event.pointerId);
        }
      } catch (_) {
        // Ignore capture failure on synthetic events
      }
      const world = this._updatePointerPosition(event);
      if (this._handlers.onPointerAction) {
        this._handlers.onPointerAction('down', world, event);
      }
    }

    _onPointerMove(event) {
      if (this.pointer.down && event.pointerId !== this.pointer.pointerId) {
        return;
      }
      this.pointer.active = true;
      const world = this._updatePointerPosition(event);
      if (this._handlers.onPointerAction) {
        this._handlers.onPointerAction(this.pointer.down ? 'drag' : 'move', world, event);
      }
    }

    _onPointerUp(event) {
      if (this.pointer.pointerId !== null && event.pointerId !== this.pointer.pointerId) {
        return;
      }
      this.pointer.down = false;
      this.pointer.pointerId = null;
      const world = this._updatePointerPosition(event);
      if (this._handlers.onPointerAction) {
        this._handlers.onPointerAction('up', world, event);
      }
    }

    _onPointerLeave() {
      if (!this.pointer.down) {
        this.pointer.active = false;
      }
    }

    _onContextMenu(event) {
      event.preventDefault();
    }

    _onKeyDown(event) {
      const code = event.code;
      this.keys.add(code);

      if (event.repeat) {
        return;
      }

      const tag = event.target && event.target.tagName;
      const isInteractiveControl = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      if (isInteractiveControl) {
        return;
      }

      if (code === 'Space' || code === 'KeyP') {
        if (tag !== 'BUTTON') {
          event.preventDefault();
          if (this._handlers.onCommand) {
            this._handlers.onCommand('togglePause');
          }
        }
      } else if (code === 'KeyR') {
        event.preventDefault();
        if (this._handlers.onCommand) {
          this._handlers.onCommand('restart');
        }
      } else if (code === 'KeyM') {
        event.preventDefault();
        if (this._handlers.onCommand) {
          this._handlers.onCommand('toggleMute');
        }
      }
    }

    _onKeyUp(event) {
      this.keys.delete(event.code);
    }

    reset() {
      this.pointer.down = false;
      this.pointer.pointerId = null;
      this.keys.clear();
    }

    destroy() {
      for (let i = 0; i < this._boundListeners.length; i++) {
        const entry = this._boundListeners[i];
        entry.target.removeEventListener(entry.type, entry.fn, entry.options);
      }
      this._boundListeners.length = 0;
      this._handlers = {};
      this.reset();
    }
  }

  /* ------------------------------------------------------------------------
     8. PARTICLE SYSTEM (Fixed-Size Object Pool)
     ------------------------------------------------------------------------ */
  class ParticleSystem {
    constructor(maxCount) {
      this._capacity = maxCount;
      this._pool = new Array(maxCount);
      this._activeCount = 0;
      this._ambientTimer = 0;

      for (let i = 0; i < maxCount; i++) {
        this._pool[i] = {
          active: false,
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          size: 2,
          life: 0,
          maxLife: 1,
          hueKind: 0, // 0 = cyan, 1 = violet
          phaseOffset: 0
        };
      }
    }

    get activeCount() {
      return this._activeCount;
    }

    get pool() {
      return this._pool;
    }

    get capacity() {
      return this._capacity;
    }

    seedAmbient(chamber) {
      const rect = chamber.benchRect;
      const target = Math.min(CONFIG.particles.ambientTargetCount, this._capacity);
      for (let i = 0; i < target; i++) {
        const x = rect.x + Math.random() * rect.width;
        const y = rect.y + Math.random() * rect.height;
        const angle = Math.random() * Math.PI * 2;
        const speed = 8 + Math.random() * 18;
        this.spawn({
          x: x,
          y: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.4 + Math.random() * 2.2,
          life: 2.5 + Math.random() * 4.5,
          hueKind: Math.random() < 0.68 ? 0 : 1
        });
      }
    }

    spawn(opts) {
      for (let i = 0; i < this._capacity; i++) {
        const p = this._pool[i];
        if (!p.active) {
          p.active = true;
          p.x = opts.x;
          p.y = opts.y;
          p.vx = opts.vx;
          p.vy = opts.vy;
          p.size = opts.size || 2;
          p.maxLife = opts.life || 2;
          p.life = p.maxLife;
          p.hueKind = opts.hueKind || 0;
          p.phaseOffset = Math.random() * Math.PI * 2;
          this._activeCount++;
          return true;
        }
      }
      return false;
    }

    emitBurst(x, y, count, speedScale) {
      const total = count || CONFIG.particles.burstCount;
      const scale = speedScale || 1;
      for (let i = 0; i < total; i++) {
        const angle = (i / total) * Math.PI * 2 + (Math.random() - 0.5) * 0.35;
        const speed = (40 + Math.random() * 90) * scale;
        this.spawn({
          x: x,
          y: y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.8 + Math.random() * 2.2,
          life: 0.55 + Math.random() * 0.65,
          hueKind: i % 3 === 0 ? 1 : 0
        });
      }
    }

    update(dt, chamber, pointer) {
      const rect = chamber.benchRect;
      const minX = rect.x + 8;
      const maxX = rect.x + rect.width - 8;
      const minY = rect.y + 8;
      const maxY = rect.y + rect.height - 8;

      if (this._activeCount < CONFIG.particles.ambientTargetCount) {
        this._ambientTimer += dt * CONFIG.particles.ambientSpawnRate;
        while (this._ambientTimer >= 1 && this._activeCount < CONFIG.particles.ambientTargetCount) {
          this._ambientTimer -= 1;
          const angle = Math.random() * Math.PI * 2;
          const speed = 10 + Math.random() * 16;
          this.spawn({
            x: minX + Math.random() * (maxX - minX),
            y: minY + Math.random() * (maxY - minY),
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 1.4 + Math.random() * 2.0,
            life: 3.0 + Math.random() * 4.0,
            hueKind: Math.random() < 0.68 ? 0 : 1
          });
        }
      }

      const damping = Math.pow(CONFIG.physics.fieldDamping, dt * 60);
      const radiusSq = CONFIG.physics.pointerFieldRadius * CONFIG.physics.pointerFieldRadius;

      for (let i = 0; i < this._capacity; i++) {
        const p = this._pool[i];
        if (!p.active) {
          continue;
        }

        p.life -= dt;
        if (p.life <= 0) {
          p.active = false;
          this._activeCount--;
          continue;
        }

        if (pointer && pointer.active) {
          const dx = p.x - pointer.worldX;
          const dy = p.y - pointer.worldY;
          const distSq = dx * dx + dy * dy;
          if (distSq > 4 && distSq < radiusSq) {
            const dist = Math.sqrt(distSq);
            const falloff = 1 - dist / CONFIG.physics.pointerFieldRadius;
            const force = CONFIG.physics.pointerFieldStrength * falloff * dt;
            p.vx += (dx / dist) * force;
            p.vy += (dy / dist) * force;
          }
        }

        p.vx *= damping;
        p.vy *= damping;
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        if (p.x < minX) {
          p.x = minX;
          p.vx = Math.abs(p.vx);
        } else if (p.x > maxX) {
          p.x = maxX;
          p.vx = -Math.abs(p.vx);
        }

        if (p.y < minY) {
          p.y = minY;
          p.vy = Math.abs(p.vy);
        } else if (p.y > maxY) {
          p.y = maxY;
          p.vy = -Math.abs(p.vy);
        }
      }
    }

    clear() {
      for (let i = 0; i < this._capacity; i++) {
        this._pool[i].active = false;
      }
      this._activeCount = 0;
      this._ambientTimer = 0;
    }
  }

  /* ------------------------------------------------------------------------
     9. PHYSICS & INTERFEROMETER SIMULATION SYSTEM
     ------------------------------------------------------------------------ */
  class PhysicsSystem {
    constructor(collisionSystem) {
      this._collision = collisionSystem;
      this._accumulator = 0;
    }

    reset() {
      this._accumulator = 0;
    }

    update(dt, state, chamber, pointer) {
      this._accumulator += dt;
      const fixedStep = CONFIG.timing.fixedStep;
      let steps = 0;

      while (this._accumulator >= fixedStep && steps < CONFIG.timing.maxSubSteps) {
        this._fixedStep(fixedStep, state, chamber, pointer);
        this._accumulator -= fixedStep;
        steps++;
      }

      if (steps >= CONFIG.timing.maxSubSteps) {
        this._accumulator = 0;
      }
    }

    _fixedStep(dt, state, chamber, pointer) {
      state.elapsedTime += dt;

      const optics = state.optics;
      optics.referencePhase = (optics.referencePhase + CONFIG.physics.referenceAngularFreq * dt) % (Math.PI * 2);
      optics.samplePhase = (optics.samplePhase + CONFIG.physics.sampleAngularFreq * dt) % (Math.PI * 2);

      // Compute wrapped phase difference [-PI, PI] and interference fringe visibility
      let delta = optics.samplePhase - optics.referencePhase;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      optics.phaseDelta = delta;
      optics.visibility = 0.5 + 0.5 * Math.cos(delta);

      // Probe raycast from chamber center toward active pointer using CollisionSystem
      if (pointer && pointer.active && chamber) {
        const origin = chamber.emitterOrigin;
        const dx = pointer.worldX - origin.x;
        const dy = pointer.worldY - origin.y;
        const dir = MathUtil.normalize(dx, dy);
        if (dir.length > 4) {
          const boundaryColliders = chamber.colliders.filter((c) => c.role === 'boundary');
          optics.probeRayHit = this._collision.raycast(
            origin.x,
            origin.y,
            dir.x,
            dir.y,
            boundaryColliders,
            2000
          );
        } else {
          optics.probeRayHit = null;
        }
      } else {
        optics.probeRayHit = null;
      }
    }
  }

  /* ------------------------------------------------------------------------
     10. RENDERING SYSTEM (HiDPI-Aware, Pure Presentation)
     ------------------------------------------------------------------------ */
  class RenderSystem {
    constructor(canvas, stateManager) {
      this._canvas = canvas;
      this._stateManager = stateManager;
      this._ctx = null;
      this._resizeObserver = null;
      this._boundWindowResize = null;
      this._onResizeCallback = null;
    }

    init(onResizeCallback) {
      this._ctx = this._canvas.getContext('2d', { alpha: false });
      if (!this._ctx) {
        throw new Error('Unable to acquire 2D rendering context from HTML5 Canvas.');
      }

      this._onResizeCallback = onResizeCallback || null;
      this.resize();

      this._boundWindowResize = () => this.resize();
      globalScope.addEventListener('resize', this._boundWindowResize, { passive: true });
      globalScope.addEventListener('orientationchange', this._boundWindowResize, { passive: true });

      if (typeof globalScope.ResizeObserver === 'function' && this._canvas.parentElement) {
        this._resizeObserver = new globalScope.ResizeObserver(() => this.resize());
        this._resizeObserver.observe(this._canvas.parentElement);
      }
    }

    resize() {
      const container = this._canvas.parentElement || this._canvas;
      const rect = container.getBoundingClientRect();
      const cssWidth = Math.max(CONFIG.display.minCanvasSize, Math.floor(rect.width));
      const cssHeight = Math.max(CONFIG.display.minCanvasSize, Math.floor(rect.height));
      const dpr = Math.min(globalScope.devicePixelRatio || 1, CONFIG.display.maxDpr);

      const pixelWidth = Math.max(1, Math.round(cssWidth * dpr));
      const pixelHeight = Math.max(1, Math.round(cssHeight * dpr));

      if (this._canvas.width !== pixelWidth || this._canvas.height !== pixelHeight) {
        this._canvas.width = pixelWidth;
        this._canvas.height = pixelHeight;
      }

      const scaleX = cssWidth / CONFIG.display.logicalWidth;
      const scaleY = cssHeight / CONFIG.display.logicalHeight;
      const scale = Math.min(scaleX, scaleY);
      const offsetX = (cssWidth - CONFIG.display.logicalWidth * scale) * 0.5;
      const offsetY = (cssHeight - CONFIG.display.logicalHeight * scale) * 0.5;

      const vp = this._stateManager.state.viewport;
      vp.cssWidth = cssWidth;
      vp.cssHeight = cssHeight;
      vp.pixelWidth = pixelWidth;
      vp.pixelHeight = pixelHeight;
      vp.dpr = dpr;
      vp.scale = scale;
      vp.offsetX = offsetX;
      vp.offsetY = offsetY;

      if (this._onResizeCallback) {
        this._onResizeCallback(vp);
      }
    }

    render(state, chamber, particles, pointer) {
      const ctx = this._ctx;
      if (!ctx || !chamber) {
        return;
      }

      const vp = state.viewport;
      ctx.save();
      ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);

      // 1. Full-bleed Deep Navy Laboratory Backdrop
      this._drawBackdrop(ctx, vp.cssWidth, vp.cssHeight);

      // 2. Transform into Centered 1280x720 Logical Optical Bench Space
      ctx.translate(vp.offsetX, vp.offsetY);
      ctx.scale(vp.scale, vp.scale);

      this._drawOpticalBenchFrame(ctx, chamber);
      this._drawCalibrationGrid(ctx, chamber);
      this._drawInterferometerCore(ctx, state, chamber);
      this._drawParticles(ctx, state, particles);
      this._drawPointerProbe(ctx, state, chamber, pointer);
      this._drawBenchCornerTelemetry(ctx, state, chamber);

      ctx.restore();
    }

    _drawBackdrop(ctx, width, height) {
      const grad = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        Math.min(width, height) * 0.05,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.78
      );
      grad.addColorStop(0, '#0f1936');
      grad.addColorStop(0.55, CONFIG.palette.bgNavy);
      grad.addColorStop(1, CONFIG.palette.bgVoid);

      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    _drawOpticalBenchFrame(ctx, chamber) {
      const r = chamber.benchRect;
      const cut = 18;

      // Outer metallic housing shadow & plate
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(r.x + cut, r.y);
      ctx.lineTo(r.x + r.width - cut, r.y);
      ctx.lineTo(r.x + r.width, r.y + cut);
      ctx.lineTo(r.x + r.width, r.y + r.height - cut);
      ctx.lineTo(r.x + r.width - cut, r.y + r.height);
      ctx.lineTo(r.x + cut, r.y + r.height);
      ctx.lineTo(r.x, r.y + r.height - cut);
      ctx.lineTo(r.x, r.y + cut);
      ctx.closePath();

      const chamberGrad = ctx.createLinearGradient(r.x, r.y, r.x, r.y + r.height);
      chamberGrad.addColorStop(0, '#0a1126');
      chamberGrad.addColorStop(0.5, '#070d1f');
      chamberGrad.addColorStop(1, '#091024');
      ctx.fillStyle = chamberGrad;
      ctx.fill();

      ctx.lineWidth = 2;
      ctx.strokeStyle = CONFIG.palette.metalBevel;
      ctx.stroke();

      // Inner metallic highlight bevel
      ctx.strokeStyle = 'rgba(111, 132, 173, 0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(r.x + 8, r.y + 8, r.width - 16, r.height - 16);

      // Corner cyan/violet calibration brackets
      const bLen = 22;
      ctx.lineWidth = 2;
      ctx.strokeStyle = CONFIG.palette.cyanCore;
      // Top-left & bottom-right cyan
      this._strokeCornerBracket(ctx, r.x - 4, r.y - 4, bLen, 1, 1);
      this._strokeCornerBracket(ctx, r.x + r.width + 4, r.y + r.height + 4, bLen, -1, -1);

      ctx.strokeStyle = CONFIG.palette.violetBright;
      // Top-right & bottom-left violet
      this._strokeCornerBracket(ctx, r.x + r.width + 4, r.y - 4, bLen, -1, 1);
      this._strokeCornerBracket(ctx, r.x - 4, r.y + r.height + 4, bLen, 1, -1);
      ctx.restore();
    }

    _strokeCornerBracket(ctx, x, y, len, sx, sy) {
      ctx.beginPath();
      ctx.moveTo(x, y + sy * len);
      ctx.lineTo(x, y);
      ctx.lineTo(x + sx * len, y);
      ctx.stroke();
    }

    _drawCalibrationGrid(ctx, chamber) {
      const r = chamber.benchRect;
      const step = CONFIG.display.gridSpacing;

      ctx.save();
      ctx.beginPath();
      ctx.rect(r.x + 8, r.y + 8, r.width - 16, r.height - 16);
      ctx.clip();

      ctx.lineWidth = 1;
      for (let x = r.x; x <= r.x + r.width; x += step) {
        const isMajor = ((x - r.x) / step) % 4 === 0;
        ctx.strokeStyle = isMajor ? CONFIG.palette.gridMajor : CONFIG.palette.gridMinor;
        ctx.beginPath();
        ctx.moveTo(x, r.y);
        ctx.lineTo(x, r.y + r.height);
        ctx.stroke();
      }

      for (let y = r.y; y <= r.y + r.height; y += step) {
        const isMajor = ((y - r.y) / step) % 4 === 0;
        ctx.strokeStyle = isMajor ? CONFIG.palette.gridMajor : CONFIG.palette.gridMinor;
        ctx.beginPath();
        ctx.moveTo(r.x, y);
        ctx.lineTo(r.x + r.width, y);
        ctx.stroke();
      }

      // Vernier tick marks along horizontal and vertical axes
      const cx = chamber.emitterOrigin.x;
      const cy = chamber.emitterOrigin.y;
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.22)';
      ctx.beginPath();
      ctx.moveTo(r.x + 12, cy);
      ctx.lineTo(r.x + r.width - 12, cy);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(157, 78, 221, 0.24)';
      ctx.beginPath();
      ctx.moveTo(cx, r.y + 12);
      ctx.lineTo(cx, r.y + r.height - 12);
      ctx.stroke();

      ctx.restore();
    }

    _drawInterferometerCore(ctx, state, chamber) {
      const cx = chamber.emitterOrigin.x;
      const cy = chamber.emitterOrigin.y;
      const baseR = chamber.apertureRadius;
      const optics = state.optics;

      ctx.save();

      // Ambient harmonic halo modulated by interference visibility
      const haloRadius = baseR * (1.35 + 0.12 * optics.visibility);
      const haloGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, haloRadius);
      haloGrad.addColorStop(0, `rgba(0, 240, 255, ${0.14 + 0.12 * optics.visibility})`);
      haloGrad.addColorStop(0.55, 'rgba(157, 78, 221, 0.08)');
      haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      // Outer metallic aperture ring
      ctx.strokeStyle = CONFIG.palette.metalBevel;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating cyan reference phase arc
      ctx.strokeStyle = CONFIG.palette.cyanCore;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR - 10, optics.referencePhase, optics.referencePhase + Math.PI * 0.72);
      ctx.stroke();

      // Counter-rotating violet sample phase arc
      ctx.strokeStyle = CONFIG.palette.violetBright;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR - 20, -optics.samplePhase, -optics.samplePhase + Math.PI * 0.65);
      ctx.stroke();

      // Live dual-wave interference trace inside aperture
      const traceHalfW = baseR - 32;
      const samples = 64;
      ctx.lineWidth = 1.75;
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.75)';
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const norm = (i / samples) * 2 - 1;
        const px = cx + norm * traceHalfW;
        const envelope = Math.cos(norm * Math.PI * 0.5);
        const yRef = Math.sin(norm * Math.PI * 3 + optics.referencePhase * 2);
        const ySamp = Math.sin(norm * Math.PI * 3 + optics.samplePhase * 2);
        const py = cy + (yRef + ySamp) * 14 * envelope;
        if (i === 0) {
          ctx.moveTo(px, py);
        } else {
          ctx.lineTo(px, py);
        }
      }
      ctx.stroke();

      // Central 45-degree optical beam splitter prism
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = 'rgba(17, 24, 44, 0.85)';
      ctx.strokeStyle = CONFIG.palette.cyanCore;
      ctx.lineWidth = 1.5;
      ctx.fillRect(-16, -16, 32, 32);
      ctx.strokeRect(-16, -16, 32, 32);
      ctx.beginPath();
      ctx.moveTo(-16, 16);
      ctx.lineTo(16, -16);
      ctx.strokeStyle = CONFIG.palette.violetBright;
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    _drawParticles(ctx, state, particles) {
      const pool = particles.pool;
      const cap = particles.capacity;
      const t = state.elapsedTime;

      ctx.save();
      ctx.globalCompositeOperation = 'lighter';

      for (let i = 0; i < cap; i++) {
        const p = pool[i];
        if (!p.active) {
          continue;
        }
        const lifeRatio = MathUtil.clamp(p.life / p.maxLife, 0, 1);
        const fade = Math.sin(lifeRatio * Math.PI);
        const pulse = 0.75 + 0.25 * Math.sin(t * 4 + p.phaseOffset);
        const alpha = MathUtil.clamp(fade * pulse * 0.85, 0, 1);

        ctx.fillStyle = p.hueKind === 0
          ? `rgba(0, 240, 255, ${alpha})`
          : `rgba(181, 101, 255, ${alpha})`;

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }

    _drawPointerProbe(ctx, state, chamber, pointer) {
      if (!pointer || !pointer.active) {
        return;
      }

      const px = pointer.worldX;
      const py = pointer.worldY;
      const hit = state.optics.probeRayHit;

      ctx.save();

      // Laser alignment vector from beam splitter to pointer and chamber boundary hit
      if (hit) {
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.18)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(chamber.emitterOrigin.x, chamber.emitterOrigin.y);
        ctx.lineTo(hit.point.x, hit.point.y);
        ctx.stroke();
        ctx.setLineDash([]);

        // Boundary intersection marker
        ctx.fillStyle = CONFIG.palette.violetBright;
        ctx.beginPath();
        ctx.arc(hit.point.x, hit.point.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      // Precision reticle at pointer location
      ctx.strokeStyle = pointer.down ? CONFIG.palette.violetBright : CONFIG.palette.cyanCore;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px, py, pointer.down ? 11 : 14, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = CONFIG.palette.cyanCore;
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // Coordinate readout tag near reticle
      const label = `X:${Math.round(px)} Y:${Math.round(py)}`;
      ctx.font = '600 11px Consolas, "Courier New", monospace';
      ctx.fillStyle = 'rgba(228, 236, 255, 0.8)';
      const labelX = px + 18 > CONFIG.display.logicalWidth - 110 ? px - 96 : px + 16;
      const labelY = py - 14 < chamber.benchRect.y + 18 ? py + 22 : py - 12;
      ctx.fillText(label, labelX, labelY);

      ctx.restore();
    }

    _drawBenchCornerTelemetry(ctx, state, chamber) {
      const r = chamber.benchRect;
      ctx.save();
      ctx.font = '600 11px Consolas, "Courier New", monospace';
      ctx.fillStyle = CONFIG.palette.textSecondary;

      ctx.fillText(
        `${chamber.code} // λ ${chamber.opticalParams.baseWavelengthNm} nm`,
        r.x + 18,
        r.y + 26
      );

      const visPct = Math.round(state.optics.visibility * 100);
      const rightText = `INTERFERENCE VISIBILITY: ${visPct}%`;
      const metrics = ctx.measureText(rightText);
      ctx.fillText(rightText, r.x + r.width - metrics.width - 18, r.y + 26);

      ctx.fillStyle = CONFIG.palette.textMuted;
      ctx.fillText(
        `SYS ${CONFIG.meta.id} v${CONFIG.meta.version} · PHASE 0${CONFIG.meta.phase} FOUNDATION`,
        r.x + 18,
        r.y + r.height - 16
      );
      ctx.restore();
    }

    destroy() {
      if (this._resizeObserver) {
        this._resizeObserver.disconnect();
        this._resizeObserver = null;
      }
      if (this._boundWindowResize) {
        globalScope.removeEventListener('resize', this._boundWindowResize);
        globalScope.removeEventListener('orientationchange', this._boundWindowResize);
        this._boundWindowResize = null;
      }
      this._onResizeCallback = null;
      this._ctx = null;
    }
  }

  /* ------------------------------------------------------------------------
     11. CORE GAME ENGINE (Loop, Lifecycle, Error Boundary, HUD Binding)
     ------------------------------------------------------------------------ */
  class GameEngine {
    constructor(domRefs) {
      this._dom = domRefs;
      this.stateManager = new StateManager();
      this.collision = new CollisionSystem();
      this.levels = new LevelManager();
      this.audio = new AudioSystem();
      this.particles = new ParticleSystem(CONFIG.particles.maxCount);
      this.physics = new PhysicsSystem(this.collision);
      this.input = new InputSystem(this._dom.canvas, this.stateManager);
      this.renderer = new RenderSystem(this._dom.canvas, this.stateManager);

      this._rafId = null;
      this._isLoopActive = false;
      this._lastTimestamp = 0;
      this._fpsTimerMs = 0;
      this._fpsFrames = 0;
      this._telemetryTimerMs = 0;
      this._uiBindings = [];
      this._boundVisibilityChange = null;
      this._initialized = false;
    }

    init() {
      try {
        if (this._initialized) {
          this.destroy();
        }

        this._assertDomReady();
        this.stateManager.resetSimulationState();
        if (this.stateManager.phase === GamePhase.DESTROYED || this.stateManager.phase === GamePhase.ERROR) {
          this.stateManager.transition(GamePhase.BOOT, 'reinitialize');
        }

        const chamber = this.levels.init();
        this.stateManager.state.chamber = {
          index: 0,
          id: chamber.id,
          code: chamber.code,
          name: chamber.name
        };

        this.renderer.init(() => this._syncHud());
        this.input.init({
          onPointerAction: (kind, world) => this._handlePointerAction(kind, world),
          onCommand: (cmd) => this._handleCommand(cmd)
        });

        this._bindUiEvents();
        this.particles.clear();
        this.particles.seedAmbient(chamber);
        this.physics.reset();

        this.stateManager.transition(GamePhase.READY, 'systems initialized');
        this._initialized = true;
        this._syncHud();
        this.start();
        return true;
      } catch (err) {
        this._handleFatalError(err);
        return false;
      }
    }

    start() {
      if (this.stateManager.phase === GamePhase.ERROR) {
        return;
      }
      if (this._isLoopActive || this._rafId !== null) {
        // Prevent duplicate requestAnimationFrame loops
        return;
      }

      if (this.stateManager.phase === GamePhase.READY || this.stateManager.phase === GamePhase.PAUSED) {
        this.stateManager.transition(GamePhase.RUNNING, 'loop started');
      }

      this._isLoopActive = true;
      this._lastTimestamp = performance.now();
      this._fpsTimerMs = 0;
      this._fpsFrames = 0;
      this._telemetryTimerMs = 0;
      this._syncHud();

      this._rafId = globalScope.requestAnimationFrame((ts) => this._loop(ts));
    }

    pause() {
      if (this.stateManager.phase !== GamePhase.RUNNING) {
        return;
      }
      this._stopLoop();
      this.stateManager.transition(GamePhase.PAUSED, 'paused');
      this._syncHud();
    }

    resume() {
      if (this.stateManager.phase !== GamePhase.PAUSED) {
        return;
      }
      this.start();
    }

    togglePause() {
      if (this.stateManager.phase === GamePhase.RUNNING) {
        this.pause();
      } else if (this.stateManager.phase === GamePhase.PAUSED) {
        this.resume();
      }
    }

    restart() {
      try {
        this._stopLoop();
        this.audio.unlock();
        this.audio.playRestart();

        const chamber = this.levels.resetChamber();
        this.physics.reset();
        this.particles.clear();
        this.particles.seedAmbient(chamber);
        this.input.reset();
        this.stateManager.resetSimulationState();

        if (this.stateManager.phase === GamePhase.ERROR) {
          this.stateManager.transition(GamePhase.READY, 'recovered');
        } else if (this.stateManager.phase === GamePhase.PAUSED) {
          this.stateManager.transition(GamePhase.READY, 'restarted');
        }

        this.start();
      } catch (err) {
        this._handleFatalError(err);
      }
    }

    destroy() {
      this._stopLoop();
      this._unbindUiEvents();
      this.input.destroy();
      this.renderer.destroy();
      this.levels.destroy();
      this.particles.clear();
      this.audio.destroy();
      this._initialized = false;
      if (this.stateManager.phase !== GamePhase.DESTROYED) {
        this.stateManager.transition(GamePhase.DESTROYED, 'teardown');
      }
    }

    _stopLoop() {
      this._isLoopActive = false;
      if (this._rafId !== null) {
        globalScope.cancelAnimationFrame(this._rafId);
        this._rafId = null;
      }
    }

    _loop(timestamp) {
      this._rafId = null;
      if (!this._isLoopActive || this.stateManager.phase !== GamePhase.RUNNING) {
        return;
      }

      try {
        const rawDeltaMs = Math.max(0, timestamp - this._lastTimestamp);
        this._lastTimestamp = timestamp;

        const dt = Math.min(rawDeltaMs / 1000, CONFIG.timing.maxDeltaTime);
        this.stateManager.state.frameTimeMs = rawDeltaMs;
        this.stateManager.state.frameCount++;

        // Separate simulation update from presentation render
        this.update(dt);
        this.render();

        // Update FPS & HUD telemetry on a steady cadence
        this._fpsFrames++;
        this._fpsTimerMs += rawDeltaMs;
        this._telemetryTimerMs += rawDeltaMs;

        if (this._fpsTimerMs >= 500) {
          this.stateManager.state.fps = Math.round((this._fpsFrames * 1000) / this._fpsTimerMs);
          this._fpsFrames = 0;
          this._fpsTimerMs = 0;
        }

        if (this._telemetryTimerMs >= CONFIG.timing.telemetryIntervalMs) {
          this._telemetryTimerMs = 0;
          this._syncTelemetry();
        }

        if (this._isLoopActive && this.stateManager.phase === GamePhase.RUNNING) {
          this._rafId = globalScope.requestAnimationFrame((nextTs) => this._loop(nextTs));
        }
      } catch (err) {
        this._handleFatalError(err);
      }
    }

    update(dt) {
      const chamber = this.levels.getActiveChamber();
      if (!chamber) {
        throw new Error('Active chamber missing during update step.');
      }
      this.physics.update(dt, this.stateManager.state, chamber, this.input.pointer);
      this.particles.update(dt, chamber, this.input.pointer);
    }

    render() {
      const chamber = this.levels.getActiveChamber();
      this.renderer.render(
        this.stateManager.state,
        chamber,
        this.particles,
        this.input.pointer
      );
    }

    _handlePointerAction(kind, world) {
      this.audio.unlock();
      if (this.stateManager.phase !== GamePhase.RUNNING) {
        return;
      }
      if (kind === 'down' && world.inBench) {
        this.particles.emitBurst(world.x, world.y, CONFIG.particles.burstCount, 1);
        this.audio.playPulse();
      } else if (kind === 'drag' && world.inBench && (this.stateManager.state.frameCount % 4 === 0)) {
        this.particles.emitBurst(world.x, world.y, 2, 0.55);
      }
    }

    _handleCommand(cmd) {
      this.audio.unlock();
      if (cmd === 'togglePause') {
        this.togglePause();
        this.audio.playToggle(this.stateManager.phase === GamePhase.RUNNING);
      } else if (cmd === 'restart') {
        this.restart();
      } else if (cmd === 'toggleMute') {
        const muted = this.audio.toggleMute();
        this.stateManager.state.audioMuted = muted;
        if (!muted) {
          this.audio.playToggle(true);
        }
        this._syncHud();
      }
    }

    _assertDomReady() {
      if (!this._dom.shell || !this._dom.canvas) {
        throw new Error('Required DOM mount nodes (#game-shell, #game-canvas) were not found.');
      }
    }

    _bindUiEvents() {
      this._unbindUiEvents();
      const bindBtn = (el, handler) => {
        if (!el) return;
        el.addEventListener('click', handler);
        this._uiBindings.push({ el, type: 'click', handler });
      };

      bindBtn(this._dom.btnAudio, () => this._handleCommand('toggleMute'));
      bindBtn(this._dom.btnPause, () => this._handleCommand('togglePause'));
      bindBtn(this._dom.btnRestart, () => this._handleCommand('restart'));
      bindBtn(this._dom.btnOverlayResume, () => this._handleCommand('togglePause'));
      bindBtn(this._dom.btnOverlayRestart, () => this._handleCommand('restart'));
      bindBtn(this._dom.btnErrorRetry, () => this.init());

      this._boundVisibilityChange = () => {
        if (document.hidden && this.stateManager.phase === GamePhase.RUNNING) {
          this.pause();
        } else {
          this._lastTimestamp = performance.now();
        }
      };
      document.addEventListener('visibilitychange', this._boundVisibilityChange);
    }

    _unbindUiEvents() {
      for (let i = 0; i < this._uiBindings.length; i++) {
        const b = this._uiBindings[i];
        b.el.removeEventListener(b.type, b.handler);
      }
      this._uiBindings.length = 0;

      if (this._boundVisibilityChange) {
        document.removeEventListener('visibilitychange', this._boundVisibilityChange);
        this._boundVisibilityChange = null;
      }
    }

    _syncHud() {
      const state = this.stateManager.state;
      const phase = state.phase;

      if (this._dom.shell) {
        this._dom.shell.setAttribute('data-state', phase);
      }
      if (this._dom.statusReadout) {
        this._dom.statusReadout.textContent = phase.toUpperCase();
      }
      if (this._dom.chamberReadout) {
        this._dom.chamberReadout.textContent = `${state.chamber.code} // ${state.chamber.name}`;
      }
      if (this._dom.btnPause) {
        const isPaused = phase === GamePhase.PAUSED;
        this._dom.btnPause.setAttribute('aria-pressed', String(isPaused));
        const label = this._dom.btnPause.querySelector('.btn-label');
        if (label) {
          label.textContent = isPaused ? 'RESUME' : 'PAUSE';
        }
      }
      if (this._dom.btnAudio) {
        const muted = this.audio.isMuted;
        this._dom.btnAudio.setAttribute('aria-pressed', String(muted));
        const label = this._dom.btnAudio.querySelector('.btn-label');
        if (label) {
          label.textContent = muted ? 'AUDIO: OFF' : 'AUDIO: ON';
        }
      }
      if (this._dom.pauseOverlay) {
        this._dom.pauseOverlay.hidden = phase !== GamePhase.PAUSED;
      }
      if (this._dom.errorOverlay) {
        this._dom.errorOverlay.hidden = phase !== GamePhase.ERROR;
      }

      this._syncTelemetry();
    }

    _syncTelemetry() {
      const state = this.stateManager.state;
      if (this._dom.fpsReadout) {
        this._dom.fpsReadout.textContent = state.fps > 0 ? String(state.fps) : '--';
      }
      if (this._dom.resolutionReadout) {
        const vp = state.viewport;
        this._dom.resolutionReadout.textContent = `${vp.cssWidth}×${vp.cssHeight}@${vp.dpr}x`;
      }
      if (this._dom.phaseReadout) {
        this._dom.phaseReadout.textContent = `${state.optics.phaseDelta.toFixed(2)} rad`;
      }
    }

    _handleFatalError(err) {
      this._stopLoop();
      const message = err && err.message ? err.message : String(err);
      console.error('[G0692 Fatal Error]', err);
      this.audio.playError();
      this.stateManager.state.lastError = message;

      if (this.stateManager.phase !== GamePhase.ERROR) {
        try {
          this.stateManager.transition(GamePhase.ERROR, message);
        } catch (_) {
          this.stateManager.state.phase = GamePhase.ERROR;
        }
      }

      if (this._dom.errorMessage) {
        this._dom.errorMessage.textContent = message;
      }
      this._syncHud();
    }
  }

  /* ------------------------------------------------------------------------
     12. BOOTSTRAP ENTRYPOINT
     ------------------------------------------------------------------------ */
  function collectDomRefs() {
    return {
      shell: document.getElementById('game-shell'),
      canvas: document.getElementById('game-canvas'),
      statusReadout: document.getElementById('status-readout'),
      chamberReadout: document.getElementById('chamber-readout'),
      fpsReadout: document.getElementById('fps-readout'),
      resolutionReadout: document.getElementById('resolution-readout'),
      phaseReadout: document.getElementById('phase-readout'),
      btnAudio: document.getElementById('btn-audio'),
      btnPause: document.getElementById('btn-pause'),
      btnRestart: document.getElementById('btn-restart'),
      pauseOverlay: document.getElementById('pause-overlay'),
      btnOverlayResume: document.getElementById('btn-overlay-resume'),
      btnOverlayRestart: document.getElementById('btn-overlay-restart'),
      errorOverlay: document.getElementById('error-overlay'),
      errorMessage: document.getElementById('error-message'),
      btnErrorRetry: document.getElementById('btn-error-retry')
    };
  }

  function bootstrap() {
    const engine = new GameEngine(collectDomRefs());
    globalScope.IsotopeInterferometer = engine;
    engine.init();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
  } else {
    bootstrap();
  }
})(window);
