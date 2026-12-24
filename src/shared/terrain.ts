import type { FactionId, MapId, SpawnBaseId, Vec3, VehicleKind } from './types.ts';

export const ISLAND_RADIUS = 445;
export const WORLD_SIZE = 1200;
export const SEA_LEVEL = -1.8;

export interface StaticObstacle {
  id: string;
  kind:
    | 'bunker'
    | 'wall'
    | 'tower'
    | 'sandbag'
    | 'crate'
    | 'house'
    | 'ruined_house'
    | 'barn'
    | 'haybale'
    | 'vehicle'
    | 'burnt_car'
    | 'wrecked_tank'
    | 'wrecked_apc'
    | 'fueltank'
    | 'radar'
    | 'wire'
    | 'duckboard'
    | 'dugout'
    | 'lamp'
    | 'ammo_box'
    | 'base_flag';
  x: number;
  z: number;
  y: number;
  rotY: number;
  halfW: number;
  halfD: number;
  height: number;
  material: 'concrete' | 'metal' | 'wood' | 'sand' | 'stone';
  noCollide?: boolean;
}

export interface RoadPolylineDef {
  width: number;
  points: [number, number][];
}

export interface VehicleSpawnDef {
  id: string;
  kind: VehicleKind;
  x: number;
  z: number;
  yaw: number;
  faction: FactionId;
}

export interface RangeTargetDef {
  id: string;
  x: number;
  z: number;
  distanceLabel: number;
  rotY: number;
}

export interface MapLocationLabel {
  name: string;
  x: number;
  z: number;
  code: string;
}

export interface MapConfig {
  id: MapId;
  playableRadius: number;
  worldSize: number;
  seaLevel: number;
  hasSea: boolean;
  fogColor: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  sunColor: string;
  hemiSky: string;
  hemiGround: string;
  locations: MapLocationLabel[];
  objectivePos: { x: number; z: number; label: string };
  capturePoints: { id: string; label: 'A' | 'B' | 'C'; name: string; x: number; z: number; radius: number }[];
  roadPolylines: RoadPolylineDef[];
  obstacles: StaticObstacle[];
  targets: RangeTargetDef[];
  vehicleSpawns: VehicleSpawnDef[];
  spawns: Record<FactionId, { x: number; z: number; yaw: number }[]>;
  base2Spawns: Record<FactionId, { x: number; z: number; yaw: number }[]>;
  rangeSpawns: { x: number; z: number; yaw: number }[];
}

// =========================================================================
// MAP 1: LARGE STRATIS ISLAND (920×920m playable)
// =========================================================================
export function stratisHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const edge = Math.max(0, Math.min(1, (r - (ISLAND_RADIUS - 110)) / 155));
  const falloff = 1 - edge * edge * (3 - 2 * edge);

  const baseHills =
    Math.sin(x * 0.011 + 0.4) * Math.cos(z * 0.010 - 0.3) * 14.0 +
    Math.sin(x * 0.025 - z * 0.021) * 5.2 +
    Math.cos((x + z) * 0.0085 + 1.1) * 7.8 +
    Math.sin(x * 0.055 + 1.7) * Math.cos(z * 0.053 - 0.9) * 1.1;

  // Northern Radar ridge
  const dNorth = Math.hypot(x - 15, z + 210);
  const northRidge = Math.exp(-(dNorth * dNorth) / 14000) * 28.0;

  // Western overlook mountain
  const dWest = Math.hypot(x + 215, z - 30);
  const westHill = Math.exp(-(dWest * dWest) / 15500) * 23.0;

  // Eastern ridge
  const dEast = Math.hypot(x - 210, z - 45);
  const eastRidge = Math.exp(-(dEast * dEast) / 13000) * 19.5;

  // Central Outpost Alpha plateau
  const dCenter = Math.hypot(x, z);
  const centerFlat = Math.exp(-(dCenter * dCenter) / 4200);

  // Southern long-range Firing Range valley (flat strip at z = 230)
  const inRangeZ = Math.exp(-Math.pow((z - 230) / 36, 2));
  const inRangeX = x > -220 && x < 280 ? 1 : 0;
  const rangeFlat = inRangeX * inRangeZ * 0.94;

  const rawHeight = 4.6 + baseHills + northRidge + westHill + eastRidge;
  const leveledCenter = rawHeight * (1 - centerFlat * 0.86) + 5.2 * (centerFlat * 0.86);
  const leveledAll = leveledCenter * (1 - rangeFlat) + 3.0 * rangeFlat;

  return leveledAll * falloff - (1 - falloff) * 11.5;
}

export function stratisRoadMask(x: number, z: number): boolean {
  const dMainEW = Math.abs(z - Math.sin(x * 0.011) * 24);
  const dMainNS = Math.abs(x - Math.cos(z * 0.01) * 20);
  const dRing = Math.abs(Math.hypot(x, z) - 165);
  const dRangeSpur = Math.abs(z - 230) < 5.5 && x > -210 && x < 45;
  const inIsland = Math.hypot(x, z) < ISLAND_RADIUS - 42;
  return inIsland && (dMainEW < 5.2 || dMainNS < 5.2 || dRing < 4.5 || dRangeSpur);
}

// =========================================================================
// MAP 2: TRENCH WARFARE ("ЛИНИЯ ОБОРОНЫ" — 860×860m carved trench network!)
// =========================================================================
function trenchDepthAtLine(coord: number, center: number, width: number, depth: number): number {
  const d = Math.abs(coord - center);
  if (d >= width) return 0;
  const t = d / width;
  // Flat-bottom steep-walled realistic trench cross-section
  if (t < 0.56) return depth;
  const edge = (t - 0.56) / 0.44;
  return depth * (1 - edge * edge * (3 - 2 * edge));
}

export function trenchesHeightAt(x: number, z: number): number {
  // Base rolling war-torn steppe hills (no sea, bounded by elevated outer ridges)
  const r = Math.hypot(x, z);
  const outerBowl = Math.max(0, (r - 340) / 140);
  const rim = outerBowl * outerBowl * 26.0;

  let h =
    4.5 +
    Math.sin(x * 0.013) * Math.cos(z * 0.012) * 3.8 +
    Math.sin(x * 0.031 + z * 0.025) * 1.4 +
    rim;

  // 3 Major Zigzag East-West Trench Lines running across the battlefield!
  const zigN = Math.sin(x * 0.045) * 9.0 + Math.cos(x * 0.11) * 2.5;
  const zigC = Math.sin(x * 0.04 + 1.2) * 8.5 + Math.sin(x * 0.1) * 2.0;
  const zigS = Math.sin(x * 0.045 + 2.4) * 9.0 + Math.cos(x * 0.105) * 2.5;

  const inBattleWidth = Math.max(0, Math.min(1, 1 - (Math.abs(x) - 210) / 45));

  // Frontline NATO (West/South z ~ +95), No-Man's-Land Center (z ~ 0), CSAT (North z ~ -95)
  let carve = 0;
  if (inBattleWidth > 0) {
    carve = Math.max(
      carve,
      trenchDepthAtLine(z, -110 + zigN, 5.2, 2.35) * inBattleWidth,
      trenchDepthAtLine(z, -42 + zigC * 0.6, 4.6, 2.1) * inBattleWidth,
      trenchDepthAtLine(z, 42 + zigC * 0.6, 4.6, 2.1) * inBattleWidth,
      trenchDepthAtLine(z, 110 + zigS, 5.2, 2.35) * inBattleWidth
    );

    // North-South communication trenches linking the lines!
    for (const cx of [-155, -52, 52, 155]) {
      const commZig = Math.sin(z * 0.06 + cx) * 4.5;
      if (z > -125 && z < 125) {
        carve = Math.max(carve, trenchDepthAtLine(x, cx + commZig, 4.2, 2.05));
      }
    }

    // Rear reserve trenches (NATO z=+175, CSAT z=-175)
    if (Math.abs(x) < 165) {
      carve = Math.max(
        carve,
        trenchDepthAtLine(z, -175 + Math.sin(x * 0.05) * 5, 4.8, 2.2),
        trenchDepthAtLine(z, 175 + Math.sin(x * 0.05 + 1) * 5, 4.8, 2.2)
      );
    }
  }

  // Artillery shell craters across No-Man's-Land for dramatic cover & texture
  const craters: [number, number, number, number][] = [
    [-22, -4, 9.5, 1.8],
    [18, 8, 11.0, 2.0],
    [-68, 2, 10.5, 1.9],
    [76, -12, 12.0, 2.1],
    [-118, -14, 9.0, 1.6],
    [126, 10, 10.0, 1.8],
    [0, -18, 8.5, 1.6],
    [4, 22, 7.5, 1.5],
    [-38, 72, 9.0, 1.5],
    [42, -74, 9.0, 1.5],
    [-98, 78, 8.5, 1.5],
    [102, -78, 8.5, 1.5],
  ];
  for (const [cx, cz, rad, dpt] of craters) {
    const dc = Math.hypot(x - cx, z - cz);
    if (dc < rad) {
      const t = dc / rad;
      // Subtle raised crater rim
      const bowl = Math.cos(t * Math.PI * 0.5) * dpt;
      const rimBump = t > 0.65 ? Math.sin(((t - 0.65) / 0.35) * Math.PI) * 0.45 : 0;
      carve += bowl - rimBump;
    }
  }

  // Subtle dirt parapet lip immediately beside trenches
  h -= carve;
  return h;
}

