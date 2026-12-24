export type FactionId = 'NATO' | 'CSAT' | 'AAF';

export type GameMode = 'tdm' | 'ffa' | 'range';

export type MapId = 'stratis' | 'trenches' | 'frontier';

export type SpawnBaseId = 'base1' | 'base2';

export type VehicleKind = 'mrap' | 'truck' | 'suv' | 'apc' | 'tank';

export type TouchButtonId =
  | 'joystick'
  | 'fire'
  | 'leftFire'
  | 'ads'
  | 'reload'
  | 'stance'
  | 'fireMode'
  | 'grenade'
  | 'bandage'
  | 'medkit'
  | 'vehicle'
  | 'resupply';

export interface TouchButtonPos {
  x: number; // viewport % (0..100)
  y: number; // viewport % (0..100)
  scale?: number; // 0.7..1.6
}

export type Stance = 'stand' | 'crouch' | 'prone';

export type FireMode = 'SEMI' | 'BURST' | 'AUTO';

export type OpticId = 'iron' | 'aco' | 'holo' | 'rco4x' | 'ams8x' | 'lrps16x';

export type WeaponCategory =
  | 'ar'
  | 'mg'
  | 'dmr'
  | 'sniper'
  | 'smg'
  | 'pistol'
  | 'launcher';

export type WeaponModelStyle =
  | 'carbine'
  | 'bullpup'
  | 'ak'
  | 'mg'
  | 'dmr'
  | 'sniper'
  | 'amr'
  | 'smg'
  | 'pistol'
  | 'launcher'
  | 'gl';

export type GraphicsQuality = 'low' | 'medium' | 'high' | 'ultra';

export interface GameSettings {
  // Controls
  lookSensitivity: number; // 0.3..2.5
  adsSensitivity: number; // 0.2..2.0
  invertY: boolean;
  gyroEnabled: boolean;
  touchMode: 'auto' | 'always' | 'off';
  adsMode: 'toggle' | 'hold';
  buttonScale: number; // 0.8..1.3
  clawLayout: boolean;
  leftFireButton: boolean;
  touchLayout?: Partial<Record<TouchButtonId, TouchButtonPos>>;
  // Graphics
  quality: GraphicsQuality;
  fov: number; // 58..95
  shadows: boolean;
  fogDensity: number; // 0.5..1.6 multiplier
  showEnemyMarkers: boolean;
  showMinimap: boolean;
  // Audio
  masterVolume: number; // 0..1
  sfxVolume: number; // 0..1
  uiVolume: number; // 0..1
  muted: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  lookSensitivity: 1.0,
  adsSensitivity: 0.75,
  invertY: false,
  gyroEnabled: false,
  touchMode: 'auto',
  adsMode: 'toggle',
  buttonScale: 1.0,
  clawLayout: false,
  leftFireButton: true,
  quality: 'high',
  fov: 70,
  shadows: true,
  fogDensity: 0.85,
  showEnemyMarkers: true,
  showMinimap: true,
  masterVolume: 0.85,
  sfxVolume: 0.9,
  uiVolume: 0.75,
  muted: false,
};

export interface OpticDef {
  id: OpticId;
  name: string;
  shortName: string;
  magnification: number;
  fovDeg: number;
  reticle: 'none' | 'dot' | 'holo' | 'chevron' | 'mildot' | 'lrps';
  maxZero: number;
  price: number;
}

export interface WeaponDef {
  id: string;
  name: string;
  category: WeaponCategory;
  factionHint: FactionId | 'ALL';
  caliber: string;
  description: string;
  muzzleVelocity: number;
  airFriction: number;
  bulletMass: number;
  gravityScale: number;
  damage: number;
  rpm: number;
  fireModes: FireMode[];
  magSize: number;
  reserveMags: number;
  reloadTime: number;
  recoilPitch: number;
  recoilYaw: number;
  sway: number;
  zeroRanges: number[];
  defaultOptic: OpticId;
  allowedOptics: OpticId[];
  canSuppress: boolean;
  isExplosive?: boolean;
  blastRadius?: number;
  tracerEvery: number;
  tracerColor: string;
  modelStyle: WeaponModelStyle;
  bodyColor: string;
  accentColor: string;
  barrelLength: number;
  weightKg: number;
  price: number; // in-game tactical credits ($0 = free starter)
}

export interface WindState {
  speed: number;
  dirRad: number;
  x: number;
  z: number;
}

