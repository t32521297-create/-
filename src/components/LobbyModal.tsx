import { useState } from 'react';
import { Copy, Check, Plus, LogIn, RefreshCw, Crosshair, Users, Settings } from 'lucide-react';
import {
  FACTION_META,
  MAP_LABELS,
  MODE_LABELS,
  type FactionId,
  type GameMode,
  type MapId,
  type RoomSummary,
  type SpawnBaseId,
} from '../shared/types.ts';
import { getWeapon, OPTICS } from '../game/weapons.ts';
import type { OpticId } from '../shared/types.ts';
import type { NetworkStatus } from '../game/network.ts';

interface LobbyModalProps {
  callsign: string;
  onCallsignChange: (val: string) => void;
  faction: FactionId;
  onFactionChange: (f: FactionId) => void;
  spawnBase: SpawnBaseId;
  onSpawnBaseChange: (b: SpawnBaseId) => void;
  weaponId: string;
  opticId: OpticId;
  suppressed: boolean;
  rooms: RoomSummary[];
  netStatus: NetworkStatus;
  errorMsg: string | null;
  initialRoomCode: string;
  onRefreshRooms: () => void;
  onJoinRoom: (code: string) => void;
  onCreateRoom: (opts: {
    roomName: string;
    mode: GameMode;
    mapId: MapId;
    isPrivate: boolean;
    botsEnabled: boolean;
  }) => void;
  onOpenArsenal: () => void;
  onOpenSettings: () => void;
}