export function trenchesRoadMask(x: number, z: number): boolean {
  // Muddy supply tracks behind the trench lines
  const dNorth = Math.abs(z + 205);
  const dSouth = Math.abs(z - 205);
  const dEast = Math.abs(x - 245);
  const dWest = Math.abs(x + 245);
  return Math.abs(x) < 255 && (dNorth < 5.5 || dSouth < 5.5 || (Math.abs(z) < 210 && (dEast < 5.0 || dWest < 5.0)));
}

// =========================================================================
// MAP 3: FRONTIER ("БОЛЬШАЯ ЗЕМЛЯ" — 2200×2200m playable combined-arms map!)
// Fields + Windbreak Forest Belts (лесопосадки) + 3 Settlements + Trenches
// =========================================================================
export function frontierHeightAt(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const edge = Math.max(0, (r - 960) / 360);
  const borderHills = edge * edge * 48.0;

  let h =
    6.2 +
    Math.sin(x * 0.0042 + 0.3) * Math.cos(z * 0.0038 - 0.2) * 14.5 +
    Math.sin(x * 0.0095 - z * 0.0085) * 5.8 +
    Math.cos((x + z) * 0.0028 + 0.7) * 9.0 +
    Math.sin(x * 0.024) * Math.cos(z * 0.022) * 1.1 +
    borderHills;

  // Northern Radar ridge near industrial town Zarechye
  const dRad = Math.hypot(x - 180, z + 520);
  h += Math.exp(-(dRad * dRad) / 42000) * 26.0;

  // Flatten Central town Pokrovsk (0, 0)
  const dPok = Math.hypot(x, z);
  const fPok = Math.exp(-(dPok * dPok) / 22000);
  h = h * (1 - fPok * 0.85) + 6.5 * (fPok * 0.85);

  // Flatten West village Olkhovka (-460, 120)
  const dOlk = Math.hypot(x + 460, z - 120);
  const fOlk = Math.exp(-(dOlk * dOlk) / 14000);
  h = h * (1 - fOlk * 0.82) + 7.2 * (fOlk * 0.82);

  // Flatten East fuel & farm depot Novoe (460, -80)
  const dNov = Math.hypot(x - 460, z + 80);
  const fNov = Math.exp(-(dNov * dNov) / 14000);
  h = h * (1 - fNov * 0.82) + 6.8 * (fNov * 0.82);

  // Flatten South airfield / training valley (0, 480)
  const dAir = Math.hypot(x, z - 480);
  const fAir = Math.exp(-(dAir * dAir) / 25000);
  h = h * (1 - fAir * 0.88) + 5.8 * (fAir * 0.88);

  // Carve combined-arms frontline trench belt between Olkhovka (-460) and Pokrovsk (0)
  if (x > -310 && x < -125 && Math.abs(z - 40) < 165) {
    const inZ = Math.max(0, Math.min(1, 1 - (Math.abs(z - 40) - 120) / 45));
    const zigW = Math.sin(z * 0.045) * 8.0;
    const zigE = Math.sin(z * 0.045 + 1.8) * 8.0;
    const carve = Math.max(
      trenchDepthAtLine(x, -260 + zigW, 5.0, 2.2) * inZ,
      trenchDepthAtLine(x, -175 + zigE, 5.0, 2.2) * inZ
    );
    h -= carve;
  }

  return h;
}

export function frontierRoadMask(x: number, z: number): boolean {
  // Highway East-West connecting Olkhovka (-460,120) -> Pokrovsk (0,0) -> Novoe (460,-80)
  const roadEW = Math.abs(z + x * 0.21) < 7.0 && Math.abs(x) < 760;
  // Highway North-South connecting Zarechye (180,-520) -> Pokrovsk (0,0) -> South Base (0,480)
  const roadNS = Math.abs(x - Math.sin(z * 0.0055) * 42) < 7.0 && Math.abs(z) < 760;
  // Outer ring dirt road looping through fields and windbreaks
  const r = Math.hypot(x, z);
  const ring = Math.abs(r - 480) < 5.5;
  // Cross-road linking North Zarechye & East Novoe
  const crossNE = Math.abs((z + 520) - (x - 180) * 1.45) < 5.5 && x > 140 && x < 500;
  return roadEW || roadNS || ring || crossNE;
}

export function frontierFieldMask(x: number, z: number): 'wheat' | 'plowed' | 'meadow' | null {
  // Rectangular agricultural fields bordered by forest windbreak belts (лесопосадки)
  const fields: { x0: number; x1: number; z0: number; z1: number; kind: 'wheat' | 'plowed' | 'meadow' }[] = [
    { x0: -780, x1: -530, z0: -420, z1: -60, kind: 'wheat' },
    { x0: -420, x1: -120, z0: -450, z1: -160, kind: 'wheat' },
    { x0: 140, x1: 420, z0: -380, z1: -170, kind: 'plowed' },
    { x0: 540, x1: 820, z0: -360, z1: 80, kind: 'wheat' },
    { x0: -760, x1: -540, z0: 230, z1: 580, kind: 'meadow' },
    { x0: -380, x1: -95, z0: 250, z1: 620, kind: 'wheat' },
    { x0: 115, x1: 410, z0: 165, z1: 460, kind: 'wheat' },
    { x0: 470, x1: 790, z0: 180, z1: 560, kind: 'plowed' },
  ];
  for (const f of fields) {
    if (x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) return f.kind;
  }
  return null;
}

export function isOnFrontierWindbreak(x: number, z: number): boolean {
  // Long thin straight lines of trees (лесопосадки) bordering agricultural fields!
  const belts: [number, number, number, number][] = [
    [-780, -60, -520, -60],
    [-520, -430, -520, -50],
    [-430, -155, -115, -155],
    [-115, -455, -115, -155],
    [135, -165, 425, -165],
    [425, -390, 425, -165],
    [535, 90, 825, 90],
    [535, -370, 535, 90],
    [-390, 245, -90, 245],
    [-90, 245, -90, 625],
    [110, 160, 415, 160],
    [415, 160, 415, 470],
    [-765, 225, -535, 225],
    [465, 175, 795, 175],
  ];
  for (const [x1, z1, x2, z2] of belts) {
    const dx = x2 - x1;
    const dz = z2 - z1;
    const lenSq = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((x - x1) * dx + (z - z1) * dz) / lenSq));
    const px = x1 + t * dx;
    const pz = z1 + t * dz;
    if (Math.hypot(x - px, z - pz) < 9.5) return true;
  }
  return false;
}

let activeMapId: MapId = 'frontier';

export function setActiveMap(mapId: MapId): void {
  activeMapId = mapId;
}

export function getActiveMapId(): MapId {
  return activeMapId;
}

export function groundHeightAt(x: number, z: number, mapId: MapId = activeMapId): number {
  if (mapId === 'trenches') return trenchesHeightAt(x, z);
  if (mapId === 'frontier') return frontierHeightAt(x, z);
  return stratisHeightAt(x, z);
}

export function isOnRoad(x: number, z: number, mapId: MapId = activeMapId): boolean {
  if (mapId === 'trenches') return trenchesRoadMask(x, z);
  if (mapId === 'frontier') return frontierRoadMask(x, z);
  return stratisRoadMask(x, z);
}

export function groundNormalAt(x: number, z: number, mapId: MapId = activeMapId): Vec3 {
  const e = 0.7;
  const hL = groundHeightAt(x - e, z, mapId);
  const hR = groundHeightAt(x + e, z, mapId);
  const hD = groundHeightAt(x, z - e, mapId);
  const hU = groundHeightAt(x, z + e, mapId);
  const nx = hL - hR;
  const ny = 2 * e;
  const nz = hD - hU;
  const len = Math.hypot(nx, ny, nz) || 1;
  return { x: nx / len, y: ny / len, z: nz / len };
}

