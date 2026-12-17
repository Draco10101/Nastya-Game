import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SoundEngine } from './audio';
import {
  createDefaultSave,
  getBladeWidth,
  getMaxSpeed,
  GRID_N,
  HALF_WORLD,
  SHOP_ZONE,
  WORLD_SIZE,
} from './config';
import {
  canAffordAnyUpgrade,
  CELL_BLOCKED,
  CELL_CLEARED,
  CELL_DEEP_SNOW,
  cellIndex,
  createSimState,
  damp,
  extractSaveData,
  purchaseUpgrade,
  resetShift,
  selectOrBuyPaint,
  stepSimulation,
} from './simulation';
import { createProceduralTextures } from './textures';
import { createPlowTruck } from './truck';
import type {
  GamePhase,
  HudSnapshot,
  InputState,
  PaintId,
  PauseReason,
  SaveData,
  SimState,
  UpgradeId,
} from './types';
import { createTownWorld } from './world';

export interface LiveMeterRefs {
  comboWrap: HTMLElement | null;
  comboBar: HTMLElement | null;
  boostBar: HTMLElement | null;
  speedText: HTMLElement | null;
  minimapCanvas: HTMLCanvasElement | null;
}

export interface EngineCallbacks {
  onHudChange: (snapshot: HudSnapshot) => void;
  onSaveChange: (save: SaveData) => void;
  onContextLost?: (lost: boolean) => void;
}

export interface TouchControls {
  left: boolean;
  right: boolean;
  gas: boolean;
  reverse: boolean;
  drift: boolean;
  boost: boolean;
}

// Scratch vectors for camera damping (zero per-frame allocations)
const _camTarget = new THREE.Vector3();
const _desiredTarget = new THREE.Vector3();
const _isoOffset = new THREE.Vector3(40, 32, 40);

