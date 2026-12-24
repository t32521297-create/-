import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import {
  frontierFieldMask,
  getMapConfig,
  groundHeightAt,
  groundNormalAt,
  isOnFrontierWindbreak,
  isOnRoad,
  resolveObstacleCollision,
  setActiveMap,
} from '../shared/terrain.ts';
import {
  DEFAULT_SETTINGS,
  FACTION_META,
  type CapturePointSnapshot,
  type FactionId,
  type FireMode,
  type GameMode,
  type GameSettings,
  type HitConfirmation,
  type MapId,
  type OpticId,
  type PlayerSnapshot,
  type Stance,
  type Vec3,
  type VehicleKind,
  type VehicleSnapshot,
  type WeaponDef,
  type WindState,
} from '../shared/types.ts';
import { soundEngine } from './audio.ts';
import {
  computeDamageAtVelocity,
  computeZeroAngleRad,
  stepProjectile,
} from './ballistics.ts';
import {
  buildObstacleMesh,
  buildRangeTarget,
  buildRoadRibbonMesh,
  buildSoldierModel,
  buildVehicleRig,
  buildWeaponViewmodel,
  type RangeTargetRig,
  type SoldierRig,
  type VehicleRig,
  type WeaponViewmodelResult,
} from './models.ts';
import { createProceduralTextures, type ProceduralTextures } from './textures.ts';
import { FRAG_GRENADE_DEF, getWeapon, OPTICS } from './weapons.ts';

export interface HudSnapshot {
  ammo: number;
  magSize: number;
  reserveAmmo: number;
  reloading: boolean;
  reloadProgress: number;
  fireMode: FireMode;
  zeroRange: number;
  stance: Stance;
  ads: boolean;
  rangefinderMeters: number | null;
  headingDeg: number;
  playerX: number;
  playerZ: number;
  hp: number;
  alive: boolean;
  pointerLocked: boolean;
  weaponId: string;
  opticId: OpticId;
  suppressed: boolean;
  holdingBreath: boolean;
  hitToast: HitConfirmation | null;
  hitmarkerKind: 'normal' | 'head' | 'kill' | null;
  hitmarkerSeq: number;
  damageFlashSeq: number;
  damageAngleRad: number | null;
  nearVehicleKind: VehicleKind | null;
  drivingVehicleKind: VehicleKind | null;
  vehicleFirstPerson: boolean;
  vehicleSpeedKmh: number;
  vehicleHpRatio: number;
  isSprinting: boolean;
  grenades: number;
  medkits: number;
  bandages: number;
  healingKind: 'bandage' | 'medkit' | null;
  healingProgress: number;
  nearAmmoBox: boolean;
  grenadeAiming: boolean;
  grenadePower: number;
  objectiveDistMeters: number | null;
  activeCapturePoint: CapturePointSnapshot | null;
}

interface ActiveProjectile {
  id: string;
  ownerId: string;
  isLocal: boolean;
  weapon: WeaponDef;
  suppressed: boolean;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  origin: THREE.Vector3;
  startDirFlat: THREE.Vector3;
  age: number;
  maxAge: number;
  isTracer: boolean;
  mesh: THREE.Mesh | null;
  cracked: boolean;
}

interface ImpactParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  scaleGrow: number;
  spin?: THREE.Vector3;
}

interface SmokePlumeSprite {
  sprite: THREE.Sprite;
  baseX: number;
  baseY: number;
  baseZ: number;
  phase: number;
  speed: number;
}

interface RemoteActor {
  snapshot: PlayerSnapshot;
  targetPos: THREE.Vector3;
  targetYaw: number;
  targetPitch: number;
  rig: SoldierRig;
  walkPhase: number;
}

interface VehicleActor {
  snap: VehicleSnapshot;
  rig: VehicleRig;
  targetPos: THREE.Vector3;
  targetYaw: number;
  targetPitch: number;
  targetRoll: number;
  fxTimer: number;
}

interface ActiveGrenade {
  id: string;
  isLocal: boolean;
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  fuseLeft: number;
  bounces: number;
}

interface RagdollCorpse {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  gunGroup: THREE.Group;
  vel: THREE.Vector3;
  angVel: THREE.Vector3;
  limbSpin: number[];
  age: number;
  maxAge: number;
  settled: boolean;
  dispose: () => void;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onFireShot: (payload: {
    shotId: string;
    origin: Vec3;
    velocity: Vec3;
    weaponId: string;
    suppressed: boolean;
    zeroRange: number;
    isTracer: boolean;
  }) => void;
  onReportHit: (payload: {
    shotId: string;
    targetId: string;
    weaponId: string;
    distance: number;
    dropMeters: number;
    driftMeters: number;
    zone: 'head' | 'torso' | 'limb';
    hitPos: Vec3;
    damage: number;
  }) => void;
  onReportExplosion: (payload: {
    shotId: string;
    weaponId: string;
    pos: Vec3;
    radius: number;
  }) => void;
  onSendState: (state: {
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
  }) => void;
  onVehicleEnter?: (vehicleId: string) => void;
  onVehicleExit?: (pos: Vec3) => void;
  onVehicleState?: (state: {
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
  }) => void;
  onReportVehicleDamage?: (payload: {
    vehicleId: string;
    damage: number;
    weaponId: string;
  }) => void;
  onThrowGrenade?: (payload: {
    grenadeId: string;
    origin: Vec3;
    velocity: Vec3;
  }) => void;
  onUseHeal?: (kind: 'bandage' | 'medkit') => void;
  onResupplyAmmo?: () => void;
  onPointerLockChange?: (locked: boolean) => void;
}

const _vecA = new THREE.Vector3();
const _vecB = new THREE.Vector3();
const _vecC = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _headQuat = new THREE.Quaternion();
const _headEuler = new THREE.Euler(0, 0, 0, 'YXZ');
const _up = new THREE.Vector3(0, 1, 0);
const _raycaster = new THREE.Raycaster();
const _centerNdc = new THREE.Vector2(0, 0);

