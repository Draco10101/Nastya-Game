import { useCallback, useEffect, useRef, useState } from 'react';
import { HudOverlay } from './components/HudOverlay';
import { ShopModal } from './components/ShopModal';
import { StatusModal } from './components/StatusModal';
import { TitleOverlay } from './components/TitleOverlay';
import { createDefaultSave, getDayConfig, SAVE_STORAGE_KEY } from './game/config';
import { GameEngine, type LiveMeterRefs, type TouchControls } from './game/engine';
import { sanitizeSaveData } from './game/simulation';
import type { HudSnapshot, PaintId, SaveData, UpgradeId } from './game/types';

function loadSave(): SaveData {
  try {
    const raw = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!raw) return createDefaultSave();
    return sanitizeSaveData(JSON.parse(raw));
  } catch {
    return createDefaultSave();
  }
}

function writeSave(save: SaveData): void {
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // Ignore storage quota / private-mode errors
  }
}

function createInitialHud(save: SaveData, autostart: boolean): HudSnapshot {
  const cfg = getDayConfig(save.day);
  return {
    phase: autostart ? 'playing' : 'title',
    pauseReason: 'menu',
    outcome: null,
    day: save.day,
    cash: save.cash,
    shiftCashEarned: 0,
    lastShiftBonus: 0,
    clearedPct: 0,
    targetPct: cfg.targetPct,
    timeRemaining: cfg.durationSec,
    comboMultiplier: 1,
    comboPending: 0,
    comboActive: false,
    isDrifting: false,
    bestComboShift: 0,
    bestComboCareer: save.bestCombo,
    inShopZone: false,
    goldenRemaining: cfg.goldenCount,
    goldenTotal: cfg.goldenCount,
    upgrades: { ...save.upgrades },
    ownedPaints: [...save.ownedPaints],
    activePaint: save.activePaint,
    canAffordUpgrade: save.cash >= 50,
    hasSavedProgress:
      save.day > 1 ||
      save.cash > 0 ||
      save.upgrades.blade > 1 ||
      save.upgrades.engine > 1 ||
      save.upgrades.tires > 1 ||
      save.upgrades.salt > 1,
    muted: false,
    toast: null,
  };
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);

  // Direct DOM refs updated inside the engine loop to keep React free of 60Hz reconciliation
  const comboWrapRef = useRef<HTMLDivElement | null>(null);
  const comboBarRef = useRef<HTMLDivElement | null>(null);
  const boostBarRef = useRef<HTMLDivElement | null>(null);
  const speedTextRef = useRef<HTMLSpanElement | null>(null);
  const minimapRef = useRef<HTMLCanvasElement | null>(null);

  const metersRef = useRef<LiveMeterRefs>({
    get comboWrap() {
      return comboWrapRef.current;
    },
    get comboBar() {
      return comboBarRef.current;
    },
    get boostBar() {
      return boostBarRef.current;
    },
    get speedText() {
      return speedTextRef.current;
    },
    get minimapCanvas() {
      return minimapRef.current;
    },
  });

  const [contextLost, setContextLost] = useState(false);
  const [hud, setHud] = useState<HudSnapshot>(() => {
    const autostart =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('autostart') === '1';
    return createInitialHud(loadSave(), autostart);
  });

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;
    const autostart = new URLSearchParams(window.location.search).get('autostart') === '1';
    const initialSave = loadSave();

    const engine = new GameEngine(container, initialSave, autostart, metersRef.current, {
      onHudChange: (snapshot) => setHud(snapshot),
      onSaveChange: (save) => writeSave(save),
      onContextLost: (lost) => setContextLost(lost),
    });
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => engineRef.current?.startGame(), []);
  const handleNewCareer = useCallback(() => engineRef.current?.resetCareer(true), []);
  const handleRestartShift = useCallback(() => engineRef.current?.restartShift(), []);
  const handleResume = useCallback(() => engineRef.current?.resume(), []);
  const handlePause = useCallback(() => engineRef.current?.pause('menu'), []);
  const handleOpenShop = useCallback(() => engineRef.current?.openShop(), []);
  const handleToggleMute = useCallback(() => engineRef.current?.toggleMute(), []);
  const handleReturnTitle = useCallback(() => engineRef.current?.returnToTitle(), []);
  const handleResetCareer = useCallback(() => engineRef.current?.resetCareer(false), []);
  const handleBuyUpgrade = useCallback((id: UpgradeId) => engineRef.current?.buyUpgrade(id), []);
  const handleChoosePaint = useCallback((id: PaintId) => engineRef.current?.choosePaint(id), []);
  const handleTouchChange = useCallback(
    (key: keyof TouchControls, active: boolean) => engineRef.current?.setTouchControl(key, active),
    [],
  );

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#b9cfe5]">
      {/* Isolated WebGL viewport mount container (never re-rendered by HUD state changes) */}
      <div ref={mountRef} className="w-full h-full" />

      {contextLost && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-[#182732] p-6 text-center">
          <div className="enamel-panel rounded-2xl p-6 max-w-sm">
            <h1 className="font-display font-bold text-xl text-[#f7f3ea]">Graphics paused</h1>
            <p className="text-sm text-[#c7d9e8] mt-2">
              The 3D view was interrupted by the browser. Reload the page to continue plowing.
            </p>
          </div>
        </div>
      )}

      {hud.phase === 'title' && (
        <TitleOverlay
          day={hud.day}
          hasSavedProgress={hud.hasSavedProgress}
          onStart={handleStart}
          onNewCareer={handleNewCareer}
        />
      )}

      {hud.phase !== 'title' && (
        <HudOverlay
          hud={hud}
          comboWrapRef={comboWrapRef}
          comboBarRef={comboBarRef}
          boostBarRef={boostBarRef}
          speedTextRef={speedTextRef}
          minimapRef={minimapRef}
          onOpenShop={handleOpenShop}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onTouchChange={handleTouchChange}
        />
      )}

      {hud.phase === 'paused' && hud.pauseReason === 'shop' && (
        <ShopModal
          hud={hud}
          onBuyUpgrade={handleBuyUpgrade}
          onChoosePaint={handleChoosePaint}
          onClose={handleResume}
        />
      )}

      {((hud.phase === 'paused' && hud.pauseReason === 'menu') || hud.phase === 'gameover') && (
        <StatusModal
          hud={hud}
          onResume={handleResume}
          onNextOrRetry={handleStart}
          onRestartShift={handleRestartShift}
          onOpenShop={handleOpenShop}
          onReturnTitle={handleReturnTitle}
          onResetCareer={handleResetCareer}
        />
      )}
    </main>
  );
}
