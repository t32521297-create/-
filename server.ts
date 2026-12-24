import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  getMapConfig,
  groundHeightAt,
  pickSpawn,
  resolveObstacleCollision,
} from './src/shared/terrain.ts';
import type {
  CapturePointSnapshot,
  ChatMessage,
  ClientMessage,
  FactionId,
  GameMode,
  KillFeedEntry,
  MapId,
  OpticId,
  PlayerSnapshot,
  RoomSummary,
  ScoreMap,
  ServerMessage,
  SpawnBaseId,
  Stance,
  VehicleSnapshot,
  WindState,
} from './src/shared/types.ts';
import {
  FRAG_GRENADE_DEF,
  getDefaultWeaponForFaction,
  getWeapon,
  OPTICS,
  STARTER_WEAPON_IDS,
  SUPPRESSOR_PRICE,
  WEAPONS_BY_ID,
} from './src/game/weapons.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist'));

interface ServerPlayer {
  id: string;
  ws: WebSocket | null;
  callsign: string;
  faction: FactionId;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  stance: Stance;
  lean: number;
  ads: boolean;
  firing: boolean;
  weaponId: string;
  opticId: OpticId;
  suppressed: boolean;
  hp: number;
  maxHp: number;
  alive: boolean;
  respawnAt: number;
  kills: number;
  deaths: number;
  streak: number;
  credits: number;
  ownedWeapons: Set<string>;
  lastShotAt: number;
  vehicleId: string | null;
  grenades: number;
  medkits: number;
  bandages: number;
  spawnBase: SpawnBaseId;
  isBot: boolean;
  aiTargetX: number;
  aiTargetZ: number;
  aiNextThinkAt: number;
  aiNextShotAt: number;
  aiStrafeSign: number;
}

interface ServerRoom {
  code: string;
  name: string;
  mode: GameMode;
  mapId: MapId;
  isPrivate: boolean;
  createdAt: number;
  players: Map<string, ServerPlayer>;
  vehicles: Map<string, VehicleSnapshot>;
  capturePoints: CapturePointSnapshot[];
  lastCapScoreAt: number;
  wind: WindState;
  windTargetSpeed: number;
  windTargetDir: number;
  scores: ScoreMap;
  targetScore: number;
  botsEnabled: boolean;
  killFeed: KillFeedEntry[];
  resetAt: number;
  buyPhaseEndsAt: number;
  seenShots: Set<string>;
}

const rooms = new Map<string, ServerRoom>();
const socketToRoom = new Map<WebSocket, { roomCode: string; playerId: string }>();

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOT_CALLSIGNS: Record<FactionId, string[]> = {
  NATO: ['Бот · Рейнджер', 'Бот · Сокол', 'Бот · Койот', 'Бот · Викинг'],
  CSAT: ['Бот · Корсар', 'Бот · Буран', 'Бот · Кобра', 'Бот · Гранит'],
  AAF: ['Бот · Стратис', 'Бот · Ястреб', 'Бот · Оливка', 'Бот · Пирс'],
};

const VALID_FACTIONS: Set<FactionId> = new Set(['NATO', 'CSAT', 'AAF']);
const VALID_MODES: Set<GameMode> = new Set(['tdm', 'ffa', 'range']);
const VALID_MAPS: Set<MapId> = new Set(['stratis', 'trenches', 'frontier']);
const VALID_OPTICS: Set<OpticId> = new Set(['iron', 'aco', 'holo', 'rco4x', 'ams8x', 'lrps16x']);
const VALID_STANCES: Set<Stance> = new Set(['stand', 'crouch', 'prone']);

function randomId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

function generateRoomCode(): string {
  for (let tries = 0; tries < 50; tries++) {
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return Math.random().toString(36).slice(2, 6).toUpperCase();
}

function sanitizeText(input: unknown, maxLen: number, fallback: string): string {
  if (typeof input !== 'string') return fallback;
  const cleaned = input.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, maxLen);
  return cleaned || fallback;
}

function sanitizeNumber(val: unknown, min: number, max: number, fallback = 0): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function makeWind(speed: number, dirRad: number): WindState {
  return {
    speed,
    dirRad,
    x: Math.cos(dirRad) * speed,
    z: Math.sin(dirRad) * speed,
  };
}

function toSnapshot(p: ServerPlayer): PlayerSnapshot {
  return {
    id: p.id,
    callsign: p.callsign,
    faction: p.faction,
    x: Math.round(p.x * 100) / 100,
    y: Math.round(p.y * 100) / 100,
    z: Math.round(p.z * 100) / 100,
    vx: Math.round(p.vx * 100) / 100,
    vz: Math.round(p.vz * 100) / 100,
    yaw: Math.round(p.yaw * 1000) / 1000,
    pitch: Math.round(p.pitch * 1000) / 1000,
    stance: p.stance,
    lean: p.lean,
    ads: p.ads,
    firing: p.firing,
    weaponId: p.weaponId,
    opticId: p.opticId,
    suppressed: p.suppressed,
    hp: Math.round(p.hp),
    maxHp: p.maxHp,
    alive: p.alive,
    kills: p.kills,
    deaths: p.deaths,
    streak: p.streak,
    credits: p.credits,
    ownedWeapons: Array.from(p.ownedWeapons),
    vehicleId: p.vehicleId,
    grenades: p.grenades,
    medkits: p.medkits,
    bandages: p.bandages,
    spawnBase: p.spawnBase,
    isBot: p.isBot || undefined,
  };
}

function sendTo(ws: WebSocket | null, msg: ServerMessage): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // ignore
  }
}

function broadcast(room: ServerRoom, msg: ServerMessage, excludePlayerId?: string): void {
  const raw = JSON.stringify(msg);
  for (const p of room.players.values()) {
    if (p.isBot || !p.ws || p.id === excludePlayerId) continue;
    if (p.ws.readyState === WebSocket.OPEN) {
      try {
        p.ws.send(raw);
      } catch {
        // ignore
      }
    }
  }
}

function getRoomSummaries(): RoomSummary[] {
  const list: RoomSummary[] = [];
  for (const r of rooms.values()) {
    if (r.isPrivate) continue;
    let humans = 0;
    for (const p of r.players.values()) {
      if (!p.isBot) humans++;
    }
    list.push({
      code: r.code,
      name: r.name,
      mode: r.mode,
      mapId: r.mapId,
      players: humans,
      maxPlayers: 16,
      isPrivate: r.isPrivate,
    });
  }
  return list.slice(0, 24);
}

