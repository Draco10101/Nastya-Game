import { getUpgradeCost, PAINT_DEFS, UPGRADE_DEFS } from '../game/config';
import type { HudSnapshot, PaintId, UpgradeId } from '../game/types';
import { CoinIcon, ShopIcon, UpgradeIcon } from './Icons';

interface ShopModalProps {
  hud: HudSnapshot;
  onBuyUpgrade: (id: UpgradeId) => void;
  onChoosePaint: (id: PaintId) => void;
  onClose: () => void;
}

export function ShopModal({ hud, onBuyUpgrade, onChoosePaint, onClose }: ShopModalProps) {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#0d1720]/65"
      role="dialog"
      aria-modal="true"
      aria-labelledby="shop-title"
    >
      <div className="enamel-panel-warm rounded-2xl w-full max-w-xl p-5 md:p-7 flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between gap-4 border-b border-[#f7f3ea]/15 pb-4">
          <div className="flex items-center gap-3">
            <ShopIcon className="w-7 h-7 shrink-0" />
            <div>
              <h2 id="shop-title" className="font-display font-extrabold text-2xl leading-tight text-[#f7f3ea]">
                Frostbell Garage
              </h2>
              <p className="text-xs text-[#c7d9e8]">Upgrades stay equipped across every day shift.</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <CoinIcon className="w-6 h-6" />
            <span
              className="font-display font-extrabold text-2xl tabular-nums text-[#ffbe33]"
              data-testid="shop-cash"
            >
              ${hud.cash}
            </span>
          </div>
        </div>

        {/* 4 Core Truck Upgrades */}
        <div className="flex flex-col divide-y divide-[#f7f3ea]/10">
          {UPGRADE_DEFS.map((def) => {
            const level = hud.upgrades[def.id];
            const cost = getUpgradeCost(def.id, level);
            const maxed = cost === null;
            const affordable = !maxed && hud.cash >= cost;

            return (
              <div key={def.id} className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4">
                <div className="flex items-start gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-lg bg-[#111c24] border border-[#f7f3ea]/18 flex items-center justify-center shrink-0 mt-0.5">
                    <UpgradeIcon id={def.id} className="w-6 h-6" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-baseline gap-2.5 flex-wrap">
                      <h3 className="font-display font-bold text-base text-[#f7f3ea]">{def.name}</h3>
                      <span className="text-xs font-semibold text-[#ffbe33] tabular-nums">
                        {def.statLabel(level)}
                      </span>
                    </div>
                    <p className="text-xs text-[#c7d9e8] mt-0.5 leading-snug">{def.effect}</p>
                    <div className="flex items-center gap-1.5 mt-2" aria-label={`${def.name} level ${level} of ${def.maxLevel}`}>
                      {Array.from({ length: def.maxLevel }, (_, idx) => (
                        <span
                          key={idx}
                          className={`h-1.5 w-6 rounded-xs ${
                            idx < level ? 'bg-[#f0a500]' : 'bg-[#0f1a22] border border-[#f7f3ea]/20'
                          }`}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  disabled={!affordable}
                  onClick={() => onBuyUpgrade(def.id)}
                  aria-label={maxed ? `${def.name} maxed` : `Buy ${def.name} for $${cost}`}
                  className="btn-gold rounded-xl px-4 py-2.5 font-display font-bold text-sm tabular-nums whitespace-nowrap shrink-0 min-w-[96px] cursor-pointer focus-visible:outline-2 focus-visible:outline-[#fff2cf]"
                >
                  {maxed ? 'Maxed' : `Buy $${cost}`}
                </button>
              </div>
            );
          })}
        </div>

        {/* Truck Cab Paint Finishes */}
        <div className="border-t border-[#f7f3ea]/15 pt-4 flex flex-col gap-2.5">
          <h3 className="font-display font-bold text-sm text-[#f7f3ea]">Cab Paint</h3>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {PAINT_DEFS.map((paint) => {
              const owned = hud.ownedPaints.includes(paint.id);
              const active = hud.activePaint === paint.id;
              const canBuy = !owned && hud.cash >= paint.cost;

              return (
                <button
                  key={paint.id}
                  type="button"
                  disabled={!owned && !canBuy}
                  onClick={() => onChoosePaint(paint.id)}
                  aria-pressed={active}
                  aria-label={`${paint.name}, ${active ? 'equipped' : owned ? 'equip' : `buy for $${paint.cost}`}`}
                  className={`rounded-xl px-3 py-2 flex items-center gap-2 text-left text-xs font-semibold cursor-pointer border transition-colors focus-visible:outline-2 focus-visible:outline-[#ffbe33] ${
                    active
                      ? 'bg-[#2a4050] border-[#ffbe33] text-[#f7f3ea]'
                      : owned
                        ? 'bg-[#13202a] border-[#f7f3ea]/25 text-[#e2ecf4] hover:border-[#f7f3ea]/60'
                        : 'bg-[#13202a] border-[#f7f3ea]/15 text-[#c7d9e8] disabled:opacity-45 disabled:cursor-not-allowed hover:border-[#f0a500]'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-sm border border-[#f7f3ea]/60 shrink-0"
                    style={{ backgroundColor: paint.hex }}
                    aria-hidden="true"
                  />
                  <span className="truncate">
                    {active ? 'Equipped' : owned ? paint.name.split(' ')[1] : `$${paint.cost}`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Footer Action */}
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="btn-primary font-display font-bold text-base px-6 py-2.5 rounded-xl cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#ffbe33]"
          >
            {hud.outcome !== null ? 'Done' : 'Back to Street'}
          </button>
        </div>
      </div>
    </div>
  );
}