export interface PlayerSnapshot {
  id: string;
  callsign: string;
  faction: FactionId;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  stance: Stance;
  weaponId: string;
  opticId: OpticId;
  suppressed: boolean;
  hp: number;
  maxHp: number;
  alive: boolean;
  kills: number;
  deaths: number;
  streak: number;
  credits: number;
  ownedWeapons: string[];
  isBot?: boolean;
  vx?: number;
  vz?: number;
  lean?: number;
  ads?: boolean;
  firing?: boolean;
  vehicleId?: string | null;
  grenades?: number;
  medkits?: number;
  bandages?: number;
  spawnBase?: SpawnBaseId;
}

export interface VehicleSnapshot {
  id: string;
  kind: VehicleKind;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  speed: number;
  steerAngle: number;
  wheelSpin: number;
  driverId: string | null;
  faction: FactionId;
  hp: number;
  maxHp: number;
  destroyed?: boolean;
  respawnAt?: number;
}

export interface CapturePointSnapshot {
  id: string;
  label: 'A' | 'B' | 'C';
  name: string;
  x: number;
  y: number;
  z: number;
  radius: number;
  owner: FactionId | null;
  progress: number; // 0..100 toward capturingFaction or owner
  capturingFaction: FactionId | null;
  contesting: boolean;
}

export interface RoomSummary {
  code: string;
  name: string;
  mode: GameMode;
  mapId: MapId;
  players: number;
  maxPlayers: number;
  isPrivate: boolean;
}

export interface KillFeedEntry {
  id: string;
  killerName: string;
  killerFaction: FactionId;
  victimName: string;
  victimFaction: FactionId;
  weaponName: string;
  distance: number;
  headshot: boolean;
  ts: number;
}

export interface ScoreMap {
  NATO: number;
  CSAT: number;
  AAF: number;
}