function createRoomInternal(
  code: string,
  name: string,
  mode: GameMode,
  mapId: MapId,
  isPrivate: boolean,
  botsEnabled: boolean
): ServerRoom {
  const initSpeed = 1.8 + Math.random() * 4.2;
  const initDir = Math.random() * Math.PI * 2;
  const mapCfg = getMapConfig(mapId);
  const vehicles = new Map<string, VehicleSnapshot>();
  for (const vs of mapCfg.vehicleSpawns) {
    vehicles.set(vs.id, {
      id: vs.id,
      kind: vs.kind,
      x: vs.x,
      y: groundHeightAt(vs.x, vs.z, mapId),
      z: vs.z,
      yaw: vs.yaw,
      pitch: 0,
      roll: 0,
      speed: 0,
      steerAngle: 0,
      wheelSpin: 0,
      driverId: null,
      faction: vs.faction,
      hp:
        vs.kind === 'tank'
          ? 1200
          : vs.kind === 'apc'
          ? 750
          : vs.kind === 'mrap'
          ? 500
          : vs.kind === 'truck'
          ? 400
          : 250,
      maxHp:
        vs.kind === 'tank'
          ? 1200
          : vs.kind === 'apc'
          ? 750
          : vs.kind === 'mrap'
          ? 500
          : vs.kind === 'truck'
          ? 400
          : 250,
    });
  }

  const capturePoints: CapturePointSnapshot[] = (mapCfg.capturePoints || []).map((cp) => ({
    id: cp.id,
    label: cp.label,
    name: cp.name,
    x: cp.x,
    y: groundHeightAt(cp.x, cp.z, mapId),
    z: cp.z,
    radius: cp.radius,
    owner: null,
    progress: 0,
    capturingFaction: null,
    contesting: false,
  }));

  const room: ServerRoom = {
    code,
    name,
    mode,
    mapId,
    isPrivate,
    createdAt: Date.now(),
    players: new Map(),
    vehicles,
    capturePoints,
    lastCapScoreAt: Date.now(),
    wind: makeWind(initSpeed, initDir),
    windTargetSpeed: initSpeed,
    windTargetDir: initDir,
    scores: { NATO: 0, CSAT: 0, AAF: 0 },
    targetScore: mode === 'tdm' ? 40 : mode === 'ffa' ? 25 : 999,
    botsEnabled,
    killFeed: [],
    resetAt: 0,
    buyPhaseEndsAt: Date.now() + 18000,
    seenShots: new Set(),
  };
  rooms.set(code, room);
  if (botsEnabled && mode !== 'range') {
    syncRoomBots(room);
  }
  return room;
}

function spawnBotForFaction(room: ServerRoom, faction: FactionId, idx: number): ServerPlayer {
  const spawn = pickSpawn(faction, room.mode, room.mapId);
  const wId = getDefaultWeaponForFaction(faction);
  const names = BOT_CALLSIGNS[faction];
  const bot: ServerPlayer = {
    id: randomId('bot'),
    ws: null,
    callsign: names[idx % names.length],
    faction,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: 0,
    stance: 'stand',
    lean: 0,
    ads: false,
    firing: false,
    weaponId: wId,
    opticId: 'rco4x',
    suppressed: false,
    hp: 100,
    maxHp: 100,
    alive: true,
    respawnAt: 0,
    kills: 0,
    deaths: 0,
    streak: 0,
    credits: 2500,
    ownedWeapons: new Set(STARTER_WEAPON_IDS),
    lastShotAt: 0,
    vehicleId: null,
    grenades: 2,
    medkits: 1,
    bandages: 2,
    spawnBase: idx % 2 === 0 ? 'base1' : 'base2',
    isBot: true,
    aiTargetX: (Math.random() - 0.5) * 90,
    aiTargetZ: (Math.random() - 0.5) * 70,
    aiNextThinkAt: 0,
    aiNextShotAt: Date.now() + 1800,
    aiStrafeSign: Math.random() > 0.5 ? 1 : -1,
  };
  room.players.set(bot.id, bot);
  return bot;
}

function syncRoomBots(room: ServerRoom): void {
  const removeBots = () => {
    for (const [id, p] of room.players) {
      if (p.isBot) {
        room.players.delete(id);
        broadcast(room, { type: 'player_left', playerId: id });
      }
    }
  };

  if (!room.botsEnabled || room.mode === 'range') {
    removeBots();
    return;
  }

  // 3 bots per faction so the larger Stratis & Trenches battlefields stay action-packed!
  const factions: FactionId[] = ['NATO', 'CSAT', 'AAF'];
  for (const faction of factions) {
    let count = 0;
    for (const p of room.players.values()) {
      if (p.isBot && p.faction === faction) count++;
    }
    const desired = 3;
    while (count < desired) {
      const bot = spawnBotForFaction(room, faction, count);
      broadcast(room, { type: 'player_joined', player: toSnapshot(bot) });
      count++;
    }
  }
}

function isHostile(room: ServerRoom, a: ServerPlayer, b: ServerPlayer): boolean {
  if (a.id === b.id) return false;
  if (room.mode === 'range') return false;
  if (room.mode === 'ffa') return true;
  return a.faction !== b.faction;
}

