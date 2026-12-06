/* ==========================================================================
   G0692: ISOTOPE INTERFEROMETER
   Phase 02 — Premium Main Menu, Cyclotron Atmosphere & Interface System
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
      version: '0.2.0',
      phase: 2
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
      ambientTargetHigh: 48,
      ambientTargetBalanced: 26,
      ambientSpawnRate: 14,
      burstCount: 12
    }),
    facility: Object.freeze({
      starCapacity: 96,
      starCountHigh: 96,
      starCountBalanced: 44,
      cyclotronRadius: 235
    }),
    audio: Object.freeze({
      maxMasterGain: 0.20,
      baseFreqHz: 220
    }),
    storageKey: 'g0692_settings_v1',
    defaultSettings: Object.freeze({
      audioEnabled: true,
      masterVolume: 70,
      fxQuality: 'high',
      showGrid: true,
      reducedMotion: false
    })
  });

  /* ------------------------------------------------------------------------
     2. MATH & STORAGE HELPERS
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

  const SettingsStore = Object.freeze({
    load() {
      const defaults = { ...CONFIG.defaultSettings };
      try {
        if (!globalScope.localStorage) {
          return defaults;
        }
        const raw = globalScope.localStorage.getItem(CONFIG.storageKey);
        if (!raw) {
          return defaults;
        }
        const parsed = JSON.parse(raw);
        return {
          audioEnabled: typeof parsed.audioEnabled === 'boolean' ? parsed.audioEnabled : defaults.audioEnabled,
          masterVolume: typeof parsed.masterVolume === 'number'
            ? MathUtil.clamp(Math.round(parsed.masterVolume), 0, 100)
            : defaults.masterVolume,
          fxQuality: parsed.fxQuality === 'balanced' ? 'balanced' : 'high',
          showGrid: typeof parsed.showGrid === 'boolean' ? parsed.showGrid : defaults.showGrid,
          reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : defaults.reducedMotion
        };
      } catch (_) {
        return defaults;
      }
    },
    save(settings) {
      try {
        if (globalScope.localStorage) {
          globalScope.localStorage.setItem(CONFIG.storageKey, JSON.stringify(settings));
        }
      } catch (_) {
        // Storage may be restricted in private/sandboxed browsing modes
      }
    }
  });

  /* ------------------------------------------------------------------------
     3. STATE MANAGEMENT ARCHITECTURE
     ------------------------------------------------------------------------ */
  const GamePhase = Object.freeze({
    BOOT: 'boot',
    MENU: 'menu',
    READY: 'ready',
    RUNNING: 'running',
    PAUSED: 'paused',
    ERROR: 'error',
    DESTROYED: 'destroyed'
  });

  const VALID_TRANSITIONS = Object.freeze({
    [GamePhase.BOOT]: [GamePhase.MENU, GamePhase.READY, GamePhase.ERROR, GamePhase.DESTROYED],
    [GamePhase.MENU]: [GamePhase.RUNNING, GamePhase.READY, GamePhase.ERROR, GamePhase.DESTROYED],
    [GamePhase.READY]: [GamePhase.MENU, GamePhase.RUNNING, GamePhase.PAUSED, GamePhase.ERROR, GamePhase.DESTROYED],
    [GamePhase.RUNNING]: [GamePhase.MENU, GamePhase.PAUSED, GamePhase.READY, GamePhase.ERROR, GamePhase.DESTROYED],
    [GamePhase.PAUSED]: [GamePhase.MENU, GamePhase.RUNNING, GamePhase.READY, GamePhase.ERROR, GamePhase.DESTROYED],
    [GamePhase.ERROR]: [GamePhase.BOOT, GamePhase.MENU, GamePhase.READY, GamePhase.DESTROYED],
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
        activeMenuPanel: 'home',
        selectedChamberIndex: 0,
        elapsedTime: 0,
        frameCount: 0,
        fps: 0,
        frameTimeMs: 0,
        audioMuted: false,
        lastError: null,
        settings: SettingsStore.load(),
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
          cyclotronAngle: 0,
          parallaxX: 0,
          parallaxY: 0,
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

      const defs = [
        {
          id: 'chamber-00',
          code: 'CHAMBER 00',
          name: 'CALIBRATION BENCH',
          sector: 'SECTOR A · BASELINE',
          wavelengthNm: 488,
          apertureRadius: 118,
          refFreq: 1.65,
          sampleFreq: 2.05
        },
        {
          id: 'chamber-01',
          code: 'CHAMBER 01',
          name: 'HARMONIC CAVITY',
          sector: 'SECTOR A · MICHELSON',
          wavelengthNm: 532,
          apertureRadius: 126,
          refFreq: 1.85,
          sampleFreq: 2.35
        },
        {
          id: 'chamber-02',
          code: 'CHAMBER 02',
          name: 'VIOLET RESONANCE',
          sector: 'SECTOR B · PHASE LOCK',
          wavelengthNm: 405,
          apertureRadius: 114,
          refFreq: 2.15,
          sampleFreq: 1.55
        },
        {
          id: 'chamber-03',
          code: 'CHAMBER 03',
          name: 'ISOTOPE SPLIT',
          sector: 'SECTOR B · DUAL ARM',
          wavelengthNm: 594,
          apertureRadius: 132,
          refFreq: 1.45,
          sampleFreq: 2.25
        },
        {
          id: 'chamber-04',
          code: 'CHAMBER 04',
          name: 'DEEP CONTAINMENT',
          sector: 'SECTOR C · CYCLOTRON',
          wavelengthNm: 633,
          apertureRadius: 122,
          refFreq: 2.40,
          sampleFreq: 1.80
        },
        {
          id: 'chamber-05',
          code: 'CHAMBER 05',
          name: 'PHASE SINGULARITY',
          sector: 'SECTOR C · CORE',
          wavelengthNm: 450,
          apertureRadius: 138,
          refFreq: 2.65,
          sampleFreq: 3.15
        }
      ];

      return defs.map((d) => Object.freeze({
        id: d.id,
        code: d.code,
        name: d.name,
        sector: d.sector,
        benchRect: benchRect,
        emitterOrigin: Object.freeze({ x: w * 0.5, y: h * 0.5 }),
        apertureRadius: d.apertureRadius,
        opticalParams: Object.freeze({
          baseWavelengthNm: d.wavelengthNm,
          targetPhaseDelta: 0,
          referenceAngularFreq: d.refFreq,
          sampleAngularFreq: d.sampleFreq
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
      }));
    }

    init() {
      return this.loadChamber(0);
    }

    getCount() {
      return this._catalog.length;
    }

    getCatalog() {
      return this._catalog;
    }

    getActiveIndex() {
      return this._activeIndex;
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
      this._volume = 0.7;
      this._supported = Boolean(globalScope.AudioContext || globalScope.webkitAudioContext);
      this._lastHoverAt = 0;
    }

    get isMuted() {
      return this._muted;
    }

    get isSupported() {
      return this._supported;
    }

    _effectiveGain() {
      return this._muted ? 0 : CONFIG.audio.maxMasterGain * this._volume;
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
          this._masterGain.gain.value = this._effectiveGain();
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

    setVolume(normalized) {
      this._volume = MathUtil.clamp(normalized, 0, 1);
      if (this._masterGain && this._ctx) {
        this._masterGain.gain.setTargetAtTime(this._effectiveGain(), this._ctx.currentTime, 0.02);
      }
    }

    setMuted(muted) {
      this._muted = Boolean(muted);
      if (this._masterGain && this._ctx) {
        this._masterGain.gain.setTargetAtTime(this._effectiveGain(), this._ctx.currentTime, 0.02);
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
        // Non-fatal audio synthesis error
      }
    }

    playPulse() {
      this.playTone(CONFIG.audio.baseFreqHz * 2, 0.14, 'sine', 0.34);
      this.playTone(CONFIG.audio.baseFreqHz * 3, 0.18, 'triangle', 0.18);
    }

    playUiClick() {
      this.playTone(580, 0.06, 'triangle', 0.24);
      this.playTone(870, 0.08, 'sine', 0.14);
    }

    playUiHover() {
      const now = performance.now();
      if (now - this._lastHoverAt < 65) {
        return;
      }
      this._lastHoverAt = now;
      this.playTone(680, 0.035, 'sine', 0.09);
    }

    playToggle(active) {
      this.playTone(active ? 520 : 340, 0.09, 'triangle', 0.26);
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
          // Ignore close errors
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
      // Track pointer subtly over the menu stage as well for parallax & particle field
      bind(globalScope, 'pointermove', this._onGlobalPointerMove, { passive: true });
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

    _onGlobalPointerMove(event) {
      if (this._stateManager.phase === GamePhase.MENU) {
        this.pointer.active = true;
        this._updatePointerPosition(event);
      }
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

      if (code === 'Escape') {
        if (this._handlers.onCommand) {
          this._handlers.onCommand('escape');
        }
        return;
      }

      // Gameplay shortcuts apply only inside an active or paused chamber
      const phase = this._stateManager.phase;
      if (phase === GamePhase.RUNNING || phase === GamePhase.PAUSED) {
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
        }
      }

      if (code === 'KeyM') {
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
     8. PARTICLE & STARFIELD SYSTEM (Fixed-Size Object Pools)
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
          hueKind: 0,
          phaseOffset: 0
        };
      }

      // Pre-allocated subtle starfield pool for facility depth
      this._starCapacity = CONFIG.facility.starCapacity;
      this._stars = new Array(this._starCapacity);
      this._initStars();
    }

    _initStars() {
      const w = CONFIG.display.logicalWidth;
      const h = CONFIG.display.logicalHeight;
      for (let i = 0; i < this._starCapacity; i++) {
        const depth = 0.25 + (i % 4) * 0.22;
        this._stars[i] = {
          x: Math.random() * w,
          y: Math.random() * h,
          depth: depth,
          size: 0.7 + depth * 1.15,
          speedX: (6 + depth * 14) * (i % 2 === 0 ? 1 : -0.65),
          speedY: (3 + depth * 8) * (i % 3 === 0 ? -0.5 : 0.7),
          twinklePhase: Math.random() * Math.PI * 2,
          tint: i % 5 === 0 ? 1 : (i % 4 === 0 ? 2 : 0) // 0=starlight, 1=cyan, 2=violet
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

    get stars() {
      return this._stars;
    }

    seedAmbient(chamber, fxQuality) {
      const rect = chamber.benchRect;
      const targetLimit = fxQuality === 'balanced'
        ? CONFIG.particles.ambientTargetBalanced
        : CONFIG.particles.ambientTargetHigh;
      const target = Math.min(targetLimit, this._capacity);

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

    update(dt, chamber, pointer, fxQuality) {
      const w = CONFIG.display.logicalWidth;
      const h = CONFIG.display.logicalHeight;
      const starLimit = fxQuality === 'balanced'
        ? CONFIG.facility.starCountBalanced
        : CONFIG.facility.starCountHigh;

      for (let s = 0; s < starLimit; s++) {
        const star = this._stars[s];
        star.x += star.speedX * dt;
        star.y += star.speedY * dt;
        if (star.x < 0) star.x += w;
        else if (star.x > w) star.x -= w;
        if (star.y < 0) star.y += h;
        else if (star.y > h) star.y -= h;
      }

      const rect = chamber.benchRect;
      const minX = rect.x + 8;
      const maxX = rect.x + rect.width - 8;
      const minY = rect.y + 8;
      const maxY = rect.y + rect.height - 8;
      const ambientTarget = fxQuality === 'balanced'
        ? CONFIG.particles.ambientTargetBalanced
        : CONFIG.particles.ambientTargetHigh;

      if (this._activeCount < ambientTarget) {
        this._ambientTimer += dt * CONFIG.particles.ambientSpawnRate;
        while (this._ambientTimer >= 1 && this._activeCount < ambientTarget) {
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
      const params = chamber && chamber.opticalParams ? chamber.opticalParams : CONFIG.physics;
      const refFreq = params.referenceAngularFreq || CONFIG.physics.referenceAngularFreq;
      const sampleFreq = params.sampleAngularFreq || CONFIG.physics.sampleAngularFreq;

      optics.referencePhase = (optics.referencePhase + refFreq * dt) % (Math.PI * 2);
      optics.samplePhase = (optics.samplePhase + sampleFreq * dt) % (Math.PI * 2);
      optics.cyclotronAngle = (optics.cyclotronAngle + 0.24 * dt) % (Math.PI * 2);

      let delta = optics.samplePhase - optics.referencePhase;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      optics.phaseDelta = delta;
      optics.visibility = 0.5 + 0.5 * Math.cos(delta);

      // Smooth pointer parallax target for facility depth
      const targetPx = pointer && pointer.active
        ? ((pointer.worldX / CONFIG.display.logicalWidth) - 0.5) * 26
        : Math.sin(state.elapsedTime * 0.22) * 8;
      const targetPy = pointer && pointer.active
        ? ((pointer.worldY / CONFIG.display.logicalHeight) - 0.5) * 18
        : Math.cos(state.elapsedTime * 0.18) * 6;
      optics.parallaxX = MathUtil.lerp(optics.parallaxX, targetPx, 0.08);
      optics.parallaxY = MathUtil.lerp(optics.parallaxY, targetPy, 0.08);

      // Probe raycast only during active chamber gameplay
      if (state.phase === GamePhase.RUNNING && pointer && pointer.active && chamber) {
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
     10. RENDERING SYSTEM (HiDPI-Aware, Cyclotron Menu & Chamber Presentation)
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
      const isMenu = state.phase === GamePhase.MENU || state.phase === GamePhase.BOOT;

      ctx.save();
      ctx.setTransform(vp.dpr, 0, 0, vp.dpr, 0, 0);

      // 1. Full-bleed Deep Navy Facility Backdrop
      this._drawBackdrop(ctx, vp.cssWidth, vp.cssHeight, state);

      // 2. Transform into Centered 1280x720 Logical Facility Space
      ctx.translate(vp.offsetX, vp.offsetY);
      ctx.scale(vp.scale, vp.scale);

      // 3. Subtle Moving Parallax Starfield
      this._drawStarfield(ctx, state, particles);

      if (isMenu) {
        // Phase 02 Cinematic Facility Cyclotron Background
        this._drawMenuFacilityScene(ctx, state, chamber, particles);
      } else {
        // Active Optical Chamber View
        this._drawOpticalBenchFrame(ctx, chamber);
        if (state.settings.showGrid) {
          this._drawCalibrationGrid(ctx, chamber);
        }
        this._drawInterferometerCore(ctx, state, chamber);
        this._drawParticles(ctx, state, particles);
        this._drawPointerProbe(ctx, state, chamber, pointer);
        this._drawBenchCornerTelemetry(ctx, state, chamber);
      }

      ctx.restore();
    }

    _drawBackdrop(ctx, width, height, state) {
      const pulse = 0.04 * Math.sin(state.elapsedTime * 0.9);
      const grad = ctx.createRadialGradient(
        width * 0.54,
        height * 0.5,
        Math.min(width, height) * 0.04,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.8
      );
      grad.addColorStop(0, `rgba(18, 34, 74, ${0.95 + pulse})`);
      grad.addColorStop(0.5, CONFIG.palette.bgNavy);
      grad.addColorStop(1, CONFIG.palette.bgVoid);

      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, width, height);
    }

    _drawStarfield(ctx, state, particles) {
      const stars = particles.stars;
      const limit = state.settings.fxQuality === 'balanced'
        ? CONFIG.facility.starCountBalanced
        : CONFIG.facility.starCountHigh;
      const px = state.optics.parallaxX;
      const py = state.optics.parallaxY;
      const w = CONFIG.display.logicalWidth;
      const h = CONFIG.display.logicalHeight;
      const t = state.elapsedTime;

      ctx.save();
      for (let i = 0; i < limit; i++) {
        const s = stars[i];
        let sx = (s.x - px * s.depth) % w;
        let sy = (s.y - py * s.depth) % h;
        if (sx < 0) sx += w;
        if (sy < 0) sy += h;

        const twinkle = 0.45 + 0.55 * Math.sin(t * 1.8 + s.twinklePhase);
        const alpha = (0.2 + s.depth * 0.48) * twinkle;

        if (s.tint === 1) {
          ctx.fillStyle = `rgba(0, 240, 255, ${alpha})`;
        } else if (s.tint === 2) {
          ctx.fillStyle = `rgba(199, 125, 255, ${alpha})`;
        } else {
          ctx.fillStyle = `rgba(220, 232, 255, ${alpha})`;
        }

        ctx.beginPath();
        ctx.arc(sx, sy, s.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawMenuFacilityScene(ctx, state, chamber, particles) {
      const t = state.elapsedTime;
      const optics = state.optics;
      const cx = CONFIG.display.logicalWidth * 0.5 - optics.parallaxX * 0.35;
      const cy = CONFIG.display.logicalHeight * 0.5 - optics.parallaxY * 0.35;
      const radius = CONFIG.facility.cyclotronRadius;
      const isHighFx = state.settings.fxQuality !== 'balanced';

      // Subtle architectural facility grid lines in deep background
      ctx.save();
      ctx.strokeStyle = 'rgba(51, 69, 107, 0.14)';
      ctx.lineWidth = 1;
      for (let x = 80; x < CONFIG.display.logicalWidth; x += 120) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, CONFIG.display.logicalHeight);
        ctx.stroke();
      }
      for (let y = 60; y < CONFIG.display.logicalHeight; y += 120) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(CONFIG.display.logicalWidth, y);
        ctx.stroke();
      }
      ctx.restore();

      // Atmospheric containment glow bloom
      ctx.save();
      const bloomGrad = ctx.createRadialGradient(cx, cy, 24, cx, cy, radius * 1.9);
      bloomGrad.addColorStop(0, `rgba(0, 240, 255, ${0.18 + 0.08 * optics.visibility})`);
      bloomGrad.addColorStop(0.45, 'rgba(157, 78, 221, 0.11)');
      bloomGrad.addColorStop(1, 'rgba(4, 7, 18, 0)');
      ctx.fillStyle = bloomGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, radius * 1.9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Energy feed conduits & traveling pulses entering cyclotron poles
      this._drawEnergyStreams(ctx, cx, cy, radius, t, isHighFx);

      // Animated multi-ring Cyclotron Containment Assembly
      this._drawCyclotronRing(ctx, cx, cy, radius, optics, t, isHighFx);

      // Ambient and pointer-perturbed energy particles
      this._drawParticles(ctx, state, particles);
    }

    _drawEnergyStreams(ctx, cx, cy, radius, t, isHighFx) {
      const angles = [0.22, Math.PI - 0.22, Math.PI + 0.22, -0.22];
      const streamCount = isHighFx ? angles.length : 2;

      ctx.save();
      for (let i = 0; i < streamCount; i++) {
        const a = angles[i];
        const startX = cx + Math.cos(a) * 680;
        const startY = cy + Math.sin(a) * 440;
        const endX = cx + Math.cos(a) * (radius * 0.94);
        const endY = cy + Math.sin(a) * (radius * 0.94);
        const ctrlX = cx + Math.cos(a + (i % 2 === 0 ? 0.32 : -0.32)) * (radius * 1.75);
        const ctrlY = cy + Math.sin(a + (i % 2 === 0 ? 0.32 : -0.32)) * (radius * 1.55);

        const isCyan = i % 2 === 0;
        ctx.strokeStyle = isCyan ? 'rgba(0, 240, 255, 0.16)' : 'rgba(199, 125, 255, 0.16)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(startX, startY);
        ctx.quadraticCurveTo(ctrlX, ctrlY, endX, endY);
        ctx.stroke();

        // Traveling energy packet along quadratic Bezier curve
        const u = (t * 0.42 + i * 0.27) % 1;
        const inv = 1 - u;
        const px = inv * inv * startX + 2 * inv * u * ctrlX + u * u * endX;
        const py = inv * inv * startY + 2 * inv * u * ctrlY + u * u * endY;

        ctx.fillStyle = isCyan ? CONFIG.palette.cyanCore : CONFIG.palette.violetBright;
        ctx.beginPath();
        ctx.arc(px, py, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    _drawCyclotronRing(ctx, cx, cy, radius, optics, t, isHighFx) {
      ctx.save();

      // 1. Outer Metallic Stator Ring
      ctx.strokeStyle = 'rgba(34, 49, 84, 0.9)';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(111, 132, 173, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, radius + 9, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(cx, cy, radius - 9, 0, Math.PI * 2);
      ctx.stroke();

      // 2. Rotating Containment Magnet Coils
      const coilCount = isHighFx ? 24 : 16;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(optics.cyclotronAngle);
      for (let i = 0; i < coilCount; i++) {
        const a = (i / coilCount) * Math.PI * 2;
        ctx.save();
        ctx.rotate(a);
        ctx.fillStyle = i % 3 === 0 ? 'rgba(0, 240, 255, 0.55)' : 'rgba(65, 88, 136, 0.8)';
        ctx.fillRect(radius - 13, -3, 26, 6);
        ctx.restore();
      }
      ctx.restore();

      // 3. Counter-rotating Phase Vernier Ring
      const midR = radius - 34;
      ctx.strokeStyle = 'rgba(51, 69, 107, 0.65)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, midR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = CONFIG.palette.cyanCore;
      ctx.lineWidth = 3;
      for (let s = 0; s < 3; s++) {
        const startA = -optics.cyclotronAngle * 1.7 + s * (Math.PI * 2 / 3);
        ctx.beginPath();
        ctx.arc(cx, cy, midR, startA, startA + 0.72);
        ctx.stroke();
      }

      // 4. Inner Magnetic Confinement Plasma Ribbons
      const innerR = radius - 66;
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.45)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR, optics.referencePhase, optics.referencePhase + Math.PI * 1.15);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(199, 125, 255, 0.48)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(cx, cy, innerR - 12, -optics.samplePhase, -optics.samplePhase + Math.PI * 1.05);
      ctx.stroke();

      // Orbital containment sparks circulating inside the torus
      const sparkCount = isHighFx ? 6 : 3;
      for (let k = 0; k < sparkCount; k++) {
        const sa = t * (k % 2 === 0 ? 1.15 : -0.9) + (k * Math.PI * 2) / sparkCount;
        const sr = k % 2 === 0 ? innerR : innerR - 12;
        const sx = cx + Math.cos(sa) * sr;
        const sy = cy + Math.sin(sa) * sr;
        ctx.fillStyle = k % 2 === 0 ? CONFIG.palette.cyanCore : CONFIG.palette.violetBright;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // 5. Central Optical Interference Core
      const coreR = innerR - 38;
      ctx.strokeStyle = 'rgba(111, 132, 173, 0.35)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, coreR, 0, Math.PI * 2);
      ctx.stroke();

      // Harmonic wave inside core
      const samples = 56;
      ctx.strokeStyle = 'rgba(0, 240, 255, 0.75)';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      for (let i = 0; i <= samples; i++) {
        const norm = (i / samples) * 2 - 1;
        const wx = cx + norm * (coreR - 16);
        const env = Math.cos(norm * Math.PI * 0.5);
        const wy = cy + (
          Math.sin(norm * Math.PI * 3 + optics.referencePhase * 2) +
          Math.sin(norm * Math.PI * 3 + optics.samplePhase * 2)
        ) * 14 * env;
        if (i === 0) ctx.moveTo(wx, wy);
        else ctx.lineTo(wx, wy);
      }
      ctx.stroke();

      // Central 45-degree beam splitter diamond
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI * 0.25);
      ctx.fillStyle = 'rgba(11, 18, 38, 0.9)';
      ctx.strokeStyle = CONFIG.palette.cyanCore;
      ctx.lineWidth = 1.5;
      ctx.fillRect(-18, -18, 36, 36);
      ctx.strokeRect(-18, -18, 36, 36);
      ctx.beginPath();
      ctx.moveTo(-18, 18);
      ctx.lineTo(18, -18);
      ctx.strokeStyle = CONFIG.palette.violetBright;
      ctx.stroke();
      ctx.restore();

      ctx.restore();
    }

    _drawOpticalBenchFrame(ctx, chamber) {
      const r = chamber.benchRect;
      const cut = 18;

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

      ctx.strokeStyle = 'rgba(111, 132, 173, 0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(r.x + 8, r.y + 8, r.width - 16, r.height - 16);

      const bLen = 22;
      ctx.lineWidth = 2;
      ctx.strokeStyle = CONFIG.palette.cyanCore;
      this._strokeCornerBracket(ctx, r.x - 4, r.y - 4, bLen, 1, 1);
      this._strokeCornerBracket(ctx, r.x + r.width + 4, r.y + r.height + 4, bLen, -1, -1);

      ctx.strokeStyle = CONFIG.palette.violetBright;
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

      const haloRadius = baseR * (1.35 + 0.12 * optics.visibility);
      const haloGrad = ctx.createRadialGradient(cx, cy, 12, cx, cy, haloRadius);
      haloGrad.addColorStop(0, `rgba(0, 240, 255, ${0.14 + 0.12 * optics.visibility})`);
      haloGrad.addColorStop(0.55, 'rgba(157, 78, 221, 0.08)');
      haloGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = haloGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, haloRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = CONFIG.palette.metalBevel;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = CONFIG.palette.cyanCore;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR - 10, optics.referencePhase, optics.referencePhase + Math.PI * 0.72);
      ctx.stroke();

      ctx.strokeStyle = CONFIG.palette.violetBright;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, baseR - 20, -optics.samplePhase, -optics.samplePhase + Math.PI * 0.65);
      ctx.stroke();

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

      if (hit) {
        ctx.strokeStyle = 'rgba(0, 240, 255, 0.18)';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 6]);
        ctx.beginPath();
        ctx.moveTo(chamber.emitterOrigin.x, chamber.emitterOrigin.y);
        ctx.lineTo(hit.point.x, hit.point.y);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = CONFIG.palette.violetBright;
        ctx.beginPath();
        ctx.arc(hit.point.x, hit.point.y, 3.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.strokeStyle = pointer.down ? CONFIG.palette.violetBright : CONFIG.palette.cyanCore;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(px, py, pointer.down ? 11 : 14, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = CONFIG.palette.cyanCore;
      ctx.beginPath();
      ctx.arc(px, py, 2.2, 0, Math.PI * 2);
      ctx.fill();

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
        `SYS ${CONFIG.meta.id} v${CONFIG.meta.version} · ${chamber.sector}`,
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
     11. CORE GAME ENGINE (Loop, Menu Flow, Settings, Lifecycle, HUD Binding)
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
        this._syncChamberState(chamber, 0);

        this.renderer.init(() => this._syncHud());
        this.input.init({
          onPointerAction: (kind, world) => this._handlePointerAction(kind, world),
          onCommand: (cmd) => this._handleCommand(cmd)
        });

        this._applyLoadedSettings();
        this._populateLevelGrid();
        this._bindUiEvents();

        this.particles.clear();
        this.particles.seedAmbient(chamber, this.stateManager.state.settings.fxQuality);
        this.physics.reset();

        this.stateManager.state.activeMenuPanel = 'home';
        this.stateManager.transition(GamePhase.MENU, 'main menu ready');
        this._initialized = true;
        this._syncHud();
        this._startLoop();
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
      if (this.stateManager.phase === GamePhase.MENU) {
        this.startGame(this.stateManager.state.selectedChamberIndex);
        return;
      }
      if (this.stateManager.phase === GamePhase.READY || this.stateManager.phase === GamePhase.PAUSED) {
        this.stateManager.transition(GamePhase.RUNNING, 'loop started');
      }
      this._startLoop();
      this._syncHud();
    }

    startGame(chamberIndex) {
      try {
        this.audio.unlock();
        const idx = typeof chamberIndex === 'number'
          ? chamberIndex
          : this.stateManager.state.selectedChamberIndex;

        const chamber = this.levels.loadChamber(idx);
        this._syncChamberState(chamber, idx);

        this.physics.reset();
        this.particles.clear();
        this.particles.seedAmbient(chamber, this.stateManager.state.settings.fxQuality);
        this.input.reset();
        this.stateManager.resetSimulationState();
        this.stateManager.state.activeMenuPanel = 'home';

        if (this.stateManager.phase !== GamePhase.RUNNING) {
          this.stateManager.transition(GamePhase.RUNNING, 'chamber launched');
        }

        this.audio.playRestart();
        this._startLoop();
        this._syncHud();
        this._populateLevelGrid();
      } catch (err) {
        this._handleFatalError(err);
      }
    }

    enterMainMenu() {
      if (this.stateManager.phase === GamePhase.ERROR) {
        return;
      }
      this.audio.unlock();
      this.audio.playUiClick();
      this.stateManager.state.activeMenuPanel = 'home';
      if (this.stateManager.phase !== GamePhase.MENU) {
        this.stateManager.transition(GamePhase.MENU, 'return to menu');
      }
      this._startLoop();
      this._syncHud();
    }

    openMenuPanel(panelName) {
      const valid = ['levels', 'howto', 'settings', 'credits'];
      if (!valid.includes(panelName)) {
        return;
      }
      this.audio.unlock();
      this.audio.playUiClick();
      this.stateManager.state.activeMenuPanel = panelName;
      if (panelName === 'levels') {
        this._populateLevelGrid();
      }
      this._syncMenuPanels();
    }

    closeMenuPanel() {
      if (this.stateManager.state.activeMenuPanel === 'home') {
        return;
      }
      this.audio.unlock();
      this.audio.playUiClick();
      this.stateManager.state.activeMenuPanel = 'home';
      this._syncMenuPanels();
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
      this.stateManager.transition(GamePhase.RUNNING, 'resumed');
      this._startLoop();
      this._syncHud();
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
        this.particles.seedAmbient(chamber, this.stateManager.state.settings.fxQuality);
        this.input.reset();
        this.stateManager.resetSimulationState();

        if (this.stateManager.phase === GamePhase.ERROR) {
          this.stateManager.transition(GamePhase.RUNNING, 'recovered');
        } else if (this.stateManager.phase === GamePhase.PAUSED || this.stateManager.phase === GamePhase.READY) {
          this.stateManager.transition(GamePhase.RUNNING, 'restarted');
        }

        this._startLoop();
        this._syncHud();
      } catch (err) {
        this._handleFatalError(err);
      }
    }

    applySettings(partial) {
      const next = {
        ...this.stateManager.state.settings,
        ...partial
      };
      this.stateManager.state.settings = next;
      SettingsStore.save(next);
      this._applyLoadedSettings();
      this._syncHud();
    }

    resetSettings() {
      this.applySettings({ ...CONFIG.defaultSettings });
      this.audio.playToggle(true);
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

    _startLoop() {
      if (this._isLoopActive || this._rafId !== null) {
        // Prevent duplicate requestAnimationFrame loops
        return;
      }
      this._isLoopActive = true;
      this._lastTimestamp = performance.now();
      this._fpsTimerMs = 0;
      this._fpsFrames = 0;
      this._telemetryTimerMs = 0;
      this._rafId = globalScope.requestAnimationFrame((ts) => this._loop(ts));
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
      const phase = this.stateManager.phase;
      const shouldRun = phase === GamePhase.RUNNING || phase === GamePhase.MENU;
      if (!this._isLoopActive || !shouldRun) {
        return;
      }

      try {
        const rawDeltaMs = Math.max(0, timestamp - this._lastTimestamp);
        this._lastTimestamp = timestamp;

        const dt = Math.min(rawDeltaMs / 1000, CONFIG.timing.maxDeltaTime);
        this.stateManager.state.frameTimeMs = rawDeltaMs;
        this.stateManager.state.frameCount++;

        this.update(dt);
        this.render();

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

        if (this._isLoopActive) {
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
      const fxQuality = this.stateManager.state.settings.fxQuality;
      this.physics.update(dt, this.stateManager.state, chamber, this.input.pointer);
      this.particles.update(dt, chamber, this.input.pointer, fxQuality);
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

    _syncChamberState(chamber, index) {
      this.stateManager.state.selectedChamberIndex = index;
      this.stateManager.state.chamber = {
        index: index,
        id: chamber.id,
        code: chamber.code,
        name: chamber.name
      };
    }

    _applyLoadedSettings() {
      const s = this.stateManager.state.settings;
      this.audio.setVolume(s.masterVolume / 100);
      this.audio.setMuted(!s.audioEnabled);
      this.stateManager.state.audioMuted = !s.audioEnabled;

      if (this._dom.shell) {
        this._dom.shell.setAttribute('data-fx', s.fxQuality);
        this._dom.shell.setAttribute('data-motion', s.reducedMotion ? 'reduced' : 'full');
      }
      this._syncSettingsControls();
    }

    _handlePointerAction(kind, world) {
      this.audio.unlock();
      const phase = this.stateManager.phase;
      if (phase !== GamePhase.RUNNING && phase !== GamePhase.MENU) {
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
      const phase = this.stateManager.phase;

      if (cmd === 'escape') {
        if (phase === GamePhase.MENU) {
          this.closeMenuPanel();
        } else if (phase === GamePhase.RUNNING) {
          this.pause();
        } else if (phase === GamePhase.PAUSED) {
          this.resume();
        }
        return;
      }

      if (cmd === 'togglePause') {
        this.togglePause();
        this.audio.playToggle(this.stateManager.phase === GamePhase.RUNNING);
      } else if (cmd === 'restart') {
        this.restart();
      } else if (cmd === 'toggleMute') {
        const nextEnabled = !this.stateManager.state.settings.audioEnabled;
        this.applySettings({ audioEnabled: nextEnabled });
        if (nextEnabled) {
          this.audio.playToggle(true);
        }
      }
    }

    _assertDomReady() {
      if (!this._dom.shell || !this._dom.canvas) {
        throw new Error('Required DOM mount nodes (#game-shell, #game-canvas) were not found.');
      }
    }

    _populateLevelGrid() {
      const grid = this._dom.levelGrid;
      if (!grid) {
        return;
      }
      const catalog = this.levels.getCatalog();
      const selectedIdx = this.stateManager.state.selectedChamberIndex;
      grid.innerHTML = '';

      for (let i = 0; i < catalog.length; i++) {
        const ch = catalog[i];
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'level-card' + (i === selectedIdx ? ' is-selected' : '');
        btn.setAttribute('role', 'listitem');
        btn.setAttribute('data-chamber-index', String(i));

        const codeEl = document.createElement('span');
        codeEl.className = 'level-card-code';
        codeEl.textContent = `${ch.code} · ${ch.sector}`;

        const nameEl = document.createElement('span');
        nameEl.className = 'level-card-name';
        nameEl.textContent = ch.name;

        const metaEl = document.createElement('span');
        metaEl.className = 'level-card-meta';
        metaEl.textContent = `λ ${ch.opticalParams.baseWavelengthNm} nm · APERTURE ${ch.apertureRadius}px`;

        const actionEl = document.createElement('span');
        actionEl.className = 'level-card-action';
        actionEl.textContent = i === selectedIdx ? 'SELECTED · CLICK TO LAUNCH ›' : 'INITIALIZE CHAMBER ›';

        btn.appendChild(codeEl);
        btn.appendChild(nameEl);
        btn.appendChild(metaEl);
        btn.appendChild(actionEl);

        btn.addEventListener('click', () => {
          this.startGame(i);
        });
        btn.addEventListener('pointerenter', () => {
          this.audio.playUiHover();
        });

        grid.appendChild(btn);
      }
    }

    _bindUiEvents() {
      this._unbindUiEvents();
      const bind = (el, type, handler) => {
        if (!el) return;
        el.addEventListener(type, handler);
        this._uiBindings.push({ el, type, handler });
      };

      // Gameplay HUD & Pause / Error Overlays
      bind(this._dom.btnMenu, 'click', () => this.enterMainMenu());
      bind(this._dom.btnAudio, 'click', () => this._handleCommand('toggleMute'));
      bind(this._dom.btnPause, 'click', () => this._handleCommand('togglePause'));
      bind(this._dom.btnRestart, 'click', () => this._handleCommand('restart'));
      bind(this._dom.btnOverlayResume, 'click', () => this._handleCommand('togglePause'));
      bind(this._dom.btnOverlayRestart, 'click', () => this._handleCommand('restart'));
      bind(this._dom.btnOverlayMenu, 'click', () => this.enterMainMenu());
      bind(this._dom.btnErrorRetry, 'click', () => this.init());

      // Main Menu Navigation
      bind(this._dom.btnMenuStart, 'click', () => this.startGame());
      bind(this._dom.btnMenuLevels, 'click', () => this.openMenuPanel('levels'));
      bind(this._dom.btnMenuHowto, 'click', () => this.openMenuPanel('howto'));
      bind(this._dom.btnMenuSettings, 'click', () => this.openMenuPanel('settings'));
      bind(this._dom.btnMenuCredits, 'click', () => this.openMenuPanel('credits'));

      // Hover sound feedback on primary menu buttons
      const menuBtns = [
        this._dom.btnMenuStart,
        this._dom.btnMenuLevels,
        this._dom.btnMenuHowto,
        this._dom.btnMenuSettings,
        this._dom.btnMenuCredits
      ];
      for (let i = 0; i < menuBtns.length; i++) {
        bind(menuBtns[i], 'pointerenter', () => this.audio.playUiHover());
      }

      // Sub-panel Close Buttons & Backdrop click
      if (this._dom.closePanelButtons) {
        for (let i = 0; i < this._dom.closePanelButtons.length; i++) {
          bind(this._dom.closePanelButtons[i], 'click', () => this.closeMenuPanel());
        }
      }
      bind(this._dom.subpanelBackdrop, 'click', (e) => {
        if (e.target === this._dom.subpanelBackdrop) {
          this.closeMenuPanel();
        }
      });

      // Settings Controls
      bind(this._dom.settingAudioToggle, 'click', () => {
        this.audio.unlock();
        const next = !this.stateManager.state.settings.audioEnabled;
        this.applySettings({ audioEnabled: next });
        if (next) this.audio.playToggle(true);
      });
      bind(this._dom.settingVolume, 'input', (e) => {
        this.audio.unlock();
        const val = Number(e.target.value);
        this.applySettings({ masterVolume: val });
      });
      bind(this._dom.settingFxQuality, 'change', (e) => {
        this.audio.unlock();
        this.audio.playUiClick();
        this.applySettings({ fxQuality: e.target.value === 'balanced' ? 'balanced' : 'high' });
      });
      bind(this._dom.settingGridToggle, 'click', () => {
        this.audio.unlock();
        this.audio.playUiClick();
        this.applySettings({ showGrid: !this.stateManager.state.settings.showGrid });
      });
      bind(this._dom.settingMotionToggle, 'click', () => {
        this.audio.unlock();
        this.audio.playUiClick();
        this.applySettings({ reducedMotion: !this.stateManager.state.settings.reducedMotion });
      });
      bind(this._dom.btnSettingsReset, 'click', () => {
        this.audio.unlock();
        this.resetSettings();
      });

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
      if (this._dom.startChamberSub) {
        this._dom.startChamberSub.textContent = `LAUNCH ${state.chamber.code} // ${state.chamber.name}`;
      }
      if (this._dom.menuAudioBadge) {
        this._dom.menuAudioBadge.textContent = this.audio.isMuted ? 'AUDIO: MUTED' : 'AUDIO: ACTIVE';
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
      if (this._dom.mainMenuOverlay) {
        this._dom.mainMenuOverlay.hidden = phase !== GamePhase.MENU;
      }
      if (this._dom.pauseOverlay) {
        this._dom.pauseOverlay.hidden = phase !== GamePhase.PAUSED;
      }
      if (this._dom.errorOverlay) {
        this._dom.errorOverlay.hidden = phase !== GamePhase.ERROR;
      }

      this._syncMenuPanels();
      this._syncSettingsControls();
      this._syncTelemetry();
    }

    _syncMenuPanels() {
      const panel = this.stateManager.state.activeMenuPanel;
      const inSubpanel = panel !== 'home';

      if (this._dom.menuHome) {
        this._dom.menuHome.hidden = inSubpanel;
      }
      if (this._dom.subpanelBackdrop) {
        this._dom.subpanelBackdrop.hidden = !inSubpanel;
      }
      if (this._dom.panelLevels) {
        this._dom.panelLevels.hidden = panel !== 'levels';
      }
      if (this._dom.panelHowto) {
        this._dom.panelHowto.hidden = panel !== 'howto';
      }
      if (this._dom.panelSettings) {
        this._dom.panelSettings.hidden = panel !== 'settings';
      }
      if (this._dom.panelCredits) {
        this._dom.panelCredits.hidden = panel !== 'credits';
      }
    }

    _syncSettingsControls() {
      const s = this.stateManager.state.settings;
      if (this._dom.settingAudioToggle) {
        this._dom.settingAudioToggle.setAttribute('aria-pressed', String(s.audioEnabled));
        this._dom.settingAudioToggle.textContent = s.audioEnabled ? 'ENABLED' : 'MUTED';
      }
      if (this._dom.settingVolume) {
        this._dom.settingVolume.value = String(s.masterVolume);
      }
      if (this._dom.settingVolumeValue) {
        this._dom.settingVolumeValue.textContent = `${s.masterVolume}%`;
      }
      if (this._dom.settingFxQuality) {
        this._dom.settingFxQuality.value = s.fxQuality;
      }
      if (this._dom.settingGridToggle) {
        this._dom.settingGridToggle.setAttribute('aria-pressed', String(s.showGrid));
        this._dom.settingGridToggle.textContent = s.showGrid ? 'VISIBLE' : 'HIDDEN';
      }
      if (this._dom.settingMotionToggle) {
        this._dom.settingMotionToggle.setAttribute('aria-pressed', String(s.reducedMotion));
        this._dom.settingMotionToggle.textContent = s.reducedMotion ? 'ON' : 'OFF';
      }
    }

    _syncTelemetry() {
      const state = this.stateManager.state;
      if (this._dom.fpsReadout) {
        this._dom.fpsReadout.textContent = state.fps > 0 ? String(state.fps) : '--';
      }
      if (this._dom.menuFpsChip) {
        this._dom.menuFpsChip.textContent = state.fps > 0 ? `${state.fps} HZ` : 'SYNC';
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
      btnMenu: document.getElementById('btn-menu'),
      btnAudio: document.getElementById('btn-audio'),
      btnPause: document.getElementById('btn-pause'),
      btnRestart: document.getElementById('btn-restart'),
      mainMenuOverlay: document.getElementById('main-menu-overlay'),
      menuHome: document.getElementById('menu-home'),
      menuFpsChip: document.getElementById('menu-fps-chip'),
      menuAudioBadge: document.getElementById('menu-audio-badge'),
      startChamberSub: document.getElementById('start-chamber-sub'),
      btnMenuStart: document.getElementById('btn-menu-start'),
      btnMenuLevels: document.getElementById('btn-menu-levels'),
      btnMenuHowto: document.getElementById('btn-menu-howto'),
      btnMenuSettings: document.getElementById('btn-menu-settings'),
      btnMenuCredits: document.getElementById('btn-menu-credits'),
      subpanelBackdrop: document.getElementById('menu-subpanel-backdrop'),
      panelLevels: document.getElementById('menu-panel-levels'),
      panelHowto: document.getElementById('menu-panel-howto'),
      panelSettings: document.getElementById('menu-panel-settings'),
      panelCredits: document.getElementById('menu-panel-credits'),
      levelGrid: document.getElementById('level-grid'),
      closePanelButtons: document.querySelectorAll('[data-close-panel]'),
      settingAudioToggle: document.getElementById('setting-audio-toggle'),
      settingVolume: document.getElementById('setting-volume'),
      settingVolumeValue: document.getElementById('setting-volume-value'),
      settingFxQuality: document.getElementById('setting-fx-quality'),
      settingGridToggle: document.getElementById('setting-grid-toggle'),
      settingMotionToggle: document.getElementById('setting-motion-toggle'),
      btnSettingsReset: document.getElementById('btn-settings-reset'),
      pauseOverlay: document.getElementById('pause-overlay'),
      btnOverlayResume: document.getElementById('btn-overlay-resume'),
      btnOverlayRestart: document.getElementById('btn-overlay-restart'),
      btnOverlayMenu: document.getElementById('btn-overlay-menu'),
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