function mkObs(
  mapId: MapId,
  id: string,
  kind: StaticObstacle['kind'],
  x: number,
  z: number,
  rotY: number,
  halfW: number,
  halfD: number,
  height: number,
  material: StaticObstacle['material'],
  noCollide = false
): StaticObstacle {
  return { id, kind, x, z, y: groundHeightAt(x, z, mapId), rotY, halfW, halfD, height, material, noCollide };
}

// ---------- STRATIS OBSTACLES (expanded large island) ----------
const STRATIS_OBSTACLES: StaticObstacle[] = [
  // Central Outpost Alpha
  mkObs('stratis', 'c_bunker_1', 'bunker', -16, -14, 0.15, 5.2, 3.8, 3.2, 'concrete'),
  mkObs('stratis', 'c_house_1', 'house', 18, 14, -0.1, 5.6, 4.4, 4.6, 'stone'),
  mkObs('stratis', 'c_house_2', 'house', -26, 22, 0.35, 4.8, 4.0, 4.0, 'stone'),
  mkObs('stratis', 'c_tower_1', 'tower', 22, -18, 0, 2.4, 2.4, 10.2, 'metal'),
  mkObs('stratis', 'c_wall_n', 'wall', 0, -28, 0, 8.2, 0.6, 2.1, 'concrete'),
  mkObs('stratis', 'c_wall_s', 'wall', -4, 28, 0.08, 7.6, 0.6, 2.0, 'concrete'),
  mkObs('stratis', 'c_sand_1', 'sandbag', -7, -4, 0.4, 2.6, 0.65, 1.2, 'sand'),
  mkObs('stratis', 'c_sand_2', 'sandbag', 8, 3, -0.35, 2.6, 0.65, 1.2, 'sand'),
  mkObs('stratis', 'c_crate_1', 'crate', 4, -9, 0.2, 1.2, 1.2, 1.15, 'wood'),
  mkObs('stratis', 'c_veh_1', 'vehicle', 3, 16, 0.85, 1.5, 2.8, 2.1, 'metal'),
  mkObs('stratis', 'c_veh_2', 'vehicle', -34, -2, -1.2, 1.5, 2.8, 2.1, 'metal'),

  // Northern Radar Hill (210m away from center!)
  mkObs('stratis', 'n_radar', 'radar', 15, -210, 0, 4.2, 4.2, 13.0, 'metal'),
  mkObs('stratis', 'n_bunker', 'bunker', -10, -200, 0.3, 4.8, 3.6, 3.2, 'concrete'),
  mkObs('stratis', 'n_sand_1', 'sandbag', 28, -196, -0.25, 2.8, 0.65, 1.2, 'sand'),
  mkObs('stratis', 'n_wall_1', 'wall', 8, -184, 0.1, 6.2, 0.6, 2.0, 'concrete'),
  mkObs('stratis', 'n_veh', 'vehicle', -20, -215, 0.4, 1.5, 2.8, 2.1, 'metal'),

  // Western Overlook
  mkObs('stratis', 'w_house', 'house', -215, 26, 0.2, 5.4, 4.2, 4.4, 'stone'),
  mkObs('stratis', 'w_house2', 'house', -196, 44, -0.15, 4.8, 3.8, 3.9, 'stone'),
  mkObs('stratis', 'w_tower', 'tower', -202, 10, 0.5, 2.4, 2.4, 9.6, 'metal'),
  mkObs('stratis', 'w_sand_1', 'sandbag', -188, 24, 1.35, 2.8, 0.65, 1.2, 'sand'),
  mkObs('stratis', 'w_crate', 'crate', -208, 18, 0.1, 1.4, 1.1, 1.15, 'wood'),

  // Eastern Fuel Depot
  mkObs('stratis', 'e_fuel_1', 'fueltank', 198, -56, 0, 3.6, 6.2, 4.6, 'metal'),
  mkObs('stratis', 'e_fuel_2', 'fueltank', 210, -52, 0, 3.6, 6.2, 4.6, 'metal'),
  mkObs('stratis', 'e_bunker', 'bunker', 190, -34, -0.5, 4.8, 3.6, 3.1, 'concrete'),
  mkObs('stratis', 'e_wall', 'wall', 175, -46, 1.4, 6.8, 0.6, 2.0, 'concrete'),
  mkObs('stratis', 'e_veh', 'vehicle', 212, 52, -0.7, 1.5, 2.8, 2.1, 'metal'),
  mkObs('stratis', 'e_house', 'house', 222, 66, 0.25, 5.2, 4.0, 4.2, 'stone'),

  // Midfield checkpoints for exciting engagements on the bigger island
  mkObs('stratis', 'm_bunker_nw', 'bunker', -95, -92, 0.6, 4.2, 3.2, 2.9, 'concrete'),
  mkObs('stratis', 'm_bunker_ne', 'bunker', 98, -88, -0.6, 4.2, 3.2, 2.9, 'concrete'),
  mkObs('stratis', 'm_house_sw', 'ruined_house', -96, 98, 0.2, 5.2, 4.1, 4.6, 'stone'),
  mkObs('stratis', 'm_house_se', 'house', 102, 92, -0.3, 4.8, 3.8, 4.0, 'stone'),
  mkObs('stratis', 'm_ruin_c', 'ruined_house', 38, -26, -0.45, 5.0, 4.0, 4.4, 'stone'),
  mkObs('stratis', 'm_sand_1', 'sandbag', -58, -46, 0.7, 2.8, 0.65, 1.2, 'sand'),
  mkObs('stratis', 'm_sand_2', 'sandbag', 64, -52, -0.6, 2.8, 0.65, 1.2, 'sand'),
  mkObs('stratis', 'm_wall_1', 'wall', -74, 58, 0.3, 6.0, 0.6, 2.0, 'concrete'),
  mkObs('stratis', 'm_wall_2', 'wall', 74, 48, -0.4, 6.0, 0.6, 2.0, 'concrete'),
  mkObs('stratis', 'm_veh_mid', 'burnt_car', -82, 4, 0.3, 1.25, 2.35, 1.7, 'metal'),
  mkObs('stratis', 'm_veh_mid2', 'burnt_car', 84, -8, -2.1, 1.25, 2.35, 1.7, 'metal'),
  mkObs('stratis', 'm_wreck_n', 'burnt_car', 2, -110, 0.9, 1.25, 2.35, 1.7, 'metal'),

  // Firing range shelter line (south valley z=230)
  mkObs('stratis', 'r_sand_1', 'sandbag', -154, 218, Math.PI / 2, 2.4, 0.65, 0.95, 'sand'),
  mkObs('stratis', 'r_sand_2', 'sandbag', -154, 230, Math.PI / 2, 2.4, 0.65, 0.95, 'sand'),
  mkObs('stratis', 'r_sand_3', 'sandbag', -154, 242, Math.PI / 2, 2.4, 0.65, 0.95, 'sand'),
  mkObs('stratis', 'r_crate_ammo', 'ammo_box', -160, 226, 0, 1.3, 0.9, 1.0, 'wood'),

  // Team Bases (NATO West, CSAT East, AAF North) with flags, ammo crates & Base 2 frontline dugouts
  mkObs('stratis', 'flag_nato', 'base_flag', -158, 12, 0, 0.3, 0.3, 7.5, 'metal', true),
  mkObs('stratis', 'ammo_nato', 'ammo_box', -156, 22, 0.2, 1.3, 0.9, 1.0, 'wood'),
  mkObs('stratis', 'flag_csat', 'base_flag', 158, -12, 0, 0.3, 0.3, 7.5, 'metal', true),
  mkObs('stratis', 'ammo_csat', 'ammo_box', 156, -2, -0.2, 1.3, 0.9, 1.0, 'wood'),
  mkObs('stratis', 'flag_aaf', 'base_flag', 8, -154, 0, 0.3, 0.3, 7.5, 'metal', true),
  mkObs('stratis', 'ammo_aaf', 'ammo_box', 2, -150, 0, 1.3, 0.9, 1.0, 'wood'),
  // Base 2 Frontline Dugouts (блиндажи) near central outpost
  mkObs('stratis', 'dg2_nato', 'dugout', -66, 18, -Math.PI / 2, 4.2, 2.8, 2.7, 'wood', true),
  mkObs('stratis', 'ammo2_nato', 'ammo_box', -68, 22, 0, 1.3, 0.9, 1.0, 'wood'),
  mkObs('stratis', 'dg2_csat', 'dugout', 68, -18, Math.PI / 2, 4.2, 2.8, 2.7, 'wood', true),
  mkObs('stratis', 'ammo2_csat', 'ammo_box', 70, -22, 0, 1.3, 0.9, 1.0, 'wood'),
  mkObs('stratis', 'dg2_aaf', 'dugout', 0, -68, 0, 4.2, 2.8, 2.7, 'wood', true),
  mkObs('stratis', 'ammo2_aaf', 'ammo_box', 4, -70, 0, 1.3, 0.9, 1.0, 'wood'),
  // Roadside wrecked tanks & APCs along Stratis highways
  mkObs('stratis', 'wt_str_1', 'wrecked_tank', -106, -12, 0.35, 2.0, 3.6, 2.3, 'metal'),
  mkObs('stratis', 'wa_str_1', 'wrecked_apc', 112, 16, -0.55, 1.8, 3.4, 2.4, 'metal'),
  mkObs('stratis', 'wt_str_2', 'wrecked_tank', 18, -108, 1.1, 2.0, 3.6, 2.3, 'metal'),
  mkObs('stratis', 'wa_str_2', 'wrecked_apc', -44, 62, 0.8, 1.8, 3.4, 2.4, 'metal'),
  mkObs('stratis', 'wc_str_3', 'burnt_car', -126, -32, 0.5, 1.25, 2.35, 1.7, 'metal'),
  mkObs('stratis', 'wc_str_4', 'burnt_car', 130, -24, -0.9, 1.25, 2.35, 1.7, 'metal'),
];