function detectSoftwareWebGL(): boolean {
  try {
    const probe = document.createElement('canvas');
    const gl = probe.getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class GameEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private meters: LiveMeterRefs;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.OrthographicCamera;
  private envTex: THREE.Texture;
  private isSoftwareGl: boolean;

  private textures: ReturnType<typeof createProceduralTextures>;
  private world: ReturnType<typeof createTownWorld>;
  private truckRig: ReturnType<typeof createPlowTruck>;
  private sound: SoundEngine;
  private state: SimState;

  private phase: GamePhase = 'title';
  private pauseReason: PauseReason = 'menu';
  private hasSavedProgress: boolean;

  private heldKeys = new Set<string>();
  private touch: TouchControls = {
    left: false,
    right: false,
    gas: false,
    reverse: false,
    drift: false,
    boost: false,
  };
  private hornQueued = false;

  private frameId = 0;
  private lastTimestamp = 0;
  private titleTime = 0;
  private trauma = 0;
  private frustumSize = 27;
  private baseFrustum = 27;
  private hudEmitTimer = 0;
  private minimapTimer = 0;
  private minimapReady = false;
  private driftTrailTimer = 0;
  private toast: { id: number; text: string; tone: 'gold' | 'info' | 'warm'; expiresAt: number } | null = null;
  private toastSeq = 0;
  private disposed = false;
  private contextLost = false;
  private resizeObserver: ResizeObserver;

  constructor(
    container: HTMLElement,
    initialSave: SaveData,
    autostart: boolean,
    meters: LiveMeterRefs,
    callbacks: EngineCallbacks,
  ) {
    this.container = container;
    this.meters = meters;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();
    this.hasSavedProgress =
      initialSave.day > 1 ||
      initialSave.cash > 0 ||
      initialSave.upgrades.blade > 1 ||
      initialSave.upgrades.engine > 1 ||
      initialSave.upgrades.tires > 1 ||
      initialSave.upgrades.salt > 1;

    this.sound = new SoundEngine();
    this.state = createSimState(initialSave);

    // Renderer configured per software-WebGL + ACES PBR standards
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.98;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('data-testid', 'game-canvas');
    this.renderer.domElement.tabIndex = 0;

    container.innerHTML = '';
    container.appendChild(this.renderer.domElement);

    // Scene with warm-cool alpine horizon mist matching fog
    this.scene = new THREE.Scene();
    const horizonHex = 0xc5daf0;
    this.scene.background = new THREE.Color(horizonHex);
    // OrthographicCamera sits ~64m from target; keep town razor sharp, mist outer peaks softly
    this.scene.fog = new THREE.Fog(horizonHex, 78, 172);

    // Mandatory studio environment reflection map on every device
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const roomEnv = new RoomEnvironment();
    this.envTex = pmrem.fromScene(roomEnv, 0.04).texture;
    roomEnv.dispose();
    pmrem.dispose();
    this.scene.environment = this.envTex;
    this.scene.environmentIntensity = 0.42;

    // True isometric OrthographicCamera
    const rect = container.getBoundingClientRect();
    const w = Math.max(1, rect.width || window.innerWidth);
    const h = Math.max(1, rect.height || window.innerHeight);
    this.baseFrustum = w < 700 ? 31 : 25.5;
    this.frustumSize = autostart ? this.baseFrustum : this.baseFrustum + 7.5;
    const aspect = w / h;
    this.camera = new THREE.OrthographicCamera(
      (-this.frustumSize * aspect) / 2,
      (this.frustumSize * aspect) / 2,
      this.frustumSize / 2,
      -this.frustumSize / 2,
      0.1,
      260,
    );
    this.renderer.setSize(w, h, false);

    // Balanced warm/cool lighting rig (1 shadow caster + hemisphere + cool rim + 5 warm town glows)
    const hemi = new THREE.HemisphereLight(0x9ac4ee, 0x4b627c, 0.86);
    hemi.position.set(0, 60, 0);
    this.scene.add(hemi);

    const sun = new THREE.DirectionalLight(0xffd8a8, 1.65);
    sun.position.set(42, 54, 24);
    sun.castShadow = !this.isSoftwareGl;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 10;
    sun.shadow.camera.far = 140;
    const sd = 38;
    sun.shadow.camera.left = -sd;
    sun.shadow.camera.right = sd;
    sun.shadow.camera.top = sd;
    sun.shadow.camera.bottom = -sd;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.03;
    this.scene.add(sun);

    const rim = new THREE.DirectionalLight(0x9ec8fa, 0.52);
    rim.position.set(-38, 28, -36);
    this.scene.add(rim);

    // Cozy warm amber point lights over the Clock Tower & key shopfronts (unshadowed, capped at 5)
    const lanternSpots: Array<[number, number, number, number]> = [
      [0, 5.5, 0, 22],
      [12.6, 4.2, -5.8, 18],
      [-12.6, 4.2, -7.2, 16],
      [-12.2, 4.4, 8.8, 16],
      [10.2, 3.8, 9.2, 15],
    ];
    for (const [lx, ly, lz, dist] of lanternSpots) {
      const pl = new THREE.PointLight(0xffbe66, 9, dist, 1.7);
      pl.position.set(lx, ly, lz);
      this.scene.add(pl);
    }

    // Build textures, world, and hero truck
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createProceduralTextures(maxAniso);
    this.world = createTownWorld(this.textures, maxAniso);
    this.scene.add(this.world.group);

    this.truckRig = createPlowTruck(this.textures);
    this.truckRig.applyUpgrades(this.state.upgrades, this.state.activePaint);
    this.truckRig.syncVisuals(this.state.truck, 0);
    this.scene.add(this.truckRig.root);

    this.world.syncFullSnowGrid(this.state.grid, this.state.goldenDrifts);

    // Initial camera placement (title frames Clock Tower + Bakery + Garage + idling red truck on right 65%)
    if (autostart) {
      this.phase = 'playing';
      _camTarget.set(this.state.truck.x + 2, 0, this.state.truck.z);
    } else {
      this.phase = 'title';
      _camTarget.set(-4.8, 0.6, 1.8);
    }
    this.camera.position.copy(_camTarget).add(_isoOffset);
    this.camera.lookAt(_camTarget);
    this.syncBodyDataset();

    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }

    // Bind events
    window.addEventListener('keydown', this.handleKeyDown, { passive: false });
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleWindowBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.addEventListener('webglcontextrestored', this.handleContextRestored);

    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    this.emitHud();
    this.minimapReady = this.drawMinimap();

    this.lastTimestamp = performance.now();
    this.scheduleNextFrame(false);
  }

  private syncBodyDataset(): void {
    document.body.dataset.state = this.phase;
    document.body.dataset.modal = this.phase === 'paused' ? this.pauseReason : '';
    document.body.dataset.outcome = this.phase === 'gameover' && this.state.outcome ? this.state.outcome : '';
  }

  private pushToast(text: string, tone: 'gold' | 'info' | 'warm' = 'info', durationMs = 2100): void {
    this.toastSeq++;
    this.toast = {
      id: this.toastSeq,
      text,
      tone,
      expiresAt: performance.now() + durationMs,
    };
    this.emitHud();
  }

  private blurActiveButton(): void {
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== this.renderer.domElement) {
      active.blur();
    }
  }

  private clearInputs(): void {
    this.heldKeys.clear();
    this.touch.left = false;
    this.touch.right = false;
    this.touch.gas = false;
    this.touch.reverse = false;
    this.touch.drift = false;
    this.touch.boost = false;
    this.hornQueued = false;
  }

  startGame(): void {
    this.sound.unlock();
    this.sound.playClick();
    this.blurActiveButton();
    this.clearInputs();
    if (this.phase === 'gameover') {
      const nextDay = this.state.outcome === 'victory' ? this.state.day + 1 : this.state.day;
      resetShift(this.state, nextDay);
      this.world.syncFullSnowGrid(this.state.grid, this.state.goldenDrifts);
      this.callbacks.onSaveChange(extractSaveData(this.state));
    }
    this.phase = 'playing';
    this.pauseReason = 'menu';
    this.sound.setPaused(false);
    this.toast = null;
    this.syncBodyDataset();
    this.renderer.domElement.focus({ preventScroll: true });
    this.emitHud();
    this.minimapReady = this.drawMinimap();
  }

  restartShift(): void {
    this.sound.unlock();
    this.sound.playClick();
    this.blurActiveButton();
    this.clearInputs();
    resetShift(this.state, this.state.day);
    this.world.syncFullSnowGrid(this.state.grid, this.state.goldenDrifts);
    this.truckRig.syncVisuals(this.state.truck, 0);
    _camTarget.set(this.state.truck.x + 2, 0, this.state.truck.z);
    this.phase = 'playing';
    this.pauseReason = 'menu';
    this.sound.setPaused(false);
    this.toast = null;
    this.syncBodyDataset();
    this.renderer.domElement.focus({ preventScroll: true });
    this.emitHud();
    this.minimapReady = this.drawMinimap();
  }

  resetCareer(startImmediately = false): void {
    this.sound.unlock();
    this.sound.playClick();
    this.blurActiveButton();
    this.clearInputs();
    const fresh = createDefaultSave();
    this.state = createSimState(fresh);
    this.hasSavedProgress = false;
    this.truckRig.applyUpgrades(this.state.upgrades, this.state.activePaint);
    this.truckRig.syncVisuals(this.state.truck, 0);
    this.world.syncFullSnowGrid(this.state.grid, this.state.goldenDrifts);
    this.callbacks.onSaveChange(fresh);
    this.toast = null;
    if (startImmediately) {
      this.phase = 'playing';
      this.sound.setPaused(false);
      _camTarget.set(this.state.truck.x + 2, 0, this.state.truck.z);
    } else {
      this.phase = 'title';
      this.sound.setPaused(true);
    }
    this.syncBodyDataset();
    this.emitHud();
    this.minimapReady = this.drawMinimap();
  }

  returnToTitle(): void {
    this.sound.playClick();
    this.blurActiveButton();
    this.clearInputs();
    this.phase = 'title';
    this.pauseReason = 'menu';
    this.minimapReady = false;
    this.sound.setPaused(true);
    this.toast = null;
    this.hasSavedProgress =
      this.state.day > 1 ||
      this.state.cash > 0 ||
      this.state.upgrades.blade > 1 ||
      this.state.upgrades.engine > 1 ||
      this.state.upgrades.tires > 1 ||
      this.state.upgrades.salt > 1;
    this.callbacks.onSaveChange(extractSaveData(this.state));
    this.syncBodyDataset();
    this.emitHud();
  }

  pause(reason: PauseReason = 'menu'): void {
    if (this.phase !== 'playing' && !(this.phase === 'gameover' && reason === 'shop')) return;
    this.sound.unlock();
    this.sound.playClick();
    this.clearInputs();
    if (document.pointerLockElement) {
      document.exitPointerLock?.();
    }
    this.phase = 'paused';
    this.pauseReason = reason;
    this.sound.setPaused(true);
    this.syncBodyDataset();
    this.emitHud();
  }

  resume(): void {
    if (this.phase !== 'paused') return;
    this.sound.unlock();
    this.sound.playClick();
    this.blurActiveButton();
    this.clearInputs();
    // If player opened shop from gameover screen, advance/retry appropriately or return to modal
    if (this.state.outcome !== null) {
      this.phase = 'gameover';
    } else {
      this.phase = 'playing';
      this.sound.setPaused(false);
    }
    this.pauseReason = 'menu';
    this.syncBodyDataset();
    this.renderer.domElement.focus({ preventScroll: true });
    this.emitHud();
  }

  openShop(): void {
    if (this.phase === 'paused' && this.pauseReason === 'shop') {
      this.resume();
      return;
    }
    if (this.phase === 'paused' && this.pauseReason === 'menu') {
      this.sound.playClick();
      this.pauseReason = 'shop';
      this.syncBodyDataset();
      this.emitHud();
      return;
    }
    this.pause('shop');
  }

  buyUpgrade(id: UpgradeId): void {
    this.sound.unlock();
    if (purchaseUpgrade(this.state, id)) {
      this.sound.playPurchase();
      this.truckRig.applyUpgrades(this.state.upgrades, this.state.activePaint);
      this.world.spawnBurst(this.state.truck.x, 1.2, this.state.truck.z, 0, 0, 14, 'gold');
      this.hasSavedProgress = true;
      this.callbacks.onSaveChange(extractSaveData(this.state));
      this.emitHud();
    }
  }

  choosePaint(id: PaintId): void {
    this.sound.unlock();
    if (selectOrBuyPaint(this.state, id)) {
      this.sound.playPurchase();
      this.truckRig.applyUpgrades(this.state.upgrades, this.state.activePaint);
      this.world.spawnBurst(this.state.truck.x, 1.2, this.state.truck.z, 0, 0, 10, 'gold');
      this.hasSavedProgress = true;
      this.callbacks.onSaveChange(extractSaveData(this.state));
      this.emitHud();
    }
  }

  toggleMute(): void {
    this.sound.unlock();
    this.sound.toggleMuted();
    if (!this.sound.isMuted()) {
      this.sound.playClick();
    }
    this.emitHud();
  }

  honkHorn(): void {
    this.sound.unlock();
    if (this.phase === 'playing') {
      this.hornQueued = true;
      this.sound.playHorn();
    }
  }

  setTouchControl(key: keyof TouchControls, active: boolean): void {
    if (active) this.sound.unlock();
    this.touch[key] = active;
  }

  private handleKeyDown = (e: KeyboardEvent): void => {
    const code = e.code;
    const isGameKey =
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight' ||
      code === 'Space' ||
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD';
    if (isGameKey) {
      e.preventDefault();
    }

    this.sound.unlock();
    const isFresh = !this.heldKeys.has(code);
    this.heldKeys.add(code);
    if (!isFresh) return;

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        e.preventDefault();
        this.startGame();
      }
      return;
    }

    if (code === 'KeyM') {
      this.toggleMute();
      return;
    }

    if (code === 'KeyB' || code === 'Tab') {
      if (this.phase === 'playing' || this.phase === 'paused' || this.phase === 'gameover') {
        e.preventDefault();
        this.openShop();
      }
      return;
    }

    if (code === 'Escape' || code === 'KeyP') {
      if (this.phase === 'playing') {
        this.pause('menu');
      } else if (this.phase === 'paused') {
        this.resume();
      }
      return;
    }

    if (this.phase === 'playing' && code === 'KeyH') {
      this.honkHorn();
    }

    if (this.phase === 'playing' && code === 'KeyE' && this.state.truck.inShopZone) {
      this.openShop();
    }

    if (this.phase === 'gameover' && (code === 'Enter' || code === 'Space')) {
      e.preventDefault();
      this.startGame();
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.heldKeys.delete(e.code);
  };

  private handleWindowBlur = (): void => {
    // Release held keys cleanly without auto-opening Pause modal
    this.clearInputs();
  };

  private handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearInputs();
      this.sound.silenceLoops();
    }
  };

  private handleContextLost = (e: Event): void => {
    e.preventDefault();
    this.contextLost = true;
    this.sound.silenceLoops();
    this.callbacks.onContextLost?.(true);
  };

  private handleContextRestored = (): void => {
    this.contextLost = false;
    this.callbacks.onContextLost?.(false);
  };

  private handleResize(): void {
    const rect = this.container.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.baseFrustum = w < 700 ? 31 : 25.5;
    this.renderer.setSize(w, h, false);
    this.updateCameraProjection(w / h);
  }

  private updateCameraProjection(aspect: number): void {
    this.camera.left = (-this.frustumSize * aspect) / 2;
    this.camera.right = (this.frustumSize * aspect) / 2;
    this.camera.top = this.frustumSize / 2;
    this.camera.bottom = -this.frustumSize / 2;
    this.camera.updateProjectionMatrix();
  }

  private readInput(): InputState {
    const gas = this.heldKeys.has('KeyW') || this.heldKeys.has('ArrowUp') || this.touch.gas ? 1 : 0;
    const rev = this.heldKeys.has('KeyS') || this.heldKeys.has('ArrowDown') || this.touch.reverse ? 1 : 0;
    const left = this.heldKeys.has('KeyA') || this.heldKeys.has('ArrowLeft') || this.touch.left ? 1 : 0;
    const right = this.heldKeys.has('KeyD') || this.heldKeys.has('ArrowRight') || this.touch.right ? 1 : 0;
    const drift = this.heldKeys.has('Space') || this.touch.drift;
    const boost =
      this.heldKeys.has('ShiftLeft') || this.heldKeys.has('ShiftRight') || this.touch.boost;
    const horn = this.hornQueued;
    this.hornQueued = false;
    return {
      throttle: gas - rev,
      steer: right - left,
      drift,
      boost,
      hornJustPressed: horn,
    };
  }

  private scheduleNextFrame(waitGpu: boolean): void {
    if (this.disposed) return;
    if (this.isSoftwareGl && waitGpu) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = window.requestAnimationFrame(this.tick);
    }
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    const poll = () => {
      if (this.disposed) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = (): void => {
    if (this.disposed) return;
    const now = performance.now();
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const frameDt = Math.min(Math.max(rawDt, 0.001), 0.25);
    const dt = Math.min(frameDt, 0.1);

    if (this.toast && now >= this.toast.expiresAt) {
      this.toast = null;
      this.emitHud();
    }

    if (this.phase === 'title') {
      this.titleTime += dt;
      this.state.truck.beaconAngle = (this.state.truck.beaconAngle + dt * 5.2) % (Math.PI * 2);
      this.truckRig.syncVisuals(this.state.truck, dt);
      this.world.updateEffects(dt, this.titleTime, 0.9, this.state.goldenDrifts, false);

      // Gentle scenic isometric glide keeping left-third title over calm open framing
      _desiredTarget.set(
        -4.8 + Math.sin(this.titleTime * 0.2) * 3.2,
        0.6,
        1.8 + Math.cos(this.titleTime * 0.16) * 2.4,
      );
      _camTarget.lerp(_desiredTarget, 1 - Math.exp(-3 * dt));
      const targetF = this.baseFrustum + 7.2;
      if (Math.abs(this.frustumSize - targetF) > 0.02) {
        this.frustumSize = damp(this.frustumSize, targetF, 3.5, dt);
        this.updateCameraProjection(this.renderer.domElement.clientWidth / Math.max(1, this.renderer.domElement.clientHeight));
      }
      this.camera.position.copy(_camTarget).add(_isoOffset);
      this.camera.lookAt(_camTarget);
      this.sound.silenceLoops();
    } else if (this.phase === 'playing') {
      const input = this.readInput();
      const bladeW = getBladeWidth(this.state.upgrades.blade);
      let anyCleared = false;
      let anyDeep = false;

      // Capped fixed-size substeps preserve real-time arcade feel on slow frames without tunneling
      let remaining = frameDt;
      let firstSubstep = true;
      while (remaining > 0.0005 && this.phase === 'playing') {
        const subDt = Math.min(remaining, 0.025);
        remaining -= subDt;
        const stepInput = firstSubstep ? input : { ...input, hornJustPressed: false };
        firstSubstep = false;
        stepSimulation(this.state, stepInput, subDt);

        const cleared = this.state.pendingCleared;
        if (cleared.length > 0) {
          this.world.applyClearedCells(cleared, bladeW);
          anyCleared = true;
          if (!anyDeep && cleared.some((c) => c.wasDeep)) anyDeep = true;
        }

        // Handle discrete juicy feedback events immediately per substep
        for (const ev of this.state.events) {
          if (ev.type === 'combo_up') {
            this.sound.playComboUp(ev.multiplier);
            this.emitHud();
          } else if (ev.type === 'combo_bank') {
            this.sound.playComboBank();
            this.world.spawnBurst(this.state.truck.x, 1.3, this.state.truck.z, 0, 0, 12, 'gold');
            this.pushToast(`+$${ev.payout} drift combo (${ev.multiplier}x)`, 'gold', 1900);
          } else if (ev.type === 'golden_drift') {
            this.sound.playGoldenDrift();
            this.trauma = Math.min(1, this.trauma + 0.52);
            this.world.spawnBurst(ev.x, 0.9, ev.z, 0, 0, 26, 'gold');
            this.pushToast(`${ev.label} cleared · +$${ev.payout} · +${ev.bonusSec}s`, 'gold', 2400);
          } else if (ev.type === 'deep_drift') {
            this.trauma = Math.min(1, this.trauma + 0.14);
          } else if (ev.type === 'bump') {
            this.sound.playBump(ev.intensity);
            this.trauma = Math.min(1, this.trauma + ev.intensity * 0.42);
            this.world.spawnBurst(ev.x, 0.4, ev.z, 0, 0, 6, 'snow');
          } else if (ev.type === 'boost_start') {
            this.sound.playBoostStart();
            this.trauma = Math.min(1, this.trauma + 0.16);
          } else if (ev.type === 'mini_turbo') {
            this.sound.playMiniTurbo();
            this.trauma = Math.min(1, this.trauma + 0.22);
            this.pushToast('Drift boost!', 'warm', 1000);
          } else if (ev.type === 'shift_victory') {
            this.sound.playVictory();
            this.sound.setPaused(true);
            this.phase = 'gameover';
            this.hasSavedProgress = true;
            this.callbacks.onSaveChange(extractSaveData(this.state));
            this.syncBodyDataset();
            this.emitHud();
          } else if (ev.type === 'shift_defeat') {
            this.sound.playDefeat();
            this.sound.setPaused(true);
            this.phase = 'gameover';
            this.hasSavedProgress = true;
            this.callbacks.onSaveChange(extractSaveData(this.state));
            this.syncBodyDataset();
            this.emitHud();
          }
        }
      }

      if (anyCleared) {
        this.sound.playSnowPop(anyDeep);
      }

      // Rear-tire drift snow rooster-tails & boost sparks
      const t = this.state.truck;
      if (t.isDrifting || t.isBoosting) {
        this.driftTrailTimer -= dt;
        if (this.driftTrailTimer <= 0) {
          this.driftTrailTimer = 0.04;
          const fx = Math.sin(t.angle);
          const fz = Math.cos(t.angle);
          const rx = -fz;
          const rz = fx;
          if (t.isDrifting) {
            for (const s of [-0.72, 0.72]) {
              this.world.spawnBurst(
                t.x - fx * 0.95 + rx * s,
                0.18,
                t.z - fz * 0.95 + rz * s,
                -t.vx * 0.08 + rx * (t.lateralSpeed >= 0 ? -0.4 : 0.4),
                -t.vz * 0.08 + rz * (t.lateralSpeed >= 0 ? -0.4 : 0.4),
                1,
                'drift',
              );
            }
          }
          if (t.isBoosting) {
            this.world.spawnBurst(t.x - fx * 1.4, 1.4, t.z - fz * 1.4, -fx, -fz, 2, 'boost');
          }
        }
      }

      // Continuous procedural sound synthesis
      const speedRatio = Math.hypot(t.vx, t.vz) / getMaxSpeed(this.state.upgrades.engine);
      this.sound.updateContinuous(
        speedRatio,
        anyCleared,
        t.isDrifting,
        t.isBoosting,
        this.state.upgrades.engine,
      );

      // Visual sync & camera damping with subtle velocity look-ahead and trauma shake
      this.truckRig.syncVisuals(t, dt);
      this.world.updateEffects(
        dt,
        this.state.elapsed,
        this.state.dayConfig.snowfallRate,
        this.state.goldenDrifts,
        t.inShopZone,
      );

      const lookAhead = 0.24;
      _desiredTarget.set(t.x + t.vx * lookAhead, 0.2, t.z + t.vz * lookAhead);
      _camTarget.lerp(_desiredTarget, 1 - Math.exp(-5.8 * dt));

      const zoomAdd = (t.isBoosting ? 2.6 : 0) + (t.isDrifting ? 1.15 : 0);
      const targetFrustum = this.baseFrustum + zoomAdd;
      if (Math.abs(this.frustumSize - targetFrustum) > 0.015) {
        this.frustumSize = damp(this.frustumSize, targetFrustum, 4.5, dt);
        const w = Math.max(1, this.renderer.domElement.clientWidth);
        const h = Math.max(1, this.renderer.domElement.clientHeight);
        this.updateCameraProjection(w / h);
      }

      this.trauma = Math.max(0, this.trauma - dt * 1.85);
      const shake = this.trauma * this.trauma * 0.65;
      const sx = shake > 0.001 ? Math.sin(now * 0.067) * shake : 0;
      const sy = shake > 0.001 ? Math.cos(now * 0.083) * shake * 0.6 : 0;
      const sz = shake > 0.001 ? Math.sin(now * 0.053 + 1.3) * shake : 0;

      this.camera.position.set(
        _camTarget.x + _isoOffset.x + sx,
        _camTarget.y + _isoOffset.y + sy,
        _camTarget.z + _isoOffset.z + sz,
      );
      this.camera.lookAt(_camTarget.x + sx * 0.3, _camTarget.y + sy * 0.3, _camTarget.z + sz * 0.3);

      // High-frequency DOM meter updates (zero React re-renders)
      this.updateLiveMeters();

      // Throttled HUD snapshot (~8 Hz) & minimap (~10 Hz)
      this.hudEmitTimer += dt;
      if (this.hudEmitTimer >= 0.12) {
        this.hudEmitTimer = 0;
        this.emitHud();
      }
      this.minimapTimer += frameDt;
      if (!this.minimapReady || this.minimapTimer >= 0.1) {
        if (this.drawMinimap()) {
          this.minimapReady = true;
          this.minimapTimer = 0;
        }
      }
    } else if (this.phase === 'gameover') {
      // Gently animate falling snow & tower bell behind modal
      this.titleTime += dt;
      this.world.updateEffects(dt, this.state.elapsed + this.titleTime, 0.8, this.state.goldenDrifts, false);
    }

    if (!this.contextLost) {
      this.renderer.render(this.scene, this.camera);
    }

    this.scheduleNextFrame(true);
  };

  private updateLiveMeters(): void {
    const s = this.state;
    const t = s.truck;

    if (this.meters.comboBar) {
      const ratio = s.comboDuration > 0 ? Math.max(0, Math.min(1, s.comboTimer / s.comboDuration)) : 0;
      this.meters.comboBar.style.transform = `scaleX(${ratio.toFixed(3)})`;
    }
    if (this.meters.boostBar) {
      const ratio = Math.max(0, Math.min(1, t.boostFuel / 100));
      this.meters.boostBar.style.transform = `scaleX(${ratio.toFixed(3)})`;
    }
    if (this.meters.speedText) {
      const kmh = Math.round(Math.hypot(t.vx, t.vz) * 3.2);
      this.meters.speedText.textContent = String(kmh);
    }
  }

  private drawMinimap(): boolean {
    const canvas = this.meters.minimapCanvas;
    if (!canvas) return false;
    const ctx = canvas.getContext('2d');
    if (!ctx) return false;
    const size = canvas.width;
    const scale = size / GRID_N;

    ctx.fillStyle = '#1d303d';
    ctx.fillRect(0, 0, size, size);

    const grid = this.state.grid;
    for (let cz = 0; cz < GRID_N; cz++) {
      for (let cx = 0; cx < GRID_N; cx++) {
        const val = grid[cellIndex(cx, cz)];
        if (val === CELL_BLOCKED) continue;
        if (val === CELL_CLEARED) {
          ctx.fillStyle = '#4c657a';
        } else if (val === CELL_DEEP_SNOW) {
          ctx.fillStyle = '#ffffff';
        } else {
          ctx.fillStyle = '#d3e4f4';
        }
        ctx.fillRect(cx * scale, cz * scale, Math.ceil(scale), Math.ceil(scale));
      }
    }

    const toM = (w: number) => ((w + HALF_WORLD) / WORLD_SIZE) * size;

    // Shop marker
    ctx.fillStyle = '#f0a500';
    ctx.fillRect(toM(SHOP_ZONE.x) - 3.5, toM(SHOP_ZONE.z) - 3.5, 7, 7);
    ctx.strokeStyle = '#142029';
    ctx.lineWidth = 1;
    ctx.strokeRect(toM(SHOP_ZONE.x) - 3.5, toM(SHOP_ZONE.z) - 3.5, 7, 7);

    // Remaining Golden Bonus Drifts
    for (const gd of this.state.goldenDrifts) {
      if (gd.cleared) continue;
      ctx.fillStyle = '#ffd13b';
      ctx.beginPath();
      ctx.arc(toM(gd.x), toM(gd.z), 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#7a4b00';
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    // Player truck arrow
    const t = this.state.truck;
    ctx.save();
    ctx.translate(toM(t.x), toM(t.z));
    // Truck angle 0 = +Z (down on map); atan2 maps (+X, +Z) correctly
    ctx.rotate(-t.angle + Math.PI / 2);
    ctx.fillStyle = '#d94126';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    return true;
  }

  private emitHud(): void {
    const s = this.state;
    const goldenRemaining = s.goldenDrifts.filter((g) => !g.cleared).length;
    this.callbacks.onHudChange({
      phase: this.phase,
      pauseReason: this.pauseReason,
      outcome: s.outcome,
      day: s.day,
      cash: Math.round(s.cash),
      shiftCashEarned: Math.round(s.shiftCashEarned),
      lastShiftBonus: Math.round(s.lastShiftBonus),
      clearedPct: Math.min(100, Math.round(s.clearedPct)),
      targetPct: Math.round(s.dayConfig.targetPct),
      timeRemaining: Math.ceil(s.timeRemaining),
      comboMultiplier: s.comboMultiplier,
      comboPending: Math.round(s.comboPending * s.comboMultiplier),
      comboActive: s.comboPending >= 1 && s.comboTimer > 0,
      isDrifting: s.truck.isDrifting,
      bestComboShift: s.bestComboShift,
      bestComboCareer: s.bestComboCareer,
      inShopZone: s.truck.inShopZone,
      goldenRemaining,
      goldenTotal: s.goldenDrifts.length,
      upgrades: { ...s.upgrades },
      ownedPaints: [...s.ownedPaints],
      activePaint: s.activePaint,
      canAffordUpgrade: canAffordAnyUpgrade(s),
      hasSavedProgress: this.hasSavedProgress,
      muted: this.sound.isMuted(),
      toast: this.toast ? { id: this.toast.id, text: this.toast.text, tone: this.toast.tone } : null,
    });
  }

  dispose(): void {
    this.disposed = true;
    window.cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleWindowBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.handleContextLost);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.handleContextRestored);
    this.resizeObserver.disconnect();
    this.sound.dispose();
    this.truckRig.dispose();
    this.world.dispose();
    this.textures.dispose();
    this.envTex.dispose();
    this.renderer.dispose();
  }
}
