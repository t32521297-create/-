import { useRef, useState } from 'react';
import { Crosshair, RotateCw, Minus, Plus, X } from 'lucide-react';
import type { FireMode, Stance, TouchButtonId, TouchButtonPos } from '../shared/types.ts';

interface TouchControlsProps {
  visible: boolean;
  ads: boolean;
  stance: Stance;
  fireMode: FireMode;
  zeroRange: number;
  holdingBreath: boolean;
  buttonScale: number;
  clawLayout: boolean;
  leftFireButton: boolean;
  adsMode: 'toggle' | 'hold';
  touchLayout?: Partial<Record<TouchButtonId, TouchButtonPos>>;
  grenadeAiming: boolean;
  grenadePower: number;
  onJoystick: (x: number, y: number) => void;
  onLookDelta: (dx: number, dy: number) => void;
  onFireChange: (held: boolean) => void;
  onToggleAds: () => void;
  onSetAds: (v: boolean) => void;
  onReload: () => void;
  onCycleStance: () => void;
  onCycleFireMode: () => void;
  onAdjustZero: (delta: number) => void;
  onBreathChange: (held: boolean) => void;
  nearVehicle: boolean;
  drivingVehicle: boolean;
  onToggleVehicle: () => void;
  onToggleVehicleCam?: () => void;
  onHorn: () => void;
  grenades: number;
  medkits: number;
  bandages: number;
  nearAmmoBox: boolean;
  onStartGrenadeAim: () => void;
  onSetGrenadePower: (power: number) => void;
  onReleaseGrenade: () => void;
  onCancelGrenade: () => void;
  onUseHeal: (kind: 'bandage' | 'medkit') => void;
  onResupply: () => void;
}

const STANCE_LABEL: Record<Stance, string> = {
  stand: 'СТОЯ',
  crouch: 'ПРИС.',
  prone: 'ЛЁЖА',
};

const DEFAULT_CUSTOM_POS: Record<TouchButtonId, TouchButtonPos> = {
  joystick: { x: 14, y: 74, scale: 1 },
  fire: { x: 89, y: 76, scale: 1 },
  leftFire: { x: 9, y: 26, scale: 1 },
  ads: { x: 75, y: 78, scale: 1 },
  reload: { x: 90, y: 58, scale: 1 },
  stance: { x: 80, y: 58, scale: 1 },
  fireMode: { x: 70, y: 58, scale: 1 },
  grenade: { x: 90, y: 46, scale: 1 },
  medkit: { x: 80, y: 46, scale: 1 },
  bandage: { x: 70, y: 46, scale: 1 },
  vehicle: { x: 88, y: 34, scale: 1 },
  resupply: { x: 74, y: 34, scale: 1 },
};

