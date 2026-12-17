import type { HudSnapshot } from '../game/types';

interface StatusModalProps {
  hud: HudSnapshot;
  onResume: () => void;
  onNextOrRetry: () => void;
  onRestartShift: () => void;
  onOpenShop: () => void;
  onReturnTitle: () => void;
  onResetCareer: () => void;
}

export function StatusModal({
  hud,
  onResume,
  onNextOrRetry,
  onRestartShift,
  onOpenShop,
  onReturnTitle,
  onResetCareer,
}: StatusModalProps) {
  const isPause = hud.phase === 'paused';
  const isVictory = hud.phase === 'gameover' && hud.outcome === 'victory';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0d1720]/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="status-modal-title"
    >
      <div className="enamel-panel-warm rounded-2xl w-full max-w-md p-6 md:p-7 flex flex-col gap-5 text-center">
        <div>
          <h2 id="status-modal-title" className="font-display font-extrabold text-3xl text-[#f7f3ea]">
            {isPause ? 'Paused' : isVictory ? `Day ${hud.day} Cleared` : 'Shift Ended'}
          </h2>
          <p className="text-sm text-[#c7d9e8] mt-1.5">
            {isPause
              ? `Day ${hud.day} · ${hud.clearedPct}% of ${hud.targetPct}% cleared`
              : isVictory
                ? 'Frostbell is open for traffic. Spend your bonus before the next snowfall.'
                : 'Your cash and truck upgrades are safe. Tune up in the garage and roll back out.'}
          </p>
        </div>

        {/* Stat Row (Victory / Defeat) */}
        {!isPause && (
          <div className="grid grid-cols-3 gap-3 border-y border-[#f7f3ea]/15 py-4">
            <div className="flex flex-col items-center gap-0.5">
              <span className="font-display font-extrabold text-2xl tabular-nums text-[#f7f3ea]">
                {hud.clearedPct}%
              </span>
              <span className="text-[11px] font-semibold text-[#c7d9e8]">
                Goal {hud.targetPct}%
              </span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <span className="font-display font-extrabold text-2xl tabular-nums text-[#ffbe33]">
                ${hud.bestComboShift}
              </span>
              <span className="text-[11px] font-semibold text-[#c7d9e8]">Best combo</span>
            </div>
            <div className="flex flex-col items-center gap-0.5">
              <span className="font-display font-extrabold text-2xl tabular-nums text-[#ffbe33]">
                +${isVictory ? hud.lastShiftBonus : hud.shiftCashEarned}
              </span>
              <span className="text-[11px] font-semibold text-[#c7d9e8]">
                {isVictory ? 'Shift bonus' : 'Earned'}
              </span>
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-col gap-2.5">
          {isPause ? (
            <>
              <button
                type="button"
                onClick={onResume}
                className="btn-primary font-display font-bold text-base py-3 rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffbe33]"
              >
                Resume
              </button>
              <button
                type="button"
                onClick={onOpenShop}
                className="btn-gold font-display font-bold text-base py-2.5 rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-[#fff2cf]"
              >
                Open Shop (${hud.cash})
              </button>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={onRestartShift}
                  className="btn-secondary font-display font-bold text-sm py-2.5 rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffbe33]"
                >
                  Restart Shift
                </button>
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="btn-secondary font-display font-bold text-sm py-2.5 rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffbe33]"
                >
                  Title
                </button>
              </div>
              {hud.hasSavedProgress && (
                <button
                  type="button"
                  onClick={onResetCareer}
                  className="mt-1 text-xs font-semibold text-[#c7d9e8] hover:text-[#ff7a59] underline underline-offset-4 cursor-pointer self-center"
                >
                  Reset saved career
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                data-start="true"
                onClick={onNextOrRetry}
                className="btn-primary font-display font-bold text-lg py-3 rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffbe33]"
              >
                {isVictory ? `Start Day ${hud.day + 1}` : 'Try Again'}
              </button>
              <button
                type="button"
                onClick={onOpenShop}
                className="btn-gold font-display font-bold text-base py-2.5 rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-[#fff2cf]"
              >
                Open Shop (${hud.cash})
              </button>
              <button
                type="button"
                onClick={onReturnTitle}
                className="btn-secondary font-display font-bold text-sm py-2.5 rounded-xl cursor-pointer focus-visible:outline-2 focus-visible:outline-[#ffbe33]"
              >
                Title
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
