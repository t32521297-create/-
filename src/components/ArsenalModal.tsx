import { useMemo, useState } from 'react';
import { X, Check } from 'lucide-react';
import type { GameMode, OpticId, WeaponCategory, WindState } from '../shared/types.ts';
import { CATEGORY_LABELS, getWeapon, OPTICS, SUPPRESSOR_PRICE, WEAPONS } from '../game/weapons.ts';
import { simulateDropTable } from '../game/ballistics.ts';

interface ArsenalModalProps {
  selectedWeaponId: string;
  selectedOpticId: OpticId;
  selectedSuppressed: boolean;
  wind: WindState;
  inGame: boolean;
  mode: GameMode;
  credits: number;
  ownedWeapons: string[];
  buyPhaseSecondsLeft: number;
  onApply: (weaponId: string, opticId: OpticId, suppressed: boolean) => void;
  onClose: () => void;
}

const CATEGORIES: WeaponCategory[] = ['ar', 'mg', 'dmr', 'sniper', 'smg', 'pistol', 'launcher'];

export function ArsenalModal({
  selectedWeaponId,
  selectedOpticId,
  selectedSuppressed,
  wind,
  inGame,
  mode,
  credits,
  ownedWeapons,
  buyPhaseSecondsLeft,
  onApply,
  onClose,
}: ArsenalModalProps) {
  const initialWeapon = getWeapon(selectedWeaponId);
  const [cat, setCat] = useState<WeaponCategory>(initialWeapon.category);
  const [weaponId, setWeaponId] = useState<string>(selectedWeaponId);
  const [opticId, setOpticId] = useState<OpticId>(selectedOpticId);
  const [suppressed, setSuppressed] = useState<boolean>(selectedSuppressed);

  const weapon = getWeapon(weaponId);
  const filteredWeapons = useMemo(
    () => WEAPONS.filter((w) => w.category === cat),
    [cat]
  );

  const dropTable = useMemo(() => {
    const dists = weapon.isExplosive
      ? [50, 100, 150, 200, 300]
      : weapon.category === 'pistol'
      ? [25, 50, 100, 150]
      : weapon.category === 'smg'
      ? [50, 100, 150, 200, 300]
      : weapon.category === 'sniper'
      ? [100, 200, 400, 600, 800, 1000]
      : [100, 200, 300, 400, 600];

    return dists.map((d) => ({
      distance: d,
      ...simulateDropTable(weapon, d, wind.speed, suppressed && weapon.canSuppress),
    }));
  }, [weapon, wind.speed, suppressed]);

  const handleSelectWeapon = (id: string) => {
    const w = getWeapon(id);
    setWeaponId(w.id);
    setOpticId(w.allowedOptics.includes(opticId) ? opticId : w.defaultOptic);
    if (!w.canSuppress) setSuppressed(false);
  };

  const isFreeMode = !inGame || mode === 'range';
  const safeOptic = weapon.allowedOptics.includes(opticId) ? opticId : weapon.defaultOptic;
  const safeSuppressed = weapon.canSuppress ? suppressed : false;
  const isOwned = (id: string) => isFreeMode || ownedWeapons.includes(id) || getWeapon(id).price === 0;
  const weaponCost = isOwned(weapon.id) ? 0 : weapon.price;
  const opticCost = isFreeMode ? 0 : OPTICS[safeOptic].price;
  const supCost = !isFreeMode && safeSuppressed ? SUPPRESSOR_PRICE : 0;
  const totalCost = weaponCost + opticCost + supCost;
  const canAfford = isFreeMode || credits >= totalCost;

  const handleEquip = () => {
    if (!canAfford) return;
    onApply(weapon.id, safeOptic, safeSuppressed);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0e0c]/90 flex items-center justify-center p-2 sm:p-5">
      <div className="w-full max-w-4xl h-[92vh] sm:h-[84vh] bg-[#101511] border border-[#344035] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-[#283229] shrink-0">
          <div className="min-w-0">
            <h2 className="font-display text-xl font-semibold text-[#f1f2ea] leading-tight">
              {inGame && mode !== 'range' ? 'Закупка и арсенал' : 'Виртуальный арсенал'}
            </h2>
            <div className="text-xs text-[#9ea58f] truncate">
              {WEAPONS.length} образцов · Ветер {wind.speed.toFixed(1)} м/с
              {inGame && buyPhaseSecondsLeft > 0 && mode !== 'range' && (
                <span className="ml-2 text-[#d99a38] font-mono-tac">
                  · Фаза закупки: {buyPhaseSecondsLeft} с
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="px-3 py-1.5 bg-[#161c17] border border-[#384439] text-right">
              <div className="text-[10px] text-[#8e9580] leading-none">Баланс</div>
              <div className="font-mono-tac text-sm font-bold text-[#d99a38] leading-tight">
                {mode === 'range' ? '∞' : `$${credits}`}
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center bg-[#182019] hover:bg-[#242f26] border border-[#344035] text-[#dfe3d5] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Category segmented filter */}
        <div className="px-3 py-2 border-b border-[#263027] flex gap-1.5 overflow-x-auto tac-scroll shrink-0">
          {CATEGORIES.map((c) => {
            const count = WEAPONS.filter((w) => w.category === c).length;
            return (
              <button
                key={c}
                type="button"
                onClick={() => setCat(c)}
                className={`min-h-[40px] px-3 text-xs font-medium whitespace-nowrap shrink-0 border transition-colors cursor-pointer ${
                  cat === c
                    ? 'bg-[#2a362c] border-[#d99a38] text-[#f5f6f0]'
                    : 'bg-[#161c17] border-[#2c362d] text-[#aeb49f] hover:text-[#edf0e6]'
                }`}
              >
                {CATEGORY_LABELS[c]} ({count})
              </button>
            );
          })}
        </div>

        {/* Split body: Weapon list + Ballistics inspector */}
        <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
          {/* Weapons list */}
          <div className="md:col-span-5 overflow-y-auto tac-scroll border-b md:border-b-0 md:border-r border-[#263027] divide-y divide-[#1f2720] max-h-[38vh] md:max-h-none">
            {filteredWeapons.map((w) => {
              const active = w.id === weapon.id;
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => handleSelectWeapon(w.id)}
                  className={`w-full min-h-[56px] px-4 py-2.5 text-left flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                    active ? 'bg-[#1f2920]' : 'bg-transparent hover:bg-[#171d18]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className={`text-sm font-medium truncate ${active ? 'text-[#f4c063]' : 'text-[#eceee6]'}`}>
                      {w.name}
                    </div>
                    <div className="text-[11px] text-[#979e88] truncate">
                      {w.caliber} · {w.muzzleVelocity} м/с · {w.magSize} патр.
                    </div>
                  </div>
                  <div className="text-[11px] font-mono-tac shrink-0 text-right">
                    {isFreeMode ? (
                      <span className="text-[#9ca28e]">
                        {w.price === 0 ? 'БАЗА' : `$${w.price}`}
                      </span>
                    ) : isOwned(w.id) ? (
                      <span className="text-[#7cc466]">КУПЛ.</span>
                    ) : (
                      <span className={credits >= w.price ? 'text-[#d99a38]' : 'text-[#cf5c4c]'}>
                        ${w.price}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Selected weapon specs, optic, suppressor, ballistic drop table */}
          <div className="md:col-span-7 overflow-y-auto tac-scroll p-4 space-y-4">
            <div>
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="font-display text-2xl font-semibold text-[#f1f2ea]">
                  {weapon.name}
                </h3>
                <span className="font-mono-tac text-xs text-[#d99a38]">{weapon.caliber}</span>
              </div>
              <p className="mt-1 text-xs text-[#aeb49f] leading-relaxed">{weapon.description}</p>
            </div>

            {/* Key ballistic metrics */}
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 text-xs">
              <div className="p-2.5 bg-[#161c17] border border-[#2a332b]">
                <div className="text-[#8e9580]">Скорость</div>
                <div className="font-mono-tac text-sm font-semibold text-[#eceee6]">
                  {Math.round(suppressed && weapon.canSuppress ? weapon.muzzleVelocity * 0.96 : weapon.muzzleVelocity)} м/с
                </div>
              </div>
              <div className="p-2.5 bg-[#161c17] border border-[#2a332b]">
                <div className="text-[#8e9580]">Урон</div>
                <div className="font-mono-tac text-sm font-semibold text-[#eceee6]">{weapon.damage}</div>
              </div>
              <div className="p-2.5 bg-[#161c17] border border-[#2a332b]">
                <div className="text-[#8e9580]">Темп</div>
                <div className="font-mono-tac text-sm font-semibold text-[#eceee6]">{weapon.rpm} /мин</div>
              </div>
              <div className="p-2.5 bg-[#161c17] border border-[#2a332b]">
                <div className="text-[#8e9580]">Магазин</div>
                <div className="font-mono-tac text-sm font-semibold text-[#eceee6]">{weapon.magSize}</div>
              </div>
              <div className="p-2.5 bg-[#161c17] border border-[#2a332b]">
                <div className="text-[#8e9580]">AirFriction</div>
                <div className="font-mono-tac text-xs font-semibold text-[#eceee6]">{weapon.airFriction}</div>
              </div>
              <div className="p-2.5 bg-[#161c17] border border-[#2a332b]">
                <div className="text-[#8e9580]">Масса пули</div>
                <div className="font-mono-tac text-sm font-semibold text-[#eceee6]">{weapon.bulletMass} г</div>
              </div>
              <div className="p-2.5 bg-[#161c17] border border-[#2a332b]">
                <div className="text-[#8e9580]">Вес</div>
                <div className="font-mono-tac text-sm font-semibold text-[#eceee6]">{weapon.weightKg} кг</div>
              </div>
              <div className="p-2.5 bg-[#161c17] border border-[#2a332b]">
                <div className="text-[#8e9580]">Перезарядка</div>
                <div className="font-mono-tac text-sm font-semibold text-[#eceee6]">{weapon.reloadTime} с</div>
              </div>
            </div>

            {/* Optic selection */}
            <div>
              <div className="text-xs text-[#a5ab96] mb-1.5">Оптический прицел</div>
              <div className="flex flex-wrap gap-1.5">
                {weapon.allowedOptics.map((oid) => {
                  const opt = OPTICS[oid];
                  const active = oid === opticId;
                  return (
                    <button
                      key={oid}
                      type="button"
                      onClick={() => setOpticId(oid)}
                      className={`min-h-[40px] px-3 border text-xs font-medium transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#2a362c] border-[#d99a38] text-[#f4f5ef]'
                          : 'bg-[#161c17] border-[#2e382f] text-[#b4b9a6]'
                      }`}
                    >
                      {opt.shortName}
                      {!isFreeMode && opt.price > 0 && (
                        <span className="ml-1.5 font-mono-tac text-[#d99a38]">${opt.price}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Suppressor toggle */}
            {weapon.canSuppress && (
              <label className="flex items-center gap-2.5 min-h-[42px] px-3 bg-[#161c17] border border-[#2e382f] text-xs text-[#dde1d3] cursor-pointer w-fit">
                <input
                  type="checkbox"
                  checked={suppressed}
                  onChange={(e) => setSuppressed(e.target.checked)}
                  className="w-4 h-4 accent-[#d99a38]"
                />
                <span>
                  Установить глушитель (ПБС)
                  {!isFreeMode && (
                    <span className="ml-1.5 font-mono-tac text-[#d99a38]">+${SUPPRESSOR_PRICE}</span>
                  )}
                </span>
              </label>
            )}

            {/* Live Ballistic Drop Table */}
            <div>
              <div className="text-xs text-[#a5ab96] mb-1.5">
                Баллистическая таблица (боковой ветер {wind.speed.toFixed(1)} м/с)
              </div>
              <div className="overflow-x-auto border border-[#2a332b]">
                <table className="w-full text-xs font-mono-tac">
                  <thead className="bg-[#171e18] text-[#9ea58f]">
                    <tr>
                      <th className="py-2 px-2.5 text-left font-medium">Дист.</th>
                      <th className="py-2 px-2.5 text-right font-medium">Падение</th>
                      <th className="py-2 px-2.5 text-right font-medium">Ветер</th>
                      <th className="py-2 px-2.5 text-right font-medium">Время</th>
                      <th className="py-2 px-2.5 text-right font-medium">Скор.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#202821] text-[#e5e8dd]">
                    {dropTable.map((row) => (
                      <tr key={row.distance}>
                        <td className="py-1.5 px-2.5 text-[#d99a38]">{row.distance} м</td>
                        <td className="py-1.5 px-2.5 text-right">{row.dropMeters.toFixed(2)} м</td>
                        <td className="py-1.5 px-2.5 text-right">{row.windDriftMeters.toFixed(2)} м</td>
                        <td className="py-1.5 px-2.5 text-right">{row.flightTimeSec.toFixed(2)} с</td>
                        <td className="py-1.5 px-2.5 text-right">{Math.round(row.remainingVelocity)} м/с</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>

        {/* Bottom Apply CTA */}
        <div className="px-4 py-3 border-t border-[#283229] flex items-center justify-between gap-2 shrink-0 bg-[#131814]">
          <div className="text-xs">
            {!canAfford ? (
              <span className="text-[#ef6a58] font-medium">
                Недостаточно средств (нужно ${totalCost})
              </span>
            ) : !isFreeMode && totalCost > 0 ? (
              <span className="text-[#b8bda8] font-mono-tac">
                К оплате: <span className="text-[#d99a38]">${totalCost}</span>
              </span>
            ) : (
              <span className="text-[#8e9580]">
                {inGame && mode !== 'range' ? 'Уже в собственности' : 'Бесплатно'}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 bg-[#1a221b] hover:bg-[#242e25] border border-[#344035] text-sm text-[#d1d6c5] cursor-pointer"
            >
              Отмена
            </button>
            <button
              type="button"
              disabled={!canAfford}
              onClick={handleEquip}
              className="min-h-[44px] px-5 bg-[#d99a38] hover:bg-[#e5a847] disabled:opacity-45 disabled:cursor-not-allowed text-[#111510] text-sm font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Check className="w-4 h-4" />
              <span>
                {!isFreeMode && totalCost > 0 ? `Купить ($${totalCost})` : 'Экипировать'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