const STRATIS_TARGETS: RangeTargetDef[] = [
  { id: 'tgt_50', x: -105, z: 224, distanceLabel: 50, rotY: Math.PI / 2 },
  { id: 'tgt_100a', x: -55, z: 221, distanceLabel: 100, rotY: Math.PI / 2 },
  { id: 'tgt_100b', x: -55, z: 230, distanceLabel: 100, rotY: Math.PI / 2 },
  { id: 'tgt_200', x: 45, z: 226, distanceLabel: 200, rotY: Math.PI / 2 },
  { id: 'tgt_300', x: 145, z: 235, distanceLabel: 300, rotY: Math.PI / 2 },
  { id: 'tgt_400', x: 245, z: 228, distanceLabel: 400, rotY: Math.PI / 2 },
];

// ---------- TRENCHES OBSTACLES (bunkers, dugouts, sandbag parapets, duckboards, barbed wire, vehicles) ----------
function buildTrenchObstacles(): StaticObstacle[] {
  const list: StaticObstacle[] = [];
  let idx = 0;

  // Heavy concrete command bunkers overlooking each trench line
  list.push(
    mkObs('trenches', 'tr_bk_n1', 'bunker', -120, -148, 0, 6.2, 4.2, 3.4, 'concrete'),
    mkObs('trenches', 'tr_bk_n2', 'bunker', 0, -152, 0.08, 6.8, 4.4, 3.6, 'concrete'),
    mkObs('trenches', 'tr_bk_n3', 'bunker', 120, -148, -0.08, 6.2, 4.2, 3.4, 'concrete'),
    mkObs('trenches', 'tr_bk_s1', 'bunker', -120, 148, Math.PI, 6.2, 4.2, 3.4, 'concrete'),
    mkObs('trenches', 'tr_bk_s2', 'bunker', 0, 152, Math.PI - 0.05, 6.8, 4.4, 3.6, 'concrete'),
    mkObs('trenches', 'tr_bk_s3', 'bunker', 120, 148, Math.PI + 0.05, 6.2, 4.2, 3.4, 'concrete'),
    // Elevated watchtowers in rear camps
    mkObs('trenches', 'tr_tw_n', 'tower', -22, -212, 0, 2.5, 2.5, 11.0, 'metal'),
    mkObs('trenches', 'tr_tw_s', 'tower', 22, 212, Math.PI, 2.5, 2.5, 11.0, 'metal'),
    // Radar / radio outpost on West flank
    mkObs('trenches', 'tr_radar', 'radar', -235, 0, 0, 4.0, 4.0, 12.0, 'metal'),
    // Fuel depot / supply tents on East flank
    mkObs('trenches', 'tr_fuel1', 'fueltank', 235, -18, 0.2, 3.2, 5.5, 4.0, 'metal'),
    mkObs('trenches', 'tr_fuel2', 'fueltank', 248, -14, 0.2, 3.2, 5.5, 4.0, 'metal'),
    // Destroyed/burnt-out vehicles, tanks, APCs & bombed ruins across No-Man's-Land and roadsides
    mkObs('trenches', 'tr_veh_1', 'burnt_car', -46, -4, 0.55, 1.25, 2.35, 1.7, 'metal'),
    mkObs('trenches', 'tr_veh_2', 'burnt_car', 48, 8, -0.75, 1.25, 2.35, 1.7, 'metal'),
    mkObs('trenches', 'tr_veh_3', 'burnt_car', -142, 16, 1.15, 1.25, 2.35, 1.7, 'metal'),
    mkObs('trenches', 'tr_veh_4', 'vehicle', 152, -16, -1.35, 1.5, 2.8, 2.1, 'metal'),
    mkObs('trenches', 'tr_wt_1', 'wrecked_tank', -18, 6, 0.42, 2.0, 3.6, 2.3, 'metal'),
    mkObs('trenches', 'tr_wa_1', 'wrecked_apc', 24, -14, -0.82, 1.8, 3.4, 2.4, 'metal'),
    mkObs('trenches', 'tr_wt_2', 'wrecked_tank', -112, 212, 0.15, 2.0, 3.6, 2.3, 'metal'),
    mkObs('trenches', 'tr_wa_2', 'wrecked_apc', 112, -212, -0.22, 1.8, 3.4, 2.4, 'metal'),
    mkObs('trenches', 'tr_ruin_1', 'ruined_house', -22, -62, 0.12, 5.4, 4.2, 4.6, 'stone'),
    mkObs('trenches', 'tr_ruin_2', 'ruined_house', 64, 64, -0.22, 5.2, 4.0, 4.4, 'stone')
  );

  // Sandbag parapets & wooden duckboard walkways along front & middle trench lines
  for (const x of [-185, -145, -105, -65, -25, 15, 55, 95, 135, 175]) {
    const zigN = Math.sin(x * 0.045) * 9.0 + Math.cos(x * 0.11) * 2.5;
    const zigC = Math.sin(x * 0.04 + 1.2) * 8.5 + Math.sin(x * 0.1) * 2.0;
    const zigS = Math.sin(x * 0.045 + 2.4) * 9.0 + Math.cos(x * 0.105) * 2.5;

    // North trench front parapet
    list.push(mkObs('trenches', `tr_sb_n${idx++}`, 'sandbag', x, -104 + zigN, 0, 2.8, 0.65, 1.05, 'sand'));
    // South trench front parapet
    list.push(mkObs('trenches', `tr_sb_s${idx++}`, 'sandbag', x, 104 + zigS, 0, 2.8, 0.65, 1.05, 'sand'));
    // Mid trench low cover
    list.push(mkObs('trenches', `tr_sb_mn${idx++}`, 'sandbag', x, -36 + zigC * 0.6, 0, 2.4, 0.6, 0.95, 'sand'));
    list.push(mkObs('trenches', `tr_sb_ms${idx++}`, 'sandbag', x, 36 + zigC * 0.6, 0, 2.4, 0.6, 0.95, 'sand'));

    // Wooden dugout roofs every 80m
    if (Math.abs(x % 80) < 20) {
      list.push(mkObs('trenches', `tr_dg_n${idx++}`, 'dugout', x, -110 + zigN, 0, 3.8, 2.2, 2.5, 'wood', true));
      list.push(mkObs('trenches', `tr_dg_s${idx++}`, 'dugout', x, 110 + zigS, 0, 3.8, 2.2, 2.5, 'wood', true));
    }

    // Wooden duckboards at the bottom of main trenches (noCollide walkable floor!)
    list.push(mkObs('trenches', `tr_db_n${idx++}`, 'duckboard', x, -110 + zigN, 0, 6.0, 1.3, 0.12, 'wood', true));
    list.push(mkObs('trenches', `tr_db_s${idx++}`, 'duckboard', x, 110 + zigS, 0, 6.0, 1.3, 0.12, 'wood', true));
  }

  // Barbed wire entanglements across No-Man's-Land (slow visual framing, passable gap lanes)
  for (let x = -175; x <= 175; x += 35) {
    if (Math.abs(x) < 18) continue;
    list.push(mkObs('trenches', `tr_w_n${idx++}`, 'wire', x, -18 + Math.sin(x * 0.05) * 4, 0.1, 3.4, 0.8, 1.0, 'metal', true));
    list.push(mkObs('trenches', `tr_w_s${idx++}`, 'wire', x + 12, 18 + Math.cos(x * 0.05) * 4, -0.1, 3.4, 0.8, 1.0, 'metal', true));
  }

  // Interactive ammo & medkit supply crates inside team bases & trench bays
  for (const [cx, cz] of [
    [-70, -112], [70, -112], [-70, 112], [70, 112], [0, -172], [0, 172],
    [-208, 0], [208, 0],
  ]) {
    list.push(mkObs('trenches', `tr_ammo_${idx++}`, 'ammo_box', cx, cz, 0.25, 1.3, 0.9, 1.0, 'wood'));
  }
  list.push(
    mkObs('trenches', 'tr_flag_nato', 'base_flag', -12, 188, 0, 0.3, 0.3, 8.0, 'metal', true),
    mkObs('trenches', 'tr_flag_csat', 'base_flag', 12, -188, 0, 0.3, 0.3, 8.0, 'metal', true),
    mkObs('trenches', 'tr_flag_aaf', 'base_flag', -216, -6, 0, 0.3, 0.3, 8.0, 'metal', true)
  );

  return list;
}

