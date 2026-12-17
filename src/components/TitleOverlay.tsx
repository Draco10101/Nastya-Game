import { TitleLockup } from './Icons';

interface TitleOverlayProps {
  day: number;
  hasSavedProgress: boolean;
  onStart: () => void;
  onNewCareer: () => void;
}

export function TitleOverlay({ day, hasSavedProgress, onStart, onNewCareer }: TitleOverlayProps) {
  return (
    <div className="fixed inset-0 z-20 pointer-events-none flex flex-col justify-between title-scrim">
      <div className="flex-1 flex items-start md:items-center px-6 pt-12 md:px-14 md:pt-0 lg:px-20">
        <div className="max-w-md pointer-events-auto flex flex-col items-start gap-5">
          <TitleLockup />
          <p className="text-[16px] md:text-[17px] leading-relaxed text-[#f7f3ea] font-medium max-w-[34ch] [text-shadow:0_2px_8px_rgba(10,18,26,0.85)]">
            Clear the streets of Frostbell, chain crisp snow drifts, and upgrade your alpine plow.
          </p>
          <div className="flex items-center gap-5 pt-1">
            <button
              type="button"
              data-start="true"
              onClick={onStart}
              className="btn-primary font-display font-bold text-lg md:text-xl tracking-wide px-8 py-3.5 rounded-xl cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffbe33]"
            >
              {hasSavedProgress ? `Continue Day ${day}` : 'Play'}
            </button>
            {hasSavedProgress && (
              <button
                type="button"
                onClick={onNewCareer}
                className="text-sm font-semibold text-[#e6eef5] hover:text-[#ffbe33] underline underline-offset-4 cursor-pointer whitespace-nowrap shrink-0 [text-shadow:0_1px_4px_rgba(10,18,26,0.9)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#ffbe33]"
              >
                New career
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="px-6 pb-5 md:px-14 md:pb-6 lg:px-20">
        <p className="text-xs md:text-[13px] font-semibold tracking-wide text-[#eef4fa] [text-shadow:0_1px_6px_rgba(10,18,26,0.95)]">
          WASD / Arrows Drive · Space Drift · Shift Boost · B Shop · H Horn · P Pause
        </p>
      </div>
    </div>
  );
}