function applyDamage(
  room: ServerRoom,
  attacker: ServerPlayer,
  victim: ServerPlayer,
  damage: number,
  weaponName: string,
  distance: number,
  dropMeters: number,
  driftMeters: number,
  zone: 'head' | 'torso' | 'limb',
  isExplosion = false
): void {
  if (!victim.alive) return;
  if (!isExplosion && !isHostile(room, attacker, victim)) return;
  if (isExplosion && attacker.id !== victim.id && room.mode === 'tdm' && attacker.faction === victim.faction) {
    return;
  }

  const clampedDmg = Math.max(1, Math.min(250, Math.round(damage)));
  victim.hp = Math.max(0, victim.hp - clampedDmg);
  const killed = victim.hp <= 0;

  let reward = 0;
  if (killed && attacker.id !== victim.id) {
    reward = zone === 'head' ? 600 : 400;
    if (room.mode !== 'range') {
      attacker.credits = Math.min(20000, attacker.credits + reward);
    }
    if (!attacker.isBot) {
      sendTo(attacker.ws, {
        type: 'economy_update',
        credits: attacker.credits,
        ownedWeapons: Array.from(attacker.ownedWeapons),
        weaponId: attacker.weaponId,
        opticId: attacker.opticId,
        suppressed: attacker.suppressed,
      });
    }
  }

  if (!attacker.isBot) {
    sendTo(attacker.ws, {
      type: 'hit_confirm',
      hit: {
        targetId: victim.id,
        targetName: victim.callsign,
        damage: clampedDmg,
        distance: Math.round(distance),
        dropMeters: Math.round(dropMeters * 100) / 100,
        driftMeters: Math.round(driftMeters * 100) / 100,
        zone,
        killed,
        rewardCredits: reward || undefined,
      },
    });
  }

  if (!victim.isBot && victim.id !== attacker.id) {
    sendTo(victim.ws, {
      type: 'you_damaged',
      amount: clampedDmg,
      fromPos: { x: attacker.x, y: attacker.y + 1.4, z: attacker.z },
      hp: victim.hp,
      attackerName: attacker.callsign,
    });
  }

  if (killed) {
    releasePlayerVehicle(room, victim);
    victim.alive = false;
    victim.deaths += 1;
    victim.streak = 0;
    victim.respawnAt = Date.now() + 3200;

    if (attacker.id !== victim.id) {
      attacker.kills += 1;
      attacker.streak += 1;
      room.scores[attacker.faction] = (room.scores[attacker.faction] || 0) + 1;
    }

    const entry: KillFeedEntry = {
      id: randomId('k'),
      killerName: attacker.callsign,
      killerFaction: attacker.faction,
      victimName: victim.callsign,
      victimFaction: victim.faction,
      weaponName,
      distance: Math.round(distance),
      headshot: zone === 'head',
      ts: Date.now(),
    };
    room.killFeed.unshift(entry);
    if (room.killFeed.length > 8) room.killFeed.length = 8;

    broadcast(room, { type: 'kill_event', entry, scores: { ...room.scores } });

    if (room.mode === 'tdm' && room.scores[attacker.faction] >= room.targetScore && room.resetAt === 0) {
      room.resetAt = Date.now() + 6500;
      for (const p of room.players.values()) {
        if (p.faction === attacker.faction) p.credits = Math.min(20000, p.credits + 2000);
      }
      broadcast(room, {
        type: 'match_winner',
        faction: attacker.faction,
        winnerName: attacker.faction,
        scores: { ...room.scores },
      });
    } else if (room.mode === 'ffa' && attacker.kills >= room.targetScore && room.resetAt === 0) {
      room.resetAt = Date.now() + 6500;
      attacker.credits = Math.min(20000, attacker.credits + 2000);
      broadcast(room, {
        type: 'match_winner',
        faction: null,
        winnerName: attacker.callsign,
        scores: { ...room.scores },
      });
    }
  }
}

function releasePlayerVehicle(room: ServerRoom, player: ServerPlayer): void {
  if (!player.vehicleId) return;
  const v = room.vehicles.get(player.vehicleId);
  if (v && v.driverId === player.id) {
    v.driverId = null;
    v.speed = 0;
  }
  player.vehicleId = null;
}

function damageVehicle(
  room: ServerRoom,
  v: VehicleSnapshot,
  damage: number,
  attacker: ServerPlayer,
  weaponName: string
): void {
  if (v.destroyed) return;
  const clamped = Math.max(1, Math.min(350, Math.round(damage)));
  v.hp = Math.max(0, v.hp - clamped);
  if (v.hp <= 0) {
    v.destroyed = true;
    v.respawnAt = Date.now() + 25000;
    v.speed = 0;
    const pos = { x: v.x, y: v.y + 1.1, z: v.z };
    const driverId = v.driverId;
    if (driverId) {
      const driver = room.players.get(driverId);
      if (driver) {
        driver.vehicleId = null;
        if (driver.alive) {
          applyDamage(room, attacker, driver, 220, `${weaponName} (взрыв техники)`, 10, 0, 0, 'torso', true);
        }
      }
      v.driverId = null;
    }
    broadcast(room, { type: 'vehicle_destroyed', vehicleId: v.id, pos });
    broadcast(room, { type: 'explosion_event', shooterId: attacker.id, pos, radius: 13 });
    for (const victim of room.players.values()) {
      if (!victim.alive) continue;
      const d = Math.hypot(victim.x - pos.x, victim.y + 1.0 - pos.y, victim.z - pos.z);
      if (d <= 13) {
        const falloff = 1 - Math.pow(d / 13, 1.3);
        applyDamage(room, attacker, victim, 190 * falloff, 'Взрыв техники', d, 0, 0, 'torso', true);
      }
    }
  }
}

function respawnPlayer(room: ServerRoom, p: ServerPlayer): void {
  releasePlayerVehicle(room, p);
  const sp = pickSpawn(p.faction, room.mode, room.mapId, p.spawnBase);
  p.x = sp.x;
  p.y = sp.y;
  p.z = sp.z;
  p.vx = 0;
  p.vz = 0;
  p.yaw = sp.yaw;
  p.pitch = 0;
  p.stance = 'stand';
  p.hp = p.maxHp;
  p.grenades = 3;
  p.medkits = 2;
  p.bandages = 3;
  p.alive = true;
  p.respawnAt = 0;
  if (!p.isBot) {
    sendTo(p.ws, { type: 'respawn_ok', player: toSnapshot(p) });
  }
}

function leaveCurrentRoom(ws: WebSocket): void {
  const link = socketToRoom.get(ws);
  if (!link) return;
  socketToRoom.delete(ws);

  const room = rooms.get(link.roomCode);
  if (!room) return;
  const leaving = room.players.get(link.playerId);
  if (leaving) releasePlayerVehicle(room, leaving);
  room.players.delete(link.playerId);
  broadcast(room, { type: 'player_left', playerId: link.playerId });

  let hasHumans = false;
  for (const p of room.players.values()) {
    if (!p.isBot) {
      hasHumans = true;
      break;
    }
  }
  if (!hasHumans && room.code !== 'STR1' && room.code !== 'OKP1' && room.code !== 'FRN1') {
    rooms.delete(room.code);
  }
}

