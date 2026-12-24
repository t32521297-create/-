import { useEffect, useRef, useState } from 'react';
import { X, Copy, Check } from 'lucide-react';
import {
  frontierFieldMask,
  getMapConfig,
  groundHeightAt,
  isOnFrontierWindbreak,
  isOnRoad,
} from '../shared/terrain.ts';
import {
  FACTION_META,
  MAP_LABELS,
  type CapturePointSnapshot,
  type FactionId,
  type GameMode,
  type MapId,
  type PlayerSnapshot,
  type SpawnBaseId,
  type VehicleSnapshot,
  type WindState,
} from '../shared/types.ts';

interface TacticalMapModalProps {
  roomCode: string;
  mapId: MapId;
  mode: GameMode;
  youId: string;
  youFaction: FactionId;
  spawnBase: SpawnBaseId;
  playerX: number;
  playerZ: number;
  headingDeg: number;
  players: PlayerSnapshot[];
  vehicles: VehicleSnapshot[];
  capturePoints: CapturePointSnapshot[];
  wind: WindState;
  botsEnabled: boolean;
  showEnemyMarkers: boolean;
  onToggleBots: (enabled: boolean) => void;
  onChangeFaction: (f: FactionId) => void;
  onChangeSpawnBase: (b: SpawnBaseId) => void;
  onClose: () => void;
}

const MAP_RES = 420;