export function TouchControls({
  visible,
  ads,
  stance,
  fireMode,
  zeroRange,
  holdingBreath,
  buttonScale,
  clawLayout,
  leftFireButton,
  adsMode,
  touchLayout,
  grenadeAiming,
  grenadePower,
  onJoystick,
  onLookDelta,
  onFireChange,
  onToggleAds,
  onSetAds,
  onReload,
  onCycleStance,
  onCycleFireMode,
  onAdjustZero,
  onBreathChange,
  nearVehicle,
  drivingVehicle,
  onToggleVehicle,
  onToggleVehicleCam,
  onHorn,
  grenades,
  medkits,
  bandages,
  nearAmmoBox,
  onStartGrenadeAim,
  onSetGrenadePower,
  onReleaseGrenade,
  onCancelGrenade,
  onUseHeal,
  onResupply,
}: TouchControlsProps) {
  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const lookPointerId = useRef<number | null>(null);
  const lastLook = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const [joyKnob, setJoyKnob] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [joyActive, setJoyActive] = useState(false);

  if (!visible) return null;

  const hasCustomLayout = Boolean(touchLayout && Object.keys(touchLayout).length > 0);
  const MAX_JOY = 46;

  const posStyle = (id: TouchButtonId): React.CSSProperties => {
    const p = touchLayout?.[id] ?? DEFAULT_CUSTOM_POS[id];
    const sc = (p.scale ?? 1) * buttonScale;
    return {
      position: 'fixed',
      left: `${p.x}%`,
      top: `${p.y}%`,
      transform: `translate(-50%, -50%) scale(${sc})`,
    };
  };

  const onJoyDown = (e: React.PointerEvent) => {
    if (joyPointerId.current !== null) return;
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    joyPointerId.current = e.pointerId;
    joyOrigin.current = { x: e.clientX, y: e.clientY };
    setJoyActive(true);
    setJoyKnob({ x: 0, y: 0 });
  };

  const onJoyMove = (e: React.PointerEvent) => {
    if (joyPointerId.current !== e.pointerId) return;
    const dx = e.clientX - joyOrigin.current.x;
    const dy = e.clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, MAX_JOY);
    const angle = Math.atan2(dy, dx);
    const kx = Math.cos(angle) * clamped;
    const ky = Math.sin(angle) * clamped;
    setJoyKnob({ x: kx, y: ky });
    onJoystick(kx / MAX_JOY, -ky / MAX_JOY);
  };

  const onJoyUp = (e: React.PointerEvent) => {
    if (joyPointerId.current !== e.pointerId) return;
    joyPointerId.current = null;
    setJoyActive(false);
    setJoyKnob({ x: 0, y: 0 });
    onJoystick(0, 0);
  };

  const onLookDown = (e: React.PointerEvent) => {
    if (lookPointerId.current !== null) return;
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    lookPointerId.current = e.pointerId;
    lastLook.current = { x: e.clientX, y: e.clientY };
  };

  const onLookMove = (e: React.PointerEvent) => {
    if (lookPointerId.current !== e.pointerId) return;
    const dx = e.clientX - lastLook.current.x;
    const dy = e.clientY - lastLook.current.y;
    lastLook.current = { x: e.clientX, y: e.clientY };
    onLookDelta(dx, dy);
  };

  const onLookUp = (e: React.PointerEvent) => {
    if (lookPointerId.current === e.pointerId) {
      lookPointerId.current = null;
    }
  };

  const stop = (e: React.PointerEvent | React.MouseEvent | React.TouchEvent) => {
    e.stopPropagation();
  };

  const scaleStyle = { transform: `scale(${buttonScale})`, transformOrigin: 'bottom right' };
  const leftFireStyle = hasCustomLayout
    ? posStyle('leftFire')
    : { transform: `scale(${buttonScale})`, transformOrigin: 'top left' };

  const grenadeAimBar = grenadeAiming && !drivingVehicle && (
    <div
      onPointerDown={stop}
      className="pointer-events-auto fixed bottom-24 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-2.5 py-2 bg-[#0e120f]/94 border border-[#d99a38]"
    >
      {[
        { label: 'БЛИЗКО', p: 0.36 },
        { label: 'СРЕДНЕ', p: 0.7 },
        { label: 'ДАЛЕКО', p: 1.0 },
      ].map((opt) => (
        <button
          key={opt.label}
          type="button"
          onClick={() => onSetGrenadePower(opt.p)}
          className={`min-h-[36px] px-2.5 text-[10px] font-mono-tac border cursor-pointer ${
            Math.abs(grenadePower - opt.p) < 0.16
              ? 'bg-[#d99a38] border-[#f6d99c] text-[#111510] font-bold'
              : 'bg-[#171f18] border-[#3c4a3d] text-[#e0e4d6]'
          }`}
        >
          {opt.label}
        </button>
      ))}
      <button
        type="button"
        onClick={onReleaseGrenade}
        className="min-h-[36px] px-3 bg-[#c95645] border border-[#f2c4bc] text-[#fff] text-[10px] font-display font-bold cursor-pointer"
      >
        БРОСИТЬ
      </button>
      <button
        type="button"
        onClick={onCancelGrenade}
        className="min-h-[36px] w-9 bg-[#1a221b] border border-[#4a544a] text-[#dce0d2] flex items-center justify-center cursor-pointer"
        aria-label="Отменить бросок"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );

  // If the user customized positions in ControlLayoutEditor, render every button independently
  if (hasCustomLayout) {
    return (
      <div className="fixed inset-0 z-20 pointer-events-none select-none">
        {/* Background aim zone */}
        <div
          className="absolute inset-0 pointer-events-auto"
          onPointerDown={onLookDown}
          onPointerMove={onLookMove}
          onPointerUp={onLookUp}
          onPointerCancel={onLookUp}
        />

        {/* Custom-positioned Joystick */}
        <div
          style={posStyle('joystick')}
          onPointerDown={onJoyDown}
          onPointerMove={onJoyMove}
          onPointerUp={onJoyUp}
          onPointerCancel={onJoyUp}
          className={`pointer-events-auto w-28 h-28 rounded-full border-2 flex items-center justify-center transition-opacity ${
            joyActive
              ? 'border-[#d99a38]/85 bg-[#0e120f]/45 opacity-95'
              : 'border-[#dfe3d5]/30 bg-[#0e120f]/25 opacity-70'
          }`}
        >
          <div
            className="w-11 h-11 rounded-full bg-[#e6e8df]/75 border border-[#121612]"
            style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
          />
        </div>

        {leftFireButton && (
          <button
            type="button"
            style={leftFireStyle}
            onPointerDown={(e) => { stop(e); onFireChange(true); }}
            onPointerUp={(e) => { stop(e); onFireChange(false); }}
            onPointerLeave={() => onFireChange(false)}
            onPointerCancel={() => onFireChange(false)}
            className="pointer-events-auto w-14 h-14 rounded-full bg-[#c95645]/85 active:bg-[#e56a56] border-2 border-[#f2c4bc]/70 flex items-center justify-center text-[#fff] text-[10px] font-display font-bold tracking-wider cursor-pointer"
          >
            ОГОНЬ
          </button>
        )}

        {drivingVehicle && onToggleVehicleCam && (
          <button
            type="button"
            style={{
              position: 'fixed',
              left: `${Math.max(12, (touchLayout?.vehicle?.x ?? DEFAULT_CUSTOM_POS.vehicle.x) - 18)}%`,
              top: `${touchLayout?.vehicle?.y ?? DEFAULT_CUSTOM_POS.vehicle.y}%`,
              transform: `translate(-50%, -50%) scale(${(touchLayout?.vehicle?.scale ?? 1) * buttonScale})`,
            }}
            onPointerDown={stop}
            onClick={onToggleVehicleCam}
            className="pointer-events-auto h-11 px-3 bg-[#101511]/90 border border-[#d99a38]/75 text-[#f2dfb6] text-xs font-semibold cursor-pointer"
          >
            ВИД
          </button>
        )}
        {(nearVehicle || drivingVehicle) && (
          <button
            type="button"
            style={posStyle('vehicle')}
            onPointerDown={stop}
            onClick={onToggleVehicle}
            className="pointer-events-auto h-11 px-4 bg-[#d99a38]/95 border border-[#f5d59c] text-[#111510] text-xs font-display font-bold tracking-wider cursor-pointer"
          >
            {drivingVehicle ? 'ВЫЙТИ' : 'СЕСТЬ'}
          </button>
        )}

        {nearAmmoBox && !drivingVehicle && (
          <button
            type="button"
            style={posStyle('resupply')}
            onPointerDown={stop}
            onClick={onResupply}
            className="pointer-events-auto h-11 px-3 bg-[#2c4727]/95 border border-[#89bd6e] text-[#f2f6ee] text-xs font-display font-bold cursor-pointer"
          >
            ПАТР.
          </button>
        )}

        {!drivingVehicle && (
          <>
            <button
              type="button"
              style={posStyle('bandage')}
              onPointerDown={stop}
              onClick={() => onUseHeal('bandage')}
              disabled={bandages <= 0}
              className="pointer-events-auto min-w-[54px] h-10 px-2 bg-[#101511]/88 disabled:opacity-40 border border-[#3c4a3d] text-[10px] font-mono-tac text-[#dce5d5] cursor-pointer"
            >
              БИНТ <span className="text-[#89bd6e] font-bold">{bandages}</span>
            </button>
            <button
              type="button"
              style={posStyle('medkit')}
              onPointerDown={stop}
              onClick={() => onUseHeal('medkit')}
              disabled={medkits <= 0}
              className="pointer-events-auto min-w-[50px] h-10 px-2 bg-[#101511]/88 disabled:opacity-40 border border-[#3c4a3d] text-[10px] font-mono-tac text-[#f0dedc] cursor-pointer"
            >
              АПТ <span className="text-[#e05a47] font-bold">{medkits}</span>
            </button>
            <button
              type="button"
              style={posStyle('grenade')}
              onPointerDown={stop}
              onClick={() => (grenadeAiming ? onReleaseGrenade() : onStartGrenadeAim())}
              disabled={grenades <= 0}
              className={`pointer-events-auto min-w-[48px] h-10 px-2 disabled:opacity-40 border text-[10px] font-mono-tac cursor-pointer ${
                grenadeAiming
                  ? 'bg-[#d99a38] border-[#f6d99c] text-[#111510] font-bold'
                  : 'bg-[#101511]/88 border-[#6a562d] text-[#f2dfb6]'
              }`}
            >
              ГР <span className="font-bold">{grenades}</span>
            </button>
            <button
              type="button"
              style={posStyle('fireMode')}
              onPointerDown={stop}
              onClick={onCycleFireMode}
              className="pointer-events-auto min-w-[48px] h-11 px-2 bg-[#101511]/85 border border-[#3c4a3d] text-[11px] font-mono-tac text-[#e4e7dc] cursor-pointer"
            >
              {fireMode === 'AUTO' ? 'АВТ' : fireMode === 'BURST' ? 'ОЧ' : 'ОД'}
            </button>
            <button
              type="button"
              style={posStyle('stance')}
              onPointerDown={stop}
              onClick={onCycleStance}
              className="pointer-events-auto min-w-[54px] h-11 px-2 bg-[#101511]/85 border border-[#3c4a3d] text-[11px] font-medium text-[#e4e7dc] cursor-pointer"
            >
              {STANCE_LABEL[stance]}
            </button>
            <button
              type="button"
              style={posStyle('reload')}
              onPointerDown={stop}
              onClick={onReload}
              className="pointer-events-auto w-11 h-11 bg-[#101511]/85 border border-[#3c4a3d] flex items-center justify-center text-[#eceee6] cursor-pointer"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              style={posStyle('ads')}
              onPointerDown={(e) => {
                stop(e);
                if (adsMode === 'hold') onSetAds(true);
                else onToggleAds();
              }}
              onPointerUp={(e) => {
                stop(e);
                if (adsMode === 'hold') onSetAds(false);
              }}
              onPointerCancel={() => { if (adsMode === 'hold') onSetAds(false); }}
              className={`pointer-events-auto w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center text-[11px] font-display font-semibold cursor-pointer ${
                ads
                  ? 'bg-[#d99a38]/90 border-[#f5d59c] text-[#111510]'
                  : 'bg-[#101511]/85 border-[#8c9481]/60 text-[#eceee6]'
              }`}
            >
              <Crosshair className="w-5 h-5" />
              <span className="leading-none mt-0.5">ПРИЦ.</span>
            </button>
            <button
              type="button"
              style={posStyle('fire')}
              onPointerDown={(e) => { stop(e); onFireChange(true); }}
              onPointerUp={(e) => { stop(e); onFireChange(false); }}
              onPointerLeave={() => onFireChange(false)}
              onPointerCancel={() => onFireChange(false)}
              className="pointer-events-auto w-20 h-20 rounded-full bg-[#c95645]/88 active:bg-[#e86b56] border-2 border-[#f2c4bc]/80 flex items-center justify-center text-[#fff] font-display text-sm font-bold tracking-wider cursor-pointer"
            >
              ОГОНЬ
            </button>
          </>
        )}

        {grenadeAimBar}
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-20 pointer-events-none select-none">
      {/* Left virtual joystick zone */}
      <div
        className="absolute left-0 top-[24%] bottom-0 w-[38%] pointer-events-auto"
        onPointerDown={onJoyDown}
        onPointerMove={onJoyMove}
        onPointerUp={onJoyUp}
        onPointerCancel={onJoyUp}
      >
        <div
          className={`absolute left-7 bottom-24 w-28 h-28 rounded-full border-2 flex items-center justify-center transition-opacity ${
            joyActive
              ? 'border-[#d99a38]/85 bg-[#0e120f]/45 opacity-95'
              : 'border-[#dfe3d5]/30 bg-[#0e120f]/25 opacity-65'
          }`}
        >
          <div
            className="w-11 h-11 rounded-full bg-[#e6e8df]/75 border border-[#121612]"
            style={{ transform: `translate(${joyKnob.x}px, ${joyKnob.y}px)` }}
          />
        </div>
      </div>

      {/* Right drag-to-aim zone */}
      <div
        className="absolute right-0 top-[20%] bottom-0 w-[62%] pointer-events-auto"
        onPointerDown={onLookDown}
        onPointerMove={onLookMove}
        onPointerUp={onLookUp}
        onPointerCancel={onLookUp}
      />

      {leftFireButton && (
        <button
          type="button"
          style={leftFireStyle}
          onPointerDown={(e) => { stop(e); onFireChange(true); }}
          onPointerUp={(e) => { stop(e); onFireChange(false); }}
          onPointerLeave={() => onFireChange(false)}
          onPointerCancel={() => onFireChange(false)}
          className={`pointer-events-auto fixed ${
            clawLayout ? 'left-4 top-20 w-16 h-16' : 'left-4 top-28 w-14 h-14'
          } rounded-full bg-[#c95645]/85 active:bg-[#e56a56] border-2 border-[#f2c4bc]/70 flex items-center justify-center text-[#fff] text-[10px] font-display font-bold tracking-wider cursor-pointer`}
        >
          ОГОНЬ
        </button>
      )}

      {clawLayout && (
        <button
          type="button"
          onPointerDown={(e) => {
            stop(e);
            if (adsMode === 'hold') onSetAds(true);
            else onToggleAds();
          }}
          onPointerUp={(e) => {
            stop(e);
            if (adsMode === 'hold') onSetAds(false);
          }}
          onPointerCancel={() => { if (adsMode === 'hold') onSetAds(false); }}
          className={`pointer-events-auto fixed right-4 top-20 w-14 h-14 rounded-full border-2 flex flex-col items-center justify-center text-[10px] font-display font-semibold cursor-pointer ${
            ads
              ? 'bg-[#d99a38]/90 border-[#f5d59c] text-[#111510]'
              : 'bg-[#101511]/85 border-[#8c9481]/60 text-[#eceee6]'
          }`}
        >
          <Crosshair className="w-4 h-4" />
          <span>ПРИЦ</span>
        </button>
      )}

      {grenadeAimBar}

      {/* Right-thumb tactile cluster */}
      <div
        style={scaleStyle}
        className="pointer-events-auto fixed right-4 bottom-20 flex flex-col items-end gap-2.5"
      >
        {(nearVehicle || drivingVehicle || (nearAmmoBox && !drivingVehicle)) && (
          <div className="flex items-center gap-2">
            {nearAmmoBox && !drivingVehicle && (
              <button
                type="button"
                onPointerDown={stop}
                onClick={onResupply}
                className="h-12 px-3 bg-[#2c4727]/95 border border-[#89bd6e] text-[#f2f6ee] text-xs font-display font-bold tracking-wider cursor-pointer"
              >
                БОЕПРИП.
              </button>
            )}
            {drivingVehicle && onToggleVehicleCam && (
              <button
                type="button"
                onPointerDown={stop}
                onClick={onToggleVehicleCam}
                className="h-12 px-3 bg-[#101511]/90 border border-[#d99a38]/75 text-[#f2dfb6] text-xs font-semibold cursor-pointer"
              >
                ВИД
              </button>
            )}
            {drivingVehicle && (
              <button
                type="button"
                onPointerDown={stop}
                onClick={onHorn}
                className="h-12 px-3 bg-[#101511]/90 border border-[#5d684a] text-[#e8ebd9] text-xs font-semibold cursor-pointer"
              >
                СИГНАЛ
              </button>
            )}
            {(nearVehicle || drivingVehicle) && (
              <button
                type="button"
                onPointerDown={stop}
                onClick={onToggleVehicle}
                className="h-12 px-4 bg-[#d99a38]/95 border border-[#f5d59c] text-[#111510] text-xs font-display font-bold tracking-wider cursor-pointer"
              >
                {drivingVehicle ? 'ВЫЙТИ' : 'СЕСТЬ'}
              </button>
            )}
          </div>
        )}

        {!drivingVehicle && (
          <>
            {ads && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onPointerDown={stop}
                  onClick={() => onAdjustZero(-1)}
                  className="w-11 h-11 bg-[#101511]/85 border border-[#3c4a3d] text-[#eceee6] flex items-center justify-center cursor-pointer"
                >
                  <Minus className="w-4 h-4" />
                </button>
                <div className="px-2 py-1 bg-[#101511]/85 border border-[#3c4a3d] font-mono-tac text-[11px] text-[#d99a38]">
                  {zeroRange}м
                </div>
                <button
                  type="button"
                  onPointerDown={stop}
                  onClick={() => onAdjustZero(1)}
                  className="w-11 h-11 bg-[#101511]/85 border border-[#3c4a3d] text-[#eceee6] flex items-center justify-center cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onPointerDown={(e) => { stop(e); onBreathChange(true); }}
                  onPointerUp={(e) => { stop(e); onBreathChange(false); }}
                  onPointerCancel={() => onBreathChange(false)}
                  className={`h-11 px-2.5 border text-[11px] font-medium cursor-pointer ${
                    holdingBreath
                      ? 'bg-[#2a3b29] border-[#78c068] text-[#eef6eb]'
                      : 'bg-[#101511]/85 border-[#3c4a3d] text-[#ced4c2]'
                  }`}
                >
                  ДЫХ.
                </button>
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onPointerDown={stop}
                onClick={() => onUseHeal('bandage')}
                disabled={bandages <= 0}
                className="min-w-[52px] h-10 px-2 bg-[#101511]/88 disabled:opacity-40 border border-[#3c4a3d] text-[10px] font-mono-tac text-[#dce5d5] cursor-pointer"
              >
                БИНТ <span className="text-[#89bd6e] font-bold">{bandages}</span>
              </button>
              <button
                type="button"
                onPointerDown={stop}
                onClick={() => onUseHeal('medkit')}
                disabled={medkits <= 0}
                className="min-w-[48px] h-10 px-2 bg-[#101511]/88 disabled:opacity-40 border border-[#3c4a3d] text-[10px] font-mono-tac text-[#f0dedc] cursor-pointer"
              >
                АПТ <span className="text-[#e05a47] font-bold">{medkits}</span>
              </button>
              <button
                type="button"
                onPointerDown={stop}
                onClick={() => (grenadeAiming ? onReleaseGrenade() : onStartGrenadeAim())}
                disabled={grenades <= 0}
                className={`min-w-[46px] h-10 px-2 disabled:opacity-40 border text-[10px] font-mono-tac cursor-pointer ${
                  grenadeAiming
                    ? 'bg-[#d99a38] border-[#f6d99c] text-[#111510] font-bold'
                    : 'bg-[#101511]/88 border-[#6a562d] text-[#f2dfb6]'
                }`}
              >
                ГР <span className="font-bold">{grenades}</span>
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onPointerDown={stop}
                onClick={onCycleFireMode}
                className="min-w-[48px] h-11 px-2 bg-[#101511]/85 border border-[#3c4a3d] text-[11px] font-mono-tac text-[#e4e7dc] cursor-pointer"
              >
                {fireMode === 'AUTO' ? 'АВТ' : fireMode === 'BURST' ? 'ОЧ' : 'ОД'}
              </button>
              <button
                type="button"
                onPointerDown={stop}
                onClick={onCycleStance}
                className="min-w-[54px] h-11 px-2 bg-[#101511]/85 border border-[#3c4a3d] text-[11px] font-medium text-[#e4e7dc] cursor-pointer"
              >
                {STANCE_LABEL[stance]}
              </button>
              <button
                type="button"
                onPointerDown={stop}
                onClick={onReload}
                className="w-11 h-11 bg-[#101511]/85 border border-[#3c4a3d] flex items-center justify-center text-[#eceee6] cursor-pointer"
              >
                <RotateCw className="w-4 h-4" />
              </button>
            </div>

            <div className="flex items-center gap-3">
              {!clawLayout && (
                <button
                  type="button"
                  onPointerDown={(e) => {
                    stop(e);
                    if (adsMode === 'hold') onSetAds(true);
                    else onToggleAds();
                  }}
                  onPointerUp={(e) => {
                    stop(e);
                    if (adsMode === 'hold') onSetAds(false);
                  }}
                  onPointerCancel={() => { if (adsMode === 'hold') onSetAds(false); }}
                  className={`w-16 h-16 rounded-full border-2 flex flex-col items-center justify-center text-[11px] font-display font-semibold tracking-wide cursor-pointer ${
                    ads
                      ? 'bg-[#d99a38]/90 border-[#f5d59c] text-[#111510]'
                      : 'bg-[#101511]/85 border-[#8c9481]/60 text-[#eceee6]'
                  }`}
                >
                  <Crosshair className="w-5 h-5" />
                  <span className="leading-none mt-0.5">ПРИЦ.</span>
                </button>
              )}

              <button
                type="button"
                onPointerDown={(e) => { stop(e); onFireChange(true); }}
                onPointerUp={(e) => { stop(e); onFireChange(false); }}
                onPointerLeave={() => onFireChange(false)}
                onPointerCancel={() => onFireChange(false)}
                className="w-20 h-20 rounded-full bg-[#c95645]/88 active:bg-[#e86b56] border-2 border-[#f2c4bc]/80 flex items-center justify-center text-[#fff] font-display text-sm font-bold tracking-wider cursor-pointer"
              >
                ОГОНЬ
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
