import type { RefObject } from 'react';
import type { TouchControls } from '../game/engine';
import type { HudSnapshot } from '../game/types';
import {
  ClockIcon,
  CoinIcon,
  GoldenStarIcon,
  PauseIcon,
  ShopIcon,
  SnowflakeIcon,
  SoundOffIcon,
  SoundOnIcon,
} from './Icons';

interface HudOverlayProps {
  hud: HudSnapshot;
  comboWrapRef: RefObject<HTMLDivElement | null>;
  comboBarRef: RefObject<HTMLDivElement | null>;
  boostBarRef: RefObject<HTMLDivElement | null>;
  speedTextRef: RefObject<HTMLSpanElement | null>;
  minimapRef: RefObject<HTMLCanvasElement | null>;
  onOpenShop: () => void;
  onToggleMute: () => void;
  onPause: () => void;
  onTouchChange: (key: keyof TouchControls, active: boolean) => void;
}

function formatClock(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${r < 10 ? '0' : ''}${r}`;
}

export function HudOverlay({
  hud,
  comboWrapRef,
  comboBarRef,
  boostBarRef,
  speedTextRef,
  minimapRef,
  onOpenShop,
  onToggleMute,
  onPause,
  onTouchChange,
}: HudOverlayProps) {
  const lowTime = hud.timeRemaining <= 20;
  const fillPct = Math.min(100, hud.clearedPct);

  const bindPad = (key: keyof TouchControls) => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      onTouchChange(key, true);
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      onTouchChange(key, false);
    },
    onPointerCancel: () => onTouchChange(key, false),
  });

  return (
    <div className="fixed inset-0 z-10 pointer-events-none select-none">
      {/* Top Row: Left Status Strip · Center Contextual Combo · Right Utility Buttons */}
      <div className="flex items-start justify-between gap-2 md:gap-3 p-2.5 md:p-5">
        {/* Top-Left Primary Readout Cluster */}
        <div
          className="enamel-panel rounded-xl px-2.5 py-2 sm:px-3.5 sm:py-2.5 md:px-4 md:py-3 flex flex-col gap-1.5 sm:gap-2 flex-1 min-w-0 max-w-[232px] sm:max-w-none sm:flex-none md:min-w-[292px]"
          aria-label="Shift status"
        >
          <div className="flex items-baseline justify-between gap-1.5 sm:gap-4">
            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 whitespace-nowrap">
              <SnowflakeIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5 shrink-0" />
              <span
                className="font-display font-extrabold text-base sm:text-xl md:text-2xl leading-none tabular-nums text-[#f7f3ea]"
                data-testid="hud-cleared"
              >
                {hud.clearedPct}%
              </span>
              <span className="text-[10px] sm:text-[11px] font-semibold text-[#c7d9e8] tabular-nums whitespace-nowrap">
                /{hud.targetPct}%
              </span>
            </div>

            <div className="flex items-center gap-1 sm:gap-1.5 shrink-0 whitespace-nowrap">
              <ClockIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5 shrink-0" />
              <span
                className={`font-display font-extrabold text-base sm:text-xl md:text-2xl leading-none tabular-nums ${
                  lowTime ? 'text-[#ff7a59]' : 'text-[#f7f3ea]'
                }`}
                data-testid="hud-timer"
              >
                {formatClock(hud.timeRemaining)}
              </span>
            </div>

            <div className="flex items-center gap-1 shrink-0 whitespace-nowrap">
              <CoinIcon className="w-3.5 h-3.5 sm:w-4 sm:h-4 md:w-5 md:h-5 shrink-0" />
              <span
                className="font-display font-extrabold text-base sm:text-xl md:text-2xl leading-none tabular-nums text-[#ffbe33]"
                data-testid="hud-cash"
              >
                ${hud.cash}
              </span>
            </div>
          </div>

          {/* Road Clearing Progress Track with Target Marker */}
          <div className="relative h-2 w-full rounded-sm bg-[#0f1a22] overflow-hidden border border-[#f7f3ea]/20">
            <div
              className="h-full bg-[#f0a500] origin-left transition-transform duration-150 ease-out"
              style={{ transform: `scaleX(${(fillPct / 100).toFixed(3)})` }}
            />
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-[#f7f3ea]"
              style={{ left: `${hud.targetPct}%` }}
              aria-hidden="true"
            />
          </div>

          <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-semibold text-[#c7d9e8] whitespace-nowrap">
            <span>
              Day {hud.day}
              {lowTime ? ' · Low' : ''}
            </span>
            <span className="flex items-center gap-1 tabular-nums text-[#f7e7be]">
              <GoldenStarIcon className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
              {hud.goldenTotal - hud.goldenRemaining}/{hud.goldenTotal} drifts
            </span>
          </div>
        </div>

        {/* Top-Right Compact Utility Buttons */}
        <div className="flex items-center gap-1.5 md:gap-2 pointer-events-auto shrink-0">
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenShop();
            }}
            aria-label="Open garage shop"
            className={`w-10 h-10 sm:w-auto sm:h-11 sm:px-3.5 rounded-xl flex items-center justify-center gap-2 font-display font-bold text-sm cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#ffbe33] ${
              hud.canAffordUpgrade ? 'btn-gold' : 'btn-secondary'
            }`}
          >
            <ShopIcon className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Shop</span>
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleMute();
            }}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            className="btn-secondary w-10 h-10 md:w-11 md:h-11 rounded-xl flex items-center justify-center cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#ffbe33]"
          >
            {hud.muted ? <SoundOffIcon className="w-5 h-5" /> : <SoundOnIcon className="w-5 h-5" />}
          </button>

          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="Pause game"
            className="btn-secondary w-10 h-10 md:w-11 md:h-11 rounded-xl flex items-center justify-center cursor-pointer shrink-0 focus-visible:outline-2 focus-visible:outline-[#ffbe33]"
          >
            <PauseIcon className="w-5 h-5" />
          </button>
        </div>
      </div>

      {/* Contextual Top-Center Drift Combo & Event Toast (hidden when idle) */}
      <div className="fixed top-[98px] md:top-5 left-1/2 -translate-x-1/2 flex flex-col items-center gap-2 pointer-events-none">
        <div
          ref={comboWrapRef}
          className={`flex flex-col items-center transition-opacity duration-150 ${
            hud.comboActive ? 'opacity-100' : 'opacity-0'
          }`}
          data-testid="hud-combo"
        >
          <div className="flex items-baseline gap-2 whitespace-nowrap">
            <span
              className={`font-display font-extrabold text-2xl md:text-4xl leading-none tabular-nums combo-stroke ${
                hud.isDrifting ? 'text-[#ffbe33]' : 'text-[#f7f3ea]'
              }`}
            >
              {hud.comboMultiplier}×
            </span>
            <span className="font-display font-bold text-base md:text-xl leading-none text-[#ffcf40] hero-stroke tabular-nums">
              {hud.isDrifting ? 'DRIFT' : 'CHAIN'} +${hud.comboPending}
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-36 md:w-44 rounded-sm bg-[#111c24]/90 overflow-hidden border border-[#f7f3ea]/30">
            <div
              ref={comboBarRef}
              className="h-full w-full bg-[#ffbe33] origin-left"
              style={{ transform: 'scaleX(0)' }}
            />
          </div>
        </div>

        {hud.toast && (
          <div
            key={hud.toast.id}
            className={`enamel-panel rounded-lg px-3.5 py-1.5 text-xs md:text-sm font-bold whitespace-nowrap ${
              hud.toast.tone === 'gold'
                ? 'text-[#ffbe33] border-[#f0a500]'
                : hud.toast.tone === 'warm'
                  ? 'text-[#ff9c59]'
                  : 'text-[#f7f3ea]'
            }`}
          >
            {hud.toast.text}
          </div>
        )}

        {hud.inShopZone && !hud.toast && (
          <div className="enamel-panel-warm rounded-lg px-3.5 py-1.5 text-xs md:text-sm font-bold text-[#ffbe33] whitespace-nowrap">
            Frostbell Garage · Press E or B to upgrade
          </div>
        )}
      </div>

      {/* Bottom Perimeter: Minimap (left), Subtle Hint (center desktop), Boost & Speed (right) */}
      <div className="fixed left-0 right-0 bottom-0 p-3 md:p-5 flex items-end justify-between gap-3">
        {/* Desktop Minimap (hidden on tiny phones during active touch steering to keep viewport clean) */}
        <div className="hidden md:flex flex-col items-start gap-1">
          <div className="enamel-panel rounded-xl p-1.5">
            <canvas
              ref={minimapRef}
              width={120}
              height={120}
              className="block w-[120px] h-[120px] rounded-lg"
              aria-label="Town snow map"
            />
          </div>
        </div>

        {/* Quiet Single-Line Desktop Control Hint */}
        <p className="hidden lg:block text-xs font-semibold text-[#f7f3ea] bg-[#182732]/85 border border-[#f7f3ea]/15 px-3 py-1 rounded-lg whitespace-nowrap">
          WASD Move · Space Drift · Shift Boost · H Horn · B Shop · P Pause
        </p>

        {/* Bottom-Right Speed & Turbo Gauge (desktop) */}
        <div className="hidden md:flex enamel-panel rounded-xl px-4 py-2.5 flex-col items-end gap-1.5 min-w-[152px]">
          <div className="flex items-baseline gap-1.5">
            <span
              ref={speedTextRef}
              className="font-display font-extrabold text-2xl leading-none tabular-nums text-[#f7f3ea]"
            >
              0
            </span>
            <span className="text-[11px] font-semibold text-[#c7d9e8]">km/h</span>
          </div>
          <div className="h-2 w-full rounded-sm bg-[#0f1a22] overflow-hidden border border-[#f7f3ea]/20">
            <div
              ref={boostBarRef}
              className="h-full w-full bg-[#ff7a2f] origin-left"
              style={{ transform: 'scaleX(1)' }}
            />
          </div>
          <span className="text-[10px] font-bold tracking-wider text-[#c7d9e8] uppercase">
            Shift boost
          </span>
        </div>

        {/* Mobile / Narrow-Screen Touch Controls */}
        <div className="flex md:hidden w-full items-end justify-between pointer-events-auto pb-1">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              aria-label="Steer left"
              className="touch-pad btn-secondary w-16 h-16 rounded-2xl font-display font-extrabold text-xl flex items-center justify-center"
              {...bindPad('left')}
            >
              ◀
            </button>
            <button
              type="button"
              aria-label="Steer right"
              className="touch-pad btn-secondary w-16 h-16 rounded-2xl font-display font-extrabold text-xl flex items-center justify-center"
              {...bindPad('right')}
            >
              ▶
            </button>
          </div>

          <div className="flex items-end gap-2.5">
            <button
              type="button"
              aria-label="Drift"
              className="touch-pad btn-gold w-14 h-14 rounded-2xl font-display font-bold text-xs flex items-center justify-center"
              {...bindPad('drift')}
            >
              Drift
            </button>
            <button
              type="button"
              aria-label="Drive forward"
              className="touch-pad btn-primary w-16 h-16 rounded-2xl font-display font-bold text-sm flex items-center justify-center"
              {...bindPad('gas')}
            >
              Go
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