function addPlayerToRoom(
  ws: WebSocket,
  room: ServerRoom,
  callsign: string,
  faction: FactionId,
  weaponId: string,
  opticId: OpticId,
  suppressed: boolean,
  spawnBase: SpawnBaseId = 'base1'
): void {
  leaveCurrentRoom(ws);

  const spawn = pickSpawn(faction, room.mode, room.mapId, spawnBase);
  const owned = new Set(STARTER_WEAPON_IDS);
  const requestedW = getWeapon(weaponId);
  // In range mode all weapons are free; in combat mode only owned/starter weapons equip at join
  const safeW =
    room.mode === 'range' || owned.has(requestedW.id) || requestedW.price === 0
      ? requestedW
      : getWeapon(getDefaultWeaponForFaction(faction));

  const safeOptic = safeW.allowedOptics.includes(opticId) ? opticId : safeW.defaultOptic;
  const player: ServerPlayer = {
    id: randomId('p'),
    ws,
    callsign,
    faction,
    x: spawn.x,
    y: spawn.y,
    z: spawn.z,
    vx: 0,
    vz: 0,
    yaw: spawn.yaw,
    pitch: 0,
    stance: 'stand',
    lean: 0,
    ads: false,
    firing: false,
    weaponId: safeW.id,
    opticId: safeOptic,
    suppressed: safeW.canSuppress ? suppressed : false,
    hp: 100,
    maxHp: 100,
    alive: true,
    respawnAt: 0,
    kills: 0,
    deaths: 0,
    streak: 0,
    credits: room.mode === 'range' ? 99999 : 2500,
    ownedWeapons: owned,
    lastShotAt: 0,
    vehicleId: null,
    grenades: 3,
    medkits: 2,
    bandages: 3,
    spawnBase,
    isBot: false,
    aiTargetX: 0,
    aiTargetZ: 0,
    aiNextThinkAt: 0,
    aiNextShotAt: 0,
    aiStrafeSign: 1,
  };

  room.players.set(player.id, player);
  socketToRoom.set(ws, { roomCode: room.code, playerId: player.id });

  sendTo(ws, {
    type: 'room_joined',
    payload: {
      roomCode: room.code,
      roomName: room.name,
      mode: room.mode,
      mapId: room.mapId,
      youId: player.id,
      players: Array.from(room.players.values()).map(toSnapshot),
      vehicles: Array.from(room.vehicles.values()),
      capturePoints: room.capturePoints.map((c) => ({ ...c })),
      wind: room.wind,
      scores: { ...room.scores },
      targetScore: room.targetScore,
      botsEnabled: room.botsEnabled,
      killFeed: [...room.killFeed],
      buyPhaseEndsAt: room.buyPhaseEndsAt,
    },
  });

  broadcast(room, { type: 'player_joined', player: toSnapshot(player) }, player.id);
}

// Seed permanent public rooms: Huge Frontier (combined fields/woods/towns/trenches), Stratis & Trenches!
createRoomInternal('FRN1', 'Большая земля — Все зоны', 'tdm', 'frontier', false, true);
createRoomInternal('STR1', 'Остров Стратис (общий)', 'tdm', 'stratis', false, true);
createRoomInternal('OKP1', 'Линия Обороны — Окопы', 'tdm', 'trenches', false, true);

const app = express();
app.use(express.json());

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

app.get('/api/rooms', (_req, res) => {
  res.json({ rooms: getRoomSummaries() });
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });

wss.on('connection', (ws: WebSocket) => {
  sendTo(ws, { type: 'room_list', rooms: getRoomSummaries() });

  ws.on('message', (data) => {
    let msg: ClientMessage;
    try {
      msg = JSON.parse(String(data)) as ClientMessage;
    } catch {
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return;

    if (msg.type === 'ping') {
      sendTo(ws, { type: 'pong', ts: typeof msg.ts === 'number' ? msg.ts : Date.now() });
      return;
    }

    if (msg.type === 'list_rooms') {
      sendTo(ws, { type: 'room_list', rooms: getRoomSummaries() });
      return;
    }

    if (msg.type === 'create_room') {
      const mode: GameMode = VALID_MODES.has(msg.mode) ? msg.mode : 'tdm';
      const mapId: MapId = VALID_MAPS.has(msg.mapId) ? msg.mapId : 'frontier';
      const faction: FactionId = VALID_FACTIONS.has(msg.faction) ? msg.faction : 'NATO';
      const callsign = sanitizeText(msg.callsign, 20, 'Боец');
      const roomName = sanitizeText(msg.roomName, 32, `Отряд ${callsign}`);
      const weaponId = WEAPONS_BY_ID[msg.weaponId] ? msg.weaponId : getDefaultWeaponForFaction(faction);
      const opticId: OpticId = VALID_OPTICS.has(msg.opticId) ? msg.opticId : getWeapon(weaponId).defaultOptic;
      const code = generateRoomCode();
      const spawnBase: SpawnBaseId = msg.spawnBase === 'base2' ? 'base2' : 'base1';
      const room = createRoomInternal(code, roomName, mode, mapId, Boolean(msg.isPrivate), Boolean(msg.botsEnabled));
      addPlayerToRoom(ws, room, callsign, faction, weaponId, opticId, Boolean(msg.suppressed), spawnBase);
      return;
    }

    if (msg.type === 'join_room') {
      const code = sanitizeText(msg.roomCode, 8, '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      const room = rooms.get(code);
      if (!room) {
        sendTo(ws, { type: 'error', message: `Комната «${code || '?'}» не найдена. Проверьте код.` });
        return;
      }
      let humanCount = 0;
      for (const p of room.players.values()) if (!p.isBot) humanCount++;
      if (humanCount >= 16) {
        sendTo(ws, { type: 'error', message: 'Комната переполнена (максимум 16 игроков).' });
        return;
      }
      const faction: FactionId = VALID_FACTIONS.has(msg.faction) ? msg.faction : 'NATO';
      const callsign = sanitizeText(msg.callsign, 20, 'Боец');
      const weaponId = WEAPONS_BY_ID[msg.weaponId] ? msg.weaponId : getDefaultWeaponForFaction(faction);
      const opticId: OpticId = VALID_OPTICS.has(msg.opticId) ? msg.opticId : getWeapon(weaponId).defaultOptic;
      const spawnBase: SpawnBaseId = msg.spawnBase === 'base2' ? 'base2' : 'base1';
      addPlayerToRoom(ws, room, callsign, faction, weaponId, opticId, Boolean(msg.suppressed), spawnBase);
      return;
    }

    if (msg.type === 'leave_room') {
      leaveCurrentRoom(ws);
      sendTo(ws, { type: 'room_list', rooms: getRoomSummaries() });
      return;
    }

    const link = socketToRoom.get(ws);
    if (!link) return;
    const room = rooms.get(link.roomCode);
    if (!room) return;
    const player = room.players.get(link.playerId);
    if (!player) return;

    switch (msg.type) {
      case 'change_faction': {
        if (!VALID_FACTIONS.has(msg.faction)) return;
        player.faction = msg.faction;
        respawnPlayer(room, player);
        break;
      }
      case 'change_spawn_base': {
        player.spawnBase = msg.spawnBase === 'base2' ? 'base2' : 'base1';
        if (!player.alive) respawnPlayer(room, player);
        break;
      }
      case 'buy_weapon': {
        if (!WEAPONS_BY_ID[msg.weaponId]) return;
        const w = getWeapon(msg.weaponId);
        const safeOptic = VALID_OPTICS.has(msg.opticId) && w.allowedOptics.includes(msg.opticId)
          ? msg.opticId
          : w.defaultOptic;
        const wantSup = w.canSuppress && Boolean(msg.suppressed);

        if (room.mode === 'range') {
          player.ownedWeapons.add(w.id);
          player.weaponId = w.id;
          player.opticId = safeOptic;
          player.suppressed = wantSup;
          sendTo(ws, {
            type: 'economy_update',
            credits: player.credits,
            ownedWeapons: Array.from(player.ownedWeapons),
            weaponId: w.id,
            opticId: safeOptic,
            suppressed: wantSup,
          });
          return;
        }

        const alreadyOwned = player.ownedWeapons.has(w.id) || w.price === 0;
        const wCost = alreadyOwned ? 0 : w.price;
        const optCost = OPTICS[safeOptic].price;
        const supCost = wantSup ? SUPPRESSOR_PRICE : 0;
        const total = wCost + optCost + supCost;

        if (player.credits < total) {
          sendTo(ws, {
            type: 'error',
            message: `Недостаточно средств: нужно $${total}, у вас $${player.credits}.`,
          });
          return;
        }

        player.credits -= total;
        player.ownedWeapons.add(w.id);
        player.weaponId = w.id;
        player.opticId = safeOptic;
        player.suppressed = wantSup;
        sendTo(ws, {
          type: 'economy_update',
          credits: player.credits,
          ownedWeapons: Array.from(player.ownedWeapons),
          weaponId: w.id,
          opticId: safeOptic,
          suppressed: wantSup,
        });
        break;
      }
      case 'change_loadout': {
        if (!WEAPONS_BY_ID[msg.weaponId]) return;
        const w = getWeapon(msg.weaponId);
        if (room.mode !== 'range' && !player.ownedWeapons.has(w.id) && w.price > 0) return;
        player.weaponId = w.id;
        player.opticId = VALID_OPTICS.has(msg.opticId) && w.allowedOptics.includes(msg.opticId)
          ? msg.opticId
          : w.defaultOptic;
        player.suppressed = w.canSuppress ? Boolean(msg.suppressed) : false;
        break;
      }
      case 'toggle_bots': {
        room.botsEnabled = Boolean(msg.enabled);
        syncRoomBots(room);
        broadcast(room, { type: 'bots_state', enabled: room.botsEnabled });
        break;
      }
      case 'player_state': {
        if (!player.alive) return;
        const maxBound = room.mapId === 'frontier' ? 1050 : room.mapId === 'stratis' ? 430 : 380;
        const x = sanitizeNumber(msg.x, -maxBound, maxBound, player.x);
        const z = sanitizeNumber(msg.z, -maxBound, maxBound, player.z);
        const gY = groundHeightAt(x, z, room.mapId);
        const y = sanitizeNumber(msg.y, gY - 0.5, gY + 14, gY);
        player.x = x;
        player.y = y;
        player.z = z;
        player.vx = sanitizeNumber(msg.vx, -32, 32, 0);
        player.vz = sanitizeNumber(msg.vz, -32, 32, 0);
        player.yaw = sanitizeNumber(msg.yaw, -Math.PI * 4, Math.PI * 4, player.yaw);
        player.pitch = sanitizeNumber(msg.pitch, -1.52, 1.52, player.pitch);
        player.stance = VALID_STANCES.has(msg.stance) ? msg.stance : 'stand';
        player.lean = sanitizeNumber(msg.lean, -1, 1, 0);
        player.ads = Boolean(msg.ads);
        player.firing = Boolean(msg.firing);
        break;
      }
      case 'vehicle_enter': {
        if (!player.alive || player.vehicleId) return;
        const v = room.vehicles.get(msg.vehicleId);
        if (!v || v.driverId || v.destroyed) return;
        if (Math.hypot(v.x - player.x, v.z - player.z) > 12) return;
        v.driverId = player.id;
        player.vehicleId = v.id;
        player.x = v.x;
        player.y = v.y + 1.0;
        player.z = v.z;
        break;
      }
      case 'vehicle_exit': {
        if (!player.vehicleId) return;
        const maxBound = room.mapId === 'frontier' ? 1050 : room.mapId === 'stratis' ? 430 : 380;
        const v = room.vehicles.get(player.vehicleId);
        if (v && v.driverId === player.id) {
          v.driverId = null;
          v.speed = 0;
        }
        player.vehicleId = null;
        player.x = sanitizeNumber(msg.x, -maxBound, maxBound, player.x);
        player.z = sanitizeNumber(msg.z, -maxBound, maxBound, player.z);
        player.y = groundHeightAt(player.x, player.z, room.mapId);
        break;
      }
      case 'vehicle_state': {
        if (!player.alive || player.vehicleId !== msg.vehicleId) return;
        const v = room.vehicles.get(msg.vehicleId);
        if (!v || v.driverId !== player.id) return;
        const maxBound = room.mapId === 'frontier' ? 1050 : room.mapId === 'stratis' ? 430 : 380;
        v.x = sanitizeNumber(msg.x, -maxBound, maxBound, v.x);
        v.z = sanitizeNumber(msg.z, -maxBound, maxBound, v.z);
        v.y = groundHeightAt(v.x, v.z, room.mapId);
        v.yaw = sanitizeNumber(msg.yaw, -Math.PI * 8, Math.PI * 8, v.yaw);
        v.pitch = sanitizeNumber(msg.pitch, -0.65, 0.65, 0);
        v.roll = sanitizeNumber(msg.roll, -0.65, 0.65, 0);
        v.speed = sanitizeNumber(msg.speed, -18, 32, 0);
        v.steerAngle = sanitizeNumber(msg.steerAngle, -0.7, 0.7, 0);
        v.wheelSpin = sanitizeNumber(msg.wheelSpin, -1e6, 1e6, v.wheelSpin);
        player.x = v.x;
        player.y = v.y + 1.0;
        player.z = v.z;
        player.vx = -Math.sin(v.yaw) * v.speed;
        player.vz = -Math.cos(v.yaw) * v.speed;
        break;
      }
      case 'fire_shot': {
        if (!player.alive) return;
        const w = getWeapon(msg.weaponId);
        const now = Date.now();
        const minInterval = Math.max(38, (60000 / w.rpm) * 0.7);
        if (now - player.lastShotAt < minInterval) return;
        player.lastShotAt = now;
        player.weaponId = w.id;

        const origin = {
          x: sanitizeNumber(msg.origin?.x, player.x - 4, player.x + 4, player.x),
          y: sanitizeNumber(msg.origin?.y, player.y - 1, player.y + 4, player.y + 1.5),
          z: sanitizeNumber(msg.origin?.z, player.z - 4, player.z + 4, player.z),
        };
        const velocity = {
          x: sanitizeNumber(msg.velocity?.x, -1500, 1500, 0),
          y: sanitizeNumber(msg.velocity?.y, -1500, 1500, 0),
          z: sanitizeNumber(msg.velocity?.z, -1500, 1500, 0),
        };
        broadcast(
          room,
          {
            type: 'shot_fired',
            shooterId: player.id,
            shotId: sanitizeText(msg.shotId, 24, randomId('s')),
            origin,
            velocity,
            weaponId: w.id,
            suppressed: w.canSuppress && Boolean(msg.suppressed),
            isTracer: Boolean(msg.isTracer),
          },
          player.id
        );
        break;
      }
      case 'report_hit': {
        if (!player.alive) return;
        const shotKey = `${player.id}:${msg.shotId}:${msg.targetId}`;
        if (room.seenShots.has(shotKey)) return;
        room.seenShots.add(shotKey);
        if (room.seenShots.size > 2000) room.seenShots.clear();

        const target = room.players.get(msg.targetId);
        if (!target || !target.alive) return;
        const w = getWeapon(msg.weaponId);
        const dist = Math.hypot(target.x - player.x, target.y - player.y, target.z - player.z);
        const maxDist = room.mapId === 'frontier' ? 1600 : 950;
        if (dist > maxDist) return;

        const maxAllowed = Math.ceil(w.damage * 2.5);
        const safeDmg = sanitizeNumber(msg.damage, 1, maxAllowed, w.damage);
        const zone = msg.zone === 'head' || msg.zone === 'limb' ? msg.zone : 'torso';

        applyDamage(
          room,
          player,
          target,
          safeDmg,
          w.name,
          dist,
          sanitizeNumber(msg.dropMeters, 0, 150, 0),
          sanitizeNumber(msg.driftMeters, -80, 80, 0),
          zone,
          false
        );
        break;
      }
      case 'report_vehicle_damage': {
        if (!player.alive) return;
        const v = room.vehicles.get(msg.vehicleId);
        if (!v || v.destroyed) return;
        const w = getWeapon(msg.weaponId);
        const safeDmg = sanitizeNumber(msg.damage, 1, 350, w.damage);
        damageVehicle(room, v, safeDmg, player, w.name);
        break;
      }
      case 'throw_grenade': {
        if (!player.alive || player.grenades <= 0) return;
        player.grenades -= 1;
        const origin = {
          x: sanitizeNumber(msg.origin?.x, player.x - 4, player.x + 4, player.x),
          y: sanitizeNumber(msg.origin?.y, player.y - 0.5, player.y + 4, player.y + 1.5),
          z: sanitizeNumber(msg.origin?.z, player.z - 4, player.z + 4, player.z),
        };
        const velocity = {
          x: sanitizeNumber(msg.velocity?.x, -40, 40, 0),
          y: sanitizeNumber(msg.velocity?.y, -40, 40, 6),
          z: sanitizeNumber(msg.velocity?.z, -40, 40, 0),
        };
        const grenadeId = sanitizeText(msg.grenadeId, 28, randomId('g'));
        sendTo(ws, {
          type: 'inventory_update',
          grenades: player.grenades,
          medkits: player.medkits,
          bandages: player.bandages,
          hp: Math.round(player.hp),
        });
        broadcast(
          room,
          { type: 'grenade_thrown', throwerId: player.id, grenadeId, origin, velocity },
          player.id
        );
        break;
      }
      case 'use_heal': {
        if (!player.alive || player.hp >= player.maxHp) return;
        if (msg.kind === 'bandage') {
          if (player.bandages <= 0) return;
          player.bandages -= 1;
          player.hp = Math.min(player.maxHp, player.hp + 34);
        } else if (msg.kind === 'medkit') {
          if (player.medkits <= 0) return;
          player.medkits -= 1;
          player.hp = Math.min(player.maxHp, player.hp + 75);
        } else {
          return;
        }
        sendTo(ws, {
          type: 'inventory_update',
          grenades: player.grenades,
          medkits: player.medkits,
          bandages: player.bandages,
          hp: Math.round(player.hp),
        });
        break;
      }
      case 'resupply_ammo': {
        if (!player.alive) return;
        const mapCfg = getMapConfig(room.mapId);
        const nearBox = mapCfg.obstacles.some(
          (o) => o.kind === 'ammo_box' && Math.hypot(o.x - player.x, o.z - player.z) <= 12
        );
        if (!nearBox) return;
        player.grenades = 3;
        player.medkits = 2;
        player.bandages = 3;
        player.hp = Math.min(player.maxHp, player.hp + 35);
        sendTo(ws, {
          type: 'inventory_update',
          grenades: player.grenades,
          medkits: player.medkits,
          bandages: player.bandages,
          hp: Math.round(player.hp),
        });
        break;
      }
      case 'report_explosion': {
        const isFrag = msg.weaponId === FRAG_GRENADE_DEF.id;
        const w = isFrag ? null : getWeapon(msg.weaponId);
        if (!isFrag && !w?.isExplosive) return;
        const exKey = `${player.id}:ex:${msg.shotId}`;
        if (room.seenShots.has(exKey)) return;
        room.seenShots.add(exKey);

        const exMax = room.mapId === 'frontier' ? 1200 : 500;
        const pos = {
          x: sanitizeNumber(msg.pos?.x, -exMax, exMax, 0),
          y: sanitizeNumber(msg.pos?.y, -25, 120, 0),
          z: sanitizeNumber(msg.pos?.z, -exMax, exMax, 0),
        };
        const radius = isFrag ? FRAG_GRENADE_DEF.blastRadius : w!.blastRadius ?? 11;
        const baseDmg = isFrag ? FRAG_GRENADE_DEF.damage : w!.damage;
        const wName = isFrag ? FRAG_GRENADE_DEF.name : w!.name;
        broadcast(room, { type: 'explosion_event', shooterId: player.id, pos, radius });

        for (const victim of room.players.values()) {
          if (!victim.alive) continue;
          const d = Math.hypot(victim.x - pos.x, victim.y + 1.0 - pos.y, victim.z - pos.z);
          if (d <= radius) {
            const falloff = 1 - Math.pow(d / radius, 1.3);
            const dmg = baseDmg * falloff;
            applyDamage(room, player, victim, dmg, wName, d, 0, 0, 'torso', true);
          }
        }
        // Damage nearby vehicles (RPG/grenade blasts blow up cars!)
        for (const v of room.vehicles.values()) {
          if (v.destroyed) continue;
          const d = Math.hypot(v.x - pos.x, v.y + 1.0 - pos.y, v.z - pos.z);
          if (d <= radius + 3.2) {
            const falloff = Math.max(0.25, 1 - d / (radius + 3.5));
            const vehDmg = (isFrag ? 210 : baseDmg * 2.2) * falloff;
            damageVehicle(room, v, vehDmg, player, wName);
          }
        }
        break;
      }
      case 'request_respawn': {
        if (!player.alive) respawnPlayer(room, player);
        break;
      }
      case 'chat_send': {
        const text = sanitizeText(msg.text, 160, '');
        if (!text) return;
        const chatMsg: ChatMessage = {
          id: randomId('c'),
          sender: player.callsign,
          faction: player.faction,
          text,
          ts: Date.now(),
        };
        broadcast(room, { type: 'chat_message', message: chatMsg });
        break;
      }
    }
  });

  ws.on('close', () => leaveCurrentRoom(ws));
  ws.on('error', () => leaveCurrentRoom(ws));
});

// Fixed 10 Hz server tick for AI bots, respawns, wind drift & match reset
const TICK_MS = 100;
setInterval(() => {
  const now = Date.now();
  const dt = TICK_MS / 1000;

  for (const room of rooms.values()) {
    if (Math.random() < 0.008) {
      room.windTargetSpeed = 1.0 + Math.random() * 7.5;
      room.windTargetDir += (Math.random() - 0.5) * 1.1;
    }
    const nextSpeed = room.wind.speed + (room.windTargetSpeed - room.wind.speed) * 0.015;
    const nextDir = room.wind.dirRad + (room.windTargetDir - room.wind.dirRad) * 0.015;
    room.wind = makeWind(nextSpeed, nextDir);

    if (room.resetAt > 0 && now >= room.resetAt) {
      room.resetAt = 0;
      room.scores = { NATO: 0, CSAT: 0, AAF: 0 };
      room.killFeed = [];
      room.buyPhaseEndsAt = now + 20000;
      room.lastCapScoreAt = now;
      for (const cp of room.capturePoints) {
        cp.owner = null;
        cp.progress = 0;
        cp.capturingFaction = null;
        cp.contesting = false;
      }
      for (const p of room.players.values()) {
        p.kills = 0;
        p.deaths = 0;
        p.streak = 0;
        if (room.mode !== 'range') p.credits = Math.max(2500, p.credits);
        respawnPlayer(room, p);
      }
    }

    let hasHumans = false;
    for (const p of room.players.values()) {
      if (!p.isBot) hasHumans = true;
      if (!p.alive && p.respawnAt > 0 && now >= p.respawnAt) {
        respawnPlayer(room, p);
      }
    }
    // Respawn destroyed vehicles back at team base spawns after 25s
    const mapCfgTick = getMapConfig(room.mapId);
    for (const v of room.vehicles.values()) {
      if (v.destroyed && v.respawnAt && now >= v.respawnAt) {
        const sp = mapCfgTick.vehicleSpawns.find((s) => s.id === v.id);
        if (sp) {
          v.x = sp.x;
          v.z = sp.z;
          v.y = groundHeightAt(sp.x, sp.z, room.mapId);
          v.yaw = sp.yaw;
          v.pitch = 0;
          v.roll = 0;
          v.speed = 0;
          v.steerAngle = 0;
          v.driverId = null;
          v.hp = v.maxHp;
          v.destroyed = false;
          v.respawnAt = 0;
        }
      }
    }
    if (!hasHumans) continue;

    // Authoritative A, B, C Capture Point simulation (TDM mode)
    if (room.mode === 'tdm' && room.capturePoints.length > 0 && room.resetAt === 0) {
      for (const cp of room.capturePoints) {
        const counts: Record<FactionId, number> = { NATO: 0, CSAT: 0, AAF: 0 };
        const insideHumans: ServerPlayer[] = [];
        for (const p of room.players.values()) {
          if (!p.alive) continue;
          if (Math.hypot(p.x - cp.x, p.z - cp.z) <= cp.radius) {
            counts[p.faction]++;
            if (!p.isBot) insideHumans.push(p);
          }
        }
        const activeFactions = (['NATO', 'CSAT', 'AAF'] as FactionId[]).filter((f) => counts[f] > 0);
        if (activeFactions.length >= 2) {
          cp.contesting = true;
        } else if (activeFactions.length === 1) {
          cp.contesting = false;
          const dom = activeFactions[0];
          const rate = Math.min(36, 18 + (counts[dom] - 1) * 9) * dt;
          if (cp.owner === dom) {
            cp.capturingFaction = dom;
            cp.progress = Math.min(100, cp.progress + rate * 1.4);
          } else if (cp.owner !== null) {
            cp.capturingFaction = dom;
            cp.progress -= rate;
            if (cp.progress <= 0) {
              cp.owner = null;
              cp.progress = 0;
            }
          } else {
            if (cp.capturingFaction && cp.capturingFaction !== dom) {
              cp.progress -= rate;
              if (cp.progress <= 0) {
                cp.progress = 0;
                cp.capturingFaction = dom;
              }
            } else {
              cp.capturingFaction = dom;
              cp.progress = Math.min(100, cp.progress + rate);
              if (cp.progress >= 100) {
                cp.owner = dom;
                cp.progress = 100;
                for (const hp of insideHumans) {
                  if (hp.faction === dom) hp.credits += 150;
                }
              }
            }
          }
        } else {
          cp.contesting = false;
          if (cp.owner) {
            cp.capturingFaction = cp.owner;
            cp.progress = Math.min(100, cp.progress + 4 * dt);
          } else if (cp.progress > 0) {
            cp.progress = Math.max(0, cp.progress - 3 * dt);
            if (cp.progress === 0) cp.capturingFaction = null;
          }
        }
      }

      if (now - room.lastCapScoreAt >= 3200) {
        room.lastCapScoreAt = now;
        for (const cp of room.capturePoints) {
          if (cp.owner && !cp.contesting) {
            room.scores[cp.owner] += 1;
            if (room.scores[cp.owner] >= room.targetScore && room.resetAt === 0) {
              room.resetAt = now + 6500;
              broadcast(room, {
                type: 'match_winner',
                faction: cp.owner,
                winnerName: cp.owner,
                scores: { ...room.scores },
              });
            }
          }
        }
      }
    }

    for (const bot of room.players.values()) {
      if (!bot.isBot || !bot.alive) continue;

      let enemy: ServerPlayer | null = null;
      let enemyDist = 230;
      for (const other of room.players.values()) {
        if (!other.alive || !isHostile(room, bot, other)) continue;
        const d = Math.hypot(other.x - bot.x, other.z - bot.z);
        if (d < enemyDist) {
          enemyDist = d;
          enemy = other;
        }
      }

      if (now >= bot.aiNextThinkAt) {
        bot.aiNextThinkAt = now + 2000 + Math.random() * 2600;
        bot.aiStrafeSign = Math.random() > 0.5 ? 1 : -1;
        if (!enemy) {
          const priorityCps =
            room.mode === 'tdm'
              ? room.capturePoints.filter((cp) => cp.owner !== bot.faction)
              : [];
          if (priorityCps.length > 0 && Math.random() < 0.72) {
            const pick = priorityCps[Math.floor(Math.random() * priorityCps.length)];
            bot.aiTargetX = pick.x + (Math.random() - 0.5) * pick.radius * 0.9;
            bot.aiTargetZ = pick.z + (Math.random() - 0.5) * pick.radius * 0.9;
          } else if (room.mapId === 'frontier') {
            bot.aiTargetX = (Math.random() - 0.5) * 760;
            bot.aiTargetZ = (Math.random() - 0.5) * 600;
          } else if (room.mapId === 'trenches') {
            bot.aiTargetX = (Math.random() - 0.5) * 160;
            bot.aiTargetZ = (Math.random() - 0.5) * 110;
          } else {
            bot.aiTargetX = (Math.random() - 0.5) * 140;
            bot.aiTargetZ = (Math.random() - 0.5) * 140;
          }
        }
      }

      let moveX = 0;
      let moveZ = 0;
      const moveSpeed = enemy ? 3.4 : 4.5;

      if (enemy) {
        const dx = enemy.x - bot.x;
        const dz = enemy.z - bot.z;
        const desiredYaw = Math.atan2(-dx, -dz);
        bot.yaw = desiredYaw;
        bot.pitch = Math.atan2(enemy.y - bot.y, Math.max(1, enemyDist));
        bot.stance = enemyDist > 85 && Math.random() < 0.02 ? 'crouch' : 'stand';
        bot.ads = true;

        const perpX = -dz / Math.max(0.1, enemyDist);
        const perpZ = dx / Math.max(0.1, enemyDist);
        const push = enemyDist > 65 ? 0.55 : enemyDist < 24 ? -0.55 : 0;
        moveX = (dx / Math.max(0.1, enemyDist)) * push + perpX * bot.aiStrafeSign * 0.65;
        moveZ = (dz / Math.max(0.1, enemyDist)) * push + perpZ * bot.aiStrafeSign * 0.65;

        if (now >= bot.aiNextShotAt) {
          const w = getWeapon(bot.weaponId);
          bot.aiNextShotAt = now + (enemyDist > 110 ? 1200 : 680) + Math.random() * 900;
          const spread = 0.05 + enemyDist * 0.0005;
          const syaw = desiredYaw + (Math.random() - 0.5) * spread;
          const spitch = bot.pitch + 0.005 * (enemyDist / 100) + (Math.random() - 0.5) * spread * 0.6;
          const origin = { x: bot.x, y: bot.y + 1.45, z: bot.z };
          const dirX = -Math.sin(syaw) * Math.cos(spitch);
          const dirY = Math.sin(spitch);
          const dirZ = -Math.cos(syaw) * Math.cos(spitch);
          const speed = w.muzzleVelocity;
          const shotId = randomId('bs');

          broadcast(room, {
            type: 'shot_fired',
            shooterId: bot.id,
            shotId,
            origin,
            velocity: { x: dirX * speed, y: dirY * speed, z: dirZ * speed },
            weaponId: w.id,
            suppressed: false,
            isTracer: true,
          });

          const hitProb = Math.max(0.05, Math.min(0.26, 0.28 - enemyDist * 0.0018));
          if (Math.random() < hitProb) {
            const dmg = Math.round(w.damage * (0.36 + Math.random() * 0.22));
            const zone = Math.random() < 0.08 ? 'head' : 'torso';
            setTimeout(() => {
              if (room.players.has(enemy!.id) && enemy!.alive && bot.alive) {
                applyDamage(room, bot, enemy!, dmg, w.name, enemyDist, 0.2, 0.1, zone, false);
              }
            }, Math.min(600, (enemyDist / speed) * 1000));
          }
        }
      } else {
        bot.ads = false;
        bot.stance = 'stand';
        const dx = bot.aiTargetX - bot.x;
        const dz = bot.aiTargetZ - bot.z;
        const d = Math.hypot(dx, dz);
        if (d > 4) {
          moveX = dx / d;
          moveZ = dz / d;
          bot.yaw = Math.atan2(-moveX, -moveZ);
          bot.pitch = 0;
        }
      }

      const len = Math.hypot(moveX, moveZ);
      if (len > 0.01) {
        const vx = (moveX / len) * moveSpeed;
        const vz = (moveZ / len) * moveSpeed;
        const res = resolveObstacleCollision(bot.x + vx * dt, bot.z + vz * dt, 0.45, room.mapId);
        bot.x = res.x;
        bot.z = res.z;
        bot.y = groundHeightAt(bot.x, bot.z, room.mapId);
        bot.vx = vx;
        bot.vz = vz;
      } else {
        bot.vx = 0;
        bot.vz = 0;
      }
    }
  }
}, TICK_MS);

// 15 Hz state snapshot broadcast
setInterval(() => {
  const ts = Date.now();
  for (const room of rooms.values()) {
    let hasHumans = false;
    for (const p of room.players.values()) {
      if (!p.isBot) {
        hasHumans = true;
        break;
      }
    }
    if (!hasHumans) continue;
    broadcast(room, {
      type: 'state_snapshot',
      players: Array.from(room.players.values()).map(toSnapshot),
      vehicles: Array.from(room.vehicles.values()),
      capturePoints: room.capturePoints.map((c) => ({ ...c })),
      wind: room.wind,
      scores: { ...room.scores },
      buyPhaseEndsAt: room.buyPhaseEndsAt,
      ts,
    });
  }
}, 66);

async function start() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true',
        watch: process.env.DISABLE_HMR === 'true' ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`РУБЕЖ: Стратис сервер запущен на http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Server boot failed:', err);
  process.exit(1);
});