const TRENCHES_OBSTACLES = buildTrenchObstacles();

const TRENCHES_TARGETS: RangeTargetDef[] = [
  { id: 'tr_tgt_1', x: -30, z: -20, distanceLabel: 100, rotY: 0 },
  { id: 'tr_tgt_2', x: 30, z: -20, distanceLabel: 100, rotY: 0 },
  { id: 'tr_tgt_3', x: 0, z: 0, distanceLabel: 150, rotY: 0 },
];

// ---------- FRONTIER COMBINED MAP OBSTACLES (3 Settlements + Trenches + Farm Fields + Radar/Fuel) ----------
function buildFrontierObstacles(): StaticObstacle[] {
  const list: StaticObstacle[] = [];
  let idx = 0;

  // 1. CENTRAL TOWN: Покровск (0, 0)
  const pokBuildings: [StaticObstacle['kind'], number, number, number, number, number, number, StaticObstacle['material']][] = [
    ['house', -38, -28, 0.05, 6.2, 4.8, 4.8, 'stone'],
    ['ruined_house', 38, -32, -0.05, 6.6, 5.0, 5.2, 'stone'],
    ['ruined_house', -44, 34, 0.1, 5.8, 4.5, 4.6, 'stone'],
    ['house', 42, 36, -0.08, 6.0, 4.8, 4.6, 'stone'],
    ['bunker', -22, 0, 0, 5.4, 3.8, 3.2, 'concrete'],
    ['bunker', 24, -4, Math.PI, 5.4, 3.8, 3.2, 'concrete'],
    ['tower', 56, -54, 0.2, 2.5, 2.5, 11.2, 'metal'],
    ['ruined_house', -72, -16, 1.55, 6.2, 4.4, 4.8, 'stone'],
    ['house', 74, 18, -1.55, 6.2, 4.4, 4.6, 'stone'],
    ['burnt_car', -10, -8, 0.62, 1.25, 2.35, 1.7, 'metal'],
    ['burnt_car', 28, 18, -0.85, 1.25, 2.35, 1.7, 'metal'],
    ['burnt_car', -58, 8, 1.25, 1.25, 2.35, 1.7, 'metal'],
    ['wall', -14, -48, 0, 8.5, 0.6, 2.1, 'concrete'],
    ['wall', 16, 52, 0, 8.5, 0.6, 2.1, 'concrete'],
    ['sandbag', 0, -18, 0.2, 3.2, 0.7, 1.2, 'sand'],
    ['sandbag', 2, 22, -0.2, 3.2, 0.7, 1.2, 'sand'],
    ['crate', 12, -14, 0.4, 1.4, 1.2, 1.2, 'wood'],
    ['lamp', -18, -20, 0, 0.25, 0.25, 5.5, 'metal'],
    ['lamp', 18, 22, 0, 0.25, 0.25, 5.5, 'metal'],
    ['lamp', -56, 20, 0, 0.25, 0.25, 5.5, 'metal'],
    ['lamp', 58, -22, 0, 0.25, 0.25, 5.5, 'metal'],
  ];
  for (const [k, x, z, ry, hw, hd, h, m] of pokBuildings) {
    list.push(mkObs('frontier', `fr_pk_${idx++}`, k, x, z, ry, hw, hd, h, m, k === 'lamp'));
  }

  // 2. WEST VILLAGE: Ольховка (-460, 120) — cottages, bombed ruins, wooden barns, wrecks
  const olkBuildings: [StaticObstacle['kind'], number, number, number, number, number, number, StaticObstacle['material']][] = [
    ['house', -442, 92, 0.12, 5.5, 4.2, 4.2, 'stone'],
    ['ruined_house', -488, 96, -0.08, 5.4, 4.2, 4.4, 'stone'],
    ['house', -438, 152, 0.2, 5.4, 4.2, 4.1, 'stone'],
    ['barn', -494, 156, 0.05, 8.2, 5.8, 6.2, 'wood'],
    ['house', -522, 118, 1.5, 5.2, 4.0, 4.0, 'stone'],
    ['burnt_car', -402, 88, 0.4, 1.25, 2.35, 1.7, 'metal'],
    ['burnt_car', -454, 126, -1.1, 1.25, 2.35, 1.7, 'metal'],
    ['wall', -460, 68, 0.1, 9.0, 0.6, 1.7, 'stone'],
    ['sandbag', -416, 118, 1.45, 3.0, 0.7, 1.2, 'sand'],
    ['crate', -472, 134, 0.3, 1.5, 1.2, 1.2, 'wood'],
    ['lamp', -458, 112, 0, 0.25, 0.25, 5.2, 'metal'],
  ];
  for (const [k, x, z, ry, hw, hd, h, m] of olkBuildings) {
    list.push(mkObs('frontier', `fr_ol_${idx++}`, k, x, z, ry, hw, hd, h, m, k === 'lamp'));
  }

  // 3. EAST SETTLEMENT & FUEL DEPOT: Новое (460, -80)
  const novBuildings: [StaticObstacle['kind'], number, number, number, number, number, number, StaticObstacle['material']][] = [
    ['fueltank', 446, -110, 0.15, 3.8, 6.6, 4.8, 'metal'],
    ['fueltank', 464, -106, 0.15, 3.8, 6.6, 4.8, 'metal'],
    ['barn', 488, -54, -0.1, 8.4, 5.8, 6.0, 'wood'],
    ['ruined_house', 432, -48, 0.08, 5.8, 4.5, 4.8, 'stone'],
    ['bunker', 418, -86, -0.4, 5.0, 3.8, 3.2, 'concrete'],
    ['burnt_car', 392, -62, 0.75, 1.25, 2.35, 1.7, 'metal'],
    ['burnt_car', 456, -42, -0.45, 1.25, 2.35, 1.7, 'metal'],
    ['tower', 498, -116, 0, 2.5, 2.5, 10.6, 'metal'],
    ['wall', 438, -22, 0.12, 9.0, 0.6, 2.0, 'concrete'],
    ['lamp', 456, -72, 0, 0.25, 0.25, 5.2, 'metal'],
  ];
  for (const [k, x, z, ry, hw, hd, h, m] of novBuildings) {
    list.push(mkObs('frontier', `fr_nv_${idx++}`, k, x, z, ry, hw, hd, h, m, k === 'lamp'));
  }

  // Roadside battle-scarred car, tank & APC wrecks leading into Pokrovsk along main highways!
  list.push(
    mkObs('frontier', `fr_rd_${idx++}`, 'burnt_car', -142, 26, 0.22, 1.25, 2.35, 1.7, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'wrecked_tank', -195, 52, 0.48, 2.0, 3.6, 2.3, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'wrecked_apc', -318, 79, -0.26, 1.8, 3.4, 2.4, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'burnt_car', 165, -34, -0.35, 1.25, 2.35, 1.7, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'wrecked_tank', 238, -62, -0.18, 2.0, 3.6, 2.3, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'wrecked_apc', 332, -58, 0.65, 1.8, 3.4, 2.4, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'burnt_car', 12, 168, 1.4, 1.25, 2.35, 1.7, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'wrecked_tank', 34, 262, 0.14, 2.0, 3.6, 2.3, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'wrecked_apc', -28, 344, -0.38, 1.8, 3.4, 2.4, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'wrecked_tank', 22, -196, 1.28, 2.0, 3.6, 2.3, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'wrecked_apc', -24, -310, 0.25, 1.8, 3.4, 2.4, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'burnt_car', 56, -245, -0.7, 1.25, 2.35, 1.7, 'metal'),
    mkObs('frontier', `fr_rd_${idx++}`, 'ruined_house', -126, 48, 0.15, 5.5, 4.2, 4.4, 'stone'),
    mkObs('frontier', `fr_rd_${idx++}`, 'ruined_house', 152, -16, -0.25, 5.4, 4.2, 4.5, 'stone')
  );
  // Base 2 Frontline Dugouts (блиндажи) near Pokrovsk for quick infantry spawns!
  list.push(
    mkObs('frontier', 'fr_dg2_nato', 'dugout', -14, 88, 0, 4.4, 2.9, 2.7, 'wood', true),
    mkObs('frontier', 'fr_ammo2_nato', 'ammo_box', -10, 92, 0.2, 1.3, 0.9, 1.0, 'wood'),
    mkObs('frontier', 'fr_dg2_csat', 'dugout', 92, -16, Math.PI / 2, 4.4, 2.9, 2.7, 'wood', true),
    mkObs('frontier', 'fr_ammo2_csat', 'ammo_box', 96, -12, 0.1, 1.3, 0.9, 1.0, 'wood'),
    mkObs('frontier', 'fr_dg2_aaf', 'dugout', -102, 24, -Math.PI / 2, 4.4, 2.9, 2.7, 'wood', true),
    mkObs('frontier', 'fr_ammo2_aaf', 'ammo_box', -106, 20, -0.2, 1.3, 0.9, 1.0, 'wood')
  );

  // 4. NORTH RADAR HILL / AAF FORWARD BASE: Заречье (180, -520)
  list.push(
    mkObs('frontier', `fr_zr_${idx++}`, 'radar', 180, -520, 0, 4.4, 4.4, 13.5, 'metal'),
    mkObs('frontier', `fr_zr_${idx++}`, 'bunker', 152, -502, 0.35, 5.4, 3.8, 3.2, 'concrete'),
    mkObs('frontier', `fr_zr_${idx++}`, 'house', 214, -496, -0.2, 5.6, 4.4, 4.5, 'stone'),
    mkObs('frontier', `fr_zr_${idx++}`, 'tower', 198, -548, 0, 2.5, 2.5, 11.0, 'metal'),
    mkObs('frontier', `fr_zr_${idx++}`, 'sandbag', 164, -482, 0.2, 3.2, 0.7, 1.2, 'sand'),
    mkObs('frontier', `fr_ammo_aaf2`, 'ammo_box', 168, -476, 0.1, 1.3, 0.9, 1.0, 'wood'),
    mkObs('frontier', `fr_flag_aaf2`, 'base_flag', 178, -468, 0, 0.3, 0.3, 8.5, 'metal', true)
  );

  // 5. SOUTH BASE / NATO HQ: (0, 480)
  list.push(
    mkObs('frontier', `fr_sb_${idx++}`, 'bunker', -34, 476, 0.15, 5.4, 3.8, 3.2, 'concrete'),
    mkObs('frontier', `fr_sb_${idx++}`, 'barn', 42, 488, 0, 8.8, 6.2, 6.2, 'wood'),
    mkObs('frontier', `fr_sb_${idx++}`, 'tower', -48, 512, 0, 2.5, 2.5, 10.5, 'metal'),
    mkObs('frontier', `fr_sb_${idx++}`, 'sandbag', 0, 448, 0, 3.8, 0.7, 1.15, 'sand'),
    mkObs('frontier', `fr_sb_${idx++}`, 'sandbag', -28, 434, 0.15, 3.6, 0.7, 1.15, 'sand'),
    mkObs('frontier', `fr_sb_${idx++}`, 'sandbag', 28, 434, -0.15, 3.6, 0.7, 1.15, 'sand'),
    mkObs('frontier', `fr_ammo_nato`, 'ammo_box', 12, 446, 0.15, 1.3, 0.9, 1.0, 'wood'),
    mkObs('frontier', `fr_ammo_nato2`, 'ammo_box', -12, 446, -0.1, 1.3, 0.9, 1.0, 'wood'),
    mkObs('frontier', `fr_flag_nato`, 'base_flag', -2, 462, 0, 0.3, 0.3, 8.5, 'metal', true),
    // CSAT HQ base ammo & flag (Novoe)
    mkObs('frontier', `fr_ammo_csat`, 'ammo_box', 416, -66, 0.2, 1.3, 0.9, 1.0, 'wood'),
    mkObs('frontier', `fr_flag_csat`, 'base_flag', 424, -56, 0, 0.3, 0.3, 8.5, 'metal', true),
    // AAF HQ base ammo & flag (Olkhovka)
    mkObs('frontier', `fr_ammo_aaf`, 'ammo_box', -418, 124, -0.2, 1.3, 0.9, 1.0, 'wood'),
    mkObs('frontier', `fr_flag_aaf`, 'base_flag', -426, 134, 0, 0.3, 0.3, 8.5, 'metal', true),
    // Mid-town Pokrovsk contested ammo drop
    mkObs('frontier', `fr_ammo_mid`, 'ammo_box', 4, -8, 0.4, 1.3, 0.9, 1.0, 'wood')
  );

  // 6. COMBINED FRONTLINE TRENCHES between Olkhovka and Pokrovsk (x ~ -260 & -175)
  for (let z = -95; z <= 175; z += 40) {
    const zigW = Math.sin(z * 0.045) * 8.0;
    const zigE = Math.sin(z * 0.045 + 1.8) * 8.0;
    list.push(
      mkObs('frontier', `fr_tr_${idx++}`, 'duckboard', -260 + zigW, z, Math.PI / 2, 6.0, 1.3, 0.12, 'wood', true),
      mkObs('frontier', `fr_tr_${idx++}`, 'duckboard', -175 + zigE, z, Math.PI / 2, 6.0, 1.3, 0.12, 'wood', true),
      mkObs('frontier', `fr_tr_${idx++}`, 'sandbag', -254 + zigW, z, Math.PI / 2, 2.8, 0.65, 1.05, 'sand'),
      mkObs('frontier', `fr_tr_${idx++}`, 'sandbag', -181 + zigE, z, Math.PI / 2, 2.8, 0.65, 1.05, 'sand')
    );
    if (Math.abs(z) % 80 < 20) {
      list.push(
        mkObs('frontier', `fr_tr_${idx++}`, 'dugout', -260 + zigW, z, Math.PI / 2, 3.6, 2.2, 2.4, 'wood', true),
        mkObs('frontier', `fr_tr_${idx++}`, 'wire', -218 + Math.sin(z * 0.05) * 6, z, Math.PI / 2, 3.6, 0.8, 1.0, 'metal', true)
      );
    }
  }

  // 7. Golden Hay Bales scattered across agricultural fields!
  const baleCoords: [number, number][] = [
    [-640, -240], [-610, -265], [-595, -210],
    [-280, -320], [-255, -345], [-210, -295],
    [640, -180], [675, -140], [620, -110],
    [-240, 380], [-215, 420], [-185, 395],
    [240, 290], [275, 315], [310, 270],
  ];
  for (const [bx, bz] of baleCoords) {
    list.push(mkObs('frontier', `fr_hay_${idx++}`, 'haybale', bx, bz, (bx + bz) * 0.03, 1.35, 1.35, 1.45, 'sand'));
  }

  return list;
}

