import { useRef, useState } from 'react';
import { RotateCcw, Check, X } from 'lucide-react';
import type { TouchButtonId, TouchButtonPos } from '../shared/types.ts';

interface ControlLayoutEditorProps {
  layout?: Partial<Record<TouchButtonId, TouchButtonPos>>;
  onSave: (layout: Partial<Record<TouchButtonId, TouchButtonPos>>) => void;
  onClose: () => void;
}

const DEFAULT_POS: Record<TouchButtonId, { x: number; y: number; scale: number; label: string; w: number; h: number; round?: boolean }> = {
  joystick: { x: 14, y: 74, scale: 1, label: 'Джойстик', w: 108, h: 108, round: true },
  fire: { x: 89, y: 76, scale: 1, label: 'ОГОНЬ', w: 80, h: 80, round: true },
  leftFire: { x: 9, y: 26, scale: 1, label: 'ОГОНЬ (Л)', w: 60, h: 60, round: true },
  ads: { x: 75, y: 78, scale: 1, label: 'ПРИЦ.', w: 64, h: 64, round: true },
  reload: { x: 90, y: 58, scale: 1, label: 'ПЕРЕЗ.', w: 48, h: 48 },
  stance: { x: 80, y: 58, scale: 1, label: 'СТОЙКА', w: 58, h: 44 },
  fireMode: { x: 70, y: 58, scale: 1, label: 'РЕЖ.', w: 50, h: 44 },
  grenade: { x: 90, y: 46, scale: 1, label: 'ГР', w: 52, h: 42 },
  medkit: { x: 80, y: 46, scale: 1, label: 'АПТ', w: 52, h: 42 },
  bandage: { x: 70, y: 46, scale: 1, label: 'БИНТ', w: 56, h: 42 },
  vehicle: { x: 88, y: 34, scale: 1, label: 'СЕСТЬ', w: 68, h: 42 },
  resupply: { x: 74, y: 34, scale: 1, label: 'ПАТР.', w: 68, h: 42 },
};

const ALL_IDS = Object.keys(DEFAULT_POS) as TouchButtonId[];

