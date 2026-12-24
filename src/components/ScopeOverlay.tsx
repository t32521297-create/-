import type { OpticId, WindState } from '../shared/types.ts';
import { OPTICS } from '../game/weapons.ts';

interface ScopeOverlayProps {
  ads: boolean;
  opticId: OpticId;
  rangeMeters: number | null;
  zeroRange: number;
  wind: WindState;
  holdingBreath: boolean;
  hitmarkerKind: 'normal' | 'head' | 'kill' | null;
  hitmarkerSeq: number;
}

export function ScopeOverlay({
  ads,
  opticId,
  rangeMeters,
  zeroRange,
  wind,
  holdingBreath,
  hitmarkerKind,
  hitmarkerSeq,
}: ScopeOverlayProps) {
  const optic = OPTICS[opticId];
  const isMagnified = ads && (optic.reticle === 'chevron' || optic.reticle === 'mildot' || optic.reticle === 'lrps');

  return (
    <div className="pointer-events-none fixed inset-0 z-10 flex items-center justify-center overflow-hidden">
      {/* Magnified tactical scope vignette + authentic Mil-Dot / RCO SVG reticle */}
      {isMagnified && (
        <div className="relative w-full h-full flex items-center justify-center">
          {/* Dark scope rim */}
          <div
            className="absolute inset-0"
            style={{
              background:
                'radial-gradient(circle at center, transparent 36vmin, rgba(7,9,8,0.96) 39vmin, rgba(5,7,6,1) 100%)',
            }}
          />

          <svg viewBox="-200 -200 400 400" className="relative w-[78vmin] h-[78vmin] max-w-[680px] max-h-[680px]">
            {/* Outer scope bezel ring */}
            <circle cx="0" cy="0" r="192" fill="none" stroke="#181c18" strokeWidth="8" />
            <circle cx="0" cy="0" r="186" fill="none" stroke="#303830" strokeWidth="1" />

            {optic.reticle === 'chevron' ? (
              <g>
                {/* RCO 4x BDC Chevron reticle */}
                <line x1="-180" y1="0" x2="-22" y2="0" stroke="#111" strokeWidth="2.2" />
                <line x1="22" y1="0" x2="180" y2="0" stroke="#111" strokeWidth="2.2" />
                <line x1="0" y1="12" x2="0" y2="180" stroke="#111" strokeWidth="1.8" />
                <polygon points="0,0 -8,11 0,6 8,11" fill="#e84a32" />
                {/* BDC range stadia ticks */}
                {[28, 52, 78, 108].map((y, idx) => (
                  <g key={y}>
                    <line x1={-12 + idx} y1={y} x2={12 - idx} y2={y} stroke="#111" strokeWidth="1.6" />
                    <text x={18} y={y + 3} fontSize="9" fill="#111" fontFamily="IBM Plex Mono">
                      {idx + 4}
                    </text>
                  </g>
                ))}
              </g>
            ) : (
              <g>
                {/* Mil-Dot / LRPS sniper crosshairs */}
                <line x1="-185" y1="0" x2="185" y2="0" stroke="#111" strokeWidth="1.3" />
                <line x1="0" y1="-185" x2="0" y2="185" stroke="#111" strokeWidth="1.3" />
                <line x1="-185" y1="0" x2="-115" y2="0" stroke="#111" strokeWidth="4.2" />
                <line x1="115" y1="0" x2="185" y2="0" stroke="#111" strokeWidth="4.2" />
                <line x1="0" y1="115" x2="0" y2="185" stroke="#111" strokeWidth="4.2" />
                {/* Mil dots along X and Y */}
                {[-90, -60, -30, 30, 60, 90].map((v) => (
                  <g key={v}>
                    <circle cx={v} cy="0" r="2.3" fill="#111" />
                    <circle cx="0" cy={v} r="2.3" fill="#111" />
                    {optic.reticle === 'lrps' && (
                      <>
                        <line x1={v} y1="-5" x2={v} y2="5" stroke="#111" strokeWidth="1" />
                        <line x1="-5" y1={v} x2="5" y2={v} stroke="#111" strokeWidth="1" />
                      </>
                    )}
                  </g>
                ))}
                {/* Illuminated center dot */}
                <circle cx="0" cy="0" r="2.2" fill="#e84a32" />
                {/* Drop ticks every 15px */}
                {optic.reticle === 'lrps' &&
                  [15, 45, 75, 105].map((y) => (
                    <line key={y} x1="-4" y1={y} x2="4" y2={y} stroke="#111" strokeWidth="1.1" />
                  ))}
              </g>
            )}
          </svg>

          {/* In-scope telemetry readouts */}
          <div className="absolute bottom-[14vh] left-1/2 -translate-x-1/2 flex items-center gap-4 px-3 py-1 bg-[#0b0e0c]/75 text-xs font-mono-tac text-[#d9e0cc] border border-[#2c362c]">
            <span>ZERO {zeroRange}м</span>
            <span className="text-[#d99a38]">
              {rangeMeters !== null ? `${rangeMeters}м` : '---м'}
            </span>
            <span>ВЕТЕР {wind.speed.toFixed(1)}</span>
            {holdingBreath && <span className="text-[#88c973]">ЗАДЕРЖКА</span>}
          </div>
        </div>
      )}

      {/* Red dot / Holo sight subtle overlay */}
      {ads && optic.reticle === 'dot' && (
        <div className="w-2 h-2 rounded-full bg-[#ef4444] shadow-[0_0_8px_#ef4444]" />
      )}
      {ads && optic.reticle === 'holo' && (
        <svg viewBox="-32 -32 64 64" className="w-16 h-16">
          <circle cx="0" cy="0" r="16" fill="none" stroke="#ef4444" strokeWidth="1.6" strokeDasharray="8 4" />
          <circle cx="0" cy="0" r="1.8" fill="#ef4444" />
        </svg>
      )}

      {/* Minimal hipfire tactical crosshair */}
      {!ads && (
        <svg viewBox="-24 -24 48 48" className="w-9 h-9 opacity-80">
          <line x1="-13" y1="0" x2="-5" y2="0" stroke="#f0f2e6" strokeWidth="1.5" />
          <line x1="5" y1="0" x2="13" y2="0" stroke="#f0f2e6" strokeWidth="1.5" />
          <line x1="0" y1="-13" x2="0" y2="-5" stroke="#f0f2e6" strokeWidth="1.5" />
          <line x1="0" y1="5" x2="0" y2="13" stroke="#f0f2e6" strokeWidth="1.5" />
        </svg>
      )}

      {/* Hitmarker feedback */}
      {hitmarkerSeq > 0 && hitmarkerKind && (
        <svg
          key={hitmarkerSeq}
          viewBox="-24 -24 48 48"
          className="absolute w-10 h-10 animate-hitmarker"
        >
          {[
            [-12, -12, -5, -5],
            [12, -12, 5, -5],
            [-12, 12, -5, 5],
            [12, 12, 5, 5],
          ].map(([x1, y1, x2, y2], idx) => (
            <line
              key={idx}
              x1={x1}
              y1={y1}
              x2={x2}
              y2={y2}
              stroke={hitmarkerKind === 'kill' ? '#ef4444' : hitmarkerKind === 'head' ? '#d99a38' : '#f5f6f0'}
              strokeWidth={hitmarkerKind === 'kill' ? 2.8 : 2.1}
            />
          ))}
        </svg>
      )}
    </div>
  );
}