const FRONTIER_OBSTACLES = buildFrontierObstacles();

const FRONTIER_TARGETS: RangeTargetDef[] = [
  { id: 'fr_tgt_1', x: -18, z: 400, distanceLabel: 50, rotY: 0 },
  { id: 'fr_tgt_2', x: 18, z: 345, distanceLabel: 100, rotY: 0 },
  { id: 'fr_tgt_3', x: -6, z: 255, distanceLabel: 200, rotY: 0 },
];

export const MAP_CONFIGS: Record<MapId, MapConfig> = {
  stratis: {
    id: 'stratis',
    playableRadius: ISLAND_RADIUS - 32,
    worldSize: WORLD_SIZE,
    seaLevel: SEA_LEVEL,
    hasSea: true,
    fogColor: '#bfd2dc',
    skyTop: '#24589c',
    skyMid: '#5893d4',
    skyHorizon: '#cedee6',
    sunColor: '#fff0cc',
    hemiSky: '#b7d7f7',
    hemiGround: '#7e704f',
    locations: [
      { name: 'Аванпост Альфа', x: 0, z: 0, code: '042 037' },
      { name: 'РЛС «Север»', x: 15, z: -210, code: '043 062' },
      { name: 'Застава Запад', x: -215, z: 26, code: '021 034' },
      { name: 'Склад ГСМ', x: 204, z: -54, code: '064 044' },
      { name: 'Бухта Восток', x: 215, z: 58, code: '066 030' },
      { name: 'Полигон 50–400м', x: 40, z: 230, code: '045 014' },
    ],
    objectivePos: { x: 0, z: 0, label: 'Аванпост Альфа' },
    capturePoints: [
      { id: 'str_a', label: 'A', name: 'Застава Запад', x: -102, z: 6, radius: 18 },
      { id: 'str_b', label: 'B', name: 'Аванпост Альфа', x: 0, z: 0, radius: 20 },
      { id: 'str_c', label: 'C', name: 'Склад ГСМ', x: 108, z: -8, radius: 18 },
    ],
    roadPolylines: [
      {
        width: 9.5,
        points: [
          [-230, 12], [-160, 10], [-85, -4], [0, 0], [88, 6], [160, -8], [230, -28],
        ],
      },
      {
        width: 9.0,
        points: [
          [14, -220], [10, -155], [4, -85], [0, 0], [-4, 85], [-10, 165], [-18, 225],
        ],
      },
    ],
    obstacles: STRATIS_OBSTACLES,
    targets: STRATIS_TARGETS,
    vehicleSpawns: [
      { id: 'str_v1', kind: 'tank', x: -178, z: 12, yaw: -Math.PI / 2, faction: 'NATO' },
      { id: 'str_v1a', kind: 'apc', x: -164, z: 22, yaw: -Math.PI / 2, faction: 'NATO' },
      { id: 'str_v1b', kind: 'mrap', x: -145, z: 12, yaw: -Math.PI / 2, faction: 'NATO' },
      { id: 'str_v1c', kind: 'truck', x: -162, z: -2, yaw: -Math.PI / 2, faction: 'NATO' },
      { id: 'str_v2', kind: 'tank', x: 178, z: -6, yaw: Math.PI / 2, faction: 'CSAT' },
      { id: 'str_v2a', kind: 'apc', x: 162, z: -18, yaw: Math.PI / 2, faction: 'CSAT' },
      { id: 'str_v2b', kind: 'mrap', x: 145, z: -6, yaw: Math.PI / 2, faction: 'CSAT' },
      { id: 'str_v2c', kind: 'suv', x: 162, z: 12, yaw: Math.PI / 2, faction: 'CSAT' },
      { id: 'str_v3', kind: 'tank', x: 12, z: -168, yaw: Math.PI, faction: 'AAF' },
      { id: 'str_v3a', kind: 'apc', x: 24, z: -135, yaw: Math.PI, faction: 'AAF' },
      { id: 'str_v3b', kind: 'mrap', x: -12, z: -148, yaw: Math.PI, faction: 'AAF' },
      { id: 'str_v4', kind: 'suv', x: -12, z: 165, yaw: 0, faction: 'NATO' },
    ],
    spawns: {
      NATO: [
        { x: -168, z: 28, yaw: -Math.PI / 2 },
        { x: -158, z: -12, yaw: -Math.PI / 2 + 0.15 },
        { x: -152, z: 16, yaw: -Math.PI / 2 },
      ],
      CSAT: [
        { x: 168, z: -16, yaw: Math.PI / 2 },
        { x: 156, z: 18, yaw: Math.PI / 2 - 0.15 },
        { x: 152, z: -6, yaw: Math.PI / 2 },
      ],
      AAF: [
        { x: 12, z: -162, yaw: Math.PI },
        { x: -24, z: -148, yaw: Math.PI + 0.2 },
        { x: 34, z: -145, yaw: Math.PI - 0.2 },
      ],
    },
    base2Spawns: {
      NATO: [{ x: -66, z: 18, yaw: -Math.PI / 2 }],
      CSAT: [{ x: 68, z: -18, yaw: Math.PI / 2 }],
      AAF: [{ x: 0, z: -68, yaw: Math.PI }],
    },
    rangeSpawns: [
      { x: -158, z: 230, yaw: -Math.PI / 2 },
      { x: -158, z: 222, yaw: -Math.PI / 2 },
      { x: -158, z: 238, yaw: -Math.PI / 2 },
    ],
  },
  trenches: {
    id: 'trenches',
    playableRadius: 360,
    worldSize: 1100,
    seaLevel: -50,
    hasSea: false,
    fogColor: '#b3aba0',
    skyTop: '#4a5a6a',
    skyMid: '#7d888f',
    skyHorizon: '#c9bfb0',
    sunColor: '#ffdfc0',
    hemiSky: '#c6ced6',
    hemiGround: '#594b3b',
    locations: [
      { name: 'Северный рубеж', x: 0, z: -110, code: 'CSAT' },
      { name: 'Нейтральная полоса', x: 0, z: 0, code: 'Z-00' },
      { name: 'Южный рубеж', x: 0, z: 110, code: 'NATO' },
      { name: 'РЛС Запад', x: -235, z: 0, code: 'AAF-W' },
      { name: 'Склад Восток', x: 238, z: -16, code: 'DEP-E' },
    ],
    objectivePos: { x: 0, z: 0, label: 'Нейтральная полоса' },
    capturePoints: [
      { id: 'tr_a', label: 'A', name: 'Фланг Запад', x: -120, z: 0, radius: 18 },
      { id: 'tr_b', label: 'B', name: 'Нейтральная полоса', x: 0, z: 0, radius: 20 },
      { id: 'tr_c', label: 'C', name: 'Фланг Восток', x: 120, z: 0, radius: 18 },
    ],
    roadPolylines: [
      { width: 9.0, points: [[-240, 205], [-120, 205], [0, 205], [120, 205], [240, 205]] },
      { width: 9.0, points: [[-240, -205], [-120, -205], [0, -205], [120, -205], [240, -205]] },
      { width: 8.5, points: [[-245, -205], [-245, -100], [-245, 0], [-245, 100], [-245, 205]] },
      { width: 8.5, points: [[245, -205], [245, -100], [245, 0], [245, 100], [245, 205]] },
    ],
    obstacles: TRENCHES_OBSTACLES,
    targets: TRENCHES_TARGETS,
    vehicleSpawns: [
      { id: 'tr_v1t', kind: 'tank', x: -16, z: 204, yaw: 0, faction: 'NATO' },
      { id: 'tr_v1a', kind: 'apc', x: 14, z: 204, yaw: 0, faction: 'NATO' },
      { id: 'tr_v1', kind: 'mrap', x: -35, z: 196, yaw: 0, faction: 'NATO' },
      { id: 'tr_v1b', kind: 'suv', x: 35, z: 196, yaw: 0, faction: 'NATO' },
      { id: 'tr_v2t', kind: 'tank', x: 16, z: -204, yaw: Math.PI, faction: 'CSAT' },
      { id: 'tr_v2a', kind: 'apc', x: -14, z: -204, yaw: Math.PI, faction: 'CSAT' },
      { id: 'tr_v2', kind: 'truck', x: 35, z: -196, yaw: Math.PI, faction: 'CSAT' },
      { id: 'tr_v2b', kind: 'mrap', x: -35, z: -196, yaw: Math.PI, faction: 'CSAT' },
      { id: 'tr_v3a', kind: 'apc', x: -232, z: -12, yaw: -Math.PI / 2, faction: 'AAF' },
      { id: 'tr_v3', kind: 'suv', x: -215, z: 22, yaw: -Math.PI / 2, faction: 'AAF' },
    ],
    spawns: {
      NATO: [
        { x: -45, z: 192, yaw: 0 },
        { x: 0, z: 192, yaw: 0 },
        { x: 45, z: 192, yaw: 0 },
      ],
      CSAT: [
        { x: -45, z: -192, yaw: Math.PI },
        { x: 0, z: -192, yaw: Math.PI },
        { x: 45, z: -192, yaw: Math.PI },
      ],
      AAF: [
        { x: -218, z: 10, yaw: -Math.PI / 2 },
        { x: -218, z: -24, yaw: -Math.PI / 2 },
      ],
    },
    base2Spawns: {
      NATO: [
        { x: -65, z: 112, yaw: 0 },
        { x: 15, z: 112, yaw: 0 },
      ],
      CSAT: [
        { x: -65, z: -112, yaw: Math.PI },
        { x: 15, z: -112, yaw: Math.PI },
      ],
      AAF: [
        { x: -165, z: 0, yaw: -Math.PI / 2 },
      ],
    },
    rangeSpawns: [
      { x: 0, z: 112, yaw: 0 },
      { x: -30, z: 112, yaw: 0 },
      { x: 30, z: 112, yaw: 0 },
    ],
  },
  frontier: {
    id: 'frontier',
    playableRadius: 1060,
    worldSize: 2800,
    seaLevel: -50,
    hasSea: false,
    fogColor: '#c7d2d4',
    skyTop: '#24589c',
    skyMid: '#6396ca',
    skyHorizon: '#e8dec8',
    sunColor: '#ffe7be',
    hemiSky: '#bfd7f0',
    hemiGround: '#6f6b47',
    locations: [
      { name: 'пгт Покровск', x: 0, z: 0, code: '050 050' },
      { name: 'д. Ольховка', x: -460, z: 120, code: '028 044' },
      { name: 'п. Новое (ГСМ)', x: 460, z: -80, code: '072 054' },
      { name: 'РЛС Заречье', x: 180, z: -520, code: '059 076' },
      { name: 'База Южная', x: 0, z: 480, code: '050 026' },
      { name: 'Линия окопов', x: -218, z: 40, code: '039 048' },
    ],
    objectivePos: { x: 0, z: 0, label: 'Точка: Покровск' },
    capturePoints: [
      { id: 'fr_a', label: 'A', name: 'д. Ольховка', x: -420, z: 95, radius: 24 },
      { id: 'fr_b', label: 'B', name: 'Покровск', x: 0, z: 0, radius: 26 },
      { id: 'fr_c', label: 'C', name: 'п. Новое', x: 420, z: -86, radius: 24 },
    ],
    roadPolylines: [
      {
        width: 11.5,
        points: [
          [-680, 143], [-460, 100], [-300, 63], [-150, 32], [0, 0], [160, -34], [320, -67], [460, -96], [680, -142],
        ],
      },
      {
        width: 11.5,
        points: [
          [0, 560], [14, 480], [32, 360], [42, 240], [28, 120], [0, 0], [-22, -120], [-40, -240], [20, -380], [180, -520],
        ],
      },
      {
        width: 9.0,
        points: [
          [180, -520], [300, -360], [410, -200], [460, -80],
        ],
      },
    ],
    obstacles: FRONTIER_OBSTACLES,
    targets: FRONTIER_TARGETS,
    vehicleSpawns: [
      // NATO Base 1 (South Motor Pool): Tank + APC + MRAP + SUV + Truck
      { id: 'fr_v1t', kind: 'tank', x: -28, z: 458, yaw: 0, faction: 'NATO' },
      { id: 'fr_v1a', kind: 'apc', x: 14, z: 462, yaw: 0, faction: 'NATO' },
      { id: 'fr_v1', kind: 'mrap', x: -16, z: 444, yaw: 0, faction: 'NATO' },
      { id: 'fr_v2', kind: 'suv', x: 26, z: 442, yaw: 0, faction: 'NATO' },
      { id: 'fr_v2b', kind: 'truck', x: -2, z: 472, yaw: 0, faction: 'NATO' },
      // CSAT Base 1 (East Depot Novoe): Tank + APC + MRAP + Truck + SUV
      { id: 'fr_v3t', kind: 'tank', x: 408, z: -78, yaw: Math.PI / 2, faction: 'CSAT' },
      { id: 'fr_v3a', kind: 'apc', x: 396, z: -38, yaw: Math.PI / 2, faction: 'CSAT' },
      { id: 'fr_v3', kind: 'mrap', x: 404, z: -60, yaw: Math.PI / 2, faction: 'CSAT' },
      { id: 'fr_v4', kind: 'truck', x: 416, z: -26, yaw: Math.PI / 2, faction: 'CSAT' },
      { id: 'fr_v4b', kind: 'suv', x: 392, z: -48, yaw: Math.PI / 2, faction: 'CSAT' },
      // AAF Base 1 (West Olkhovka & North Zarechye): Tank + APC + SUV + Truck + MRAP
      { id: 'fr_v5t', kind: 'tank', x: -412, z: 96, yaw: -Math.PI / 2, faction: 'AAF' },
      { id: 'fr_v5a', kind: 'apc', x: -426, z: 136, yaw: -Math.PI / 2, faction: 'AAF' },
      { id: 'fr_v5', kind: 'suv', x: -418, z: 112, yaw: -Math.PI / 2, faction: 'AAF' },
      { id: 'fr_v5b', kind: 'truck', x: -436, z: 120, yaw: -Math.PI / 2, faction: 'AAF' },
      { id: 'fr_v6', kind: 'mrap', x: 148, z: -472, yaw: Math.PI, faction: 'AAF' },
    ],
    spawns: {
      NATO: [
        { x: -18, z: 432, yaw: 0 },
        { x: 18, z: 430, yaw: 0 },
        { x: 0, z: 446, yaw: 0 },
      ],
      CSAT: [
        { x: 402, z: -68, yaw: Math.PI / 2 },
        { x: 418, z: -32, yaw: Math.PI / 2 },
        { x: 394, z: -52, yaw: Math.PI / 2 },
      ],
      AAF: [
        { x: -420, z: 112, yaw: -Math.PI / 2 },
        { x: -404, z: 142, yaw: -Math.PI / 2 },
        { x: 162, z: -468, yaw: Math.PI },
      ],
    },
    base2Spawns: {
      NATO: [{ x: -14, z: 88, yaw: 0 }],
      CSAT: [{ x: 92, z: -16, yaw: Math.PI / 2 }],
      AAF: [{ x: -102, z: 24, yaw: -Math.PI / 2 }],
    },
    rangeSpawns: [
      { x: 0, z: 452, yaw: 0 },
      { x: -20, z: 452, yaw: 0 },
      { x: 20, z: 452, yaw: 0 },
    ],
  },
};