export function TacticalMapModal({
  roomCode,
  mapId,
  mode,
  youId,
  youFaction,
  spawnBase,
  playerX,
  playerZ,
  headingDeg,
  players,
  vehicles,
  capturePoints,
  wind,
  botsEnabled,
  showEnemyMarkers,
  onToggleBots,
  onChangeFaction,
  onChangeSpawnBase,
  onClose,
}: TacticalMapModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [copied, setCopied] = useState(false);

  const cfg = getMapConfig(mapId);
  const mapSpan = mapId === 'frontier' ? 1680 : mapId === 'trenches' ? 680 : 920;
  const toMapX = (wx: number) => ((wx + mapSpan / 2) / mapSpan) * MAP_RES;
  const toMapY = (wz: number) => ((wz + mapSpan / 2) / mapSpan) * MAP_RES;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const img = ctx.createImageData(MAP_RES, MAP_RES);
    const data = img.data;

    for (let py = 0; py < MAP_RES; py++) {
      const wz = (py / MAP_RES) * mapSpan - mapSpan / 2;
      for (let px = 0; px < MAP_RES; px++) {
        const wx = (px / MAP_RES) * mapSpan - mapSpan / 2;
        const h = groundHeightAt(wx, wz, mapId);
        const idx = (py * MAP_RES + px) * 4;
        if (cfg.hasSea && h < cfg.seaLevel) {
          data[idx] = 44;
          data[idx + 1] = 89;
          data[idx + 2] = 114;
        } else if (mapId === 'trenches' && h < 3.15) {
          data[idx] = 68;
          data[idx + 1] = 56;
          data[idx + 2] = 43;
        } else if (isOnRoad(wx, wz, mapId)) {
          data[idx] = mapId === 'frontier' ? 120 : 186;
          data[idx + 1] = mapId === 'frontier' ? 122 : 172;
          data[idx + 2] = mapId === 'frontier' ? 114 : 136;
        } else if (mapId === 'frontier') {
          const field = frontierFieldMask(wx, wz);
          if (isOnFrontierWindbreak(wx, wz)) {
            data[idx] = 58;
            data[idx + 1] = 84;
            data[idx + 2] = 42;
          } else if (field === 'wheat') {
            data[idx] = 203;
            data[idx + 1] = 180;
            data[idx + 2] = 97;
          } else if (field === 'plowed') {
            data[idx] = 109;
            data[idx + 1] = 90;
            data[idx + 2] = 66;
          } else if (field === 'meadow') {
            data[idx] = 99;
            data[idx + 1] = 126;
            data[idx + 2] = 64;
          } else if (wx > -305 && wx < -130 && Math.abs(wz - 40) < 155 && h < 4.9) {
            data[idx] = 102;
            data[idx + 1] = 84;
            data[idx + 2] = 62;
          } else {
            const elev = Math.max(0, Math.min(1, h / 32));
            data[idx] = Math.round(112 + elev * 48);
            data[idx + 1] = Math.round(126 + elev * 38);
            data[idx + 2] = Math.round(80 + elev * 24);
          }
        } else {
          const contour = Math.abs((h % 3.0) - 1.5) < 0.08;
          const elev = Math.max(0, Math.min(1, h / 28));
          if (mapId === 'trenches') {
            data[idx] = contour ? 74 : Math.round(108 + elev * 52);
            data[idx + 1] = contour ? 72 : Math.round(106 + elev * 42);
            data[idx + 2] = contour ? 56 : Math.round(80 + elev * 30);
          } else {
            data[idx] = contour ? 82 : Math.round(115 + elev * 72);
            data[idx + 1] = contour ? 88 : Math.round(128 + elev * 52);
            data[idx + 2] = contour ? 68 : Math.round(92 + elev * 34);
          }
        }
        data[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);

    // Tactical grid lines
    ctx.strokeStyle = 'rgba(20, 26, 20, 0.25)';
    ctx.lineWidth = 1;
    const gridStep = mapId === 'frontier' ? 200 : 100;
    const gridMax = Math.floor(mapSpan / (gridStep * 2)) * gridStep;
    for (let g = -gridMax; g <= gridMax; g += gridStep) {
      const gx = toMapX(g);
      const gy = toMapY(g);
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx, MAP_RES);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, gy);
      ctx.lineTo(MAP_RES, gy);
      ctx.stroke();
    }

    // Draped asphalt road polylines overlay
    if (cfg.roadPolylines && cfg.roadPolylines.length > 0) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      for (const rp of cfg.roadPolylines) {
        if (rp.points.length < 2) continue;
        ctx.strokeStyle = 'rgba(54, 56, 53, 0.9)';
        ctx.lineWidth = Math.max(2.5, (rp.width / mapSpan) * MAP_RES * 1.4);
        ctx.beginPath();
        rp.points.forEach(([x, z], idx) => {
          const sx = toMapX(x);
          const sy = toMapY(z);
          if (idx === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        });
        ctx.stroke();
        ctx.strokeStyle = 'rgba(215, 198, 138, 0.5)';
        ctx.setLineDash([4, 4]);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.restore();
    }

    // A, B, C Capture points zones & owner badges
    if (capturePoints.length > 0 && mode === 'tdm') {
      for (const cp of capturePoints) {
        const cx = toMapX(cp.x);
        const cy = toMapY(cp.z);
        const cr = Math.max(9, (cp.radius / mapSpan) * MAP_RES);
        const col = cp.contesting
          ? '#f2b84b'
          : cp.owner
          ? FACTION_META[cp.owner].color
          : '#e4e0cf';
        ctx.fillStyle = cp.owner ? `${col}33` : 'rgba(22, 26, 22, 0.45)';
        ctx.beginPath();
        ctx.arc(cx, cy, cr, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.fillStyle = '#0f1410';
        ctx.fillRect(cx - 8, cy - 8, 16, 16);
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.strokeRect(cx - 8, cy - 8, 16, 16);
        ctx.fillStyle = col;
        ctx.font = 'bold 11px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cp.label, cx, cy + 0.5);
      }
    }

    // Location labels
    ctx.font = '600 11px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    for (const loc of cfg.locations) {
      const lx = toMapX(loc.x);
      const ly = toMapY(loc.z);
      ctx.fillStyle = 'rgba(15, 20, 15, 0.72)';
      ctx.fillRect(lx - 52, ly - 10, 104, 16);
      ctx.fillStyle = '#f2efe2';
      ctx.fillText(loc.name, lx, ly + 2);
    }

    // Friendly & Enemy markers (enemies shown when showEnemyMarkers enabled)
    for (const p of players) {
      if (!p.alive || p.id === youId) continue;
      const isEnemy = mode === 'ffa' || (mode === 'tdm' && p.faction !== youFaction);
      if (isEnemy && !showEnemyMarkers) continue;
      const sx = toMapX(p.x);
      const sy = toMapY(p.z);
      ctx.fillStyle = isEnemy ? '#ef5347' : FACTION_META[p.faction].color;
      ctx.beginPath();
      if (isEnemy) {
        ctx.moveTo(sx, sy - 6);
        ctx.lineTo(sx + 5, sy + 4);
        ctx.lineTo(sx - 5, sy + 4);
        ctx.closePath();
      } else {
        ctx.arc(sx, sy, 5, 0, Math.PI * 2);
      }
      ctx.fill();
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#f5f6f0';
      ctx.font = '600 10px "IBM Plex Sans", sans-serif';
      ctx.fillText(p.callsign.slice(0, 10), sx, sy - 8);
    }

    // Drivable vehicle markers (distinct larger squares for Tanks & APCs)
    for (const v of vehicles) {
      if (v.destroyed) continue;
      const vx = toMapX(v.x);
      const vy = toMapY(v.z);
      const isHeavy = v.kind === 'tank' || v.kind === 'apc';
      const sz = v.kind === 'tank' ? 11 : v.kind === 'apc' ? 9 : 7;
      ctx.fillStyle = v.driverId ? '#f5b642' : v.kind === 'tank' ? '#d98f38' : v.kind === 'apc' ? '#c5d49a' : '#d9c58e';
      ctx.fillRect(vx - sz / 2, vy - sz / 2, sz, sz);
      ctx.strokeStyle = '#111';
      ctx.lineWidth = 1.3;
      ctx.strokeRect(vx - sz / 2, vy - sz / 2, sz, sz);
      if (isHeavy) {
        ctx.fillStyle = '#111';
        ctx.font = 'bold 7px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(v.kind === 'tank' ? 'Т' : 'Б', vx, vy + 0.5);
      }
    }

    // Local player chevron
    const ux = toMapX(playerX);
    const uy = toMapY(playerZ);
    ctx.save();
    ctx.translate(ux, uy);
    ctx.rotate((headingDeg * Math.PI) / 180);
    ctx.fillStyle = '#d99a38';
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 3);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.restore();
  }, [mapId, mapSpan, cfg, playerX, playerZ, headingDeg, players, vehicles, capturePoints, mode, youFaction, youId, showEnemyMarkers]);

  const handleCopyLink = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const windDeg = Math.round(((wind.dirRad * 180) / Math.PI + 360) % 360);

  return (
    <div className="fixed inset-0 z-50 bg-[#0b0e0c]/90 flex items-center justify-center p-3">
      <div className="w-full max-w-2xl bg-[#101511] border border-[#344035] overflow-hidden flex flex-col max-h-[92vh]">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#283229]">
          <div>
            <h2 className="font-display text-lg font-semibold text-[#f1f2ea]">
              Тактическая карта · {MAP_LABELS[mapId].title}
            </h2>
            <div className="text-xs text-[#a5ab96] font-mono-tac">
              Код комнаты: <span className="text-[#d99a38]">{roomCode}</span> · Ветер {wind.speed.toFixed(1)} м/с ({windDeg}°)
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleCopyLink}
              className="min-h-[40px] px-3 bg-[#1a221b] hover:bg-[#253027] border border-[#364237] text-xs text-[#e5e8dd] flex items-center gap-1.5 cursor-pointer"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-[#7cc466]" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Скопировано' : 'Пригласить'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[40px] min-h-[40px] flex items-center justify-center bg-[#182019] border border-[#344035] text-[#dfe3d5] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-3 overflow-y-auto tac-scroll flex flex-col sm:flex-row gap-4 items-start">
          <canvas
            ref={canvasRef}
            width={MAP_RES}
            height={MAP_RES}
            className="w-full max-w-[380px] aspect-square border border-[#344035] shrink-0"
          />

          <div className="flex-1 w-full space-y-4">
            {/* Switch faction mid-battle */}
            <div>
              <div className="text-xs text-[#a5ab96] mb-1.5">Сменить сторону</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['NATO', 'CSAT', 'AAF'] as FactionId[]).map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => onChangeFaction(f)}
                    className={`min-h-[40px] border text-xs font-display font-semibold tracking-wide cursor-pointer ${
                      youFaction === f
                        ? 'bg-[#242e25] border-[#d99a38] text-[#f5f6f0]'
                        : 'bg-[#161c17] border-[#2d372e] text-[#adb39f]'
                    }`}
                  >
                    {f}
                  </button>
                ))}
              </div>
            </div>

            {/* Switch spawn base mid-battle */}
            <div>
              <div className="text-xs text-[#a5ab96] mb-1.5">Точка возрождения</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeSpawnBase('base1')}
                  className={`min-h-[40px] border text-[11px] font-medium cursor-pointer ${
                    spawnBase === 'base1'
                      ? 'bg-[#242e25] border-[#d99a38] text-[#f5f6f0]'
                      : 'bg-[#161c17] border-[#2d372e] text-[#adb39f]'
                  }`}
                >
                  База 1: Техника
                </button>
                <button
                  type="button"
                  onClick={() => onChangeSpawnBase('base2')}
                  className={`min-h-[40px] border text-[11px] font-medium cursor-pointer ${
                    spawnBase === 'base2'
                      ? 'bg-[#242e25] border-[#d99a38] text-[#f5f6f0]'
                      : 'bg-[#161c17] border-[#2d372e] text-[#adb39f]'
                  }`}
                >
                  База 2: Блиндаж
                </button>
              </div>
            </div>

            {mode !== 'range' && (
              <label className="flex items-center gap-2 text-xs text-[#d2d7c6] min-h-[40px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={botsEnabled}
                  onChange={(e) => onToggleBots(e.target.checked)}
                  className="w-4 h-4 accent-[#d99a38]"
                />
                <span>Боты-бойцы в комнате</span>
              </label>
            )}

            {/* Squad scoreboard */}
            <div>
              <div className="text-xs text-[#a5ab96] mb-1.5">
                Бойцы в комнате ({players.length})
              </div>
              <div className="space-y-1 max-h-[190px] overflow-y-auto tac-scroll">
                {[...players]
                  .sort((a, b) => b.kills - a.kills)
                  .map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between px-2.5 py-1.5 bg-[#161c17] border border-[#283129] text-xs"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span
                          className="w-2 h-2 shrink-0"
                          style={{ backgroundColor: FACTION_META[p.faction].color }}
                        />
                        <span className="truncate text-[#eef0e8]">
                          {p.callsign}
                          {p.id === youId ? ' (Вы)' : ''}
                        </span>
                      </div>
                      <span className="font-mono-tac text-[#b7bda8] shrink-0">
                        {p.kills} / {p.deaths}
                      </span>
                    </div>
                  ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
