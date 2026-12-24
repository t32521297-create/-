import { useEffect, useRef, useState } from 'react';
import {
  Crosshair,
  Map as MapIcon,
  Volume2,
  VolumeX,
  LogOut,
  Navigation,
  Copy,
  Check,
  Settings,
  ShoppingCart,
  Package,
} from 'lucide-react';
import { StratisEngine, type HudSnapshot } from './game/engine.ts';
import { network, type NetworkStatus } from './game/network.ts';
import { getDefaultWeaponForFaction, getWeapon, OPTICS } from './game/weapons.ts';
import { soundEngine } from './game/audio.ts';
import {
  DEFAULT_SETTINGS,
  FACTION_META,
  type CapturePointSnapshot,
  type FactionId,
  type GameMode,
  type GameSettings,
  type KillFeedEntry,
  type MapId,
  type OpticId,
  type PlayerSnapshot,
  type RoomSummary,
  type ScoreMap,
  type ServerMessage,
  type SpawnBaseId,
  type VehicleSnapshot,
  type WindState,
} from './shared/types.ts';
import { LobbyModal } from './components/LobbyModal.tsx';
import { ArsenalModal } from './components/ArsenalModal.tsx';
import { ScopeOverlay } from './components/ScopeOverlay.tsx';
import { TacticalMapModal } from './components/TacticalMapModal.tsx';
import { TouchControls } from './components/TouchControls.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { MiniRadar } from './components/MiniRadar.tsx';
import { ControlLayoutEditor } from './components/ControlLayoutEditor.tsx';

const INITIAL_HUD: HudSnapshot = {
  ammo: 30,
  magSize: 30,
  reserveAmmo: 180,
  reloading: false,
  reloadProgress: 0,
  fireMode: 'AUTO',
  zeroRange: 200,
  stance: 'stand',
  ads: false,
  rangefinderMeters: null,
  headingDeg: 0,
  playerX: 0,
  playerZ: 0,
  hp: 100,
  alive: true,
  pointerLocked: false,
  weaponId: 'mx',
  opticId: 'rco4x',
  suppressed: false,
  holdingBreath: false,
  hitToast: null,
  hitmarkerKind: null,
  hitmarkerSeq: 0,
  damageFlashSeq: 0,
  damageAngleRad: null,
  nearVehicleKind: null,
  drivingVehicleKind: null,
  vehicleFirstPerson: true,
  vehicleSpeedKmh: 0,
  vehicleHpRatio: 1,
  isSprinting: false,
  grenades: 3,
  medkits: 2,
  bandages: 3,
  healingKind: null,
  healingProgress: 0,
  nearAmmoBox: false,
  grenadeAiming: false,
  grenadePower: 0.72,
  objectiveDistMeters: null,
  activeCapturePoint: null,
};