export function getMapConfig(mapId: MapId = activeMapId): MapConfig {
  return MAP_CONFIGS[mapId];
}

// Keep legacy exports for compatibility
export const STATIC_OBSTACLES = STRATIS_OBSTACLES;
export const ALL_RANGE_TARGETS = STRATIS_TARGETS;
export const MAP_LOCATIONS = MAP_CONFIGS.stratis.locations;

export function pickSpawn(
  faction: FactionId,
  mode: 'tdm' | 'ffa' | 'range',
  mapId: MapId = activeMapId,
  spawnBase: SpawnBaseId = 'base1'
): { x: number; y: number; z: number; yaw: number } {
  const cfg = getMapConfig(mapId);
  let pool: { x: number; z: number; yaw: number }[];
  if (mode === 'range') {
    pool = cfg.rangeSpawns;
  } else if (mode === 'ffa') {
    pool =
      spawnBase === 'base2'
        ? [...cfg.base2Spawns.NATO, ...cfg.base2Spawns.CSAT, ...cfg.base2Spawns.AAF]
        : [...cfg.spawns.NATO, ...cfg.spawns.CSAT, ...cfg.spawns.AAF];
  } else {
    pool = spawnBase === 'base2' ? cfg.base2Spawns[faction] : cfg.spawns[faction];
  }
  const s = pool[Math.floor(Math.random() * pool.length)];
  const jx = spawnBase === 'base2' ? (Math.random() - 0.5) * 2.2 : (Math.random() - 0.5) * 6.0;
  const jz = spawnBase === 'base2' ? (Math.random() - 0.5) * 1.8 : (Math.random() - 0.5) * 4.5;
  const x = s.x + jx;
  const z = s.z + jz;
  return { x, y: groundHeightAt(x, z, mapId), z, yaw: s.yaw };
}