export interface HitConfirmation {
  targetId: string;
  targetName: string;
  damage: number;
  distance: number;
  dropMeters: number;
  driftMeters: number;
  zone: 'head' | 'torso' | 'limb' | 'target';
  killed: boolean;
  rewardCredits?: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface RoomInitPayload {
  roomCode: string;
  roomName: string;
  mode: GameMode;
  mapId: MapId;
  youId: string;
  players: PlayerSnapshot[];
  vehicles: VehicleSnapshot[];
  capturePoints?: CapturePointSnapshot[];
  wind: WindState;
  scores: ScoreMap;
  targetScore: number;
  botsEnabled: boolean;
  killFeed: KillFeedEntry[];
  buyPhaseEndsAt: number;
}

export type ClientMessage =
  | { type: 'list_rooms' }
  | {
      type: 'create_room';
      roomName?: string;
      mode: GameMode;
      mapId: MapId;
      isPrivate: boolean;
      callsign: string;
      faction: FactionId;
      weaponId: string;
      opticId: OpticId;
      suppressed: boolean;
      botsEnabled: boolean;
      spawnBase?: SpawnBaseId;
    }
  | {
      type: 'join_room';
      roomCode: string;
      callsign: string;
      faction: FactionId;
      weaponId: string;
      opticId: OpticId;
      suppressed: boolean;
      spawnBase?: SpawnBaseId;
    }
  | { type: 'leave_room' }
  | { type: 'change_faction'; faction: FactionId }
  | { type: 'change_spawn_base'; spawnBase: SpawnBaseId }
  | {
      type: 'buy_weapon';
      weaponId: string;
      opticId: OpticId;
      suppressed: boolean;
    }
  | {
      type: 'change_loadout';
      weaponId: string;
      opticId: OpticId;
      suppressed: boolean;
    }
  | {
      type: 'player_state';
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      vx: number;
      vz: number;
      stance: Stance;
      lean: number;
      ads: boolean;
      firing: boolean;
    }
  | {
      type: 'fire_shot';
      shotId: string;
      origin: Vec3;
      velocity: Vec3;
      weaponId: string;
      suppressed: boolean;
      zeroRange: number;
      isTracer: boolean;
    }
  | {
      type: 'report_hit';
      shotId: string;
      targetId: string;
      weaponId: string;
      distance: number;
      dropMeters: number;
      driftMeters: number;
      zone: 'head' | 'torso' | 'limb';
      hitPos: Vec3;
      damage: number;
    }
  | {
      type: 'report_explosion';
      shotId: string;
      weaponId: string;
      pos: Vec3;
      radius: number;
    }
  | {
      type: 'report_vehicle_damage';
      vehicleId: string;
      damage: number;
      weaponId: string;
    }
  | {
      type: 'throw_grenade';
      grenadeId: string;
      origin: Vec3;
      velocity: Vec3;
    }
  | { type: 'use_heal'; kind: 'bandage' | 'medkit' }
  | { type: 'resupply_ammo' }
  | { type: 'vehicle_enter'; vehicleId: string }
  | { type: 'vehicle_exit'; x: number; y: number; z: number }
  | {
      type: 'vehicle_state';
      vehicleId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      pitch: number;
      roll: number;
      speed: number;
      steerAngle: number;
      wheelSpin: number;
    }
  | { type: 'toggle_bots'; enabled: boolean }
  | { type: 'request_respawn' }
  | { type: 'chat_send'; text: string }
  | { type: 'ping'; ts: number };

export interface ChatMessage {
  id: string;
  sender: string;
  faction: FactionId;
  text: string;
  ts: number;
}

export type ServerMessage =
  | { type: 'room_list'; rooms: RoomSummary[] }
  | { type: 'room_joined'; payload: RoomInitPayload }
  | { type: 'error'; message: string }
  | {
      type: 'state_snapshot';
      players: PlayerSnapshot[];
      vehicles: VehicleSnapshot[];
      capturePoints?: CapturePointSnapshot[];
      wind: WindState;
      scores: ScoreMap;
      buyPhaseEndsAt: number;
      ts: number;
    }
  | { type: 'player_joined'; player: PlayerSnapshot }
  | { type: 'player_left'; playerId: string }
  | {
      type: 'shot_fired';
      shooterId: string;
      shotId: string;
      origin: Vec3;
      velocity: Vec3;
      weaponId: string;
      suppressed: boolean;
      isTracer: boolean;
    }
  | {
      type: 'explosion_event';
      shooterId: string;
      pos: Vec3;
      radius: number;
    }
  | {
      type: 'grenade_thrown';
      throwerId: string;
      grenadeId: string;
      origin: Vec3;
      velocity: Vec3;
    }
  | {
      type: 'vehicle_destroyed';
      vehicleId: string;
      pos: Vec3;
    }
  | {
      type: 'inventory_update';
      grenades: number;
      medkits: number;
      bandages: number;
      hp: number;
    }
  | { type: 'hit_confirm'; hit: HitConfirmation }
  | { type: 'economy_update'; credits: number; ownedWeapons: string[]; weaponId: string; opticId: OpticId; suppressed: boolean }
  | { type: 'you_damaged'; amount: number; fromPos: Vec3; hp: number; attackerName: string }
  | { type: 'kill_event'; entry: KillFeedEntry; scores: ScoreMap }
  | { type: 'respawn_ok'; player: PlayerSnapshot }
  | { type: 'match_winner'; faction: FactionId | null; winnerName: string; scores: ScoreMap }
  | { type: 'chat_message'; message: ChatMessage }
  | { type: 'bots_state'; enabled: boolean }
  | { type: 'pong'; ts: number };

export const FACTION_META: Record<
  FactionId,
  { name: string; short: string; color: string; hex: number; uniformHex: number; gearHex: number }
> = {
  NATO: {
    name: 'NATO (BLUFOR)',
    short: 'NATO',
    color: '#4f94d4',
    hex: 0x4f94d4,
    uniformHex: 0x6f6e52,
    gearHex: 0x4f4735,
  },
  CSAT: {
    name: 'CSAT (OPFOR)',
    short: 'CSAT',
    color: '#e05a47',
    hex: 0xe05a47,
    uniformHex: 0x6b3a30,
    gearHex: 0x3b2520,
  },
  AAF: {
    name: 'AAF (INDEP)',
    short: 'AAF',
    color: '#72b859',
    hex: 0x72b859,
    uniformHex: 0x49613a,
    gearHex: 0x2f3b28,
  },
};

export const MODE_LABELS: Record<GameMode, { title: string; subtitle: string }> = {
  tdm: {
    title: 'Командный бой',
    subtitle: 'NATO против CSAT и AAF · до 40 фрагов',
  },
  ffa: {
    title: 'Каждый за себя',
    subtitle: 'Все против всех · до 25 фрагов',
  },
  range: {
    title: 'Полигон и баллистика',
    subtitle: 'Стрельбище 50–400 м · всё оружие бесплатно',
  },
};

export const MAP_LABELS: Record<MapId, { title: string; subtitle: string; sizeText: string }> = {
  frontier: {
    title: 'Большая земля',
    subtitle: 'Поля, лесопосадки, 3 посёлка, окопы и техника',
    sizeText: '2200×2200 м',
  },
  stratis: {
    title: 'Остров Стратис',
    subtitle: 'Горы, РЛС, склад ГСМ, аванпост и полигон',
    sizeText: '920×920 м',
  },
  trenches: {
    title: 'Линия Обороны',
    subtitle: 'Глубокие окопы, блиндажи, воронки и колючая проволока',
    sizeText: '860×860 м',
  },
};