function compassLabel(deg: number): string {
  const dirs = ['С', 'СВ', 'В', 'ЮВ', 'Ю', 'ЮЗ', 'З', 'СЗ'];
  return dirs[Math.round(deg / 45) % 8];
}

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StratisEngine | null>(null);

  // User profile persisted locally in localStorage
  const [callsign, setCallsign] = useState<string>(() => {
    try {
      return localStorage.getItem('stratis_callsign') || `Боец_${Math.floor(10 + Math.random() * 89)}`;
    } catch {
      return 'Боец_01';
    }
  });
  const [faction, setFaction] = useState<FactionId>('NATO');
  const [spawnBase, setSpawnBase] = useState<SpawnBaseId>(() => {
    try {
      const saved = localStorage.getItem('stratis_spawn_base');
      return saved === 'base2' ? 'base2' : 'base1';
    } catch {
      return 'base1';
    }
  });
  const [weaponId, setWeaponId] = useState<string>('mx');
  const [opticId, setOpticId] = useState<OpticId>('rco4x');
  const [suppressed, setSuppressed] = useState<boolean>(false);

  // URL invite code auto-fill (?room=XXXX)
  const [initialRoomCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase().slice(0, 6);
  });

  // Network & room state
  const [netStatus, setNetStatus] = useState<NetworkStatus>('disconnected');
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [inGame, setInGame] = useState(false);
  const [roomCode, setRoomCode] = useState('');
  const [mode, setMode] = useState<GameMode>('tdm');
  const [mapId, setMapId] = useState<MapId>('frontier');
  const [youId, setYouId] = useState('');
  const [players, setPlayers] = useState<PlayerSnapshot[]>([]);
  const [vehicles, setVehicles] = useState<VehicleSnapshot[]>([]);
  const [capturePoints, setCapturePoints] = useState<CapturePointSnapshot[]>([]);
  const [wind, setWind] = useState<WindState>({ speed: 3.1, dirRad: 0.4, x: 2.8, z: 1.2 });
  const [scores, setScores] = useState<ScoreMap>({ NATO: 0, CSAT: 0, AAF: 0 });
  const [targetScore, setTargetScore] = useState(40);
  const [botsEnabled, setBotsEnabled] = useState(true);
  const [killFeed, setKillFeed] = useState<KillFeedEntry[]>([]);
  const [winnerBanner, setWinnerBanner] = useState<{ faction: FactionId | null; winnerName: string } | null>(null);

  // Economy & pre-match buy phase state
  const [credits, setCredits] = useState<number>(2500);
  const [ownedWeapons, setOwnedWeapons] = useState<string[]>(['mx']);
  const [buyPhaseEndsAt, setBuyPhaseEndsAt] = useState<number>(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // User settings persisted in localStorage
  const [settings, setSettings] = useState<GameSettings>(() => {
    try {
      const raw = localStorage.getItem('stratis_settings');
      if (!raw) return { ...DEFAULT_SETTINGS };
      return { ...DEFAULT_SETTINGS, ...JSON.parse(raw) };
    } catch {
      return { ...DEFAULT_SETTINGS };
    }
  });

  // Modals & UI flags
  const [showArsenal, setShowArsenal] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const [showLayoutEditor, setShowLayoutEditor] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Live HUD snapshot from Three.js engine
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    setIsTouchDevice(
      typeof window !== 'undefined' &&
        ('ontouchstart' in window || navigator.maxTouchPoints > 0)
    );
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem('stratis_callsign', callsign);
    } catch {
      // ignore storage errors
    }
  }, [callsign]);

  useEffect(() => {
    try {
      localStorage.setItem('stratis_settings', JSON.stringify(settings));
    } catch {
      // ignore storage errors
    }
    engineRef.current?.applySettings(settings);
  }, [settings]);

  // Countdown tick for pre-match buy phase
  useEffect(() => {
    if (!inGame || buyPhaseEndsAt <= Date.now()) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [inGame, buyPhaseEndsAt]);

  // Mount Three.js engine once
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new StratisEngine(mount, {
      onHudUpdate: (snap) => setHud(snap),
      onFireShot: (payload) => network.send({ type: 'fire_shot', ...payload }),
      onReportHit: (payload) => network.send({ type: 'report_hit', ...payload }),
      onReportExplosion: (payload) => network.send({ type: 'report_explosion', ...payload }),
      onReportVehicleDamage: (payload) => network.send({ type: 'report_vehicle_damage', ...payload }),
      onThrowGrenade: (payload) => network.send({ type: 'throw_grenade', ...payload }),
      onUseHeal: (kind) => network.send({ type: 'use_heal', kind }),
      onResupplyAmmo: () => network.send({ type: 'resupply_ammo' }),
      onSendState: (state) => network.send({ type: 'player_state', ...state }),
      onVehicleEnter: (vehicleId) => network.send({ type: 'vehicle_enter', vehicleId }),
      onVehicleExit: (pos) => network.send({ type: 'vehicle_exit', x: pos.x, y: pos.y, z: pos.z }),
      onVehicleState: (state) => network.send({ type: 'vehicle_state', ...state }),
    });
    engine.applySettings(settings);
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Connect WebSocket & wire server events
  useEffect(() => {
    const unsubStatus = network.onStatus((s) => setNetStatus(s));
    const unsubMsg = network.onMessage((msg: ServerMessage) => {
      const eng = engineRef.current;
      switch (msg.type) {
        case 'room_list':
          setRooms(msg.rooms);
          break;
        case 'error':
          setErrorMsg(msg.message);
          break;
        case 'room_joined': {
          const p = msg.payload;
          setErrorMsg(null);
          setRoomCode(p.roomCode);
          setMode(p.mode);
          const targetMap: MapId = p.mapId || 'frontier';
          setMapId(targetMap);
          setYouId(p.youId);
          setPlayers(p.players);
          setVehicles(p.vehicles || []);
          setCapturePoints(p.capturePoints || []);
          setWind(p.wind);
          setScores(p.scores);
          setTargetScore(p.targetScore);
          setBotsEnabled(p.botsEnabled);
          setKillFeed(p.killFeed);
          setBuyPhaseEndsAt(p.buyPhaseEndsAt || 0);
          setNowMs(Date.now());
          setWinnerBanner(null);
          setInGame(true);

          eng?.loadMap(targetMap);
          const me = p.players.find((pl) => pl.id === p.youId);
          if (me) {
            setFaction(me.faction);
            setCredits(me.credits ?? 2500);
            setOwnedWeapons(me.ownedWeapons ?? [me.weaponId]);
            setWeaponId(me.weaponId);
            setOpticId(me.opticId);
            setSuppressed(me.suppressed);
            eng?.setSessionInfo(p.youId, me.faction, p.mode);
            eng?.setLoadout(me.weaponId, me.opticId, me.suppressed);
            eng?.applySpawn(me);
          }
          eng?.setWind(p.wind);
          eng?.setVehicles(p.vehicles || []);
          eng?.setCapturePoints(p.capturePoints || []);
          eng?.setRemotePlayers(p.players);
          eng?.setActive(true);
          network.rememberRejoin({
            type: 'join_room',
            roomCode: p.roomCode,
            callsign: callsign || 'Боец',
            faction: me?.faction ?? faction,
            weaponId: me?.weaponId ?? weaponId,
            opticId: me?.opticId ?? opticId,
            suppressed: me?.suppressed ?? suppressed,
            spawnBase,
          });
          break;
        }
        case 'state_snapshot': {
          setPlayers(msg.players);
          if (msg.vehicles) setVehicles(msg.vehicles);
          if (msg.capturePoints) setCapturePoints(msg.capturePoints);
          setWind(msg.wind);
          setScores(msg.scores);
          if (msg.buyPhaseEndsAt !== undefined) setBuyPhaseEndsAt(msg.buyPhaseEndsAt);
          const meSnap = msg.players.find((pl) => pl.id === youIdRef.current);
          if (meSnap) {
            setCredits(meSnap.credits);
            if (meSnap.ownedWeapons) setOwnedWeapons(meSnap.ownedWeapons);
          }
          eng?.setWind(msg.wind);
          if (msg.vehicles) eng?.setVehicles(msg.vehicles);
          if (msg.capturePoints) eng?.setCapturePoints(msg.capturePoints);
          eng?.setRemotePlayers(msg.players);
          break;
        }
        case 'economy_update':
          setCredits(msg.credits);
          setOwnedWeapons(msg.ownedWeapons);
          setWeaponId(msg.weaponId);
          setOpticId(msg.opticId);
          setSuppressed(msg.suppressed);
          eng?.setLoadout(msg.weaponId, msg.opticId, msg.suppressed);
          break;
        case 'player_joined':
          setPlayers((prev) =>
            prev.some((x) => x.id === msg.player.id) ? prev : [...prev, msg.player]
          );
          break;
        case 'player_left':
          setPlayers((prev) => prev.filter((x) => x.id !== msg.playerId));
          break;
        case 'shot_fired':
          eng?.spawnRemoteShot(
            msg.shooterId,
            msg.shotId,
            msg.origin,
            msg.velocity,
            msg.weaponId,
            msg.suppressed,
            msg.isTracer
          );
          break;
        case 'explosion_event':
          eng?.spawnExplosion(msg.pos, msg.radius);
          break;
        case 'grenade_thrown':
          eng?.spawnRemoteGrenade(msg.grenadeId, msg.origin, msg.velocity);
          break;
        case 'vehicle_destroyed':
          eng?.handleVehicleDestroyed(msg.vehicleId, msg.pos);
          break;
        case 'inventory_update':
          eng?.setInventory(msg.grenades, msg.medkits, msg.bandages, msg.hp);
          break;
        case 'hit_confirm':
          eng?.notifyHitConfirmed(msg.hit);
          if (msg.hit.rewardCredits) {
            setCredits((c) => c + (msg.hit.rewardCredits ?? 0));
          }
          break;
        case 'you_damaged':
          eng?.notifyDamaged(msg.fromPos, msg.hp);
          break;
        case 'kill_event':
          setScores(msg.scores);
          setKillFeed((prev) => [msg.entry, ...prev].slice(0, 6));
          break;
        case 'respawn_ok':
          eng?.applySpawn(msg.player);
          break;
        case 'bots_state':
          setBotsEnabled(msg.enabled);
          break;
        case 'match_winner':
          setScores(msg.scores);
          setWinnerBanner({ faction: msg.faction, winnerName: msg.winnerName });
          setTimeout(() => setWinnerBanner(null), 5800);
          break;
      }
    });

    network.connect();
    return () => {
      unsubStatus();
      unsubMsg();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keyboard shortcuts for Arsenal (Tab) & Map (M)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!inGame) return;
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Tab') {
        e.preventDefault();
        setShowMap(false);
        setShowArsenal((v) => {
          const next = !v;
          if (next && document.pointerLockElement) document.exitPointerLock();
          return next;
        });
      } else if (e.code === 'KeyM') {
        e.preventDefault();
        setShowArsenal(false);
        setShowMap((v) => {
          const next = !v;
          if (next && document.pointerLockElement) document.exitPointerLock();
          return next;
        });
      } else if (e.code === 'Escape') {
        setShowArsenal(false);
        setShowMap(false);
        setShowSettings(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inGame]);

  const youIdRef = useRef('');
  useEffect(() => {
    youIdRef.current = youId;
  }, [youId]);

  const handleFactionChange = (f: FactionId) => {
    setFaction(f);
    if (inGame) {
      network.send({ type: 'change_faction', faction: f });
      engineRef.current?.setSessionInfo(youId, f, mode);
    } else {
      const defW = getDefaultWeaponForFaction(f);
      setWeaponId(defW);
      setOpticId(getWeapon(defW).defaultOptic);
    }
  };

  const handleSpawnBaseChange = (b: SpawnBaseId) => {
    setSpawnBase(b);
    try {
      localStorage.setItem('stratis_spawn_base', b);
    } catch {
      // ignore storage errors
    }
    if (inGame) {
      network.send({ type: 'change_spawn_base', spawnBase: b });
    }
  };

  const handleApplyLoadout = (wId: string, oId: OpticId, sup: boolean) => {
    if (inGame && mode !== 'range') {
      // Authoritative server-side purchase/equip
      network.send({
        type: 'buy_weapon',
        weaponId: wId,
        opticId: oId,
        suppressed: sup,
      });
    } else {
      setWeaponId(wId);
      setOpticId(oId);
      setSuppressed(sup);
      engineRef.current?.setLoadout(wId, oId, sup);
      if (inGame) {
        network.send({
          type: 'change_loadout',
          weaponId: wId,
          opticId: oId,
          suppressed: sup,
        });
      }
    }
  };

  const handleJoinRoom = (code: string) => {
    setErrorMsg(null);
    soundEngine.unlock();
    network.send({
      type: 'join_room',
      roomCode: code.trim().toUpperCase(),
      callsign: callsign.trim() || 'Боец',
      faction,
      weaponId,
      opticId,
      suppressed,
      spawnBase,
    });
  };

  const handleCreateRoom = (opts: {
    roomName: string;
    mode: GameMode;
    mapId: MapId;
    isPrivate: boolean;
    botsEnabled: boolean;
  }) => {
    setErrorMsg(null);
    soundEngine.unlock();
    network.send({
      type: 'create_room',
      roomName: opts.roomName,
      mode: opts.mode,
      mapId: opts.mapId,
      isPrivate: opts.isPrivate,
      botsEnabled: opts.botsEnabled,
      callsign: callsign.trim() || 'Боец',
      faction,
      weaponId,
      opticId,
      suppressed,
      spawnBase,
    });
  };

  const handleLeaveRoom = () => {
    network.send({ type: 'leave_room' });
    setInGame(false);
    setShowArsenal(false);
    setShowMap(false);
    setShowSettings(false);
    engineRef.current?.setActive(false);
  };

  const handleToggleMute = () => {
    setSettings((prev) => ({ ...prev, muted: !prev.muted }));
  };

  const handleCopyCode = () => {
    const url = `${window.location.origin}${window.location.pathname}?room=${roomCode}`;
    navigator.clipboard?.writeText(url).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1600);
  };

  const weapon = getWeapon(hud.weaponId || weaponId);
  const optic = OPTICS[hud.opticId || opticId];
  const anyModalOpen = showArsenal || showMap || showSettings || showLayoutEditor;
  const buyPhaseSecondsLeft = Math.max(0, Math.ceil((buyPhaseEndsAt - nowMs) / 1000));
  const showTouchControls =
    settings.touchMode === 'always' || (settings.touchMode === 'auto' && isTouchDevice);
  const windDeg = Math.round(((wind.dirRad * 180) / Math.PI + 360) % 360);

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#0e120f]">
      {/* Dedicated isolated WebGL canvas mount */}
      <div
        ref={canvasMountRef}
        onDoubleClick={() => {
          if (inGame && !anyModalOpen && !isTouchDevice) {
            engineRef.current?.requestPointerLock();
          }
        }}
        className="absolute inset-0 w-full h-full"
      />

      {/* Lobby / Deployment Screen */}
      {!inGame && !showArsenal && !showSettings && !showLayoutEditor && (
        <LobbyModal
          callsign={callsign}
          onCallsignChange={setCallsign}
          faction={faction}
          onFactionChange={handleFactionChange}
          spawnBase={spawnBase}
          onSpawnBaseChange={handleSpawnBaseChange}
          weaponId={weaponId}
          opticId={opticId}
          suppressed={suppressed}
          rooms={rooms}
          netStatus={netStatus}
          errorMsg={errorMsg}
          initialRoomCode={initialRoomCode}
          onRefreshRooms={() => network.send({ type: 'list_rooms' })}
          onJoinRoom={handleJoinRoom}
          onCreateRoom={handleCreateRoom}
          onOpenArsenal={() => setShowArsenal(true)}
          onOpenSettings={() => setShowSettings(true)}
        />
      )}

      {/* Active In-Game Tactical HUD */}
      {inGame && (
        <>
          {/* Damage Flash Vignette */}
          {hud.damageFlashSeq > 0 && (
            <div
              key={hud.damageFlashSeq}
              className="pointer-events-none fixed inset-0 z-10 animate-hit-flash"
              style={{
                boxShadow: 'inset 0 0 110px 42px rgba(201, 64, 48, 0.85)',
              }}
            />
          )}

          {/* Optical Scope / Reticle / Hitmarker */}
          {!anyModalOpen && hud.alive && (
            <ScopeOverlay
              ads={hud.ads}
              opticId={hud.opticId}
              rangeMeters={hud.rangefinderMeters}
              zeroRange={hud.zeroRange}
              wind={wind}
              holdingBreath={hud.holdingBreath}
              hitmarkerKind={hud.hitmarkerKind}
              hitmarkerSeq={hud.hitmarkerSeq}
            />
          )}

          {/* Top Bar: Compass + Wind + Scores + Compact Utility Icons */}
          <div className="fixed top-0 left-0 right-0 z-20 px-safe pt-safe flex items-start justify-between gap-2 pointer-events-none">
            {/* Left: Room code + Team Scores */}
            <div className="flex flex-col gap-1 pointer-events-auto">
              <div className="flex items-center gap-2 px-2.5 py-1.5 bg-[#0e120f]/82 border border-[#2c362d] text-[11px] font-mono-tac">
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="flex items-center gap-1 text-[#d99a38] hover:text-[#f2be64] cursor-pointer whitespace-nowrap"
                  title="Скопировать ссылку-приглашение"
                >
                  <span>{roomCode}</span>
                  {copiedCode ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                </button>
                <span className="text-[#535e54]">·</span>
                <span className="text-[#cbd0be]">
                  {mapId === 'frontier' ? 'Большая земля' : mapId === 'trenches' ? 'Окопы' : 'Стратис'}
                </span>
                <span className="text-[#535e54]">·</span>
                <span className="text-[#d99a38] font-semibold">
                  {mode === 'range' ? '∞' : `$${credits}`}
                </span>
                {mode === 'tdm' && (
                  <>
                    <span className="text-[#535e54]">·</span>
                    <span className="text-[#4f94d4]">{scores.NATO}</span>
                    <span className="text-[#e05a47]">{scores.CSAT}</span>
                    <span className="text-[#72b859]">{scores.AAF}</span>
                  </>
                )}
              </div>

              {/* Transient Kill Feed */}
              <div className="hidden sm:flex flex-col gap-0.5 max-w-[310px]">
                {killFeed.slice(0, 4).map((k) => (
                  <div
                    key={k.id}
                    className="px-2 py-0.5 bg-[#0e120f]/70 text-[11px] flex items-center gap-1.5 truncate"
                  >
                    <span style={{ color: FACTION_META[k.killerFaction].color }} className="font-medium truncate">
                      {k.killerName}
                    </span>
                    <span className="text-[#959c87] shrink-0">[{k.weaponName} · {k.distance}м]</span>
                    <span style={{ color: FACTION_META[k.victimFaction].color }} className="truncate">
                      {k.victimName}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Center: Arma 3 Compass Heading + Wind Vector + Laser Rangefinder + A/B/C Capture Points */}
            <div className="hidden sm:flex flex-col items-center gap-1">
              <div className="px-3.5 py-1.5 bg-[#0e120f]/82 border border-[#2c362d] flex items-center gap-3 text-xs font-mono-tac">
                <span className="text-[#f1f2ea] font-semibold">
                  {String(hud.headingDeg).padStart(3, '0')}° {compassLabel(hud.headingDeg)}
                </span>
                <span className="text-[#4d564e]">|</span>
                <span className="text-[#d99a38]">
                  {hud.rangefinderMeters !== null ? `${hud.rangefinderMeters} м` : '--- м'}
                </span>
                <span className="text-[#4d564e]">|</span>
                <span className="flex items-center gap-1 text-[#c9d0bc]">
                  <Navigation
                    className="w-3 h-3 text-[#d99a38]"
                    style={{ transform: `rotate(${windDeg}deg)` }}
                  />
                  {wind.speed.toFixed(1)} м/с
                </span>
                {hud.objectiveDistMeters !== null && (
                  <>
                    <span className="text-[#4d564e]">|</span>
                    <span className="text-[#b6d496]">Точка {hud.objectiveDistMeters} м</span>
                  </>
                )}
              </div>

              {mode === 'tdm' && capturePoints.length > 0 && (
                <div className="flex items-center gap-1.5">
                  {capturePoints.map((cp) => {
                    const col = cp.contesting
                      ? '#f2b84b'
                      : cp.owner
                      ? FACTION_META[cp.owner].color
                      : '#d6d2c4';
                    return (
                      <div
                        key={cp.id}
                        className="px-2 py-0.5 bg-[#0e120f]/88 border flex items-center gap-1 text-[11px] font-mono-tac font-bold"
                        style={{ borderColor: col, color: col }}
                        title={cp.name}
                      >
                        <span>{cp.label}</span>
                        {!cp.owner && cp.progress > 0 && (
                          <span className="text-[9px] text-[#e8e5d8]">{Math.round(cp.progress)}%</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right: Shop/Arsenal / Map / Settings / Audio / Leave */}
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={() => {
                  setShowMap(false);
                  setShowSettings(false);
                  setShowArsenal(true);
                  if (document.pointerLockElement) document.exitPointerLock();
                }}
                className="min-h-[40px] px-2.5 bg-[#0e120f]/85 hover:bg-[#1e261f] border border-[#344035] text-xs text-[#eceee6] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                title="Магазин / Арсенал (Tab)"
              >
                {mode === 'range' ? (
                  <Crosshair className="w-3.5 h-3.5 text-[#d99a38]" />
                ) : (
                  <ShoppingCart className="w-3.5 h-3.5 text-[#d99a38]" />
                )}
                <span className="hidden sm:inline">
                  {mode === 'range' ? 'Арсенал' : `Магазин ($${credits})`}
                </span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowArsenal(false);
                  setShowSettings(false);
                  setShowMap(true);
                  if (document.pointerLockElement) document.exitPointerLock();
                }}
                className="min-h-[40px] min-w-[40px] px-2.5 bg-[#0e120f]/85 hover:bg-[#1e261f] border border-[#344035] text-xs text-[#eceee6] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                title="Карта и отряд (M)"
              >
                <MapIcon className="w-3.5 h-3.5 text-[#c9b88c]" />
                <span className="hidden sm:inline">Карта</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowArsenal(false);
                  setShowMap(false);
                  setShowSettings(true);
                  if (document.pointerLockElement) document.exitPointerLock();
                }}
                className="min-h-[40px] min-w-[40px] bg-[#0e120f]/85 hover:bg-[#1e261f] border border-[#344035] text-[#d5dac8] flex items-center justify-center cursor-pointer"
                title="Настройки"
              >
                <Settings className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleToggleMute}
                className="min-h-[40px] min-w-[40px] bg-[#0e120f]/85 hover:bg-[#1e261f] border border-[#344035] text-[#d5dac8] flex items-center justify-center cursor-pointer"
                title={settings.muted ? 'Включить звук' : 'Выключить звук'}
              >
                {settings.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="min-h-[40px] min-w-[40px] bg-[#0e120f]/85 hover:bg-[#3d1c18] border border-[#344035] text-[#d5dac8] flex items-center justify-center cursor-pointer"
                title="Выйти в лобби"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Pre-match Buy Phase Banner */}
          {buyPhaseSecondsLeft > 0 && mode !== 'range' && !anyModalOpen && (
            <div className="fixed top-14 left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 px-3.5 py-1.5 bg-[#0e120f]/90 border border-[#d99a38]/85 text-xs">
              <span className="text-[#f1f2ea]">
                Фаза закупки: <span className="font-mono-tac text-[#d99a38]">{buyPhaseSecondsLeft} с</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowArsenal(true);
                  if (document.pointerLockElement) document.exitPointerLock();
                }}
                className="px-2.5 py-1 bg-[#d99a38] text-[#111510] font-semibold cursor-pointer"
              >
                Открыть магазин
              </button>
            </div>
          )}

          {/* Corner Mini-Radar (shows nearby allies & red triangles for enemies) */}
          {settings.showMinimap && !anyModalOpen && hud.alive && (
            <div className="fixed left-3 top-16 sm:top-20 z-20 pointer-events-none">
              <MiniRadar
                youId={youId}
                youFaction={faction}
                mode={mode}
                playerX={hud.playerX}
                playerZ={hud.playerZ}
                headingDeg={hud.headingDeg}
                players={players}
                capturePoints={capturePoints}
                showEnemies={settings.showEnemyMarkers}
              />
            </div>
          )}

          {/* Active Capture Point Progress Bar (when standing inside A, B, or C) */}
          {!anyModalOpen && hud.alive && mode === 'tdm' && hud.activeCapturePoint && (
            <div className="pointer-events-none fixed top-24 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-[#0e120f]/92 border border-[#d99a38] min-w-[215px]">
              <div className="flex items-center justify-between text-[11px] font-mono-tac mb-1">
                <span className="text-[#f2f4ec] font-semibold">
                  ТОЧКА {hud.activeCapturePoint.label} · {hud.activeCapturePoint.name}
                </span>
                <span
                  style={{
                    color: hud.activeCapturePoint.contesting
                      ? '#f2b84b'
                      : hud.activeCapturePoint.owner
                      ? FACTION_META[hud.activeCapturePoint.owner].color
                      : '#e4e0d0',
                  }}
                >
                  {hud.activeCapturePoint.contesting
                    ? 'СПОР'
                    : `${Math.round(hud.activeCapturePoint.progress)}%`}
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#252e26]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.max(2, Math.min(100, hud.activeCapturePoint.progress))}%`,
                    backgroundColor: hud.activeCapturePoint.contesting
                      ? '#f2b84b'
                      : hud.activeCapturePoint.capturingFaction
                      ? FACTION_META[hud.activeCapturePoint.capturingFaction].color
                      : hud.activeCapturePoint.owner
                      ? FACTION_META[hud.activeCapturePoint.owner].color
                      : '#d99a38',
                  }}
                />
              </div>
            </div>
          )}

          {/* Ballistic Hit Telemetry Toast */}
          {hud.hitToast && (
            <div className="pointer-events-none fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 bg-[#0e120f]/88 border border-[#d99a38]/80 text-xs font-mono-tac text-[#f2f4ec] whitespace-nowrap">
              <span className={hud.hitToast.killed ? 'text-[#ef5b4a]' : 'text-[#d99a38]'}>
                {hud.hitToast.killed
                  ? 'ЛИКВИДИРОВАН'
                  : hud.hitToast.zone === 'target'
                  ? 'МИШЕНЬ'
                  : 'ПОПАДАНИЕ'}
              </span>
              <span className="mx-1.5 text-[#667066]">·</span>
              <span>{hud.hitToast.targetName}</span>
              <span className="mx-1.5 text-[#667066]">·</span>
              <span>{hud.hitToast.distance} м</span>
              <span className="mx-1.5 text-[#667066]">·</span>
              <span>Пад. {hud.hitToast.dropMeters.toFixed(2)}м</span>
              <span className="mx-1.5 text-[#667066]">·</span>
              <span>Вет. {hud.hitToast.driftMeters.toFixed(2)}м</span>
            </div>
          )}

          {/* Match Winner Banner */}
          {winnerBanner && (
            <div className="pointer-events-none fixed inset-x-0 top-1/3 z-30 flex justify-center px-4">
              <div className="px-6 py-4 bg-[#0e120f]/94 border border-[#d99a38] text-center">
                <div className="text-xs text-[#a5ab96]">Раунд завершён</div>
                <div className="font-display text-3xl font-bold text-[#f2f4ec] mt-1">
                  Победа: {winnerBanner.winnerName}
                </div>
                <div className="text-xs text-[#d99a38] mt-1">
                  Новый раунд начнётся через несколько секунд · цель {targetScore}
                </div>
              </div>
            </div>
          )}

          {/* Bottom-Left: Health + Stance + Consumables Strip */}
          <div className="fixed bottom-3 left-3 z-20 px-safe pb-safe hidden sm:flex flex-col gap-1.5">
            <div className="flex items-center gap-1.5 pointer-events-auto">
              <button
                type="button"
                onClick={() => engineRef.current?.useHeal('bandage')}
                disabled={hud.bandages <= 0 || hud.hp >= 100}
                className="px-2 py-1 bg-[#0e120f]/84 hover:bg-[#1e261f] disabled:opacity-45 border border-[#2c362d] text-[10px] font-mono-tac text-[#e4e8dc] flex items-center gap-1 cursor-pointer"
                title="Бинт (4) — +35 HP"
              >
                <span className="text-[#d99a38]">[4]</span>
                <span>Бинт</span>
                <span className="text-[#89bd6e] font-bold">×{hud.bandages}</span>
              </button>
              <button
                type="button"
                onClick={() => engineRef.current?.useHeal('medkit')}
                disabled={hud.medkits <= 0 || hud.hp >= 100}
                className="px-2 py-1 bg-[#0e120f]/84 hover:bg-[#1e261f] disabled:opacity-45 border border-[#2c362d] text-[10px] font-mono-tac text-[#e4e8dc] flex items-center gap-1 cursor-pointer"
                title="Аптечка (5) — +75 HP"
              >
                <span className="text-[#d99a38]">[5]</span>
                <span>Апт.</span>
                <span className="text-[#e05a47] font-bold">×{hud.medkits}</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  hud.grenadeAiming
                    ? engineRef.current?.releaseGrenadeThrow()
                    : engineRef.current?.startGrenadeAim()
                }
                disabled={hud.grenades <= 0}
                className={`px-2 py-1 disabled:opacity-45 border text-[10px] font-mono-tac flex items-center gap-1 cursor-pointer ${
                  hud.grenadeAiming
                    ? 'bg-[#d99a38] border-[#f5d59c] text-[#111510] font-bold'
                    : 'bg-[#0e120f]/84 hover:bg-[#1e261f] border-[#2c362d] text-[#e4e8dc]'
                }`}
                title="Осколочная граната M67 — удерживайте [G], сила: колесо мыши / [Q]"
              >
                <span className={hud.grenadeAiming ? 'text-[#111510]' : 'text-[#d99a38]'}>[G]</span>
                <span>Гр.</span>
                <span className={hud.grenadeAiming ? 'font-bold' : 'text-[#e8b85f] font-bold'}>
                  ×{hud.grenades}
                </span>
              </button>
            </div>

            <div className="pointer-events-none px-3 py-2 bg-[#0e120f]/82 border border-[#2c362d] min-w-[184px]">
              <div className="flex items-center justify-between text-[11px] font-mono-tac mb-1">
                <span style={{ color: FACTION_META[faction].color }} className="font-semibold">
                  {faction}
                </span>
                <span className="text-[#dce0d2]">
                  {hud.stance === 'stand' ? 'СТОЯ' : hud.stance === 'crouch' ? 'ПРИСЕВ' : 'ЛЁЖА'}
                </span>
                <span className={hud.hp < 35 ? 'text-[#ef5b4a]' : 'text-[#e9ece2]'}>
                  {hud.hp}%
                </span>
              </div>
              <div className="w-full h-1.5 bg-[#262e27]">
                <div
                  className="h-full transition-all duration-150"
                  style={{
                    width: `${Math.max(0, Math.min(100, hud.hp))}%`,
                    backgroundColor: hud.hp < 35 ? '#c95645' : '#7ba45d',
                  }}
                />
              </div>
            </div>
          </div>

          {/* Bottom-Right: Compact Weapon / Ammo / Zeroing Card */}
          <div className="pointer-events-none fixed bottom-3 right-3 z-20 px-safe pb-safe hidden md:block">
            <div className="px-3.5 py-2 bg-[#0e120f]/84 border border-[#2c362d] text-right min-w-[200px]">
              <div className="flex items-baseline justify-end gap-2">
                <span className="font-display text-2xl font-bold text-[#f2f4ec] leading-none font-mono-tac">
                  {hud.reloading ? 'ПЕРЕЗ.' : hud.ammo}
                </span>
                <span className="font-mono-tac text-xs text-[#9ea58f]">/ {hud.reserveAmmo}</span>
              </div>
              <div className="text-xs font-medium text-[#d8ddd0] mt-0.5 truncate">
                {weapon.name}
              </div>
              <div className="text-[11px] font-mono-tac text-[#9ea58f] flex items-center justify-end gap-1.5">
                <span className="text-[#d99a38]">Z {hud.zeroRange}м</span>
                <span>·</span>
                <span>{hud.fireMode === 'AUTO' ? 'АВТ' : hud.fireMode === 'BURST' ? 'ОЧ' : 'ОД'}</span>
                <span>·</span>
                <span>{optic.shortName}</span>
                {hud.suppressed && (
                  <>
                    <span>·</span>
                    <span>ПБС</span>
                  </>
                )}
              </div>
            </div>
          </div>

          {/* Compact mobile bottom-left ammo + HP strip */}
          <div className="pointer-events-none md:hidden fixed bottom-3 left-3 z-20 px-2.5 py-1.5 bg-[#0e120f]/82 border border-[#2c362d] text-[11px] font-mono-tac flex items-center gap-2.5">
            <span className={hud.hp < 35 ? 'text-[#ef5b4a]' : 'text-[#89bd6e]'}>{hud.hp} HP</span>
            <span className="text-[#4a544b]">|</span>
            <span className="text-[#f1f2ea] font-semibold">
              {hud.reloading ? 'ПЕРЕЗ.' : `${hud.ammo}/${hud.reserveAmmo}`}
            </span>
            <span className="text-[#4a544b]">|</span>
            <span className="text-[#d99a38]">{hud.zeroRange}м</span>
          </div>

          {/* Healing Progress Bar */}
          {!anyModalOpen && hud.alive && hud.healingKind && (
            <div className="pointer-events-none fixed bottom-28 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-[#0e120f]/92 border border-[#7ba45d] min-w-[200px]">
              <div className="flex items-center justify-between text-[11px] font-mono-tac text-[#e8f0df] mb-1">
                <span>{hud.healingKind === 'medkit' ? 'АПТЕЧКА...' : 'БИНТОВАНИЕ...'}</span>
                <span>{Math.round(hud.healingProgress * 100)}%</span>
              </div>
              <div className="w-full h-1.5 bg-[#252e26]">
                <div
                  className="h-full bg-[#7ba45d]"
                  style={{ width: `${Math.max(4, Math.min(100, hud.healingProgress * 100))}%` }}
                />
              </div>
            </div>
          )}

          {/* Ammo Crate Resupply Prompt */}
          {!anyModalOpen && hud.alive && hud.nearAmmoBox && !hud.drivingVehicleKind && (
            <button
              type="button"
              onClick={() => engineRef.current?.resupplyAtAmmoBox()}
              className="fixed bottom-24 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-[#0e120f]/92 hover:bg-[#1d281c] border border-[#d99a38] text-xs font-mono-tac text-[#f2f4ec] flex items-center gap-2 whitespace-nowrap cursor-pointer"
            >
              <Package className="w-4 h-4 text-[#d99a38]" />
              <span>[E] Пополнить боеприпасы, гранаты и аптечки</span>
            </button>
          )}

          {/* Vehicle enter prompt or active speedometer + hull integrity bar */}
          {!anyModalOpen && hud.alive && (hud.drivingVehicleKind || (hud.nearVehicleKind && !hud.nearAmmoBox)) && (
            <div className="pointer-events-none fixed bottom-16 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-[#0e120f]/90 border border-[#d99a38]/85 text-xs font-mono-tac text-[#f2f4ec] whitespace-nowrap">
              {hud.drivingVehicleKind ? (
                <div className="flex flex-col gap-1">
                  <span>
                    <span className="text-[#d99a38] font-bold">
                      {hud.drivingVehicleKind === 'tank'
                        ? 'ТАНК'
                        : hud.drivingVehicleKind === 'apc'
                        ? 'БТР'
                        : hud.drivingVehicleKind === 'mrap'
                        ? 'MRAP'
                        : hud.drivingVehicleKind === 'truck'
                        ? 'ГРУЗОВИК'
                        : 'ВНЕДОРОЖНИК'}
                    </span>
                    <span className="mx-2 text-[#647066]">|</span>
                    <span className="text-sm font-bold">{hud.vehicleSpeedKmh} км/ч</span>
                    <span className="mx-2 text-[#647066]">|</span>
                    <span className={hud.vehicleHpRatio < 0.35 ? 'text-[#ef5b4a]' : 'text-[#89bd6e]'}>
                      Броня {Math.round(hud.vehicleHpRatio * 100)}%
                    </span>
                    <span className="mx-2 text-[#647066]">|</span>
                    <span>
                      WASD езда · [V] вид ({hud.vehicleFirstPerson ? '1-е лицо' : '3-е лицо'}) · [E] выйти · [H] сигнал
                    </span>
                  </span>
                  <div className="w-full h-1 bg-[#282f29]">
                    <div
                      className="h-full transition-all duration-150"
                      style={{
                        width: `${Math.max(0, Math.min(100, hud.vehicleHpRatio * 100))}%`,
                        backgroundColor:
                          hud.vehicleHpRatio < 0.3 ? '#d94534' : hud.vehicleHpRatio < 0.6 ? '#d99a38' : '#7ba45d',
                      }}
                    />
                  </div>
                </div>
              ) : (
                <span>
                  [E] Сесть в{' '}
                  {hud.nearVehicleKind === 'tank'
                    ? 'танк'
                    : hud.nearVehicleKind === 'apc'
                    ? 'БТР'
                    : hud.nearVehicleKind === 'mrap'
                    ? 'броневик MRAP'
                    : hud.nearVehicleKind === 'truck'
                    ? 'грузовик'
                    : 'внедорожник'}
                </span>
              )}
            </div>
          )}

          {/* Desktop Grenade Power Aim Indicator */}
          {!showTouchControls && !anyModalOpen && hud.alive && hud.grenadeAiming && (
            <div className="pointer-events-none fixed bottom-24 left-1/2 -translate-x-1/2 z-20 px-4 py-2 bg-[#0e120f]/92 border border-[#d99a38] text-xs font-mono-tac text-[#f2f4ec] flex items-center gap-3 whitespace-nowrap">
              <span className="text-[#d99a38] font-bold">
                БРОСОК:{' '}
                {hud.grenadePower < 0.52 ? 'БЛИЗКО' : hud.grenadePower < 0.85 ? 'СРЕДНЕ' : 'ДАЛЕКО'} (
                {Math.round(hud.grenadePower * 100)}%)
              </span>
              <span className="text-[#9ea58f]">Колесо мыши / [Q] — сила · отпустите [G] · ПКМ — отмена</span>
            </div>
          )}

          {/* Subtle Desktop PC Pointer Lock Hint */}
          {!showTouchControls && !hud.pointerLocked && !anyModalOpen && hud.alive && !hud.drivingVehicleKind && !hud.grenadeAiming && (
            <div className="pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-20 px-3.5 py-1.5 bg-[#0e120f]/82 border border-[#344035] text-xs text-[#d6dbca] whitespace-nowrap">
              ЛКМ огонь · WASD ход · Shift бег · [E] техника/ящик · [R] перезарядка · [G] граната (удерж.) · [4] бинт · [5] аптечка
            </div>
          )}

          {/* Mobile / On-Screen Touch Controls */}
          {!anyModalOpen && hud.alive && (
            <TouchControls
              visible={showTouchControls}
              ads={hud.ads}
              stance={hud.stance}
              fireMode={hud.fireMode}
              zeroRange={hud.zeroRange}
              holdingBreath={hud.holdingBreath}
              buttonScale={settings.buttonScale}
              clawLayout={settings.clawLayout}
              leftFireButton={settings.leftFireButton}
              adsMode={settings.adsMode}
              touchLayout={settings.touchLayout}
              grenadeAiming={hud.grenadeAiming}
              grenadePower={hud.grenadePower}
              onJoystick={(x, y) => engineRef.current?.setJoystick(x, y)}
              onLookDelta={(dx, dy) => engineRef.current?.applyTouchLook(dx, dy)}
              onFireChange={(h) => engineRef.current?.setFiring(h)}
              onToggleAds={() => engineRef.current?.toggleAds()}
              onSetAds={(v) => engineRef.current?.setAds(v)}
              onReload={() => engineRef.current?.startReload()}
              onCycleStance={() => engineRef.current?.cycleStance()}
              onCycleFireMode={() => engineRef.current?.cycleFireMode()}
              onAdjustZero={(d) => engineRef.current?.adjustZero(d)}
              onBreathChange={(h) => engineRef.current?.setHoldingBreath(h)}
              nearVehicle={Boolean(hud.nearVehicleKind)}
              drivingVehicle={Boolean(hud.drivingVehicleKind)}
              onToggleVehicle={() => engineRef.current?.tryToggleVehicle()}
              onToggleVehicleCam={() => engineRef.current?.toggleVehicleCamera()}
              onHorn={() => engineRef.current?.honkHorn()}
              grenades={hud.grenades}
              medkits={hud.medkits}
              bandages={hud.bandages}
              nearAmmoBox={hud.nearAmmoBox}
              onStartGrenadeAim={() => engineRef.current?.startGrenadeAim()}
              onSetGrenadePower={(p) => engineRef.current?.setGrenadePower(p)}
              onReleaseGrenade={() => engineRef.current?.releaseGrenadeThrow()}
              onCancelGrenade={() => engineRef.current?.cancelGrenadeAim()}
              onUseHeal={(kind) => engineRef.current?.useHeal(kind)}
              onResupply={() => engineRef.current?.resupplyAtAmmoBox()}
            />
          )}

          {/* Eliminated / Respawn Overlay with Spawn Base Switcher */}
          {!hud.alive && (
            <div className="fixed inset-0 z-30 bg-[#1a0b09]/70 flex flex-col items-center justify-center p-4">
              <div className="bg-[#0e120f]/94 border border-[#7c342b] px-7 py-6 text-center max-w-sm w-full">
                <div className="font-display text-3xl font-bold text-[#e56857]">
                  ВЫ ВЫБЫЛИ
                </div>
                <div className="text-xs text-[#b5bba6] mt-1.5">
                  Выберите базу возрождения или возродитесь автоматически
                </div>
                <div className="grid grid-cols-2 gap-2 mt-4">
                  <button
                    type="button"
                    onClick={() => handleSpawnBaseChange('base1')}
                    className={`min-h-[42px] px-2 border text-xs font-medium cursor-pointer ${
                      spawnBase === 'base1'
                        ? 'bg-[#253225] border-[#d99a38] text-[#f4f5ef]'
                        : 'bg-[#161c17] border-[#344035] text-[#adb39f]'
                    }`}
                  >
                    База 1: Техника
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSpawnBaseChange('base2')}
                    className={`min-h-[42px] px-2 border text-xs font-medium cursor-pointer ${
                      spawnBase === 'base2'
                        ? 'bg-[#253225] border-[#d99a38] text-[#f4f5ef]'
                        : 'bg-[#161c17] border-[#344035] text-[#adb39f]'
                    }`}
                  >
                    База 2: Блиндаж
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => network.send({ type: 'request_respawn' })}
                  className="mt-3 w-full min-h-[44px] bg-[#d99a38] hover:bg-[#e5a847] text-[#111510] text-sm font-semibold cursor-pointer"
                >
                  Возродиться
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Virtual Arsenal & Shop Modal */}
      {showArsenal && (
        <ArsenalModal
          selectedWeaponId={weaponId}
          selectedOpticId={opticId}
          selectedSuppressed={suppressed}
          wind={wind}
          inGame={inGame}
          mode={mode}
          credits={credits}
          ownedWeapons={ownedWeapons}
          buyPhaseSecondsLeft={buyPhaseSecondsLeft}
          onApply={handleApplyLoadout}
          onClose={() => setShowArsenal(false)}
        />
      )}

      {/* Topographic Tactical Map Modal */}
      {showMap && inGame && (
        <TacticalMapModal
          roomCode={roomCode}
          mapId={mapId}
          mode={mode}
          youId={youId}
          youFaction={faction}
          spawnBase={spawnBase}
          playerX={hud.playerX}
          playerZ={hud.playerZ}
          headingDeg={hud.headingDeg}
          players={players}
          vehicles={vehicles}
          capturePoints={capturePoints}
          wind={wind}
          botsEnabled={botsEnabled}
          showEnemyMarkers={settings.showEnemyMarkers}
          onToggleBots={(en) => network.send({ type: 'toggle_bots', enabled: en })}
          onChangeFaction={handleFactionChange}
          onChangeSpawnBase={handleSpawnBaseChange}
          onClose={() => setShowMap(false)}
        />
      )}

      {/* Customizable Settings Modal */}
      {showSettings && !showLayoutEditor && (
        <SettingsModal
          settings={settings}
          onChange={setSettings}
          onOpenLayoutEditor={() => {
            setShowSettings(false);
            setShowLayoutEditor(true);
          }}
          onExitToMenu={inGame ? handleLeaveRoom : undefined}
          onClose={() => setShowSettings(false)}
        />
      )}

      {/* Fullscreen Drag-and-Drop Touch Controls Layout Editor */}
      {showLayoutEditor && (
        <ControlLayoutEditor
          layout={settings.touchLayout}
          onSave={(layout) => {
            setSettings((prev) => ({ ...prev, touchLayout: layout, touchMode: 'always' }));
            setShowLayoutEditor(false);
          }}
          onClose={() => setShowLayoutEditor(false)}
        />
      )}
    </div>
  );
}