export function resolveObstacleCollision(
  x: number,
  z: number,
  playerRadius = 0.45,
  mapId: MapId = activeMapId
): { x: number; z: number } {
  const cfg = getMapConfig(mapId);
  let nx = x;
  let nz = z;

  const dist = Math.hypot(nx, nz);
  if (dist > cfg.playableRadius) {
    const k = cfg.playableRadius / dist;
    nx *= k;
    nz *= k;
  }

  for (let i = 0; i < cfg.obstacles.length; i++) {
    const o = cfg.obstacles[i];
    if (o.noCollide) continue;
    const dx = nx - o.x;
    const dz = nz - o.z;
    const quickR = o.halfW + o.halfD + playerRadius;
    if (Math.abs(dx) > quickR || Math.abs(dz) > quickR) continue;

    const c = Math.cos(-o.rotY);
    const s = Math.sin(-o.rotY);
    const lx = dx * c - dz * s;
    const lz = dx * s + dz * c;

    const ex = o.halfW + playerRadius;
    const ez = o.halfD + playerRadius;
    if (Math.abs(lx) < ex && Math.abs(lz) < ez) {
      const penX = ex - Math.abs(lx);
      const penZ = ez - Math.abs(lz);
      let plx = lx;
      let plz = lz;
      if (penX < penZ) {
        plx = lx >= 0 ? ex : -ex;
      } else {
        plz = lz >= 0 ? ez : -ez;
      }
      const ic = Math.cos(o.rotY);
      const is = Math.sin(o.rotY);
      nx = o.x + (plx * ic - plz * is);
      nz = o.z + (plx * is + plz * ic);
    }
  }
  return { x: nx, z: nz };
}