export function LobbyModal({
  callsign,
  onCallsignChange,
  faction,
  onFactionChange,
  spawnBase,
  onSpawnBaseChange,
  weaponId,
  opticId,
  suppressed,
  rooms,
  netStatus,
  errorMsg,
  initialRoomCode,
  onRefreshRooms,
  onJoinRoom,
  onCreateRoom,
  onOpenArsenal,
  onOpenSettings,
}: LobbyModalProps) {
  const [tab, setTab] = useState<'join' | 'create'>(initialRoomCode ? 'join' : 'join');
  const [joinCode, setJoinCode] = useState(initialRoomCode);
  const [roomName, setRoomName] = useState('');
  const [mode, setMode] = useState<GameMode>('tdm');
  const [mapId, setMapId] = useState<MapId>('frontier');
  const [isPrivate, setIsPrivate] = useState(false);
  const [botsEnabled, setBotsEnabled] = useState(true);
  const [copiedQuick, setCopiedQuick] = useState(false);

  const weapon = getWeapon(weaponId);
  const optic = OPTICS[opticId];

  const handleCopyInvite = () => {
    const code = joinCode.trim().toUpperCase() || 'FRN1';
    const url = `${window.location.origin}${window.location.pathname}?room=${code}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedQuick(true);
    setTimeout(() => setCopiedQuick(false), 1800);
  };

  return (
    <div className="fixed inset-0 z-30 flex flex-col justify-between p-3 sm:p-6 pointer-events-none">
      {/* Top branding strip */}
      <div className="flex items-start justify-between gap-4 pointer-events-auto">
        <div className="bg-[#0e120f]/85 border border-[#2f3a30] px-4 py-2.5">
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-wide text-[#f1f2ea] leading-none">
            РУБЕЖ: СТРАТИС
          </h1>
          <div className="mt-1 flex items-center gap-2 text-xs text-[#b7bda8]">
            <span>Баллистика 3D</span>
            <span aria-hidden="true">·</span>
            <span>41 ствол</span>
            <span aria-hidden="true">·</span>
            <span>
              {netStatus === 'connected'
                ? 'Сеть готова'
                : netStatus === 'connecting'
                ? 'Подключение...'
                : 'Офлайн'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[44px] min-w-[44px] px-3 py-2 bg-[#161c17]/92 hover:bg-[#222b23] border border-[#3c4a3d] text-[#eceee6] text-sm font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Настройки"
          >
            <Settings className="w-4 h-4 text-[#c9b88c]" />
            <span className="hidden sm:inline">Настройки</span>
          </button>
          <button
            type="button"
            onClick={onOpenArsenal}
            className="min-h-[44px] px-4 py-2 bg-[#161c17]/92 hover:bg-[#222b23] border border-[#3c4a3d] text-[#eceee6] text-sm font-medium flex items-center gap-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Crosshair className="w-4 h-4 text-[#d99a38]" />
            <span>Арсенал</span>
          </button>
        </div>
      </div>

      {/* Main compact deployment panel (bottom-left on desktop, bottom-center on mobile) */}
      <div className="w-full max-w-[540px] max-h-[78vh] overflow-y-auto tac-scroll bg-[#0e120f]/90 border border-[#344035] p-4 sm:p-5 pointer-events-auto">
        {errorMsg && (
          <div className="mb-3 px-3 py-2 bg-[#4a201b] border border-[#9e473b] text-xs text-[#f7d8d3]">
            {errorMsg}
          </div>
        )}

        {/* Callsign + Active Loadout line */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-4">
          <div>
            <label className="block text-xs text-[#a5ab96] mb-1">Позывной бойца</label>
            <input
              type="text"
              maxLength={20}
              value={callsign}
              onChange={(e) => onCallsignChange(e.target.value)}
              placeholder="Ваш позывной"
              className="w-full min-h-[44px] px-3 bg-[#171e18] border border-[#364237] text-[#f1f2ea] text-sm focus:outline-none focus:border-[#d99a38]"
            />
          </div>
          <div>
            <div className="text-xs text-[#a5ab96] mb-1">Снаряжение</div>
            <button
              type="button"
              onClick={onOpenArsenal}
              className="w-full min-h-[44px] px-3 bg-[#171e18] hover:bg-[#202921] border border-[#364237] text-left flex items-center justify-between gap-2 transition-colors cursor-pointer"
            >
              <div className="truncate">
                <div className="text-sm font-medium text-[#f1f2ea] truncate">{weapon.name}</div>
                <div className="text-[11px] text-[#9ea58f] truncate">
                  {optic.shortName} · {weapon.caliber}
                  {suppressed ? ' · ПБС' : ''}
                </div>
              </div>
              <span className="text-xs text-[#d99a38] whitespace-nowrap shrink-0">Сменить</span>
            </button>
          </div>
        </div>

        {/* Faction Selection */}
        <div className="mb-4">
          <div className="text-xs text-[#a5ab96] mb-1.5">Сторона конфликта</div>
          <div className="grid grid-cols-3 gap-2">
            {(['NATO', 'CSAT', 'AAF'] as FactionId[]).map((f) => {
              const meta = FACTION_META[f];
              const active = faction === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => onFactionChange(f)}
                  className={`min-h-[44px] px-2.5 py-2 border text-left transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#1f2820] border-[#d99a38] text-[#f4f5ef]'
                      : 'bg-[#151b16] border-[#2e382f] text-[#b8bda8] hover:border-[#4c5b4d]'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="w-2.5 h-2.5 shrink-0"
                      style={{ backgroundColor: meta.color }}
                    />
                    <span className="font-display text-sm font-semibold tracking-wide">
                      {meta.short}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#949a86] truncate">
                    {f === 'NATO' ? 'BLUFOR' : f === 'CSAT' ? 'OPFOR' : 'INDEP'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Spawn Base Selector: Base 1 (Vehicles) vs Base 2 (Dugout) */}
        <div className="mb-4">
          <div className="text-xs text-[#a5ab96] mb-1.5">Точка спавна</div>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onSpawnBaseChange('base1')}
              className={`min-h-[48px] px-2.5 py-2 border text-left transition-colors cursor-pointer ${
                spawnBase === 'base1'
                  ? 'bg-[#222d22] border-[#d99a38] text-[#f4f5ef]'
                  : 'bg-[#151b16] border-[#2e382f] text-[#b4b9a6] hover:border-[#4c5b4d]'
              }`}
            >
              <div className="text-xs font-semibold">База 1 (Техника)</div>
              <div className="text-[10px] text-[#989f8b]">Авто, БТР, танки — ехать на точку</div>
            </button>
            <button
              type="button"
              onClick={() => onSpawnBaseChange('base2')}
              className={`min-h-[48px] px-2.5 py-2 border text-left transition-colors cursor-pointer ${
                spawnBase === 'base2'
                  ? 'bg-[#222d22] border-[#d99a38] text-[#f4f5ef]'
                  : 'bg-[#151b16] border-[#2e382f] text-[#b4b9a6] hover:border-[#4c5b4d]'
              }`}
            >
              <div className="text-xs font-semibold">База 2 (Блиндаж)</div>
              <div className="text-[10px] text-[#989f8b]">У передовой в укрытии</div>
            </button>
          </div>
        </div>

        {/* Mode tabs: Join / Create */}
        <div className="grid grid-cols-2 gap-1 p-1 bg-[#161c17] border border-[#2a332b] mb-4">
          <button
            type="button"
            onClick={() => setTab('join')}
            className={`min-h-[40px] text-xs font-medium transition-colors cursor-pointer ${
              tab === 'join' ? 'bg-[#2a352c] text-[#f2f4ec]' : 'text-[#9ba18d] hover:text-[#dce0d2]'
            }`}
          >
            Вход по коду / Серверы
          </button>
          <button
            type="button"
            onClick={() => setTab('create')}
            className={`min-h-[40px] text-xs font-medium transition-colors cursor-pointer ${
              tab === 'create' ? 'bg-[#2a352c] text-[#f2f4ec]' : 'text-[#9ba18d] hover:text-[#dce0d2]'
            }`}
          >
            Создать комнату
          </button>
        </div>

        {tab === 'join' ? (
          <div className="space-y-3">
            {/* Join by 4-char friend code */}
            <div className="flex gap-2">
              <input
                type="text"
                maxLength={6}
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="Код (напр. FRN1)"
                className="flex-1 min-h-[44px] px-3 bg-[#171e18] border border-[#364237] text-[#f1f2ea] font-mono-tac text-sm tracking-widest uppercase focus:outline-none focus:border-[#d99a38]"
              />
              <button
                type="button"
                onClick={handleCopyInvite}
                title="Скопировать ссылку-приглашение"
                className="min-h-[44px] min-w-[44px] px-3 bg-[#171e18] hover:bg-[#232d24] border border-[#364237] text-[#c7ccb9] flex items-center justify-center cursor-pointer"
              >
                {copiedQuick ? <Check className="w-4 h-4 text-[#80c46c]" /> : <Copy className="w-4 h-4" />}
              </button>
              <button
                type="button"
                disabled={netStatus !== 'connected'}
                onClick={() => onJoinRoom(joinCode || 'FRN1')}
                className="min-h-[44px] px-4 bg-[#d99a38] hover:bg-[#e5a847] disabled:opacity-50 text-[#121510] text-sm font-semibold flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>Войти</span>
              </button>
            </div>

            {/* Active public rooms */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-xs text-[#a5ab96]">Открытые серверы</span>
                <button
                  type="button"
                  onClick={onRefreshRooms}
                  className="text-xs text-[#c9b88c] hover:text-[#ece0be] flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Обновить
                </button>
              </div>
              <div className="space-y-1.5 max-h-[152px] overflow-y-auto tac-scroll">
                {rooms.length === 0 ? (
                  <div className="px-3 py-3 text-xs text-[#8a907d] bg-[#141a15] border border-[#252e26]">
                    Пока нет открытых комнат — нажмите «Создать комнату».
                  </div>
                ) : (
                  rooms.map((r) => (
                    <button
                      key={r.code}
                      type="button"
                      disabled={netStatus !== 'connected'}
                      onClick={() => onJoinRoom(r.code)}
                      className="w-full min-h-[48px] px-3 py-2 bg-[#161c17] hover:bg-[#202921] border border-[#2e382f] flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-sm font-medium text-[#f0f2ea] truncate">{r.name}</div>
                        <div className="text-[11px] text-[#989f8b]">
                          {MAP_LABELS[r.mapId || 'stratis'].title} · {MODE_LABELS[r.mode].title} ·{' '}
                          <span className="font-mono-tac text-[#d99a38]">{r.code}</span>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-mono-tac text-[#c9ceb9] shrink-0">
                        <Users className="w-3.5 h-3.5 text-[#8d9480]" />
                        <span>
                          {r.players}/{r.maxPlayers}
                        </span>
                      </div>
                    </button>
                  ))
                )}
              </div>
            </div>

            {/* Quick deploy actions */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 pt-1">
              <button
                type="button"
                disabled={netStatus !== 'connected'}
                onClick={() => onJoinRoom('FRN1')}
                className="min-h-[44px] px-2 bg-[#344225] hover:bg-[#41532f] disabled:opacity-50 border border-[#728c45] text-[#f4f6ea] text-xs font-semibold cursor-pointer"
              >
                Большая (FRN1)
              </button>
              <button
                type="button"
                disabled={netStatus !== 'connected'}
                onClick={() => onJoinRoom('STR1')}
                className="min-h-[44px] px-2 bg-[#2a382c] hover:bg-[#364839] disabled:opacity-50 border border-[#495e4c] text-[#f2f4ec] text-xs font-medium cursor-pointer"
              >
                Стратис (STR1)
              </button>
              <button
                type="button"
                disabled={netStatus !== 'connected'}
                onClick={() => onJoinRoom('OKP1')}
                className="min-h-[44px] px-2 bg-[#382f22] hover:bg-[#493d2c] disabled:opacity-50 border border-[#6e5a3b] text-[#f5ecd9] text-xs font-medium cursor-pointer"
              >
                Окопы (OKP1)
              </button>
              <button
                type="button"
                disabled={netStatus !== 'connected'}
                onClick={() =>
                  onCreateRoom({
                    roomName: `Полигон ${callsign || 'Боец'}`,
                    mode: 'range',
                    mapId: 'frontier',
                    isPrivate: false,
                    botsEnabled: false,
                  })
                }
                className="min-h-[44px] px-2 bg-[#1a221b] hover:bg-[#253027] disabled:opacity-50 border border-[#3a473b] text-[#d5dac8] text-xs font-medium cursor-pointer"
              >
                Полигон
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <label className="block text-xs text-[#a5ab96] mb-1">Название комнаты</label>
              <input
                type="text"
                maxLength={32}
                value={roomName}
                onChange={(e) => setRoomName(e.target.value)}
                placeholder={`Отряд ${callsign || 'Стратис'}`}
                className="w-full min-h-[44px] px-3 bg-[#171e18] border border-[#364237] text-[#f1f2ea] text-sm focus:outline-none focus:border-[#d99a38]"
              />
            </div>

            <div>
              <div className="text-xs text-[#a5ab96] mb-1.5">Карта</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['frontier', 'stratis', 'trenches'] as MapId[]).map((mid) => (
                  <button
                    key={mid}
                    type="button"
                    onClick={() => setMapId(mid)}
                    className={`min-h-[48px] px-2 py-1.5 border text-left transition-colors cursor-pointer ${
                      mapId === mid
                        ? 'bg-[#253026] border-[#d99a38] text-[#f4f5ef]'
                        : 'bg-[#151b16] border-[#2e382f] text-[#aeb49f]'
                    }`}
                  >
                    <div className="text-[11px] font-semibold truncate">{MAP_LABELS[mid].title}</div>
                    <div className="text-[10px] text-[#969d88]">{MAP_LABELS[mid].sizeText}</div>
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-xs text-[#a5ab96] mb-1.5">Режим</div>
              <div className="grid grid-cols-3 gap-1.5">
                {(['tdm', 'ffa', 'range'] as GameMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    className={`min-h-[44px] px-2 py-1.5 border text-xs font-medium text-center transition-colors cursor-pointer ${
                      mode === m
                        ? 'bg-[#253026] border-[#d99a38] text-[#f4f5ef]'
                        : 'bg-[#151b16] border-[#2e382f] text-[#aeb49f]'
                    }`}
                  >
                    {m === 'tdm' ? 'Командный' : m === 'ffa' ? 'Каждый сам' : 'Полигон'}
                  </button>
                ))}
              </div>
              <div className="mt-1 text-[11px] text-[#969d88]">{MODE_LABELS[mode].subtitle}</div>
            </div>

            <div className="flex items-center gap-4 pt-1">
              <label className="flex items-center gap-2 text-xs text-[#cfd4c3] min-h-[40px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={botsEnabled}
                  disabled={mode === 'range'}
                  onChange={(e) => setBotsEnabled(e.target.checked)}
                  className="w-4 h-4 accent-[#d99a38]"
                />
                <span>Боты на карте</span>
              </label>
              <label className="flex items-center gap-2 text-xs text-[#cfd4c3] min-h-[40px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="w-4 h-4 accent-[#d99a38]"
                />
                <span>Приватная (только по коду)</span>
              </label>
            </div>

            <button
              type="button"
              disabled={netStatus !== 'connected'}
              onClick={() =>
                onCreateRoom({
                  roomName: roomName.trim() || `Отряд ${callsign || 'Стратис'}`,
                  mode,
                  mapId,
                  isPrivate,
                  botsEnabled: mode === 'range' ? false : botsEnabled,
                })
              }
              className="w-full min-h-[48px] bg-[#d99a38] hover:bg-[#e5a847] disabled:opacity-50 text-[#121510] text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Создать и войти</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