function isSoftwareWebGL(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export class StratisEngine {
  private container: HTMLElement;
  private callbacks: EngineCallbacks;
  private renderer!: THREE.WebGLRenderer;
  private scene!: THREE.Scene;
  private camera!: THREE.PerspectiveCamera;
  private tex!: ProceduralTextures;
  private isSoftwareGl = false;

  private rafId = 0;
  private disposed = false;
  private lastTime = performance.now();
  private totalTime = 0;

  // World references
  private mapId: MapId = 'frontier';
  private settings: GameSettings = { ...DEFAULT_SETTINGS };
  private worldGroup = new THREE.Group();
  private cloudsGroup = new THREE.Group();
  private hemiLight!: THREE.HemisphereLight;
  private sunLight!: THREE.DirectionalLight;
  private muzzleLight!: THREE.PointLight;
  private skyMesh!: THREE.Mesh;
  private terrainMesh: THREE.Mesh | null = null;
  private obstacleMeshes: THREE.Object3D[] = [];
  private radarDishes: THREE.Object3D[] = [];
  private rangeTargets: RangeTargetRig[] = [];
  private raycastEnvMeshes: THREE.Object3D[] = [];
  private seaMesh: THREE.Mesh | null = null;
  private smokePlumes: SmokePlumeSprite[] = [];
  private sunSprite: THREE.Sprite | null = null;
  private currentFogBase = 0.00095;
  private currentSeaLevel = -1.8;

  // Local player state
  private active = false; // false = lobby cinematic camera
  private youId = 'local';
  private youFaction: FactionId = 'NATO';
  private mode: GameMode = 'tdm';
  private playerPos = new THREE.Vector3(-90, 6, 20);
  private playerVelY = 0;
  private grounded = true;
  private yaw = -Math.PI / 2;
  private pitch = 0;
  private stance: Stance = 'stand';
  private eyeHeightCurrent = 1.66;
  private leanTarget = 0;
  private leanCurrent = 0;
  private hp = 100;
  private alive = true;
  private isSprinting = false;

  // Vehicle state
  private vehicles = new Map<string, VehicleActor>();
  private drivingVehicleId: string | null = null;
  private nearVehicleId: string | null = null;
  private driveSpeed = 0;
  private driveSteer = 0;
  private driveWheelSpin = 0;
  private vehicleFirstPerson = true;
  private chaseCamYawOffset = 0;
  private dustAccum = 0;
  private lastVehNetPush = 0;

  // Weapon state
  private weapon: WeaponDef = getWeapon('mx');
  private opticId: OpticId = 'rco4x';
  private suppressed = false;
  private viewmodel: WeaponViewmodelResult | null = null;
  private viewmodelRoot = new THREE.Group();
  private fireMode: FireMode = 'SEMI';
  private zeroIdx = 1;
  private ammo = 30;
  private reserveAmmo = 180;
  private reloading = false;
  private reloadTimer = 0;
  private reloadMagOutPlayed = false;
  private reloadMagInPlayed = false;
  private reloadBoltPlayed = false;
  private shotCooldown = 0;
  private burstRemaining = 0;
  private shotsFiredCount = 0;
  private ads = false;
  private adsBlend = 0;
  private sprintBlend = 0;
  private drawBlend = 1;
  private swayLagX = 0;
  private swayLagY = 0;
  private holdingBreath = false;
  private muzzleFlashTimer = 0;
  private recoilKickZ = 0;
  private recoilPitchVel = 0;
  private shakeAmp = 0;
  private stepAccum = 0;

  // Wind synced from server
  private wind: WindState = { speed: 3.1, dirRad: 0.4, x: Math.cos(0.4) * 3.1, z: Math.sin(0.4) * 3.1 };

  // Dynamic entities
  private remotes = new Map<string, RemoteActor>();
  private projectiles: ActiveProjectile[] = [];
  private grenadesList: ActiveGrenade[] = [];
  private ragdolls: RagdollCorpse[] = [];
  private ammoBoxPositions: THREE.Vector3[] = [];
  private nearAmmoBox = false;
  private capturePointVisuals = new Map<
    string,
    {
      snap: CapturePointSnapshot;
      group: THREE.Group;
      flag: THREE.Mesh;
      ring: THREE.Mesh;
      badge: THREE.Sprite;
    }
  >();
  private lastExplosionPos: THREE.Vector3 | null = null;
  private lastExplosionTime = -99;
  private particles: ImpactParticle[] = [];
  private sharedTracerGeo = new THREE.CylinderGeometry(0.032, 0.032, 2.2, 5);
  private sharedRocketGeo = new THREE.CylinderGeometry(0.075, 0.095, 0.65, 8);
  private sharedParticleGeo = new THREE.DodecahedronGeometry(0.28, 0);
  private sharedGlassShardGeo = new THREE.BoxGeometry(0.14, 0.02, 0.22);
  private sharedGrenadeGeo = new THREE.SphereGeometry(0.11, 10, 8);

  // Consumables & healing state
  private grenades = 3;
  private medkits = 2;
  private bandages = 3;
  private healingKind: 'bandage' | 'medkit' | null = null;
  private healingTimer = 0;
  private healingDuration = 1.25;
  private grenadeThrowAnim = 0;
  private grenadeAiming = false;
  private grenadePower = 0.72;
  private grenadeArcLine: THREE.Line | null = null;
  private grenadeLandRing: THREE.Mesh | null = null;
  private lastShadowCenter = new THREE.Vector3(9999, 0, 9999);

  // Input states
  private keys = new Set<string>();
  private joyX = 0;
  private joyY = 0;
  private firingHeld = false;
  private pointerLocked = false;
  private dragPointerId: number | null = null;
  private lastDragX = 0;
  private lastDragY = 0;
  private dragMoved = false;
  private rightMouseHeld = false;
  private gyroEnabled = false;
  private touchSensitivity = 1.0;

  // Telemetry timers
  private lastHudPush = 0;
  private lastNetPush = 0;
  private lastRangeCheck = 0;
  private lastRangeMeters: number | null = null;
  private hitToast: HitConfirmation | null = null;
  private hitToastUntil = 0;
  private hitmarkerKind: 'normal' | 'head' | 'kill' | null = null;
  private hitmarkerSeq = 0;
  private damageFlashSeq = 0;
  private damageAngleRad: number | null = null;

  constructor(container: HTMLElement, callbacks: EngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;
    this.sharedTracerGeo.rotateX(Math.PI / 2);
    this.sharedRocketGeo.rotateX(Math.PI / 2);

    this.initScene();
    this.loadMap('frontier');
    this.rebuildViewmodel();
    this.bindEvents();
    this.lastTime = performance.now();
    this.loop();
  }

  private initScene(): void {
    this.isSoftwareGl = isSoftwareWebGL();
    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    this.renderer.setPixelRatio(this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 1.5));
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && this.settings.shadows;
    this.renderer.shadowMap.type =
      this.isSoftwareGl || this.settings.quality === 'low' ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    this.renderer.setSize(this.container.clientWidth || window.innerWidth, this.container.clientHeight || window.innerHeight);

    this.container.innerHTML = '';
    this.container.appendChild(this.renderer.domElement);
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#b6cdd9');
    this.scene.fog = new THREE.FogExp2('#c2d3db', this.currentFogBase * this.settings.fogDensity);

    // Zero-dependency PBR environment reflection
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    this.camera = new THREE.PerspectiveCamera(
      this.settings.fov,
      (this.container.clientWidth || window.innerWidth) / Math.max(1, this.container.clientHeight || window.innerHeight),
      0.08,
      2400
    );
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera);
    this.camera.add(this.viewmodelRoot);

    this.muzzleLight = new THREE.PointLight('#ffbb66', 0, 14);
    this.muzzleLight.position.set(0.12, -0.08, -0.78);
    this.camera.add(this.muzzleLight);

    this.tex = createProceduralTextures(this.renderer.capabilities.getMaxAnisotropy());

    // Warm golden-hour sun + cool sky/ground Hemisphere fill
    this.hemiLight = new THREE.HemisphereLight('#b9d7f5', '#877858', 0.95);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#fff1d4', 2.45);
    this.sunLight.position.set(180, 215, 115);
    this.sunLight.castShadow = !this.isSoftwareGl && this.settings.shadows;
    const initShadowRes = this.isSoftwareGl ? 512 : this.settings.quality === 'low' || this.settings.quality === 'medium' ? 1024 : 1536;
    this.sunLight.shadow.mapSize.set(initShadowRes, initShadowRes);
    this.sunLight.shadow.camera.near = 25;
    this.sunLight.shadow.camera.far = 650;
    const d = 175;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.05;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Aimed grenade ballistic arc preview & landing ring
    const arcGeo = new THREE.BufferGeometry();
    arcGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(28 * 3), 3));
    const arcMat = new THREE.LineBasicMaterial({
      color: '#f2b84b',
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    });
    this.grenadeArcLine = new THREE.Line(arcGeo, arcMat);
    this.grenadeArcLine.visible = false;
    this.grenadeArcLine.frustumCulled = false;
    this.scene.add(this.grenadeArcLine);

    const ringGeo = new THREE.RingGeometry(0.45, 0.85, 24);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: '#ff9d3b',
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    this.grenadeLandRing = new THREE.Mesh(ringGeo, ringMat);
    this.grenadeLandRing.visible = false;
    this.scene.add(this.grenadeLandRing);

    const rim = new THREE.DirectionalLight('#9dc2e6', 0.52);
    rim.position.set(-180, 95, -200);
    this.scene.add(rim);

    // Expansive Sky dome
    this.skyMesh = new THREE.Mesh(
      new THREE.SphereGeometry(1650, 28, 18),
      new THREE.MeshBasicMaterial({ map: this.tex.skyMap, side: THREE.BackSide, fog: false })
    );
    this.scene.add(this.skyMesh);

    // Warm glowing sun disc sprite aligned with sunLight direction
    const sunMat = new THREE.SpriteMaterial({
      map: this.tex.sunHalo,
      transparent: true,
      opacity: 0.92,
      depthWrite: false,
      fog: false,
    });
    this.sunSprite = new THREE.Sprite(sunMat);
    this.sunSprite.position.set(620, 690, 400);
    this.sunSprite.scale.set(220, 220, 1);
    this.scene.add(this.sunSprite);

    // Volumetric soft drifting cloud deck
    let cSeed = 4021;
    const cRand = () => {
      cSeed = (cSeed * 16807) % 2147483647;
      return (cSeed - 1) / 2147483646;
    };
    const cloudMat = new THREE.SpriteMaterial({
      map: this.tex.cloudPuff,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
      fog: false,
    });
    for (let i = 0; i < 34; i++) {
      const sp = new THREE.Sprite(cloudMat);
      const ang = cRand() * Math.PI * 2;
      const dist = 180 + cRand() * 880;
      sp.position.set(Math.cos(ang) * dist, 150 + cRand() * 80, Math.sin(ang) * dist);
      const w = 180 + cRand() * 260;
      sp.scale.set(w, w * 0.42, 1);
      this.cloudsGroup.add(sp);
    }
    this.scene.add(this.cloudsGroup);

    this.scene.add(this.worldGroup);

    // WebGL context loss safety
    this.renderer.domElement.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
    });
  }

  private clearWorld(): void {
    this.worldGroup.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        const m = obj as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material;
        if (Array.isArray(mat)) {
          mat.forEach((mm) => mm.dispose());
        } else if (mat && !(mat as THREE.MeshStandardMaterial).map?.name?.startsWith('shared_')) {
          mat.dispose();
        }
      }
    });
    while (this.worldGroup.children.length > 0) {
      this.worldGroup.remove(this.worldGroup.children[0]);
    }
    this.obstacleMeshes = [];
    this.radarDishes = [];
    this.rangeTargets = [];
    this.raycastEnvMeshes = [];
    this.smokePlumes = [];
    this.ammoBoxPositions = [];
    this.capturePointVisuals.clear();
    this.terrainMesh = null;
    this.seaMesh = null;
  }

  public loadMap(mapId: MapId): void {
    this.mapId = mapId;
    setActiveMap(mapId);
    const cfg = getMapConfig(mapId);
    this.currentSeaLevel = cfg.seaLevel;

    // Clear projectiles & old world geometry
    for (const pr of this.projectiles) {
      if (pr.mesh) {
        this.scene.remove(pr.mesh);
        (pr.mesh.material as THREE.Material).dispose();
      }
    }
    this.projectiles = [];
    for (const g of this.grenadesList) {
      this.scene.remove(g.mesh);
      (g.mesh.material as THREE.Material).dispose();
    }
    this.grenadesList = [];
    for (const r of this.ragdolls) {
      this.scene.remove(r.root);
      r.dispose();
    }
    this.ragdolls = [];
    this.clearWorld();

    // Clear vehicles when switching maps
    for (const v of this.vehicles.values()) {
      this.scene.remove(v.rig.root);
      v.rig.dispose();
    }
    this.vehicles.clear();
    this.drivingVehicleId = null;
    this.nearVehicleId = null;
    this.driveSpeed = 0;
    this.driveSteer = 0;

    // Update sky, lighting & fog palette
    const skyMat = this.skyMesh.material as THREE.MeshBasicMaterial;
    skyMat.map = mapId === 'trenches' ? this.tex.skyMapTrench : this.tex.skyMap;
    skyMat.needsUpdate = true;

    this.scene.background = new THREE.Color(cfg.fogColor);
    this.currentFogBase = mapId === 'trenches' ? 0.0028 : mapId === 'frontier' ? 0.00088 : 0.00165;
    this.scene.fog = new THREE.FogExp2(cfg.fogColor, this.currentFogBase * this.settings.fogDensity);

    this.hemiLight.color.set(cfg.hemiSky);
    this.hemiLight.groundColor.set(cfg.hemiGround);
    this.sunLight.color.set(cfg.sunColor);
    if (this.sunSprite) {
      this.sunSprite.visible = mapId !== 'trenches';
    }
    this.lastShadowCenter.set(9999, 0, 9999);

    // Align camera far clip plane with quality & fog for faster frustum culling
    const isLow = this.settings.quality === 'low' || this.isSoftwareGl;
    this.camera.far = isLow ? 950 : this.settings.quality === 'medium' ? 1400 : 2200;
    this.camera.updateProjectionMatrix();

    // 1. High-resolution vertex-colored terrain heightmap with repeating micro-detail & bump map
    const segs =
      mapId === 'frontier'
        ? isLow
          ? 128
          : this.settings.quality === 'medium'
          ? 176
          : 224
        : isLow
        ? 120
        : this.settings.quality === 'ultra'
        ? 196
        : 164;
    const geo = new THREE.PlaneGeometry(cfg.worldSize, cfg.worldSize, segs, segs);
    geo.rotateX(-Math.PI / 2);

    const pos = geo.attributes.position;
    const colors = new Float32Array(pos.count * 3);
    const cTemp = new THREE.Color();

    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const y = groundHeightAt(x, z, mapId);
      pos.setY(i, y);

      if (mapId === 'frontier') {
        const field = frontierFieldMask(x, z);
        if (isOnRoad(x, z, mapId)) {
          // Asphalt highway & village roads
          cTemp.set('#686a62');
        } else if (x > -305 && x < -130 && Math.abs(z - 40) < 155 && y < 4.8) {
          // Carved frontline trench mud
          const damp = Math.sin(x * 0.21) * Math.cos(z * 0.19) * 0.5 + 0.5;
          cTemp.set('#66533e').lerp(new THREE.Color('#4f4030'), damp * 0.5);
        } else if (field === 'wheat') {
          // Golden wheat agricultural fields with subtle swath variation
          const swath = Math.sin(x * 0.08 + z * 0.02) * 0.5 + 0.5;
          cTemp.set('#cbb25b').lerp(new THREE.Color('#dec874'), swath * 0.55);
        } else if (field === 'plowed') {
          // Rich dark plowed farmland furrows
          const fvar = Math.sin(z * 0.28) * 0.5 + 0.5;
          cTemp.set('#67523a').lerp(new THREE.Color('#7c6549'), fvar * 0.45);
        } else if (field === 'meadow') {
          // Lush green hay meadow
          const mv = Math.sin(x * 0.06) * Math.cos(z * 0.06) * 0.5 + 0.5;
          cTemp.set('#5f7a38').lerp(new THREE.Color('#7c9145'), mv * 0.5);
        } else if (
          Math.hypot(x, z) < 110 ||
          Math.hypot(x + 460, z - 120) < 88 ||
          Math.hypot(x - 460, z + 80) < 88
        ) {
          // Village dirt yards & compacted ground
          cTemp.set('#968b72').lerp(new THREE.Color('#73784e'), 0.35);
        } else if (y > 24) {
          // High border hills
          cTemp.set('#6a7248').lerp(new THREE.Color('#8e8b74'), 0.38);
        } else {
          // Rolling steppe grass & wildflower patches
          const n = Math.sin(x * 0.032) * Math.cos(z * 0.028) * 0.5 + 0.5;
          const p2 = Math.cos(x * 0.09 - z * 0.07) * 0.5 + 0.5;
          cTemp
            .set('#5a6e37')
            .lerp(new THREE.Color('#898c4d'), n * 0.52)
            .lerp(new THREE.Color('#69783f'), p2 * 0.25);
        }
      } else if (mapId === 'trenches') {
        if (y < 3.1) {
          const damp = Math.sin(x * 0.23) * Math.cos(z * 0.21) * 0.5 + 0.5;
          cTemp.set('#5c4b39').lerp(new THREE.Color('#47392b'), damp * 0.5);
        } else if (y < 4.9 && Math.abs(z) < 125 && Math.abs(x) < 230) {
          const n = Math.sin(x * 0.14 + z * 0.08) * 0.5 + 0.5;
          cTemp.set('#736148').lerp(new THREE.Color('#5a4f3b'), n);
        } else if (isOnRoad(x, z, mapId)) {
          cTemp.set('#917f62');
        } else {
          const n = Math.sin(x * 0.08) * Math.cos(z * 0.08) * 0.5 + 0.5;
          cTemp.set('#636642').lerp(new THREE.Color('#7f7550'), n * 0.65);
        }
      } else {
        if (y < cfg.seaLevel + 1.2) {
          cTemp.set('#c4b289');
        } else if (isOnRoad(x, z, mapId)) {
          cTemp.set('#b4a27d');
        } else if (y > 16.5) {
          cTemp.set('#8f8b75');
        } else {
          const n = Math.sin(x * 0.075) * Math.cos(z * 0.075) * 0.5 + 0.5;
          const patch = Math.cos(x * 0.19 - z * 0.14) * 0.5 + 0.5;
          cTemp
            .set('#5f6c3c')
            .lerp(new THREE.Color('#9e925f'), n * 0.55)
            .lerp(new THREE.Color('#737a47'), patch * 0.25);
        }
      }
      colors[i * 3] = cTemp.r;
      colors[i * 3 + 1] = cTemp.g;
      colors[i * 3 + 2] = cTemp.b;
    }

    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geo.computeVertexNormals();

    const detailMap =
      mapId === 'trenches'
        ? this.tex.trenchMudDetail
        : mapId === 'frontier'
        ? this.tex.frontierDetail
        : this.tex.terrainDetail;
    const terrainMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      map: detailMap,
      bumpMap: this.tex.terrainBump,
      bumpScale: isLow ? 0.18 : 0.36,
      roughness: mapId === 'trenches' ? 0.96 : 0.9,
      metalness: 0.02,
    });
    this.terrainMesh = new THREE.Mesh(geo, terrainMat);
    this.terrainMesh.receiveShadow = true;
    this.terrainMesh.userData = { targetType: 'terrain' };
    this.worldGroup.add(this.terrainMesh);
    this.raycastEnvMeshes.push(this.terrainMesh);

    // 2. Mediterranean Sea (Stratis only)
    if (cfg.hasSea) {
      const seaGeo = new THREE.PlaneGeometry(cfg.worldSize * 2.1, cfg.worldSize * 2.1);
      seaGeo.rotateX(-Math.PI / 2);
      const seaMat = new THREE.MeshStandardMaterial({
        color: '#286c91',
        roughness: 0.16,
        metalness: 0.58,
        transparent: true,
        opacity: 0.92,
      });
      this.seaMesh = new THREE.Mesh(seaGeo, seaMat);
      this.seaMesh.position.y = cfg.seaLevel;
      this.worldGroup.add(this.seaMesh);
    }

    // 2.5 Draped asphalt roads linking Base 1 → crossroads → Base 2 dugout → objective
    if (cfg.roadPolylines && cfg.roadPolylines.length > 0) {
      for (const rp of cfg.roadPolylines) {
        const roadMesh = buildRoadRibbonMesh(rp, mapId);
        roadMesh.matrixAutoUpdate = false;
        roadMesh.updateMatrix();
        this.worldGroup.add(roadMesh);
      }
    }

    // 3. Static structures, bombed ruins, burnt cars, wrecked tanks/APCs, houses, bunkers, dugouts, lamps
    const smokeMat = new THREE.SpriteMaterial({
      map: this.tex.smokeWisp,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const smallNoShadowKinds = new Set([
      'sandbag',
      'crate',
      'ammo_box',
      'duckboard',
      'wire',
      'haybale',
      'lamp',
    ]);
    let wreckCount = 0;
    for (const o of cfg.obstacles) {
      const { group, radarDish } = buildObstacleMesh(o, this.tex);
      if (smallNoShadowKinds.has(o.kind)) {
        group.traverse((ch) => {
          if ((ch as THREE.Mesh).isMesh) ch.castShadow = false;
        });
      }
      if (!radarDish) {
        group.matrixAutoUpdate = false;
        group.updateMatrix();
      }
      this.worldGroup.add(group);
      this.obstacleMeshes.push(group);
      if (!o.noCollide) {
        this.raycastEnvMeshes.push(group);
      }
      if (o.kind === 'ammo_box') {
        this.ammoBoxPositions.push(new THREE.Vector3(o.x, o.y, o.z));
      }
      if (radarDish) this.radarDishes.push(radarDish);
      if (
        (o.kind === 'burnt_car' || o.kind === 'wrecked_tank' || o.kind === 'wrecked_apc') &&
        wreckCount < 8
      ) {
        wreckCount++;
        const yOff = o.kind === 'wrecked_tank' ? 2.4 : o.kind === 'wrecked_apc' ? 2.1 : 1.7;
        for (let k = 0; k < 2; k++) {
          const sp = new THREE.Sprite(smokeMat);
          sp.position.set(o.x, o.y + yOff + k * 2.4, o.z);
          sp.scale.set(2.6 + k * 1.4, 2.6 + k * 1.4, 1);
          this.worldGroup.add(sp);
          this.smokePlumes.push({
            sprite: sp,
            baseX: o.x,
            baseY: o.y + yOff - 0.2,
            baseZ: o.z,
            phase: k * 0.5 + (wreckCount * 0.17) % 1,
            speed: 0.13 + (k % 2) * 0.04,
          });
        }
      }
    }

    // 3.5 A / B / C Capture Point Flagpoles, Ground Perimeter Rings & Floating Letters
    for (const cp of cfg.capturePoints || []) {
      const cy = groundHeightAt(cp.x, cp.z, mapId);
      const group = new THREE.Group();
      group.position.set(cp.x, cy, cp.z);

      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(1.15, 1.4, 0.35, 12),
        new THREE.MeshStandardMaterial({ color: '#787872', roughness: 0.92 })
      );
      base.position.y = 0.16;
      base.receiveShadow = true;
      group.add(base);

      const pole = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.15, 13.5, 8),
        new THREE.MeshStandardMaterial({ color: '#454a4d', metalness: 0.65, roughness: 0.45 })
      );
      pole.position.y = 6.75;
      pole.castShadow = !isLow && this.settings.shadows;
      group.add(pole);

      const flag = new THREE.Mesh(
        new THREE.PlaneGeometry(4.2, 2.3, 6, 1),
        new THREE.MeshStandardMaterial({
          color: '#c9c5b8',
          side: THREE.DoubleSide,
          roughness: 0.78,
        })
      );
      flag.position.set(2.15, 5.5, 0);
      group.add(flag);

      const ringGeo = new THREE.RingGeometry(cp.radius - 0.55, cp.radius, 48);
      ringGeo.rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(
        ringGeo,
        new THREE.MeshBasicMaterial({
          color: '#e5d4a6',
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.58,
          depthWrite: false,
        })
      );
      ring.position.y = 0.35;
      group.add(ring);

      const c = document.createElement('canvas');
      c.width = 128;
      c.height = 128;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = 'rgba(14,18,15,0.88)';
      ctx.strokeStyle = '#d99a38';
      ctx.lineWidth = 8;
      ctx.fillRect(14, 14, 100, 100);
      ctx.strokeRect(14, 14, 100, 100);
      ctx.fillStyle = '#f5f4ec';
      ctx.font = 'bold 68px "IBM Plex Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(cp.label, 64, 67);
      const badgeTex = new THREE.CanvasTexture(c);
      const badgeMat = new THREE.SpriteMaterial({
        map: badgeTex,
        transparent: true,
        depthTest: false,
      });
      const badge = new THREE.Sprite(badgeMat);
      badge.position.set(0, 16.5, 0);
      badge.scale.set(4.8, 4.8, 1);
      badge.renderOrder = 2;
      group.add(badge);

      this.worldGroup.add(group);
      this.capturePointVisuals.set(cp.id, {
        snap: {
          id: cp.id,
          label: cp.label,
          name: cp.name,
          x: cp.x,
          y: cy,
          z: cp.z,
          radius: cp.radius,
          owner: null,
          progress: 0,
          capturingFaction: null,
          contesting: false,
        },
        group,
        flag,
        ring,
        badge,
      });
    }

    // 4. Firing Range steel pop-up targets
    for (const def of cfg.targets) {
      const rig = buildRangeTarget(def, groundHeightAt(def.x, def.z, mapId), this.tex.targetSheet);
      this.worldGroup.add(rig.group);
      this.rangeTargets.push(rig);
      this.raycastEnvMeshes.push(rig.plate);
    }

    // 5. Instanced windbreak shelterbelts (лесопосадки), forests, bushes & rocks
    const qMult =
      isLow ? 0.55 : this.settings.quality === 'medium' ? 0.85 : this.settings.quality === 'ultra' ? 1.35 : 1.08;
    const pinePositions: { x: number; y: number; z: number; s: number; rot: number }[] = [];
    const broadPositions: { x: number; y: number; z: number; s: number; rot: number }[] = [];
    const bushPositions: { x: number; y: number; z: number; s: number; rot: number }[] = [];
    const rockPositions: { x: number; y: number; z: number; s: number; rot: number }[] = [];

    let seed = mapId === 'trenches' ? 9923 : mapId === 'frontier' ? 51209 : 7731;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    const maxR = cfg.playableRadius - 22;

    if (mapId === 'frontier') {
      // Dedicated dense windbreak rows (лесопосадки) along every agricultural field border!
      const beltStep = isLow ? 16 : 11;
      for (let gx = -830; gx <= 830; gx += beltStep) {
        for (let gz = -480; gz <= 640; gz += beltStep) {
          const jx = gx + (rand() - 0.5) * 6;
          const jz = gz + (rand() - 0.5) * 6;
          if (!isOnFrontierWindbreak(jx, jz)) continue;
          if (isOnRoad(jx, jz, mapId)) continue;
          const y = groundHeightAt(jx, jz, mapId);
          const item = { x: jx, y, z: jz, s: 1.0 + rand() * 0.55, rot: rand() * Math.PI * 2 };
          if (rand() < 0.62) broadPositions.push(item);
          else pinePositions.push(item);
          if (rand() < 0.45) {
            bushPositions.push({
              x: jx + (rand() - 0.5) * 5,
              y,
              z: jz + (rand() - 0.5) * 5,
              s: 0.9 + rand() * 0.7,
              rot: rand() * Math.PI * 2,
            });
          }
        }
      }

      // Forest groves outside settlements, fields & trenches
      const extraForest = Math.round(420 * qMult);
      for (let i = 0; i < extraForest * 3 && pinePositions.length + broadPositions.length < extraForest + 480; i++) {
        const a = rand() * Math.PI * 2;
        const r = 120 + Math.sqrt(rand()) * (maxR - 120);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (frontierFieldMask(x, z)) continue; // keep farm fields open!
        if (Math.hypot(x, z) < 118) continue; // Pokrovsk town square
        if (Math.hypot(x + 460, z - 120) < 92) continue; // Olkhovka
        if (Math.hypot(x - 460, z + 80) < 92) continue; // Novoe
        if (Math.hypot(x - 180, z + 520) < 62) continue; // Radar
        if (Math.hypot(x, z - 480) < 88) continue; // South Base
        if (x > -315 && x < -125 && Math.abs(z - 40) < 165) continue; // trench belt
        if (isOnRoad(x, z, mapId)) continue;
        const y = groundHeightAt(x, z, mapId);
        const item = { x, y, z, s: 0.95 + rand() * 0.7, rot: rand() * Math.PI * 2 };
        if (rand() < 0.5) broadPositions.push(item);
        else pinePositions.push(item);
      }

      const maxBushes = Math.round(320 * qMult);
      for (let i = 0; i < maxBushes * 3 && bushPositions.length < maxBushes + 180; i++) {
        const a = rand() * Math.PI * 2;
        const r = 60 + Math.sqrt(rand()) * (maxR - 60);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (frontierFieldMask(x, z)) continue;
        if (isOnRoad(x, z, mapId)) continue;
        bushPositions.push({ x, y: groundHeightAt(x, z, mapId), z, s: 0.75 + rand() * 0.95, rot: rand() * Math.PI * 2 });
      }

      const maxRocks = Math.round(210 * qMult);
      for (let i = 0; i < maxRocks * 2 && rockPositions.length < maxRocks; i++) {
        const a = rand() * Math.PI * 2;
        const r = 80 + Math.sqrt(rand()) * (maxR - 80);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (frontierFieldMask(x, z)) continue;
        if (isOnRoad(x, z, mapId)) continue;
        rockPositions.push({ x, y: groundHeightAt(x, z, mapId), z, s: 0.7 + rand() * 1.6, rot: rand() * Math.PI * 2 });
      }
    } else {
      const maxTrees = Math.round((mapId === 'trenches' ? 140 : 280) * qMult);
      const maxBushes = Math.round((mapId === 'trenches' ? 120 : 260) * qMult);
      const maxRocks = Math.round((mapId === 'trenches' ? 130 : 180) * qMult);

      for (let i = 0; i < maxTrees * 3 && pinePositions.length + broadPositions.length < maxTrees; i++) {
        const a = rand() * Math.PI * 2;
        const r = (mapId === 'trenches' ? 145 : 36) + Math.sqrt(rand()) * (maxR - (mapId === 'trenches' ? 145 : 36));
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (mapId === 'stratis') {
          if (z > 195 && z < 268 && x > -220 && x < 290) continue;
          if (Math.hypot(x - 15, z + 210) < 28) continue;
        } else {
          if (Math.abs(z) < 138 && Math.abs(x) < 228) continue;
        }
        if (isOnRoad(x, z, mapId)) continue;
        const y = groundHeightAt(x, z, mapId);
        if (cfg.hasSea && y < cfg.seaLevel + 2.4) continue;
        const item = { x, y, z, s: 0.85 + rand() * 0.65, rot: rand() * Math.PI * 2 };
        if (mapId !== 'trenches' && rand() < 0.32) broadPositions.push(item);
        else pinePositions.push(item);
      }

      for (let i = 0; i < maxBushes * 3 && bushPositions.length < maxBushes; i++) {
        const a = rand() * Math.PI * 2;
        const r = 22 + Math.sqrt(rand()) * (maxR - 22);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (mapId === 'stratis' && z > 205 && z < 258 && x > -210 && x < 280) continue;
        if (mapId === 'trenches' && Math.abs(z) < 120 && Math.abs(x) < 210) continue;
        if (isOnRoad(x, z, mapId)) continue;
        const y = groundHeightAt(x, z, mapId);
        if (cfg.hasSea && y < cfg.seaLevel + 1.5) continue;
        bushPositions.push({ x, y, z, s: 0.65 + rand() * 0.9, rot: rand() * Math.PI * 2 });
      }

      for (let i = 0; i < maxRocks * 2 && rockPositions.length < maxRocks; i++) {
        const a = rand() * Math.PI * 2;
        const r = 18 + Math.sqrt(rand()) * (maxR - 18);
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        if (mapId === 'stratis' && z > 208 && z < 252 && x > -210 && x < 280) continue;
        if (mapId === 'trenches' && Math.abs(z) < 115 && Math.abs(x) < 200) {
          if (groundHeightAt(x, z, mapId) < 3.7) continue;
        }
        if (isOnRoad(x, z, mapId)) continue;
        const y = groundHeightAt(x, z, mapId);
        if (cfg.hasSea && y < cfg.seaLevel + 0.6) continue;
        rockPositions.push({ x, y, z, s: 0.65 + rand() * 1.45, rot: rand() * Math.PI * 2 });
      }
    }

    const dummy = new THREE.Object3D();
    const tint = new THREE.Color();

    // Realistic Multi-Tier Pine Trees (furrowed bark trunk + crossed alpha-cutout drooping bough cards!)
    if (pinePositions.length > 0) {
      const trunkH = mapId === 'trenches' ? 5.6 : 5.2;
      const trunkGeo = new THREE.CylinderGeometry(0.11, 0.34, trunkH, 7);
      trunkGeo.translate(0, trunkH * 0.48, 0);
      const trunkMat = new THREE.MeshStandardMaterial({
        color: mapId === 'trenches' ? '#8c8072' : '#9c8a76',
        map: this.tex.barkTex,
        roughness: 0.95,
      });
      const trunkInst = new THREE.InstancedMesh(trunkGeo, trunkMat, pinePositions.length);
      trunkInst.castShadow = !this.isSoftwareGl && this.settings.shadows;

      // Crossed vertical + horizontal drooping conifer needle spray cards
      const boughMat = new THREE.MeshStandardMaterial({
        map: this.tex.pineBoughTex,
        alphaTest: 0.38,
        side: THREE.DoubleSide,
        roughness: 0.88,
        metalness: 0.02,
      });
      const tierSpecs: [number, number][] = [
        [4.8, 2.7],
        [3.6, 4.1],
        [2.3, 5.4],
      ];
      const tierMeshes: THREE.InstancedMesh[] = [];
      for (const [sz, ty] of tierSpecs) {
        const g1 = new THREE.PlaneGeometry(sz, sz);
        g1.rotateX(-Math.PI / 2 + 0.16);
        g1.translate(0, ty, 0);
        const m1 = new THREE.InstancedMesh(g1, boughMat, pinePositions.length);
        m1.castShadow = !this.isSoftwareGl && this.settings.shadows;
        m1.receiveShadow = true;
        tierMeshes.push(m1);
      }
      // Subtle angled vertical skirt for full 3D density when viewed from side
      const vGeo = new THREE.PlaneGeometry(3.8, 4.8);
      vGeo.translate(0, 4.1, 0);
      const v1 = new THREE.InstancedMesh(vGeo, boughMat, pinePositions.length);
      const v2 = new THREE.InstancedMesh(vGeo.clone().rotateY(Math.PI / 2), boughMat, pinePositions.length);
      v1.receiveShadow = true;
      v2.receiveShadow = true;
      tierMeshes.push(v1, v2);

      pinePositions.forEach((tp, idx) => {
        dummy.position.set(tp.x, tp.y - 0.16, tp.z);
        dummy.rotation.set(0, tp.rot, 0);
        dummy.scale.set(tp.s, tp.s * (0.9 + (idx % 3) * 0.16), tp.s);
        dummy.updateMatrix();
        trunkInst.setMatrixAt(idx, dummy.matrix);

        const deadTrench = mapId === 'trenches' && idx % 3 === 0;
        if (deadTrench) {
          dummy.scale.set(0, 0, 0);
          dummy.updateMatrix();
        }
        if (mapId === 'trenches') {
          tint.set('#595c40').lerp(new THREE.Color('#756a48'), (idx % 5) / 4);
        } else {
          tint.set('#466838').lerp(new THREE.Color('#68854a'), (idx % 7) / 6);
        }
        for (let t = 0; t < tierMeshes.length; t++) {
          tierMeshes[t].setMatrixAt(idx, dummy.matrix);
          tierMeshes[t].setColorAt(idx, tint);
        }
      });
      trunkInst.computeBoundingSphere();
      tierMeshes.forEach((tm) => {
        tm.computeBoundingSphere();
        this.worldGroup.add(tm);
      });
      this.worldGroup.add(trunkInst);
    }

    // Realistic Broadleaf Trees (textured bark trunk + 3 crossed alpha-cutout leaf cards)
    if (broadPositions.length > 0) {
      const bTrunkGeo = new THREE.CylinderGeometry(0.16, 0.36, 4.1, 7);
      bTrunkGeo.translate(0, 1.95, 0);
      const bTrunkMat = new THREE.MeshStandardMaterial({
        color: '#a89682',
        map: this.tex.barkTex,
        roughness: 0.95,
      });
      const bTrunkInst = new THREE.InstancedMesh(bTrunkGeo, bTrunkMat, broadPositions.length);
      bTrunkInst.castShadow = !this.isSoftwareGl && this.settings.shadows;

      const cardMat = new THREE.MeshStandardMaterial({
        map: this.tex.leafClusterTex,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.86,
        metalness: 0.02,
      });
      const makeCard = (rotY: number, tiltX: number, yOff: number, sz: number, cast: boolean) => {
        const g = new THREE.PlaneGeometry(sz, sz);
        if (tiltX) g.rotateX(tiltX);
        if (rotY) g.rotateY(rotY);
        g.translate(0, yOff, 0);
        const im = new THREE.InstancedMesh(g, cardMat, broadPositions.length);
        im.castShadow = cast && !this.isSoftwareGl && this.settings.shadows;
        im.receiveShadow = true;
        return im;
      };
      const cards = [
        makeCard(0, 0.08, 4.85, 5.4, true),
        makeCard(Math.PI / 3, -0.1, 5.0, 5.2, false),
        makeCard((Math.PI * 2) / 3, 0.12, 4.75, 5.2, false),
        makeCard(0.4, -Math.PI / 2 + 0.25, 5.55, 4.8, true), // top canopy cap
      ];

      broadPositions.forEach((tp, idx) => {
        dummy.position.set(tp.x, tp.y - 0.16, tp.z);
        dummy.rotation.set(0, tp.rot, 0);
        dummy.scale.set(tp.s * 1.06, tp.s * (0.94 + (idx % 4) * 0.1), tp.s * 1.06);
        dummy.updateMatrix();
        bTrunkInst.setMatrixAt(idx, dummy.matrix);

        if (idx % 6 === 0) {
          tint.set('#a8ad52').lerp(new THREE.Color('#c9b258'), (idx % 3) / 2);
        } else {
          tint.set('#628a42').lerp(new THREE.Color('#88a856'), (idx % 5) / 4);
        }
        for (const c of cards) {
          c.setMatrixAt(idx, dummy.matrix);
          c.setColorAt(idx, tint);
        }
      });
      bTrunkInst.computeBoundingSphere();
      cards.forEach((c) => {
        c.computeBoundingSphere();
        this.worldGroup.add(c);
      });
      this.worldGroup.add(bTrunkInst);
    }

    // Realistic Crossed Alpha-Cutout Ground Bushes
    if (bushPositions.length > 0) {
      const bushMat = new THREE.MeshStandardMaterial({
        map: this.tex.bushFoliageTex,
        alphaTest: 0.4,
        side: THREE.DoubleSide,
        roughness: 0.9,
        metalness: 0.01,
      });
      const b1Geo = new THREE.PlaneGeometry(2.1, 1.55);
      b1Geo.translate(0, 0.65, 0);
      const b2Geo = b1Geo.clone().rotateY(Math.PI / 3);
      const b3Geo = b1Geo.clone().rotateY((Math.PI * 2) / 3);
      const b1 = new THREE.InstancedMesh(b1Geo, bushMat, bushPositions.length);
      const b2 = new THREE.InstancedMesh(b2Geo, bushMat, bushPositions.length);
      const b3 = new THREE.InstancedMesh(b3Geo, bushMat, bushPositions.length);
      b1.receiveShadow = true;
      b2.receiveShadow = true;
      b3.receiveShadow = true;
      bushPositions.forEach((bp, idx) => {
        dummy.position.set(bp.x, bp.y - 0.08, bp.z);
        dummy.rotation.set(0, bp.rot, 0);
        dummy.scale.set(bp.s * 1.12, bp.s * 0.95, bp.s * 1.12);
        dummy.updateMatrix();
        b1.setMatrixAt(idx, dummy.matrix);
        b2.setMatrixAt(idx, dummy.matrix);
        b3.setMatrixAt(idx, dummy.matrix);
        if (mapId === 'trenches') {
          tint.set('#6e6848').lerp(new THREE.Color('#8a7d58'), (idx % 4) / 3);
        } else {
          tint.set('#668044').lerp(new THREE.Color('#92a35a'), (idx % 5) / 4);
        }
        b1.setColorAt(idx, tint);
        b2.setColorAt(idx, tint);
        b3.setColorAt(idx, tint);
      });
      b1.computeBoundingSphere();
      b2.computeBoundingSphere();
      b3.computeBoundingSphere();
      this.worldGroup.add(b1, b2, b3);
    }

    if (rockPositions.length > 0) {
      const rockGeo = new THREE.DodecahedronGeometry(1.15, 0);
      const rockMat = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0.04 });
      const rockInst = new THREE.InstancedMesh(rockGeo, rockMat, rockPositions.length);
      rockInst.receiveShadow = true;
      rockPositions.forEach((rp, idx) => {
        dummy.position.set(rp.x, rp.y + 0.1, rp.z);
        dummy.rotation.set(rp.rot * 0.3, rp.rot, rp.rot * 0.2);
        dummy.scale.set(rp.s * 1.2, rp.s * 0.65, rp.s);
        dummy.updateMatrix();
        rockInst.setMatrixAt(idx, dummy.matrix);
        tint
          .set(mapId === 'trenches' ? '#6d665c' : '#8f8877')
          .lerp(new THREE.Color(mapId === 'trenches' ? '#857d70' : '#b0a894'), (idx % 5) / 4);
        rockInst.setColorAt(idx, tint);
      });
      rockInst.computeBoundingSphere();
      this.worldGroup.add(rockInst);
    }

    // Pre-compile shaders for GPU users
    if (!this.isSoftwareGl) {
      this.renderer.compile(this.scene, this.camera);
    }
  }

  private rebuildViewmodel(): void {
    if (this.viewmodel) {
      this.viewmodelRoot.remove(this.viewmodel.group);
      this.viewmodel.dispose();
      this.viewmodel = null;
    }
    const vm = buildWeaponViewmodel(this.weapon, this.opticId, this.suppressed, this.tex, this.youFaction);
    this.viewmodel = vm;
    this.viewmodelRoot.add(vm.group);
  }

  private bindEvents(): void {
    const dom = this.renderer.domElement;
    window.addEventListener('resize', this.onResize);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    window.addEventListener('mousemove', this.onMouseMove);
    dom.addEventListener('mousedown', this.onMouseDown);
    window.addEventListener('mouseup', this.onMouseUp);
    dom.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointermove', this.onPointerMove);
    window.addEventListener('pointerup', this.onPointerUp);
    dom.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('wheel', this.onWheel, { passive: true });
    window.addEventListener('deviceorientation', this.onDeviceOrientation);
  }

  private onResize = (): void => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = Math.max(1, this.container.clientHeight || window.innerHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.updatePixelRatio();
  };

  private updatePixelRatio(): void {
    const cap =
      this.isSoftwareGl || this.settings.quality === 'low'
        ? 1
        : this.settings.quality === 'medium'
        ? Math.min(window.devicePixelRatio, 1.2)
        : this.settings.quality === 'ultra'
        ? Math.min(window.devicePixelRatio, 1.75)
        : Math.min(window.devicePixelRatio, 1.45);
    this.renderer.setPixelRatio(cap);
  }

  public applySettings(s: GameSettings): void {
    const prevQ = this.settings.quality;
    this.settings = { ...s };
    this.gyroEnabled = s.gyroEnabled;
    this.touchSensitivity = s.lookSensitivity;
    this.updatePixelRatio();
    const isLow = s.quality === 'low' || this.isSoftwareGl;
    this.renderer.shadowMap.enabled = !this.isSoftwareGl && s.shadows;
    this.renderer.shadowMap.type =
      this.isSoftwareGl || s.quality === 'low' ? THREE.BasicShadowMap : THREE.PCFShadowMap;
    this.sunLight.castShadow = !this.isSoftwareGl && s.shadows;
    const shadowRes = this.isSoftwareGl ? 512 : isLow || s.quality === 'medium' ? 1024 : 1536;
    if (this.sunLight.shadow.mapSize.x !== shadowRes) {
      this.sunLight.shadow.mapSize.set(shadowRes, shadowRes);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    const sd = isLow || s.quality === 'medium' ? 110 : 165;
    this.sunLight.shadow.camera.left = -sd;
    this.sunLight.shadow.camera.right = sd;
    this.sunLight.shadow.camera.top = sd;
    this.sunLight.shadow.camera.bottom = -sd;
    this.sunLight.shadow.camera.updateProjectionMatrix();
    this.camera.far = isLow ? 950 : s.quality === 'medium' ? 1400 : 2200;
    this.camera.updateProjectionMatrix();
    this.scene.fog = new THREE.FogExp2(
      getMapConfig(this.mapId).fogColor,
      this.currentFogBase * s.fogDensity
    );
    soundEngine.muted = s.muted;
    soundEngine.masterVolume = s.masterVolume;
    soundEngine.sfxVolume = s.sfxVolume;
    soundEngine.uiVolume = s.uiVolume;
    if (!this.ads) {
      this.camera.fov = s.fov;
      this.camera.updateProjectionMatrix();
    }
    if (prevQ !== s.quality) {
      this.loadMap(this.mapId);
    }
  }

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
    this.callbacks.onPointerLockChange?.(this.pointerLocked);
    this.pushHud(true);
  };

  private onContextMenu = (e: MouseEvent): void => {
    if (this.active) e.preventDefault();
  };

  private onKeyDown = (e: KeyboardEvent): void => {
    if (!this.active) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    this.keys.add(e.code);

    if (e.code === 'KeyE') {
      if (this.nearAmmoBox && !this.drivingVehicleId) {
        this.resupplyAtAmmoBox();
      } else if (this.drivingVehicleId || this.nearVehicleId) {
        this.tryToggleVehicle();
      }
    }
    if (e.code === 'KeyH' && this.drivingVehicleId) this.honkHorn();
    if (e.code === 'KeyV' && this.drivingVehicleId) this.toggleVehicleCamera();
    if (e.code === 'KeyG' && !this.drivingVehicleId && !e.repeat) this.startGrenadeAim();
    if (e.code === 'KeyQ' && this.grenadeAiming) {
      const next = this.grenadePower < 0.55 ? 0.72 : this.grenadePower < 0.88 ? 1.0 : 0.36;
      this.setGrenadePower(next);
    }
    if (e.code === 'Escape' && this.grenadeAiming) this.cancelGrenadeAim();
    if (e.code === 'Digit4' && !this.drivingVehicleId) this.useHeal('bandage');
    if (e.code === 'Digit5' && !this.drivingVehicleId) this.useHeal('medkit');
    if (e.code === 'KeyR' && !this.drivingVehicleId) this.startReload();
    if (e.code === 'KeyF' && !this.drivingVehicleId) this.cycleFireMode();
    if (e.code === 'KeyC' && !this.drivingVehicleId) this.setStance(this.stance === 'crouch' ? 'stand' : 'crouch');
    if (e.code === 'KeyZ' && !this.drivingVehicleId) this.setStance(this.stance === 'prone' ? 'stand' : 'prone');
    if (e.code === 'BracketRight' || e.code === 'PageUp') this.adjustZero(1);
    if (e.code === 'BracketLeft' || e.code === 'PageDown') this.adjustZero(-1);
    if (e.code === 'ShiftLeft') this.holdingBreath = this.ads;
    if (e.code === 'Space' && !this.drivingVehicleId && this.grounded && this.alive) {
      if (this.stance !== 'stand') {
        this.stance = 'stand';
      } else {
        this.playerVelY = 5.4;
        this.grounded = false;
      }
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
    if (e.code === 'ShiftLeft') this.holdingBreath = false;
    if (e.code === 'KeyG' && this.grenadeAiming) this.releaseGrenadeThrow();
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.active || !this.grenadeAiming) return;
    this.adjustGrenadePower(e.deltaY < 0 ? 0.12 : -0.12);
  };

  private onMouseMove = (e: MouseEvent): void => {
    if (!this.active || !this.pointerLocked || !this.alive) return;
    const sens = this.getAimSensitivity() * 0.0021;
    const inv = this.settings.invertY ? -1 : 1;
    if (this.drivingVehicleId) {
      this.chaseCamYawOffset -= e.movementX * sens;
    } else {
      this.yaw -= e.movementX * sens;
      this.swayLagX = THREE.MathUtils.clamp(this.swayLagX + e.movementX * 0.0005, -0.055, 0.055);
      this.swayLagY = THREE.MathUtils.clamp(this.swayLagY + e.movementY * 0.0004, -0.04, 0.04);
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch - e.movementY * sens * inv, -1.42, 1.42);
  };

  // WORKS BOTH WITH AND WITHOUT POINTER LOCK (fixes "I can't shoot" in preview iframes!)
  private onMouseDown = (e: MouseEvent): void => {
    if (!this.active || !this.alive) return;
    soundEngine.unlock();
    if (this.grenadeAiming) {
      if (e.button === 0) this.releaseGrenadeThrow();
      else if (e.button === 2) this.cancelGrenadeAim();
      return;
    }
    if (e.button === 0) {
      this.setFiring(true);
    } else if (e.button === 2) {
      this.rightMouseHeld = true;
      if (this.settings.adsMode === 'hold') {
        this.setAds(true);
      } else {
        this.toggleAds();
      }
    }
  };

  private onMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.setFiring(false);
    } else if (e.button === 2) {
      this.rightMouseHeld = false;
      if (this.settings.adsMode === 'hold') {
        this.setAds(false);
      }
    }
  };

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.active || !this.alive || this.pointerLocked) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 2) return;
    this.dragPointerId = e.pointerId;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    this.dragMoved = false;
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.active || !this.alive || this.pointerLocked) return;
    if (this.dragPointerId !== e.pointerId) return;
    const dx = e.clientX - this.lastDragX;
    const dy = e.clientY - this.lastDragY;
    this.lastDragX = e.clientX;
    this.lastDragY = e.clientY;
    if (Math.hypot(dx, dy) > 1.5) this.dragMoved = true;
    const sens = this.getAimSensitivity() * 0.0046;
    const inv = this.settings.invertY ? -1 : 1;
    if (this.drivingVehicleId) {
      this.chaseCamYawOffset -= dx * sens;
    } else {
      this.yaw -= dx * sens;
      this.swayLagX = THREE.MathUtils.clamp(this.swayLagX + dx * 0.0007, -0.055, 0.055);
      this.swayLagY = THREE.MathUtils.clamp(this.swayLagY + dy * 0.0005, -0.04, 0.04);
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * inv, -1.42, 1.42);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.dragPointerId === e.pointerId) {
      this.dragPointerId = null;
      if (!this.dragMoved && this.rightMouseHeld) {
        // ignore right-click drag release
      }
    }
  };

  private lastGyroBeta: number | null = null;
  private lastGyroGamma: number | null = null;
  private onDeviceOrientation = (e: DeviceOrientationEvent): void => {
    if (!this.gyroEnabled || !this.active || !this.alive) return;
    if (e.beta === null || e.gamma === null) return;
    if (this.lastGyroBeta !== null && this.lastGyroGamma !== null) {
      const db = THREE.MathUtils.clamp(e.beta - this.lastGyroBeta, -5, 5);
      const dg = THREE.MathUtils.clamp(e.gamma - this.lastGyroGamma, -5, 5);
      const sens = this.getAimSensitivity() * 0.0075;
      const inv = this.settings.invertY ? -1 : 1;
      this.yaw -= dg * sens;
      this.pitch = THREE.MathUtils.clamp(this.pitch + db * sens * inv, -1.42, 1.42);
    }
    this.lastGyroBeta = e.beta;
    this.lastGyroGamma = e.gamma;
  };

  private getAimSensitivity(): number {
    if (!this.ads) return 1.0 * this.settings.lookSensitivity;
    const opt = OPTICS[this.opticId];
    return (1 / Math.max(1, opt.magnification * 0.72)) * this.settings.adsSensitivity;
  }

  // ==================== Public control API for React UI / Mobile Touch ====================

  public setActive(isActive: boolean): void {
    this.active = isActive;
    this.viewmodelRoot.visible = isActive && !this.drivingVehicleId;
    if (!isActive) {
      soundEngine.stopLoops();
      if (document.pointerLockElement === this.renderer.domElement) {
        document.exitPointerLock();
      }
    }
  }

  public requestPointerLock(): void {
    soundEngine.unlock();
    if (!this.active) return;
    try {
      this.renderer.domElement.requestPointerLock?.();
    } catch {
      // mobile browsers don't support pointer lock
    }
  }

  public setSessionInfo(youId: string, faction: FactionId, mode: GameMode): void {
    const changed = this.youFaction !== faction;
    this.youId = youId;
    this.youFaction = faction;
    this.mode = mode;
    if (changed) this.rebuildViewmodel();
  }

  public applySpawn(snap: PlayerSnapshot): void {
    if (this.drivingVehicleId) {
      this.drivingVehicleId = null;
      this.driveSpeed = 0;
      this.driveSteer = 0;
    }
    this.playerPos.set(snap.x, snap.y, snap.z);
    this.yaw = snap.yaw;
    this.pitch = snap.pitch;
    this.hp = snap.hp;
    this.alive = snap.alive;
    this.stance = snap.stance;
    this.playerVelY = 0;
    this.grounded = true;
    this.ammo = this.weapon.magSize;
    this.reserveAmmo = this.weapon.magSize * this.weapon.reserveMags;
    this.grenades = snap.grenades ?? 3;
    this.medkits = snap.medkits ?? 2;
    this.bandages = snap.bandages ?? 3;
    this.healingKind = null;
    this.healingTimer = 0;
    this.reloading = false;
    this.drawBlend = 1;
    this.pushHud(true);
  }

  public setLoadout(weaponId: string, opticId: OpticId, suppressed: boolean): void {
    const w = getWeapon(weaponId);
    this.weapon = w;
    this.opticId = w.allowedOptics.includes(opticId) ? opticId : w.defaultOptic;
    this.suppressed = w.canSuppress ? suppressed : false;
    this.fireMode = w.fireModes[w.fireModes.length - 1];
    this.zeroIdx = Math.min(w.zeroRanges.length - 1, w.zeroRanges.indexOf(200) >= 0 ? w.zeroRanges.indexOf(200) : 0);
    this.ammo = w.magSize;
    this.reserveAmmo = w.magSize * w.reserveMags;
    this.reloading = false;
    this.reloadTimer = 0;
    this.drawBlend = 1;
    this.rebuildViewmodel();
    this.pushHud(true);
  }

  public setCapturePoints(list: CapturePointSnapshot[]): void {
    for (const cp of list) {
      const vis = this.capturePointVisuals.get(cp.id);
      if (!vis) continue;
      vis.snap = { ...cp };
      const col = cp.contesting
        ? '#f2b84b'
        : cp.owner
        ? FACTION_META[cp.owner].color
        : cp.capturingFaction && cp.progress > 5
        ? FACTION_META[cp.capturingFaction].color
        : '#d5d2c5';
      (vis.flag.material as THREE.MeshStandardMaterial).color.set(col);
      (vis.ring.material as THREE.MeshBasicMaterial).color.set(col);
      const frac = cp.owner ? Math.max(0.55, cp.progress / 100) : (cp.progress / 100) * 0.85;
      vis.flag.position.y = 3.2 + frac * 8.6;
    }
  }

  public setVehicles(list: VehicleSnapshot[]): void {
    const seen = new Set<string>();
    for (const vs of list) {
      seen.add(vs.id);
      let va = this.vehicles.get(vs.id);
      if (!va) {
        const rig = buildVehicleRig(vs, this.tex);
        rig.root.position.set(vs.x, vs.y, vs.z);
        rig.root.rotation.order = 'YXZ';
        rig.root.rotation.set(vs.pitch, vs.yaw, vs.roll);
        this.scene.add(rig.root);
        va = {
          snap: { ...vs },
          rig,
          targetPos: new THREE.Vector3(vs.x, vs.y, vs.z),
          targetYaw: vs.yaw,
          targetPitch: vs.pitch,
          targetRoll: vs.roll,
          fxTimer: 0,
        };
        rig.setDamagedState(vs.hp / Math.max(1, vs.maxHp), Boolean(vs.destroyed));
        this.vehicles.set(vs.id, va);
      } else {
        va.snap = { ...vs };
        va.rig.setDamagedState(vs.hp / Math.max(1, vs.maxHp), Boolean(vs.destroyed));
        if (vs.destroyed && this.drivingVehicleId === vs.id) {
          this.drivingVehicleId = null;
          this.driveSpeed = 0;
          soundEngine.updateEngine(0, false, false);
        }
        if (vs.id !== this.drivingVehicleId) {
          va.targetPos.set(vs.x, vs.y, vs.z);
          va.targetYaw = vs.yaw;
          va.targetPitch = vs.pitch;
          va.targetRoll = vs.roll;
        }
      }
    }
    for (const [id, va] of this.vehicles) {
      if (!seen.has(id)) {
        this.scene.remove(va.rig.root);
        va.rig.dispose();
        this.vehicles.delete(id);
        if (this.drivingVehicleId === id) this.drivingVehicleId = null;
      }
    }
  }

  public tryToggleVehicle(): void {
    if (!this.alive) return;
    soundEngine.unlock();
    if (this.drivingVehicleId) {
      const va = this.vehicles.get(this.drivingVehicleId);
      const exitDist =
        va?.snap.kind === 'tank' ? 4.3 : va?.snap.kind === 'apc' || va?.snap.kind === 'truck' ? 3.9 : 3.5;
      const exitX = va ? va.rig.root.position.x + Math.cos(va.rig.root.rotation.y) * exitDist : this.playerPos.x;
      const exitZ = va ? va.rig.root.position.z - Math.sin(va.rig.root.rotation.y) * exitDist : this.playerPos.z;
      const res = resolveObstacleCollision(exitX, exitZ, 0.5, this.mapId);
      const exitY = groundHeightAt(res.x, res.z, this.mapId);
      this.playerPos.set(res.x, exitY, res.z);
      if (va) this.yaw = va.rig.root.rotation.y;
      this.drivingVehicleId = null;
      this.driveSpeed = 0;
      this.driveSteer = 0;
      this.chaseCamYawOffset = 0;
      this.drawBlend = 1;
      soundEngine.playVehicleDoor();
      soundEngine.updateEngine(0, false, false);
      this.callbacks.onVehicleExit?.({ x: res.x, y: exitY, z: res.z });
      this.pushHud(true);
      return;
    }

    if (this.nearVehicleId) {
      const va = this.vehicles.get(this.nearVehicleId);
      if (va && !va.snap.destroyed && (!va.snap.driverId || va.snap.driverId === this.youId)) {
        this.drivingVehicleId = va.snap.id;
        this.ads = false;
        this.firingHeld = false;
        this.driveSpeed = 0;
        this.driveSteer = 0;
        this.chaseCamYawOffset = 0;
        this.pitch = 0;
        soundEngine.playVehicleDoor();
        this.callbacks.onVehicleEnter?.(va.snap.id);
        this.pushHud(true);
      }
    }
  }

  public toggleVehicleCamera(): void {
    if (!this.drivingVehicleId) return;
    this.vehicleFirstPerson = !this.vehicleFirstPerson;
    this.chaseCamYawOffset = 0;
    this.pitch = 0;
    this.pushHud(true);
  }

  public honkHorn(): void {
    if (!this.drivingVehicleId) return;
    soundEngine.unlock();
    soundEngine.playHorn();
  }

  public setInventory(grenades: number, medkits: number, bandages: number, hp?: number): void {
    this.grenades = grenades;
    this.medkits = medkits;
    this.bandages = bandages;
    if (typeof hp === 'number') this.hp = hp;
    this.pushHud(true);
  }

  public useHeal(kind: 'bandage' | 'medkit'): void {
    if (!this.alive || this.drivingVehicleId || this.healingKind || this.hp >= 100) return;
    if (kind === 'bandage' && this.bandages <= 0) return;
    if (kind === 'medkit' && this.medkits <= 0) return;
    soundEngine.unlock();
    this.healingKind = kind;
    this.healingDuration = kind === 'medkit' ? 2.3 : 1.15;
    this.healingTimer = this.healingDuration;
    this.ads = false;
    this.firingHeld = false;
    soundEngine.playHeal(kind);
    this.pushHud(true);
  }

  public resupplyAtAmmoBox(): void {
    if (!this.alive || this.drivingVehicleId || !this.nearAmmoBox) return;
    soundEngine.unlock();
    this.reserveAmmo = this.weapon.magSize * this.weapon.reserveMags;
    this.grenades = 3;
    this.medkits = 2;
    this.bandages = 3;
    soundEngine.playAmmoResupply();
    this.callbacks.onResupplyAmmo?.();
    this.pushHud(true);
  }

  private computeGrenadeThrow(power: number): { origin: THREE.Vector3; velocity: THREE.Vector3 } {
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion).normalize();
    const origin = this.camera.position.clone().addScaledVector(forward, 0.72);
    origin.y -= 0.08;
    const speed = 8.0 + power * 21.0; // close ~15 m/s, mid ~22 m/s, far ~29 m/s
    const upBoost = 1.9 + power * 5.2;
    const velocity = forward.multiplyScalar(speed).add(new THREE.Vector3(0, upBoost, 0));
    return { origin, velocity };
  }

  public startGrenadeAim(): void {
    if (!this.alive || this.drivingVehicleId || this.grenades <= 0 || this.grenadeThrowAnim > 0) return;
    soundEngine.unlock();
    this.grenadeAiming = true;
    this.firingHeld = false;
    this.updateGrenadeArc();
    this.pushHud(true);
  }

  public setGrenadePower(power: number): void {
    this.grenadePower = THREE.MathUtils.clamp(power, 0.32, 1.0);
    if (this.grenadeAiming) this.updateGrenadeArc();
    this.pushHud(true);
  }

  public adjustGrenadePower(delta: number): void {
    this.setGrenadePower(this.grenadePower + delta);
  }

  public cancelGrenadeAim(): void {
    if (!this.grenadeAiming) return;
    this.grenadeAiming = false;
    if (this.grenadeArcLine) this.grenadeArcLine.visible = false;
    if (this.grenadeLandRing) this.grenadeLandRing.visible = false;
    this.pushHud(true);
  }

  public releaseGrenadeThrow(): void {
    if (!this.alive || this.drivingVehicleId || this.grenades <= 0 || this.grenadeThrowAnim > 0) {
      this.cancelGrenadeAim();
      return;
    }
    this.grenadeAiming = false;
    if (this.grenadeArcLine) this.grenadeArcLine.visible = false;
    if (this.grenadeLandRing) this.grenadeLandRing.visible = false;
    soundEngine.unlock();
    this.grenades -= 1;
    this.grenadeThrowAnim = 0.42;
    soundEngine.playGrenadePin();
    const { origin, velocity } = this.computeGrenadeThrow(this.grenadePower);
    const grenadeId = `g_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    this.spawnGrenadeEntity(grenadeId, true, origin, velocity);
    this.callbacks.onThrowGrenade?.({
      grenadeId,
      origin: { x: origin.x, y: origin.y, z: origin.z },
      velocity: { x: velocity.x, y: velocity.y, z: velocity.z },
    });
    this.pushHud(true);
  }

  public throwGrenade(): void {
    this.releaseGrenadeThrow();
  }

  private updateGrenadeArc(): void {
    if (!this.grenadeArcLine || !this.grenadeLandRing) return;
    if (!this.grenadeAiming || !this.alive || this.drivingVehicleId || this.grenades <= 0) {
      this.grenadeArcLine.visible = false;
      this.grenadeLandRing.visible = false;
      return;
    }
    const { origin, velocity } = this.computeGrenadeThrow(this.grenadePower);
    const attr = this.grenadeArcLine.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p = origin.clone();
    const v = velocity.clone();
    const stepDt = 0.085;
    let landed = false;
    let landX = p.x;
    let landY = p.y;
    let landZ = p.z;
    for (let i = 0; i < 28; i++) {
      attr.setXYZ(i, p.x, p.y, p.z);
      if (!landed) {
        v.y -= 15.8 * stepDt;
        p.addScaledVector(v, stepDt);
        const gy = groundHeightAt(p.x, p.z, this.mapId) + 0.1;
        if (p.y <= gy) {
          landed = true;
          landX = p.x;
          landY = gy + 0.06;
          landZ = p.z;
          p.set(landX, landY, landZ);
        } else {
          landX = p.x;
          landY = gy + 0.06;
          landZ = p.z;
        }
      }
    }
    attr.needsUpdate = true;
    this.grenadeArcLine.visible = true;
    this.grenadeLandRing.position.set(landX, landY, landZ);
    const sc = 0.8 + this.grenadePower * 0.55;
    this.grenadeLandRing.scale.set(sc, sc, 1);
    this.grenadeLandRing.visible = true;
  }

  public spawnRemoteGrenade(grenadeId: string, origin: Vec3, velocity: Vec3): void {
    soundEngine.playGrenadePin();
    this.spawnGrenadeEntity(
      grenadeId,
      false,
      new THREE.Vector3(origin.x, origin.y, origin.z),
      new THREE.Vector3(velocity.x, velocity.y, velocity.z)
    );
  }

  private spawnGrenadeEntity(id: string, isLocal: boolean, origin: THREE.Vector3, vel: THREE.Vector3): void {
    const mat = new THREE.MeshStandardMaterial({ color: 0x3b4d2e, roughness: 0.65, metalness: 0.4 });
    const mesh = new THREE.Mesh(this.sharedGrenadeGeo, mat);
    mesh.scale.set(0.95, 1.15, 0.95);
    mesh.position.copy(origin);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.grenadesList.push({
      id,
      isLocal,
      mesh,
      pos: origin.clone(),
      vel: vel.clone(),
      rotVel: new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 14),
      fuseLeft: FRAG_GRENADE_DEF.fuseSec,
      bounces: 0,
    });
  }

  public handleVehicleDestroyed(vehicleId: string, pos: Vec3): void {
    const va = this.vehicles.get(vehicleId);
    if (va) {
      va.snap.destroyed = true;
      va.snap.hp = 0;
      va.rig.setDamagedState(0, true);
    }
    if (this.drivingVehicleId === vehicleId) {
      this.drivingVehicleId = null;
      this.driveSpeed = 0;
      soundEngine.updateEngine(0, false, false);
    }
    const p = new THREE.Vector3(pos.x, pos.y, pos.z);
    const dist = p.distanceTo(this.camera.position);
    soundEngine.playVehicleExplode(dist);
    this.lastExplosionPos = p.clone();
    this.lastExplosionTime = this.totalTime;
    if (dist < 65) {
      this.shakeAmp = Math.min(0.22, this.shakeAmp + (1 - dist / 65) * 0.2);
    }
    this.spawnImpactParticles(p, '#ff7722', 18, 16, 1.0);
    this.spawnImpactParticles(p, '#ffd066', 10, 12, 0.65);
    this.spawnImpactParticles(p, '#2c2925', 14, 9, 1.65);
    this.spawnGlassShards(new THREE.Vector3(pos.x, pos.y + 1.5, pos.z));
    this.pushHud(true);
  }

  public setJoystick(x: number, y: number): void {
    this.joyX = THREE.MathUtils.clamp(x, -1, 1);
    this.joyY = THREE.MathUtils.clamp(y, -1, 1);
  }

  public applyTouchLook(dx: number, dy: number): void {
    if (!this.active || !this.alive) return;
    soundEngine.unlock();
    const sens = this.getAimSensitivity() * 0.0046;
    const inv = this.settings.invertY ? -1 : 1;
    if (this.drivingVehicleId) {
      this.chaseCamYawOffset -= dx * sens;
    } else {
      this.yaw -= dx * sens;
      this.swayLagX = THREE.MathUtils.clamp(this.swayLagX + dx * 0.0007, -0.055, 0.055);
      this.swayLagY = THREE.MathUtils.clamp(this.swayLagY + dy * 0.0005, -0.04, 0.04);
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch - dy * sens * inv, -1.42, 1.42);
  }

  public setTouchSensitivity(v: number): void {
    this.touchSensitivity = THREE.MathUtils.clamp(v, 0.35, 2.5);
  }

  public setGyroEnabled(enabled: boolean): void {
    this.gyroEnabled = enabled;
    this.lastGyroBeta = null;
    this.lastGyroGamma = null;
  }

  public setFiring(held: boolean): void {
    this.firingHeld = held;
    if (held && this.alive) {
      soundEngine.unlock();
      if (this.fireMode === 'SEMI') {
        this.tryFireShot();
        this.firingHeld = false;
      } else if (this.fireMode === 'BURST') {
        if (this.burstRemaining <= 0) this.burstRemaining = 2;
      }
    }
  }

  public toggleAds(): void {
    this.ads = !this.ads;
    if (!this.ads) this.holdingBreath = false;
    this.pushHud(true);
  }

  public setAds(v: boolean): void {
    this.ads = v;
    if (!v) this.holdingBreath = false;
    this.pushHud(true);
  }

  public setHoldingBreath(v: boolean): void {
    this.holdingBreath = v && this.ads;
    this.pushHud(true);
  }

  public cycleStance(): void {
    const order: Stance[] = ['stand', 'crouch', 'prone'];
    const idx = (order.indexOf(this.stance) + 1) % order.length;
    this.stance = order[idx];
    this.pushHud(true);
  }

  public setStance(s: Stance): void {
    this.stance = s;
    this.pushHud(true);
  }

  public cycleFireMode(): void {
    const modes = this.weapon.fireModes;
    if (modes.length <= 1) return;
    const idx = (modes.indexOf(this.fireMode) + 1) % modes.length;
    this.fireMode = modes[idx];
    soundEngine.playReloadClick();
    this.pushHud(true);
  }

  public adjustZero(delta: number): void {
    this.zeroIdx = THREE.MathUtils.clamp(this.zeroIdx + delta, 0, this.weapon.zeroRanges.length - 1);
    soundEngine.playReloadClick();
    this.pushHud(true);
  }

  public startReload(): void {
    if (this.reloading || this.drivingVehicleId || this.ammo >= this.weapon.magSize || this.reserveAmmo <= 0) return;
    this.reloading = true;
    this.reloadTimer = this.weapon.reloadTime;
    this.reloadMagOutPlayed = false;
    this.reloadMagInPlayed = false;
    this.reloadBoltPlayed = false;
    soundEngine.playReloadStage('magOut');
    this.reloadMagOutPlayed = true;
    this.pushHud(true);
  }

  public setWind(w: WindState): void {
    this.wind = w;
  }

  public setRemotePlayers(list: PlayerSnapshot[]): void {
    const aliveIds = new Set<string>();
    for (const snap of list) {
      if (snap.id === this.youId) {
        this.hp = snap.hp;
        this.alive = snap.alive;
        continue;
      }
      aliveIds.add(snap.id);
      let actor = this.remotes.get(snap.id);
      const isEnemy =
        this.mode === 'ffa' || (this.mode === 'tdm' && snap.faction !== this.youFaction);
      const showTag =
        this.mode === 'range' || !isEnemy || this.settings.showEnemyMarkers;
      const hpRatio = snap.hp / Math.max(1, snap.maxHp || 100);
      if (!actor) {
        const rig = buildSoldierModel(snap.id, snap.faction, snap.callsign, this.tex);
        rig.root.position.set(snap.x, snap.y, snap.z);
        rig.root.rotation.y = snap.yaw;
        rig.setFaction(snap.faction, snap.callsign, showTag, isEnemy, hpRatio);
        this.scene.add(rig.root);
        actor = {
          snapshot: snap,
          targetPos: new THREE.Vector3(snap.x, snap.y, snap.z),
          targetYaw: snap.yaw,
          targetPitch: snap.pitch,
          rig,
          walkPhase: Math.random() * 10,
        };
        this.remotes.set(snap.id, actor);
      } else {
        const wasAlive = actor.snapshot.alive;
        actor.snapshot = snap;
        actor.targetPos.set(snap.x, snap.y, snap.z);
        actor.targetYaw = snap.yaw;
        actor.targetPitch = snap.pitch;
        actor.rig.setFaction(snap.faction, snap.callsign, showTag, isEnemy, hpRatio);
        // Spawn articulated Ragdoll corpse when enemy/ally is eliminated!
        if (wasAlive && !snap.alive) {
          this.spawnRagdollFromActor(actor);
        }
      }
      actor.rig.root.visible = snap.alive && !snap.vehicleId;
      actor.rig.setStance(snap.stance);
    }

    for (const [id, actor] of this.remotes) {
      if (!aliveIds.has(id)) {
        this.scene.remove(actor.rig.root);
        actor.rig.dispose();
        this.remotes.delete(id);
      }
    }
  }

  public spawnRemoteShot(
    shooterId: string,
    shotId: string,
    origin: Vec3,
    velocity: Vec3,
    weaponId: string,
    suppressed: boolean,
    isTracer: boolean
  ): void {
    if (shooterId === this.youId) return;
    const w = getWeapon(weaponId);
    const orig = new THREE.Vector3(origin.x, origin.y, origin.z);
    const vel = new THREE.Vector3(velocity.x, velocity.y, velocity.z);
    const dist = orig.distanceTo(this.camera.position);
    soundEngine.playGunshot(w, suppressed, dist);
    this.createProjectile(shotId, shooterId, false, w, suppressed, orig, vel, isTracer);
  }

  public notifyHitConfirmed(hit: HitConfirmation): void {
    this.hitToast = hit;
    this.hitToastUntil = this.totalTime + 3.4;
    this.hitmarkerKind = hit.killed ? 'kill' : hit.zone === 'head' ? 'head' : 'normal';
    this.hitmarkerSeq++;
    soundEngine.playHitmarker(hit.zone === 'head' || hit.killed);
    this.pushHud(true);
  }

  public notifyDamaged(fromPos: Vec3, hp: number): void {
    this.hp = hp;
    this.damageFlashSeq++;
    const dx = fromPos.x - this.playerPos.x;
    const dz = fromPos.z - this.playerPos.z;
    const worldAngle = Math.atan2(-dx, -dz);
    this.damageAngleRad = worldAngle - this.yaw;
    this.shakeAmp = Math.min(0.08, this.shakeAmp + 0.035);
    this.pushHud(true);
  }

  public spawnExplosion(pos: Vec3, radius: number): void {
    const p = new THREE.Vector3(pos.x, pos.y, pos.z);
    this.lastExplosionPos = p.clone();
    this.lastExplosionTime = this.totalTime;
    const dist = p.distanceTo(this.camera.position);
    soundEngine.playExplosion(dist);
    if (dist < radius * 4) {
      this.shakeAmp = Math.min(0.16, this.shakeAmp + (1 - dist / (radius * 4)) * 0.14);
    }
    this.spawnImpactParticles(p, '#ff8f3a', 16, 12, 0.9);
    this.spawnImpactParticles(p, '#4a453d', 14, 7, 1.45);
  }

  private spawnRagdollFromActor(actor: RemoteActor): void {
    // Limit active corpses for smooth mobile performance
    if (this.ragdolls.length >= 10) {
      const old = this.ragdolls.shift()!;
      this.scene.remove(old.root);
      old.dispose();
    }
    const cloneRig = buildSoldierModel(
      `rag_${Date.now()}`,
      actor.snapshot.faction,
      actor.snapshot.callsign,
      this.tex
    );
    cloneRig.nameTag.visible = false;
    cloneRig.muzzleFlash.visible = false;
    cloneRig.root.position.copy(actor.rig.root.position);
    cloneRig.root.rotation.copy(actor.rig.root.rotation);
    cloneRig.bodyGroup.position.set(0, 0, 0);
    cloneRig.bodyGroup.rotation.set(0, 0, 0);
    this.scene.add(cloneRig.root);

    // Impulse away from recent explosion if close, else away from shooter
    const originPos =
      this.lastExplosionPos && this.totalTime - this.lastExplosionTime < 1.2 &&
      this.lastExplosionPos.distanceTo(cloneRig.root.position) < 22
        ? this.lastExplosionPos
        : this.playerPos;
    const pushDir = cloneRig.root.position.clone().sub(originPos);
    const isBlast = originPos === this.lastExplosionPos;
    pushDir.y = 0;
    if (pushDir.lengthSq() < 0.01) pushDir.set(Math.random() - 0.5, 0, Math.random() - 0.5);
    pushDir.normalize();
    const power = isBlast ? 10 + Math.random() * 5 : 4.2 + Math.random() * 2.2;

    this.ragdolls.push({
      root: cloneRig.root,
      bodyGroup: cloneRig.bodyGroup,
      headGroup: cloneRig.headGroup,
      leftLeg: cloneRig.leftLeg,
      rightLeg: cloneRig.rightLeg,
      leftArm: cloneRig.leftArm,
      rightArm: cloneRig.rightArm,
      gunGroup: cloneRig.gunGroup,
      vel: new THREE.Vector3(pushDir.x * power, isBlast ? 7.5 + Math.random() * 3.5 : 2.6 + Math.random() * 1.4, pushDir.z * power),
      angVel: new THREE.Vector3((Math.random() > 0.5 ? 1 : -1) * (3.5 + Math.random() * 3.5), (Math.random() - 0.5) * 4, (Math.random() - 0.5) * 4.5),
      limbSpin: [(Math.random() - 0.5) * 5, (Math.random() - 0.5) * 5, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6],
      age: 0,
      maxAge: 8.5,
      settled: false,
      dispose: cloneRig.dispose,
    });
  }

  // ==================== Ballistics firing & simulation ====================

  private tryFireShot(): void {
    if (!this.alive || this.drivingVehicleId || this.reloading || this.shotCooldown > 0) return;
    if (this.ammo <= 0) {
      this.startReload();
      return;
    }

    const w = this.weapon;
    this.ammo -= 1;
    this.shotsFiredCount += 1;
    this.shotCooldown = 60 / w.rpm;
    this.muzzleFlashTimer = 0.048;
    this.muzzleLight.intensity = this.suppressed ? 0.9 : 4.2;
    this.recoilKickZ = Math.min(0.11, 0.035 + w.recoilPitch * 1.55);

    // Compute exact zeroing elevation so bullet hits crosshairs at selected zero range
    const zeroRange = w.zeroRanges[this.zeroIdx] ?? 200;
    const zeroAngle = computeZeroAngleRad(w, zeroRange, this.suppressed);

    const eyePos = this.camera.position.clone();
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion);

    // Slight mechanical spread scaled by ADS & stance
    const stanceSpread = this.stance === 'prone' ? 0.35 : this.stance === 'crouch' ? 0.65 : 1.0;
    const adsSpread = this.ads ? 0.18 : 1.35;
    const spreadRad = w.recoilYaw * stanceSpread * adsSpread * 0.45;
    const sx = (Math.random() - 0.5) * spreadRad;
    const sy = (Math.random() - 0.5) * spreadRad;

    const launchDir = forward
      .clone()
      .addScaledVector(right, sx)
      .addScaledVector(up, zeroAngle + sy)
      .normalize();

    const speed = this.suppressed ? w.muzzleVelocity * 0.96 : w.muzzleVelocity;
    const velocity = launchDir.multiplyScalar(speed);
    const origin = eyePos.clone().addScaledVector(forward, 0.65).addScaledVector(up, -0.055);
    const isTracer = this.shotsFiredCount % w.tracerEvery === 0 || w.isExplosive === true;
    const shotId = `s_${Date.now().toString(36)}_${this.shotsFiredCount}`;

    soundEngine.playGunshot(w, this.suppressed, 0);
    this.createProjectile(shotId, this.youId, true, w, this.suppressed, origin, velocity, isTracer);

    // Apply physical recoil climb
    const recoilMult = this.stance === 'prone' ? 0.42 : this.stance === 'crouch' ? 0.72 : 1.0;
    this.recoilPitchVel += w.recoilPitch * recoilMult;
    this.yaw += (Math.random() - 0.5) * w.recoilYaw * recoilMult;
    this.shakeAmp = Math.min(0.05, this.shakeAmp + w.recoilPitch * 0.45);

    this.callbacks.onFireShot({
      shotId,
      origin: { x: origin.x, y: origin.y, z: origin.z },
      velocity: { x: velocity.x, y: velocity.y, z: velocity.z },
      weaponId: w.id,
      suppressed: this.suppressed,
      zeroRange,
      isTracer,
    });

    if (this.ammo === 0 && this.reserveAmmo > 0) {
      this.startReload();
    }
    this.pushHud(true);
  }

  private createProjectile(
    id: string,
    ownerId: string,
    isLocal: boolean,
    weapon: WeaponDef,
    suppressed: boolean,
    origin: THREE.Vector3,
    vel: THREE.Vector3,
    isTracer: boolean
  ): void {
    let mesh: THREE.Mesh | null = null;
    if (isTracer || weapon.isExplosive) {
      const mat = new THREE.MeshBasicMaterial({
        color: weapon.tracerColor,
        transparent: true,
        opacity: weapon.isExplosive ? 1.0 : 0.92,
      });
      mesh = new THREE.Mesh(weapon.isExplosive ? this.sharedRocketGeo : this.sharedTracerGeo, mat);
      mesh.position.copy(origin);
      this.scene.add(mesh);
    }

    const flatDir = new THREE.Vector3(vel.x, 0, vel.z).normalize();
    this.projectiles.push({
      id,
      ownerId,
      isLocal,
      weapon,
      suppressed,
      pos: origin.clone(),
      prevPos: origin.clone(),
      vel: vel.clone(),
      origin: origin.clone(),
      startDirFlat: flatDir,
      age: 0,
      maxAge: weapon.isExplosive ? 4.5 : 3.2,
      isTracer,
      mesh,
      cracked: isLocal,
    });
  }

  private spawnImpactParticles(
    pos: THREE.Vector3,
    colorHex: string,
    count: number,
    speed: number,
    maxAge: number
  ): void {
    const MAX_PARTICLES = this.settings.quality === 'low' ? 28 : this.settings.quality === 'medium' ? 48 : 72;
    for (let i = 0; i < count; i++) {
      while (this.particles.length >= MAX_PARTICLES) {
        const old = this.particles.shift()!;
        this.scene.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.sharedParticleGeo, mat);
      mesh.position.copy(pos);
      const s = 0.4 + Math.random() * 0.9;
      mesh.scale.setScalar(s);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * speed,
          Math.random() * speed * 0.8 + 1.5,
          (Math.random() - 0.5) * speed
        ),
        age: 0,
        maxAge: maxAge * (0.65 + Math.random() * 0.55),
        scaleGrow: 2.2,
      });
    }
  }

  private spawnGlassShards(pos: THREE.Vector3): void {
    const MAX_PARTICLES = this.settings.quality === 'low' ? 28 : this.settings.quality === 'medium' ? 48 : 72;
    const count = this.settings.quality === 'low' ? 7 : 11;
    for (let i = 0; i < count; i++) {
      while (this.particles.length >= MAX_PARTICLES) {
        const old = this.particles.shift()!;
        this.scene.remove(old.mesh);
        (old.mesh.material as THREE.Material).dispose();
      }
      const mat = new THREE.MeshBasicMaterial({
        color: i % 3 === 0 ? '#eef7fc' : '#a9d2ea',
        transparent: true,
        opacity: 0.9,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(this.sharedGlassShardGeo, mat);
      mesh.position.copy(pos);
      const s = 0.55 + Math.random() * 0.95;
      mesh.scale.set(s, 1, s * (0.7 + Math.random() * 0.7));
      mesh.rotation.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      this.scene.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 6.5,
          Math.random() * 4.2 + 0.8,
          (Math.random() - 0.5) * 6.5
        ),
        age: 0,
        maxAge: 0.65 + Math.random() * 0.65,
        scaleGrow: -0.35,
        spin: new THREE.Vector3(
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18
        ),
      });
    }
  }

  private stepProjectiles(dt: number): void {
    const subSteps = 3;
    const subDt = dt / subSteps;

    // Gather remote player hitboxes & environment targets once per frame (avoid GC churn)
    const playerHitMeshes: THREE.Object3D[] = [];
    for (const actor of this.remotes.values()) {
      if (actor.snapshot.alive) {
        for (const hm of actor.rig.hitMeshes) playerHitMeshes.push(hm);
      }
    }
    const envTargets: THREE.Object3D[] = [];
    for (const va of this.vehicles.values()) {
      if (!va.snap.destroyed && va.snap.id !== this.drivingVehicleId) {
        envTargets.push(va.rig.bodyGroup);
      }
    }
    for (const r of this.rangeTargets) envTargets.push(r.plate);
    for (const o of this.obstacleMeshes) envTargets.push(o);

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      let removed = false;

      for (let s = 0; s < subSteps && !removed; s++) {
        pr.prevPos.copy(pr.pos);
        const drag = pr.suppressed ? pr.weapon.airFriction * 0.92 : pr.weapon.airFriction;
        stepProjectile(pr.pos, pr.vel, drag, pr.weapon.gravityScale, this.wind, subDt);
        pr.age += subDt;

        // Supersonic bullet whiz/crack when hostile round flies near player
        if (!pr.cracked && pr.pos.distanceToSquared(this.camera.position) < 28) {
          pr.cracked = true;
          soundEngine.playSupersonicCrack();
        }

        // Rocket smoke trail
        if (pr.weapon.isExplosive && Math.random() < 0.45) {
          this.spawnImpactParticles(pr.pos, '#d9d3c5', 1, 1.2, 0.55);
        }

        // Segment raycast check
        _vecA.subVectors(pr.pos, pr.prevPos);
        const segLen = _vecA.length();
        if (segLen > 0.001) {
          _vecB.copy(_vecA).divideScalar(segLen);
          _raycaster.set(pr.prevPos, _vecB);
          _raycaster.near = 0;
          _raycaster.far = segLen + 0.15;

          // 1. Check hits against players (local projectiles only report to authoritative server)
          if (pr.isLocal && playerHitMeshes.length > 0) {
            const pHits = _raycaster.intersectObjects(playerHitMeshes, false);
            if (pHits.length > 0) {
              const hit = pHits[0];
              const targetId = hit.object.userData.targetId as string;
              const zone = (hit.object.userData.zone as 'head' | 'torso' | 'limb') || 'torso';
              const dist = hit.point.distanceTo(pr.origin);
              const flatDelta = _vecC.subVectors(hit.point, pr.origin);
              const forwardDist = Math.max(0, flatDelta.x * pr.startDirFlat.x + flatDelta.z * pr.startDirFlat.z);
              const rightVecX = -pr.startDirFlat.z;
              const rightVecZ = pr.startDirFlat.x;
              const drift = flatDelta.x * rightVecX + flatDelta.z * rightVecZ;
              const dropMeters = Math.max(0, 0.5 * 9.81 * pr.weapon.gravityScale * pr.age * pr.age);
              const speedNow = pr.vel.length();
              const dmg = computeDamageAtVelocity(pr.weapon, speedNow, zone, pr.suppressed);

              if (pr.weapon.isExplosive) {
                this.spawnExplosion({ x: hit.point.x, y: hit.point.y, z: hit.point.z }, pr.weapon.blastRadius ?? 11);
                this.callbacks.onReportExplosion({
                  shotId: pr.id,
                  weaponId: pr.weapon.id,
                  pos: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
                  radius: pr.weapon.blastRadius ?? 11,
                });
              } else {
                this.spawnImpactParticles(hit.point, '#b84232', 4, 3.5, 0.35);
                this.callbacks.onReportHit({
                  shotId: pr.id,
                  targetId,
                  weaponId: pr.weapon.id,
                  distance: forwardDist || dist,
                  dropMeters,
                  driftMeters: drift,
                  zone,
                  hitPos: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
                  damage: dmg,
                });
              }
              removed = true;
              break;
            }
          }

          // 2. Check drivable vehicles, shatterable glass, range steel targets & obstacles
          const envHits = _raycaster.intersectObjects(envTargets, true);
          for (const hit of envHits) {
            if (!hit.object.visible) continue;
            if (pr.weapon.isExplosive && pr.isLocal) {
              this.spawnExplosion({ x: hit.point.x, y: hit.point.y, z: hit.point.z }, pr.weapon.blastRadius ?? 11);
              this.callbacks.onReportExplosion({
                shotId: pr.id,
                weaponId: pr.weapon.id,
                pos: { x: hit.point.x, y: hit.point.y, z: hit.point.z },
                radius: pr.weapon.blastRadius ?? 11,
              });
              removed = true;
              break;
            }
            if (hit.object.userData.targetType === 'vehicle_glass') {
              const vehId = hit.object.userData.vehicleId as string;
              const glassIdx = hit.object.userData.glassIdx as number;
              const va = vehId ? this.vehicles.get(vehId) : undefined;
              if (va && va.rig.shatterGlass(glassIdx)) {
                const dist = hit.point.distanceTo(this.camera.position);
                soundEngine.playGlassShatter(dist);
                this.spawnGlassShards(hit.point);
                if (pr.isLocal && vehId) {
                  this.callbacks.onReportVehicleDamage?.({
                    vehicleId: vehId,
                    damage: 10,
                    weaponId: pr.weapon.id,
                  });
                  this.hitmarkerKind = 'normal';
                  this.hitmarkerSeq++;
                }
              }
              continue; // bullet passes through shattered glass
            }
            if (hit.object.userData.targetType === 'vehicle') {
              const vehId = hit.object.userData.vehicleId as string;
              this.spawnImpactParticles(hit.point, '#ffd27a', 4, 6, 0.25);
              if (pr.isLocal && vehId) {
                const dmg = computeDamageAtVelocity(pr.weapon, pr.vel.length(), 'torso', pr.suppressed);
                this.callbacks.onReportVehicleDamage?.({
                  vehicleId: vehId,
                  damage: Math.max(8, Math.round(dmg * 0.9)),
                  weaponId: pr.weapon.id,
                });
                this.hitmarkerKind = 'normal';
                this.hitmarkerSeq++;
              }
            } else if (hit.object.userData.targetType === 'range_target') {
              const dist = Math.round(hit.point.distanceTo(pr.origin));
              const rig = this.rangeTargets.find((r) => r.id === hit.object.userData.targetId);
              if (rig) rig.downUntil = this.totalTime + 2.6;
              this.spawnImpactParticles(hit.point, '#ffd27a', 5, 5, 0.25);
              if (pr.isLocal) {
                soundEngine.playSteelPing(dist);
                const drift =
                  (hit.point.x - pr.origin.x) * -pr.startDirFlat.z +
                  (hit.point.z - pr.origin.z) * pr.startDirFlat.x;
                const drop = Math.max(0, 0.5 * 9.81 * pr.weapon.gravityScale * pr.age * pr.age);
                this.hitToast = {
                  targetId: 'range',
                  targetName: `Мишень ${rig?.distanceLabel ?? dist} м`,
                  damage: 0,
                  distance: dist,
                  dropMeters: Math.round(drop * 100) / 100,
                  driftMeters: Math.round(drift * 100) / 100,
                  zone: 'target',
                  killed: false,
                };
                this.hitToastUntil = this.totalTime + 3.6;
                this.hitmarkerKind = 'normal';
                this.hitmarkerSeq++;
                this.pushHud(true);
              }
            } else {
              this.spawnImpactParticles(hit.point, '#c9bda0', 5, 4.5, 0.45);
            }
            removed = true;
            break;
          }
          if (removed) break;
        }

        // 3. Check ground collision
        const gY = groundHeightAt(pr.pos.x, pr.pos.z, this.mapId);
        if (pr.pos.y <= gY) {
          pr.pos.y = gY + 0.05;
          if (pr.weapon.isExplosive && pr.isLocal) {
            this.spawnExplosion({ x: pr.pos.x, y: pr.pos.y, z: pr.pos.z }, pr.weapon.blastRadius ?? 11);
            this.callbacks.onReportExplosion({
              shotId: pr.id,
              weaponId: pr.weapon.id,
              pos: { x: pr.pos.x, y: pr.pos.y, z: pr.pos.z },
              radius: pr.weapon.blastRadius ?? 11,
            });
          } else {
            this.spawnImpactParticles(pr.pos, '#b6a17c', 5, 4.2, 0.52);
          }
          removed = true;
          break;
        }

        if (pr.age >= pr.maxAge) {
          removed = true;
          break;
        }
      }

      if (removed) {
        if (pr.mesh) {
          this.scene.remove(pr.mesh);
          (pr.mesh.material as THREE.Material).dispose();
        }
        this.projectiles.splice(i, 1);
      } else if (pr.mesh) {
        pr.mesh.position.copy(pr.pos);
        _vecA.copy(pr.vel).normalize();
        pr.mesh.lookAt(pr.pos.x + _vecA.x * 5, pr.pos.y + _vecA.y * 5, pr.pos.z + _vecA.z * 5);
        // Slightly stretch tracers with speed for dramatic visibility
        if (!pr.weapon.isExplosive) {
          const distCam = pr.pos.distanceTo(this.camera.position);
          const scale = Math.max(1.0, Math.min(4.2, distCam * 0.032));
          pr.mesh.scale.set(scale * 0.85, scale * 0.85, scale * 1.4);
        }
      }
    }
  }

  private stepParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const pt = this.particles[i];
      pt.age += dt;
      if (pt.age >= pt.maxAge) {
        this.scene.remove(pt.mesh);
        (pt.mesh.material as THREE.Material).dispose();
        this.particles.splice(i, 1);
        continue;
      }
      pt.vel.y -= (pt.spin ? 13.5 : 9.0) * dt;
      pt.mesh.position.addScaledVector(pt.vel, dt);
      if (pt.spin) {
        pt.mesh.rotation.x += pt.spin.x * dt;
        pt.mesh.rotation.y += pt.spin.y * dt;
        pt.mesh.rotation.z += pt.spin.z * dt;
      }
      const t = pt.age / pt.maxAge;
      const mat = pt.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = (1 - t) * (pt.spin ? 0.92 : 0.85);
      if (pt.scaleGrow > 0) {
        pt.mesh.scale.addScalar(dt * pt.scaleGrow);
      }
    }
  }

  private stepGrenades(dt: number): void {
    for (let i = this.grenadesList.length - 1; i >= 0; i--) {
      const g = this.grenadesList[i];
      g.fuseLeft -= dt;
      g.vel.y -= 15.8 * dt;
      g.pos.addScaledVector(g.vel, dt);
      g.mesh.rotation.x += g.rotVel.x * dt;
      g.mesh.rotation.y += g.rotVel.y * dt;
      g.mesh.rotation.z += g.rotVel.z * dt;

      // Ground bounce + friction
      const gy = groundHeightAt(g.pos.x, g.pos.z, this.mapId) + 0.12;
      if (g.pos.y <= gy) {
        g.pos.y = gy;
        if (Math.abs(g.vel.y) > 1.4 && g.bounces < 4) {
          g.vel.y = -g.vel.y * 0.42;
          g.vel.x *= 0.65;
          g.vel.z *= 0.65;
          g.rotVel.multiplyScalar(0.55);
          g.bounces++;
          if (g.pos.distanceTo(this.camera.position) < 42) {
            soundEngine.playGrenadeBounce();
          }
        } else {
          g.vel.set(g.vel.x * 0.86, 0, g.vel.z * 0.86);
          g.rotVel.multiplyScalar(0.85);
        }
      }
      g.mesh.position.copy(g.pos);

      if (Math.random() < 0.25) {
        this.spawnImpactParticles(g.pos, '#d5d2c5', 1, 0.8, 0.35);
      }

      if (g.fuseLeft <= 0) {
        this.scene.remove(g.mesh);
        (g.mesh.material as THREE.Material).dispose();
        this.grenadesList.splice(i, 1);
        if (g.isLocal) {
          this.spawnExplosion({ x: g.pos.x, y: g.pos.y + 0.2, z: g.pos.z }, FRAG_GRENADE_DEF.blastRadius);
          this.callbacks.onReportExplosion({
            shotId: g.id,
            weaponId: FRAG_GRENADE_DEF.id,
            pos: { x: g.pos.x, y: g.pos.y + 0.2, z: g.pos.z },
            radius: FRAG_GRENADE_DEF.blastRadius,
          });
        }
      }
    }
  }

  private stepRagdolls(dt: number): void {
    for (let i = this.ragdolls.length - 1; i >= 0; i--) {
      const r = this.ragdolls[i];
      r.age += dt;
      if (r.age >= r.maxAge) {
        this.scene.remove(r.root);
        r.dispose();
        this.ragdolls.splice(i, 1);
        continue;
      }

      if (!r.settled) {
        r.vel.y -= 18.0 * dt;
        r.root.position.addScaledVector(r.vel, dt);
        r.bodyGroup.rotation.x += r.angVel.x * dt;
        r.bodyGroup.rotation.y += r.angVel.y * dt;
        r.bodyGroup.rotation.z += r.angVel.z * dt;

        // Articulated flailing limbs during fall
        r.leftLeg.rotation.x += r.limbSpin[0] * dt;
        r.rightLeg.rotation.x += r.limbSpin[1] * dt;
        r.leftArm.rotation.x += r.limbSpin[2] * dt;
        r.rightArm.rotation.x += r.limbSpin[3] * dt;
        r.gunGroup.position.y -= dt * 0.4;
        r.gunGroup.rotation.z += dt * 3.0;

        const gY = groundHeightAt(r.root.position.x, r.root.position.z, this.mapId);
        if (r.root.position.y <= gY + 0.22) {
          r.root.position.y = gY + 0.22;
          if (Math.abs(r.vel.y) > 2.2) {
            r.vel.y = -r.vel.y * 0.24;
            r.vel.x *= 0.45;
            r.vel.z *= 0.45;
            r.angVel.multiplyScalar(0.45);
          } else {
            r.vel.set(r.vel.x * 0.72, 0, r.vel.z * 0.72);
            // Settle torso flat on terrain
            const flatTarget = r.bodyGroup.rotation.x >= 0 ? Math.PI / 2 : -Math.PI / 2;
            r.bodyGroup.rotation.x = THREE.MathUtils.damp(r.bodyGroup.rotation.x, flatTarget, 10, dt);
            r.bodyGroup.rotation.z = THREE.MathUtils.damp(r.bodyGroup.rotation.z, 0.12, 8, dt);
            r.leftLeg.rotation.x = THREE.MathUtils.damp(r.leftLeg.rotation.x, 0.28, 7, dt);
            r.rightLeg.rotation.x = THREE.MathUtils.damp(r.rightLeg.rotation.x, -0.18, 7, dt);
            r.leftArm.rotation.x = THREE.MathUtils.damp(r.leftArm.rotation.x, 0.4, 7, dt);
            r.rightArm.rotation.x = THREE.MathUtils.damp(r.rightArm.rotation.x, -0.35, 7, dt);
            if (r.vel.lengthSq() < 0.08 && Math.abs(r.bodyGroup.rotation.x - flatTarget) < 0.05) {
              r.settled = true;
            }
          }
        }
      }

      // Sink gently into ground during last 1.2s before removal
      if (r.age > r.maxAge - 1.2) {
        r.root.position.y -= dt * 0.35;
      }
    }
  }

  private pushHud(force = false): void {
    if (!force && this.totalTime - this.lastHudPush < 0.065) return;
    this.lastHudPush = this.totalTime;
    const headingRad = ((-this.yaw) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    const headingDeg = Math.round((headingRad * 180) / Math.PI) % 360;

    this.callbacks.onHudUpdate({
      ammo: this.ammo,
      magSize: this.weapon.magSize,
      reserveAmmo: this.reserveAmmo,
      reloading: this.reloading,
      reloadProgress: this.reloading ? 1 - this.reloadTimer / this.weapon.reloadTime : 0,
      fireMode: this.fireMode,
      zeroRange: this.weapon.zeroRanges[this.zeroIdx] ?? 200,
      stance: this.stance,
      ads: this.ads,
      rangefinderMeters: this.lastRangeMeters,
      headingDeg,
      playerX: Math.round(this.playerPos.x),
      playerZ: Math.round(this.playerPos.z),
      hp: Math.round(this.hp),
      alive: this.alive,
      pointerLocked: this.pointerLocked,
      weaponId: this.weapon.id,
      opticId: this.opticId,
      suppressed: this.suppressed,
      holdingBreath: this.holdingBreath,
      hitToast: this.totalTime < this.hitToastUntil ? this.hitToast : null,
      hitmarkerKind: this.hitmarkerKind,
      hitmarkerSeq: this.hitmarkerSeq,
      damageFlashSeq: this.damageFlashSeq,
      damageAngleRad: this.damageAngleRad,
      nearVehicleKind: this.nearVehicleId ? this.vehicles.get(this.nearVehicleId)?.snap.kind ?? null : null,
      drivingVehicleKind: this.drivingVehicleId ? this.vehicles.get(this.drivingVehicleId)?.snap.kind ?? null : null,
      vehicleFirstPerson: this.vehicleFirstPerson,
      vehicleSpeedKmh: Math.round(Math.abs(this.driveSpeed) * 3.6),
      vehicleHpRatio: this.drivingVehicleId
        ? (() => {
            const v = this.vehicles.get(this.drivingVehicleId!);
            return v ? Math.max(0, v.snap.hp / Math.max(1, v.snap.maxHp)) : 1;
          })()
        : 1,
      isSprinting: this.isSprinting,
      grenades: this.grenades,
      medkits: this.medkits,
      bandages: this.bandages,
      healingKind: this.healingKind,
      healingProgress: this.healingKind ? Math.max(0, Math.min(1, 1 - this.healingTimer / this.healingDuration)) : 0,
      nearAmmoBox: this.nearAmmoBox,
      grenadeAiming: this.grenadeAiming,
      grenadePower: this.grenadePower,
      objectiveDistMeters: (() => {
        const obj = getMapConfig(this.mapId).objectivePos;
        if (!obj) return null;
        return Math.round(Math.hypot(obj.x - this.playerPos.x, obj.z - this.playerPos.z));
      })(),
      activeCapturePoint: (() => {
        for (const vis of this.capturePointVisuals.values()) {
          if (Math.hypot(this.playerPos.x - vis.snap.x, this.playerPos.z - vis.snap.z) <= vis.snap.radius) {
            return { ...vis.snap };
          }
        }
        return null;
      })(),
    });
  }

  // ==================== Main render loop ====================

  private loop = (): void => {
    if (this.disposed) return;

    const now = performance.now();
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.totalTime += dt;

    // Rotate radar dishes, drift clouds, rise wreck smoke & subtle sea shimmer
    for (const d of this.radarDishes) {
      d.rotation.y += dt * 0.65;
    }
    this.cloudsGroup.rotation.y += dt * 0.008;
    const camPosX = this.camera.position.x;
    const camPosZ = this.camera.position.z;
    for (const p of this.smokePlumes) {
      const dx = p.baseX - camPosX;
      const dz = p.baseZ - camPosZ;
      if (dx * dx + dz * dz > 90000) {
        p.sprite.visible = false;
        continue;
      }
      p.sprite.visible = true;
      p.phase = (p.phase + dt * p.speed) % 1;
      const t = p.phase;
      p.sprite.position.set(
        p.baseX + Math.sin(this.totalTime * 0.6 + t * 5) * 0.9 + this.wind.x * t * 1.4,
        p.baseY + t * 8.5,
        p.baseZ + Math.cos(this.totalTime * 0.5 + t * 4) * 0.8 + this.wind.z * t * 1.4
      );
      const sc = 2.0 + t * 4.8;
      p.sprite.scale.set(sc, sc, 1);
      (p.sprite.material as THREE.SpriteMaterial).opacity = Math.sin(t * Math.PI) * 0.42;
    }
    if (this.seaMesh) {
      this.seaMesh.position.y = this.currentSeaLevel + Math.sin(this.totalTime * 0.8) * 0.08;
    }

    // Pop-up range targets spring animation
    for (const rt of this.rangeTargets) {
      const targetRot = this.totalTime < rt.downUntil ? Math.PI / 2 - 0.06 : 0;
      rt.plate.rotation.x = THREE.MathUtils.damp(rt.plate.rotation.x, targetRot, 12, dt);
    }

    // Wave A, B, C capture point flags gently & pulse ring opacity when contested
    for (const vis of this.capturePointVisuals.values()) {
      vis.flag.rotation.y = this.wind.dirRad + Math.sin(this.totalTime * 2.4 + vis.snap.x) * 0.14;
      const rMat = vis.ring.material as THREE.MeshBasicMaterial;
      rMat.opacity = vis.snap.contesting
        ? 0.4 + Math.abs(Math.sin(this.totalTime * 5.2)) * 0.45
        : 0.46 + Math.sin(this.totalTime * 1.8) * 0.12;
    }

    // Ambient wind audio follows live server wind speed
    if (this.active) {
      soundEngine.updateWind(this.wind.speed);
    }

    // Muzzle flash light rapid decay
    if (this.muzzleLight.intensity > 0.02) {
      this.muzzleLight.intensity = THREE.MathUtils.damp(this.muzzleLight.intensity, 0, 38, dt);
    } else {
      this.muzzleLight.intensity = 0;
    }

    // Update remote vehicles smoothly & emit damage smoke/fire plumes
    for (const va of this.vehicles.values()) {
      if (va.snap.id !== this.drivingVehicleId) {
        va.rig.root.position.x = THREE.MathUtils.damp(va.rig.root.position.x, va.targetPos.x, 11, dt);
        va.rig.root.position.y = THREE.MathUtils.damp(va.rig.root.position.y, va.targetPos.y, 11, dt);
        va.rig.root.position.z = THREE.MathUtils.damp(va.rig.root.position.z, va.targetPos.z, 11, dt);
        const dy = ((va.targetYaw - va.rig.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
        va.rig.root.rotation.y += dy * Math.min(1, dt * 11);
        va.rig.root.rotation.x = THREE.MathUtils.damp(va.rig.root.rotation.x, va.targetPitch, 10, dt);
        va.rig.root.rotation.z = THREE.MathUtils.damp(va.rig.root.rotation.z, va.targetRoll, 10, dt);
        for (const fw of va.rig.frontWheels) fw.rotation.y = THREE.MathUtils.damp(fw.rotation.y, va.snap.steerAngle, 12, dt);
        for (const w of va.rig.allWheelMeshes) w.rotation.x = va.snap.wheelSpin;
      }
      const hpRatio = va.snap.hp / Math.max(1, va.snap.maxHp);
      if (va.snap.destroyed || hpRatio < 0.55) {
        const vdx = va.rig.root.position.x - camPosX;
        const vdz = va.rig.root.position.z - camPosZ;
        if (vdx * vdx + vdz * vdz < 40000) {
          va.fxTimer -= dt;
          if (va.fxTimer <= 0) {
            va.fxTimer = va.snap.destroyed ? 0.18 : hpRatio < 0.28 ? 0.2 : 0.34;
            const hoodPos = new THREE.Vector3(
              va.rig.root.position.x - Math.sin(va.rig.root.rotation.y) * 1.4,
              va.rig.root.position.y + 1.45,
              va.rig.root.position.z - Math.cos(va.rig.root.rotation.y) * 1.4
            );
            if (va.snap.destroyed) {
              this.spawnImpactParticles(hoodPos, '#2b2824', 1, 1.8, 1.4);
              if (Math.random() < 0.45) this.spawnImpactParticles(hoodPos, '#ff7722', 1, 1.4, 0.55);
            } else if (hpRatio < 0.28) {
              this.spawnImpactParticles(hoodPos, '#ff6a1a', 1, 1.5, 0.55);
              this.spawnImpactParticles(hoodPos, '#3b3733', 1, 1.9, 1.1);
            } else {
              this.spawnImpactParticles(hoodPos, '#55524c', 1, 1.6, 0.95);
            }
          }
        }
      }
    }

    if (!this.active) {
      // Sweeping scenic flyover on Lobby screen
      const a = this.totalTime * 0.065;
      const r = this.mapId === 'frontier' ? 145 : this.mapId === 'trenches' ? 92 : 85;
      const h = this.mapId === 'frontier' ? 42 : 28;
      this.camera.position.set(Math.cos(a) * r, h + Math.sin(a * 0.7) * 8, Math.sin(a) * r);
      this.camera.lookAt(0, 7.0, 0);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 62, 4, dt);
      this.camera.updateProjectionMatrix();
      this.viewmodelRoot.visible = false;
    } else if (this.drivingVehicleId && this.alive) {
      this.updateDrivingVehicle(dt);
    } else {
      this.updateActivePlayer(dt);
    }

    // Smoothly interpolate remote players & bots with walk/run/shoot animations
    for (const actor of this.remotes.values()) {
      actor.rig.root.position.x = THREE.MathUtils.damp(actor.rig.root.position.x, actor.targetPos.x, 12, dt);
      actor.rig.root.position.y = THREE.MathUtils.damp(actor.rig.root.position.y, actor.targetPos.y, 12, dt);
      actor.rig.root.position.z = THREE.MathUtils.damp(actor.rig.root.position.z, actor.targetPos.z, 12, dt);
      const dy = ((actor.targetYaw - actor.rig.root.rotation.y + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      actor.rig.root.rotation.y += dy * Math.min(1, dt * 12);
      const speed = Math.hypot(actor.snapshot.vx ?? 0, actor.snapshot.vz ?? 0);
      actor.walkPhase += dt * (speed > 0.3 ? 1 : 0);
      actor.rig.setWalkCycle(speed, this.totalTime + actor.walkPhase * 0.1, actor.snapshot.firing, actor.snapshot.ads);
    }

    this.stepProjectiles(dt);
    this.stepGrenades(dt);
    this.stepRagdolls(dt);
    this.stepParticles(dt);

    // Keep shadow frustum centered near player so shadows stay crisp with tighter frustum
    if (this.sunLight.castShadow && this.active) {
      const dxS = this.playerPos.x - this.lastShadowCenter.x;
      const dzS = this.playerPos.z - this.lastShadowCenter.z;
      if (dxS * dxS + dzS * dzS > 196) {
        this.lastShadowCenter.set(this.playerPos.x, 0, this.playerPos.z);
        this.sunLight.target.position.set(this.playerPos.x, this.playerPos.y, this.playerPos.z);
        this.sunLight.position.set(this.playerPos.x + 155, this.playerPos.y + 195, this.playerPos.z + 100);
        this.sunLight.target.updateMatrixWorld();
      }
    }

    if (this.grenadeAiming) {
      this.updateGrenadeArc();
    }

    this.renderer.render(this.scene, this.camera);

    if (this.isSoftwareGl) {
      this.scheduleSoftwareNext();
    } else {
      this.rafId = requestAnimationFrame(this.loop);
    }
  };

  private scheduleSoftwareNext(): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed) return;
      const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (st === gl.UNSIGNALED) {
        this.rafId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.rafId = window.setTimeout(this.loop, 80);
      }
    };
    this.rafId = window.setTimeout(poll, 5);
  }

  private updateDrivingVehicle(dt: number): void {
    const va = this.vehicles.get(this.drivingVehicleId!);
    if (!va) {
      this.drivingVehicleId = null;
      return;
    }

    let throttle = this.joyY;
    let steerIn = -this.joyX;
    if (this.keys.has('KeyW')) throttle += 1;
    if (this.keys.has('KeyS')) throttle -= 1;
    if (this.keys.has('KeyA')) steerIn += 1;
    if (this.keys.has('KeyD')) steerIn -= 1;
    throttle = THREE.MathUtils.clamp(throttle, -1, 1);
    steerIn = THREE.MathUtils.clamp(steerIn, -1, 1);
    const braking = this.keys.has('Space');

    const maxFwd =
      va.snap.kind === 'suv'
        ? 28
        : va.snap.kind === 'mrap'
        ? 22
        : va.snap.kind === 'apc'
        ? 19
        : va.snap.kind === 'tank'
        ? 14
        : 17;
    const maxRev = -9;
    const accel =
      va.snap.kind === 'suv'
        ? 16
        : va.snap.kind === 'mrap'
        ? 12
        : va.snap.kind === 'apc'
        ? 10.5
        : va.snap.kind === 'tank'
        ? 8.0
        : 9.5;

    if (braking) {
      this.driveSpeed = THREE.MathUtils.damp(this.driveSpeed, 0, 5.5, dt);
    } else if (Math.abs(throttle) > 0.05) {
      this.driveSpeed = THREE.MathUtils.clamp(this.driveSpeed + throttle * accel * dt, maxRev, maxFwd);
    } else {
      this.driveSpeed = THREE.MathUtils.damp(this.driveSpeed, 0, 1.8, dt);
    }

    this.driveSteer = THREE.MathUtils.damp(this.driveSteer, steerIn * 0.52, 8.5, dt);

    // Ackermann-like steering rotation proportional to speed
    const turnRate = (this.driveSpeed / Math.max(4, Math.abs(this.driveSpeed) + 5)) * 1.9;
    va.rig.root.rotation.y += this.driveSteer * turnRate * dt;

    // Move along forward vector (-Z) with obstacle & boundary check
    const yaw = va.rig.root.rotation.y;
    const nextX = va.rig.root.position.x - Math.sin(yaw) * this.driveSpeed * dt;
    const nextZ = va.rig.root.position.z - Math.cos(yaw) * this.driveSpeed * dt;
    const vehRadius =
      va.snap.kind === 'tank'
        ? 2.85
        : va.snap.kind === 'apc' || va.snap.kind === 'truck'
        ? 2.55
        : va.snap.kind === 'mrap'
        ? 2.35
        : 2.15;
    const resolved = resolveObstacleCollision(nextX, nextZ, vehRadius, this.mapId);
    if (Math.hypot(resolved.x - nextX, resolved.z - nextZ) > 0.25) {
      this.driveSpeed *= 0.35; // gentle bump bounce
    }
    va.rig.root.position.x = resolved.x;
    va.rig.root.position.z = resolved.z;

    const gY = groundHeightAt(resolved.x, resolved.z, this.mapId);
    va.rig.root.position.y = THREE.MathUtils.damp(va.rig.root.position.y, gY, 14, dt);

    // Align chassis pitch & roll smoothly to real terrain slope normal
    const n = groundNormalAt(resolved.x, resolved.z, this.mapId);
    const cosY = Math.cos(yaw);
    const sinY = Math.sin(yaw);
    const localNx = n.x * cosY - n.z * sinY;
    const localNz = n.x * sinY + n.z * cosY;
    const targetPitch = THREE.MathUtils.clamp(Math.atan2(localNz, n.y), -0.5, 0.5);
    const targetRoll = THREE.MathUtils.clamp(-Math.atan2(localNx, n.y), -0.45, 0.45);
    va.rig.root.rotation.x = THREE.MathUtils.damp(va.rig.root.rotation.x, targetPitch, 9, dt);
    va.rig.root.rotation.z = THREE.MathUtils.damp(va.rig.root.rotation.z, targetRoll, 9, dt);

    // Spin wheels & steer front wheel pivots
    const wheelR =
      va.snap.kind === 'truck'
        ? 0.78
        : va.snap.kind === 'suv'
        ? 0.62
        : va.snap.kind === 'apc'
        ? 0.68
        : va.snap.kind === 'tank'
        ? 0.5
        : 0.74;
    this.driveWheelSpin -= (this.driveSpeed / wheelR) * dt;
    for (const fw of va.rig.frontWheels) fw.rotation.y = this.driveSteer;
    for (const w of va.rig.allWheelMeshes) w.rotation.x = this.driveWheelSpin;
    if (va.rig.steeringWheel) {
      va.rig.steeringWheel.rotation.z = this.driveSteer * 3.0;
    }

    // Brighten brake lights when braking or reversing
    const brakeOn = braking || (throttle < -0.1 && this.driveSpeed > 0.5);
    for (const bl of va.rig.brakeLights) {
      (bl.material as THREE.MeshBasicMaterial).color.setHex(brakeOn ? 0xff3b2f : 0x6e1a14);
    }

    // Tire dust plume behind rear wheels
    if (Math.abs(this.driveSpeed) > 3.5) {
      this.dustAccum += Math.abs(this.driveSpeed) * dt;
      if (this.dustAccum > 2.4) {
        this.dustAccum = 0;
        const dustPos = new THREE.Vector3(
          resolved.x + Math.sin(yaw) * 2.8,
          gY + 0.35,
          resolved.z + Math.cos(yaw) * 2.8
        );
        this.spawnImpactParticles(dustPos, isOnRoad(resolved.x, resolved.z, this.mapId) ? '#9a968b' : '#b7a47c', 2, 2.2, 0.72);
      }
    }

    // Keep player synced to vehicle seat
    this.playerPos.set(resolved.x, va.rig.root.position.y + 1.0, resolved.z);
    this.yaw = yaw + this.chaseCamYawOffset;
    this.isSprinting = false;

    // Smooth diesel engine loop pitch
    soundEngine.updateEngine(Math.abs(this.driveSpeed) / maxFwd, true, Math.abs(throttle) > 0.1);

    if (this.vehicleFirstPerson) {
      // 1st-person driver cabin camera looking through the windshield
      this.chaseCamYawOffset = THREE.MathUtils.clamp(this.chaseCamYawOffset, -1.55, 1.55);
      const headPitch = THREE.MathUtils.clamp(this.pitch, -0.55, 0.55);
      va.rig.root.updateMatrixWorld();
      _vecA.copy(va.rig.driverSeatLocalPos);
      va.rig.root.localToWorld(_vecA);
      const vib = Math.sin(this.totalTime * 36) * 0.004 * (0.25 + Math.abs(throttle) * 0.75);
      _vecA.y += vib;
      this.camera.position.copy(_vecA);

      va.rig.root.getWorldQuaternion(_quat);
      _headEuler.set(headPitch, this.chaseCamYawOffset, 0, 'YXZ');
      _headQuat.setFromEuler(_headEuler);
      this.camera.quaternion.multiplyQuaternions(_quat, _headQuat);

      const targetFov = Math.min(88, this.settings.fov + Math.abs(this.driveSpeed) * 0.25);
      if (Math.abs(this.camera.fov - targetFov) > 0.25) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }
    } else {
      // 3rd-person tactical chase camera with free look
      const camYaw = yaw + this.chaseCamYawOffset;
      const camDist =
        va.snap.kind === 'tank'
          ? 14.0
          : va.snap.kind === 'truck'
          ? 13.2
          : va.snap.kind === 'apc'
          ? 12.8
          : va.snap.kind === 'mrap'
          ? 10.8
          : 9.8;
      const camHeight =
        va.snap.kind === 'tank'
          ? 5.5
          : va.snap.kind === 'truck'
          ? 5.2
          : va.snap.kind === 'apc'
          ? 4.9
          : 4.2;
      const desiredCamX = resolved.x + Math.sin(camYaw) * camDist;
      const desiredCamZ = resolved.z + Math.cos(camYaw) * camDist;
      const camGround = groundHeightAt(desiredCamX, desiredCamZ, this.mapId);
      const desiredCamY = Math.max(camGround + 1.6, va.rig.root.position.y + camHeight - Math.sin(this.pitch) * 2.4);

      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, desiredCamX, 9, dt);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, desiredCamY, 9, dt);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, desiredCamZ, 9, dt);
      this.camera.lookAt(resolved.x, va.rig.root.position.y + 2.05, resolved.z);
      const targetFov = Math.min(94, this.settings.fov + Math.abs(this.driveSpeed) * 0.42);
      if (Math.abs(this.camera.fov - targetFov) > 0.25) {
        this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 7, dt);
        this.camera.updateProjectionMatrix();
      }
    }
    this.viewmodelRoot.visible = false;

    // Sync driven vehicle state to server (~15 Hz)
    if (this.totalTime - this.lastVehNetPush > 0.065) {
      this.lastVehNetPush = this.totalTime;
      this.callbacks.onVehicleState?.({
        vehicleId: va.snap.id,
        x: resolved.x,
        y: va.rig.root.position.y,
        z: resolved.z,
        yaw,
        pitch: va.rig.root.rotation.x,
        roll: va.rig.root.rotation.z,
        speed: this.driveSpeed,
        steerAngle: this.driveSteer,
        wheelSpin: this.driveWheelSpin,
      });
    }

    this.pushHud(false);
  }

  private updateActivePlayer(dt: number): void {
    soundEngine.updateEngine(0, false, false);

    // 1. Movement input (keyboard + mobile virtual joystick)
    let moveFwd = this.joyY;
    let moveRight = this.joyX;
    if (this.keys.has('KeyW')) moveFwd += 1;
    if (this.keys.has('KeyS')) moveFwd -= 1;
    if (this.keys.has('KeyD')) moveRight += 1;
    if (this.keys.has('KeyA')) moveRight -= 1;

    const mag = Math.hypot(moveFwd, moveRight);
    if (mag > 1) {
      moveFwd /= mag;
      moveRight /= mag;
    }

    const sprinting =
      (this.keys.has('ShiftLeft') || mag > 0.96) &&
      moveFwd > 0.3 &&
      !this.ads &&
      !this.reloading &&
      this.stance === 'stand';
    this.isSprinting = sprinting;
    const baseSpeed = this.stance === 'prone' ? 1.8 : this.stance === 'crouch' ? 3.2 : sprinting ? 7.1 : 4.8;
    const speed = this.ads ? baseSpeed * 0.56 : baseSpeed;

    let vx = 0;
    let vz = 0;
    if (this.alive && mag > 0.01) {
      const sinY = Math.sin(this.yaw);
      const cosY = Math.cos(this.yaw);
      vx = (-sinY * moveFwd + cosY * moveRight) * speed;
      vz = (-cosY * moveFwd - sinY * moveRight) * speed;
      const resolved = resolveObstacleCollision(
        this.playerPos.x + vx * dt,
        this.playerPos.z + vz * dt,
        0.45,
        this.mapId
      );
      this.playerPos.x = resolved.x;
      this.playerPos.z = resolved.z;

      this.stepAccum += Math.hypot(vx, vz) * dt;
      if (this.stepAccum > (sprinting ? 2.25 : 1.9) && this.grounded) {
        this.stepAccum = 0;
        const surf: 'grass' | 'road' | 'mud' = isOnRoad(this.playerPos.x, this.playerPos.z, this.mapId)
          ? 'road'
          : this.mapId === 'trenches'
          ? 'mud'
          : 'grass';
        soundEngine.playFootstep(surf, sprinting);
      }
    }

    // Check nearest available non-destroyed vehicle for [E] prompt
    let closestId: string | null = null;
    let closestD = 7.0;
    for (const va of this.vehicles.values()) {
      if (va.snap.destroyed) continue;
      if (va.snap.driverId && va.snap.driverId !== this.youId) continue;
      const d = Math.hypot(va.rig.root.position.x - this.playerPos.x, va.rig.root.position.z - this.playerPos.z);
      if (d < closestD) {
        closestD = d;
        closestId = va.snap.id;
      }
    }
    this.nearVehicleId = closestId;

    // Check proximity to team base ammo/medical supply crates
    let ammoNear = false;
    for (const ab of this.ammoBoxPositions) {
      if (Math.hypot(ab.x - this.playerPos.x, ab.z - this.playerPos.z) < 4.8) {
        ammoNear = true;
        break;
      }
    }
    this.nearAmmoBox = ammoNear;

    // Timed healing progression (bandage / medkit)
    if (this.healingKind) {
      if (!this.alive) {
        this.healingKind = null;
        this.healingTimer = 0;
      } else {
        this.healingTimer -= dt;
        if (this.healingTimer <= 0) {
          const doneKind = this.healingKind;
          this.healingKind = null;
          this.healingTimer = 0;
          this.callbacks.onUseHeal?.(doneKind);
          this.pushHud(true);
        }
      }
    }
    if (this.grenadeThrowAnim > 0) {
      this.grenadeThrowAnim = Math.max(0, this.grenadeThrowAnim - dt);
    }

    // Ground & jump physics
    const gY = groundHeightAt(this.playerPos.x, this.playerPos.z, this.mapId);
    if (!this.grounded || this.playerPos.y > gY + 0.02) {
      this.playerVelY -= 16.5 * dt;
      this.playerPos.y += this.playerVelY * dt;
      if (this.playerPos.y <= gY) {
        this.playerPos.y = gY;
        this.playerVelY = 0;
        this.grounded = true;
      }
    } else {
      this.playerPos.y = gY;
    }

    // Lean Q/E (disable E lean while standing next to vehicle to avoid double action)
    const leanRight = this.keys.has('KeyE') && !this.nearVehicleId ? 1 : 0;
    this.leanTarget = leanRight - (this.keys.has('KeyQ') ? 1 : 0);
    this.leanCurrent = THREE.MathUtils.damp(this.leanCurrent, this.leanTarget, 12, dt);

    // Smooth stance eye height
    const targetEye = this.stance === 'prone' ? 0.52 : this.stance === 'crouch' ? 1.08 : 1.66;
    this.eyeHeightCurrent = THREE.MathUtils.damp(this.eyeHeightCurrent, targetEye, 10, dt);

    // Weapon cooldown & multi-stage reload foley
    if (this.shotCooldown > 0) this.shotCooldown -= dt;
    if (this.reloading) {
      this.reloadTimer -= dt;
      const progress = 1 - this.reloadTimer / this.weapon.reloadTime;
      if (progress > 0.52 && !this.reloadMagInPlayed) {
        this.reloadMagInPlayed = true;
        soundEngine.playReloadStage('magIn');
      }
      if (progress > 0.8 && !this.reloadBoltPlayed) {
        this.reloadBoltPlayed = true;
        soundEngine.playReloadStage('bolt');
      }
      if (this.reloadTimer <= 0) {
        const needed = this.weapon.magSize - this.ammo;
        const take = Math.min(needed, this.reserveAmmo);
        this.ammo += take;
        this.reserveAmmo -= take;
        this.reloading = false;
        this.pushHud(true);
      }
    }

    // Continuous / burst fire
    if (this.alive && !this.reloading) {
      if (this.fireMode === 'AUTO' && this.firingHeld && this.shotCooldown <= 0) {
        this.tryFireShot();
      } else if (this.fireMode === 'BURST' && this.burstRemaining > 0 && this.shotCooldown <= 0) {
        this.tryFireShot();
        this.burstRemaining -= 1;
      }
    }

    // Recoil climb & recovery
    if (this.recoilPitchVel > 0.0001) {
      const apply = this.recoilPitchVel * Math.min(1, dt * 18);
      this.pitch = THREE.MathUtils.clamp(this.pitch + apply, -1.42, 1.42);
      this.recoilPitchVel -= apply;
    }
    this.recoilKickZ = THREE.MathUtils.damp(this.recoilKickZ, 0, 14, dt);
    this.shakeAmp = THREE.MathUtils.damp(this.shakeAmp, 0, 10, dt);
    this.swayLagX = THREE.MathUtils.damp(this.swayLagX, 0, 10, dt);
    this.swayLagY = THREE.MathUtils.damp(this.swayLagY, 0, 10, dt);
    this.drawBlend = THREE.MathUtils.damp(this.drawBlend, 0, 9.5, dt);
    this.sprintBlend = THREE.MathUtils.damp(this.sprintBlend, sprinting && mag > 0.1 ? 1 : 0, 9, dt);

    // Breathing sway (dramatically reduced prone or holding breath)
    const stanceSway = this.stance === 'prone' ? 0.25 : this.stance === 'crouch' ? 0.55 : 1.0;
    const breathSway = this.holdingBreath ? 0.14 : 1.0;
    const swayAmt = this.ads ? 0.0022 * this.weapon.sway * stanceSway * breathSway : 0.0005;
    const swayYaw = Math.sin(this.totalTime * 1.15) * swayAmt;
    const swayPitch = Math.cos(this.totalTime * 0.85) * swayAmt * 1.3;

    // Head bob camera transform (figure-8 walk/run rhythm)
    const bobFreq = sprinting ? 13.0 : 9.4;
    const bobAmp = mag > 0.1 && this.grounded && !this.ads ? (sprinting ? 0.068 : 0.032) : 0;
    const bobY = Math.abs(Math.sin(this.totalTime * bobFreq)) * bobAmp;
    const bobX = Math.cos(this.totalTime * bobFreq * 0.5) * bobAmp * 0.45;
    const shakeX = (Math.random() - 0.5) * this.shakeAmp;
    const shakeY = (Math.random() - 0.5) * this.shakeAmp;
    const leanOffsetX = Math.cos(this.yaw) * this.leanCurrent * 0.34;
    const leanOffsetZ = -Math.sin(this.yaw) * this.leanCurrent * 0.34;

    this.camera.position.set(
      this.playerPos.x + leanOffsetX + shakeX + bobX * Math.cos(this.yaw),
      this.playerPos.y + this.eyeHeightCurrent + bobY + shakeY,
      this.playerPos.z + leanOffsetZ - bobX * Math.sin(this.yaw)
    );
    this.camera.rotation.set(
      this.pitch + swayPitch,
      this.yaw + swayYaw,
      -this.leanCurrent * 0.11 + (mag > 0.1 && sprinting ? Math.sin(this.totalTime * bobFreq * 0.5) * 0.015 : 0)
    );

    // Optical zoom FOV damping honoring user's FOV setting
    this.adsBlend = THREE.MathUtils.damp(this.adsBlend, this.ads ? 1 : 0, 13, dt);
    const optic = OPTICS[this.opticId];
    const baseFov = this.settings.fov;
    const targetFov = this.ads ? optic.fovDeg : sprinting ? Math.min(102, baseFov + 7) : baseFov;
    if (Math.abs(this.camera.fov - targetFov) > 0.05) {
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, targetFov, 13, dt);
      this.camera.updateProjectionMatrix();
    }

    // Hide 3D viewmodel when looking through magnified scope overlay
    const isScopedOverlay =
      this.ads &&
      (this.opticId === 'rco4x' || this.opticId === 'ams8x' || this.opticId === 'lrps16x') &&
      this.adsBlend > 0.65;
    this.viewmodelRoot.visible = !isScopedOverlay && this.alive;

    if (this.viewmodelRoot.visible) {
      const hipX = 0.22;
      const hipY = -0.22;
      const hipZ = -0.34;
      const adsY = this.opticId === 'iron' ? -0.058 : this.opticId === 'aco' ? -0.088 : -0.086;

      // Figure-8 walk/sprint weapon bob
      const moveWeight = mag > 0.1 && this.grounded ? 1 - this.adsBlend * 0.85 : 0;
      const wmFreq = sprinting ? 13.0 : 9.2;
      const wmBobX = Math.sin(this.totalTime * wmFreq * 0.5) * (sprinting ? 0.032 : 0.012) * moveWeight;
      const wmBobY = Math.abs(Math.cos(this.totalTime * wmFreq * 0.5)) * (sprinting ? 0.028 : 0.009) * moveWeight;

      // Multi-stage PHYSICAL magazine-extraction reload animation!
      let rDrop = 0;
      let rTiltX = 0;
      let rRollZ = 0;
      if (this.healingKind) {
        rDrop = -0.24;
        rTiltX = -0.45;
        rRollZ = 0.25;
      } else if (this.grenadeThrowAnim > 0) {
        const gt = this.grenadeThrowAnim / 0.42;
        rDrop = -0.18 * Math.sin(gt * Math.PI);
        rTiltX = 0.22 * Math.sin(gt * Math.PI);
      } else if (this.reloading) {
        const rp = 1 - this.reloadTimer / this.weapon.reloadTime;
        if (rp < 0.2) {
          const k = rp / 0.2;
          rDrop = -0.09 * k;
          rTiltX = -0.22 * k;
          rRollZ = 0.44 * k;
        } else if (rp < 0.76) {
          rDrop = -0.09 + Math.sin((rp - 0.2) * 10) * 0.014;
          rTiltX = -0.22;
          rRollZ = 0.44;
        } else {
          const k = (rp - 0.76) / 0.24;
          rDrop = -0.09 * (1 - k);
          rTiltX = -0.22 * (1 - k) + Math.sin(k * Math.PI) * 0.14;
          rRollZ = 0.44 * (1 - k);
        }
      }

      // Tactical diagonal sprint weapon position
      const sprX = -0.06 * this.sprintBlend;
      const sprY = -0.055 * this.sprintBlend;
      const sprZ = -0.04 * this.sprintBlend;
      const drawDrop = -0.22 * this.drawBlend;

      this.viewmodelRoot.position.set(
        THREE.MathUtils.lerp(hipX, 0, this.adsBlend) + wmBobX + sprX + this.swayLagX,
        THREE.MathUtils.lerp(hipY, adsY, this.adsBlend) + wmBobY + sprY + rDrop + drawDrop - this.swayLagY,
        THREE.MathUtils.lerp(hipZ, -0.24, this.adsBlend) + sprZ + this.recoilKickZ
      );
      this.viewmodelRoot.rotation.set(
        this.recoilKickZ * 0.95 + rTiltX - this.drawBlend * 0.45 - this.sprintBlend * 0.12 - this.swayLagY * 1.1,
        this.sprintBlend * 0.56 - this.swayLagX * 1.4,
        rRollZ + this.sprintBlend * 0.24 + (mag > 0.1 ? wmBobX * 1.5 : 0)
      );

      if (this.viewmodel) {
        // Animate magazine physically detaching, dropping out, re-inserting, and bolt rack!
        const magGrp = this.viewmodel.magazine;
        const lh = this.viewmodel.leftHand;
        const lhRest = this.viewmodel.leftHandRest;
        const lhRot = this.viewmodel.leftHandRestRot;
        const isRpg = this.weapon.id === 'rpg7';

        if (this.reloading) {
          const rp = 1 - this.reloadTimer / this.weapon.reloadTime;
          if (rp < 0.18) {
            // Left hand reaches down to grab magazine
            const k = rp / 0.18;
            magGrp.position.set(0, 0, 0);
            magGrp.rotation.set(0, 0, 0);
            lh.position.set(
              THREE.MathUtils.lerp(lhRest.x, -0.03, k),
              THREE.MathUtils.lerp(lhRest.y, isRpg ? -0.05 : -0.14, k),
              THREE.MathUtils.lerp(lhRest.z, isRpg ? -0.35 : -0.11, k)
            );
          } else if (rp < 0.46) {
            // Magazine visibly extracts & drops out of mag well (warhead pulls forward on RPG-7!)
            const k = (rp - 0.18) / 0.28;
            const e = k * k;
            if (isRpg) {
              magGrp.position.set(0, -0.08 * e, -0.45 * e);
              magGrp.rotation.set(0.18 * e, 0, 0);
            } else {
              magGrp.position.set(-0.04 * e, -0.36 * e, 0.04 * e);
              magGrp.rotation.set(-0.42 * e, 0, 0.22 * e);
            }
            lh.position.set(-0.03 - 0.02 * e, (isRpg ? -0.05 : -0.14) - 0.24 * e, (isRpg ? -0.35 : -0.11) + (isRpg ? -0.3 * e : 0.03 * e));
          } else if (rp < 0.72) {
            // Fresh magazine rises smoothly back up and locks in!
            const k = (rp - 0.46) / 0.26;
            const rem = 1 - Math.sin((k * Math.PI) / 2);
            if (isRpg) {
              magGrp.position.set(0, -0.08 * rem, -0.45 * rem);
              magGrp.rotation.set(0.18 * rem, 0, 0);
            } else {
              magGrp.position.set(-0.04 * rem, -0.36 * rem, 0.04 * rem);
              magGrp.rotation.set(-0.42 * rem, 0, 0.22 * rem);
            }
            lh.position.set(-0.03 - 0.02 * rem, (isRpg ? -0.05 : -0.14) - 0.24 * rem, (isRpg ? -0.35 : -0.11) + (isRpg ? -0.3 * rem : 0.03 * rem));
          } else {
            // Lock magazine + left hand slides charging handle / bolt rack!
            const k = (rp - 0.72) / 0.28;
            const pull = Math.sin(k * Math.PI);
            magGrp.position.set(0, 0, 0);
            magGrp.rotation.set(0, 0, 0);
            if (this.viewmodel.chargingHandle && this.viewmodel.chargingHandleRestZ !== undefined) {
              this.viewmodel.chargingHandle.position.z = this.viewmodel.chargingHandleRestZ + pull * 0.075;
            }
            lh.position.set(
              THREE.MathUtils.lerp(0.03, lhRest.x, k),
              THREE.MathUtils.lerp(0.03, lhRest.y, k),
              THREE.MathUtils.lerp(-0.06 + pull * 0.08, lhRest.z, k)
            );
          }
          lh.rotation.set(lhRot.x + 0.25, lhRot.y, lhRot.z);
        } else {
          magGrp.position.set(0, 0, 0);
          magGrp.rotation.set(0, 0, 0);
          lh.position.copy(lhRest);
          lh.rotation.copy(lhRot);
          if (this.viewmodel.chargingHandle && this.viewmodel.chargingHandleRestZ !== undefined) {
            this.viewmodel.chargingHandle.position.z = this.viewmodel.chargingHandleRestZ;
          }
        }

        if (this.muzzleFlashTimer > 0) {
          this.muzzleFlashTimer -= dt;
          this.viewmodel.muzzleFlash.visible = true;
          this.viewmodel.muzzleFlash.rotation.z = Math.random() * Math.PI;
        } else {
          this.viewmodel.muzzleFlash.visible = false;
        }
      }
    }

    // Laser rangefinder check (throttled ~4.5 Hz)
    if (this.totalTime - this.lastRangeCheck > 0.22) {
      this.lastRangeCheck = this.totalTime;
      _raycaster.setFromCamera(_centerNdc, this.camera);
      _raycaster.near = 1;
      _raycaster.far = 900;
      const hits = _raycaster.intersectObjects(this.raycastEnvMeshes, true);
      if (hits.length > 0) {
        this.lastRangeMeters = Math.round(hits[0].distance);
      } else {
        this.lastRangeMeters = null;
      }
    }

    // Sync state to multiplayer server (~15 Hz)
    if (this.totalTime - this.lastNetPush > 0.065) {
      this.lastNetPush = this.totalTime;
      this.callbacks.onSendState({
        x: this.playerPos.x,
        y: this.playerPos.y,
        z: this.playerPos.z,
        yaw: this.yaw,
        pitch: this.pitch,
        vx,
        vz,
        stance: this.stance,
        lean: this.leanCurrent,
        ads: this.ads,
        firing: this.firingHeld,
      });
    }

    this.pushHud(false);
  }

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    clearTimeout(this.rafId);
    soundEngine.stopLoops();
    const dom = this.renderer.domElement;
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    window.removeEventListener('mousemove', this.onMouseMove);
    dom.removeEventListener('mousedown', this.onMouseDown);
    window.removeEventListener('mouseup', this.onMouseUp);
    dom.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointermove', this.onPointerMove);
    window.removeEventListener('pointerup', this.onPointerUp);
    dom.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('wheel', this.onWheel);
    window.removeEventListener('deviceorientation', this.onDeviceOrientation);

    this.viewmodel?.dispose();
    if (this.grenadeArcLine) {
      this.grenadeArcLine.geometry.dispose();
      (this.grenadeArcLine.material as THREE.Material).dispose();
    }
    if (this.grenadeLandRing) {
      this.grenadeLandRing.geometry.dispose();
      (this.grenadeLandRing.material as THREE.Material).dispose();
    }
    for (const a of this.remotes.values()) a.rig.dispose();
    this.remotes.clear();
    for (const v of this.vehicles.values()) v.rig.dispose();
    this.vehicles.clear();
    for (const g of this.grenadesList) {
      this.scene.remove(g.mesh);
      (g.mesh.material as THREE.Material).dispose();
    }
    this.grenadesList = [];
    for (const r of this.ragdolls) {
      this.scene.remove(r.root);
      r.dispose();
    }
    this.ragdolls = [];
    this.sharedTracerGeo.dispose();
    this.sharedRocketGeo.dispose();
    this.sharedParticleGeo.dispose();
    this.sharedGlassShardGeo.dispose();
    this.sharedGrenadeGeo.dispose();
    this.tex.dispose();
    this.renderer.dispose();
  }
}