export function ControlLayoutEditor({ layout, onSave, onClose }: ControlLayoutEditorProps) {
  const [draft, setDraft] = useState<Record<TouchButtonId, TouchButtonPos>>(() => {
    const out = {} as Record<TouchButtonId, TouchButtonPos>;
    for (const id of ALL_IDS) {
      out[id] = {
        x: layout?.[id]?.x ?? DEFAULT_POS[id].x,
        y: layout?.[id]?.y ?? DEFAULT_POS[id].y,
        scale: layout?.[id]?.scale ?? DEFAULT_POS[id].scale,
      };
    }
    return out;
  });

  const [selected, setSelected] = useState<TouchButtonId>('fire');
  const dragRef = useRef<{ id: TouchButtonId; pointerId: number } | null>(null);

  const onBtnDown = (id: TouchButtonId, e: React.PointerEvent) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    dragRef.current = { id, pointerId: e.pointerId };
    setSelected(id);
  };

  const onBtnMove = (e: React.PointerEvent) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const id = dragRef.current.id;
    const nx = Math.max(4, Math.min(96, (e.clientX / Math.max(1, window.innerWidth)) * 100));
    const ny = Math.max(12, Math.min(94, (e.clientY / Math.max(1, window.innerHeight)) * 100));
    setDraft((prev) => ({
      ...prev,
      [id]: { ...prev[id], x: Math.round(nx * 10) / 10, y: Math.round(ny * 10) / 10 },
    }));
  };

  const onBtnUp = (e: React.PointerEvent) => {
    if (dragRef.current?.pointerId === e.pointerId) {
      dragRef.current = null;
    }
  };

  const handleReset = () => {
    const out = {} as Record<TouchButtonId, TouchButtonPos>;
    for (const id of ALL_IDS) {
      out[id] = { x: DEFAULT_POS[id].x, y: DEFAULT_POS[id].y, scale: 1 };
    }
    setDraft(out);
  };

  const cur = draft[selected];
  const meta = DEFAULT_POS[selected];

  return (
    <div className="fixed inset-0 z-[60] bg-[#0a0e0b]/92 select-none overflow-hidden">
      {/* Subtle tactical grid background */}
      <div
        className="absolute inset-0 pointer-events-none opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, #5d6c5d 1px, transparent 1px), linear-gradient(to bottom, #5d6c5d 1px, transparent 1px)',
          backgroundSize: '48px 48px',
        }}
      />

      {/* Top editor toolbar */}
      <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-[#0f1410]/95 border-b border-[#344035]">
        <div>
          <div className="font-display text-sm sm:text-base font-semibold text-[#f2f4ec] leading-tight">
            Редактор управления
          </div>
          <div className="text-[11px] text-[#a5ab96]">
            Перетаскивайте кнопки пальцем или мышью
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex items-center gap-2 px-2.5 py-1 bg-[#161c17] border border-[#344035] text-[11px]">
            <span className="text-[#d99a38] font-semibold">{meta.label}</span>
            <input
              type="range"
              min={0.7}
              max={1.6}
              step={0.05}
              value={cur.scale ?? 1}
              onChange={(e) => {
                const sc = Number(e.target.value);
                setDraft((prev) => ({ ...prev, [selected]: { ...prev[selected], scale: sc } }));
              }}
              className="w-24 accent-[#d99a38] cursor-pointer"
            />
            <span className="font-mono-tac text-[#e4e8dc] w-9 text-right">
              {Math.round((cur.scale ?? 1) * 100)}%
            </span>
          </div>

          <button
            type="button"
            onClick={handleReset}
            className="min-h-[38px] px-2.5 bg-[#1a221b] hover:bg-[#253027] border border-[#364237] text-xs text-[#dce0d2] flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Сброс</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] px-2.5 bg-[#201918] hover:bg-[#312321] border border-[#593a35] text-xs text-[#e8d5d2] flex items-center gap-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Отмена</span>
          </button>

          <button
            type="button"
            onClick={() => onSave(draft)}
            className="min-h-[38px] px-3.5 bg-[#d99a38] hover:bg-[#e5a847] text-[#111510] text-xs font-semibold flex items-center gap-1 cursor-pointer"
          >
            <Check className="w-4 h-4" />
            <span>Сохранить</span>
          </button>
        </div>
      </div>

      {/* Draggable buttons */}
      {ALL_IDS.map((id) => {
        const def = DEFAULT_POS[id];
        const pos = draft[id];
        const isSel = selected === id;
        const isFire = id === 'fire' || id === 'leftFire';
        return (
          <div
            key={id}
            onPointerDown={(e) => onBtnDown(id, e)}
            onPointerMove={onBtnMove}
            onPointerUp={onBtnUp}
            onPointerCancel={onBtnUp}
            style={{
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              width: def.w,
              height: def.h,
              transform: `translate(-50%, -50%) scale(${pos.scale ?? 1})`,
              touchAction: 'none',
            }}
            className={`fixed z-10 flex items-center justify-center text-[10px] font-display font-bold tracking-wider border-2 cursor-move ${
              def.round ? 'rounded-full' : ''
            } ${
              isSel
                ? 'border-[#d99a38] bg-[#d99a38]/30 text-[#fff6dc] shadow-[0_0_16px_rgba(217,154,56,0.45)]'
                : isFire
                ? 'border-[#f2c4bc]/80 bg-[#c95645]/60 text-[#fff]'
                : id === 'joystick'
                ? 'border-[#dfe3d5]/60 bg-[#141a15]/70 text-[#dce0d2]'
                : 'border-[#7c8c78]/75 bg-[#101511]/85 text-[#eceee6]'
            }`}
          >
            {id === 'joystick' ? (
              <div className="w-10 h-10 rounded-full bg-[#e6e8df]/60 border border-[#121612] flex items-center justify-center text-[9px] text-[#111]">
                ХОД
              </div>
            ) : (
              def.label
            )}
          </div>
        );
      })}
    </div>
  );
}
