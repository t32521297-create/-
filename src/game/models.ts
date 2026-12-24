import * as THREE from 'three';
import {
  groundHeightAt,
  type RangeTargetDef,
  type RoadPolylineDef,
  type StaticObstacle,
} from '../shared/terrain.ts';
import {
  FACTION_META,
  type FactionId,
  type MapId,
  type OpticId,
  type VehicleSnapshot,
  type WeaponDef,
} from '../shared/types.ts';
import type { ProceduralTextures } from './textures.ts';
import { createNameTagSprite } from './textures.ts';

function pickCamo(faction: FactionId, tex?: ProceduralTextures): THREE.CanvasTexture | undefined {
  if (!tex) return undefined;
  return faction === 'NATO' ? tex.camoNATO : faction === 'CSAT' ? tex.camoCSAT : tex.camoAAF;
}

/**
 * Helper: build a curved AK-style magazine using ExtrudeGeometry.
 */
function makeCurvedMagGeo(width: number, height: number, depth: number, curve: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const hw = depth / 2;
  s.moveTo(-hw, 0);
  s.lineTo(hw, 0);
  s.quadraticCurveTo(hw + curve * 0.45, -height * 0.55, hw + curve, -height);
  s.lineTo(-hw + curve, -height);
  s.quadraticCurveTo(-hw + curve * 0.42, -height * 0.55, -hw, 0);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: 0.0025,
    bevelSize: 0.002,
    bevelSegments: 2,
  });
  // Rotate so mag curves forward along -Z and thickness spans X
  g.rotateY(Math.PI / 2);
  g.translate(-width / 2, 0, 0);
  return g;
}

/**
 * Helper: build a sculpted beveled receiver / tactical silhouette extrusion.
 */
function makeBeveledBox(w: number, h: number, d: number, bevel = 0.004): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const x = d / 2 - bevel;
  const y = h / 2 - bevel;
  s.moveTo(-x, -y);
  s.lineTo(x, -y);
  s.lineTo(x, y);
  s.lineTo(-x, y);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.004, w - bevel * 2),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelSegments: 2,
  });
  g.rotateY(Math.PI / 2);
  g.translate(-(w - bevel * 2) / 2, 0, 0);
  return g;
}

export interface WeaponViewmodelResult {
  group: THREE.Group;
  muzzleOffset: THREE.Vector3;
  muzzleFlash: THREE.Mesh;
  magazine: THREE.Group;
  leftHand: THREE.Group;
  leftHandRest: THREE.Vector3;
  leftHandRestRot: THREE.Euler;
  chargingHandle?: THREE.Object3D;
  chargingHandleRestZ?: number;
  dispose: () => void;
}

/**
 * Builds a realistic Standoff 2 / Arma 3 style 3D FPS weapon viewmodel
 * with PBR brushed steel, laminated wood/polymer textures, Picatinny rails,
 * curved mags, reflective scopes, and first-person gloved tactical hands/sleeves.
 */
export function buildWeaponViewmodel(
  weapon: WeaponDef,
  opticId: OpticId,
  suppressed: boolean,
  tex?: ProceduralTextures,
  faction: FactionId = 'NATO'
): WeaponViewmodelResult {
  const group = new THREE.Group();
  const mats: THREE.Material[] = [];

  const track = <T extends THREE.Material>(m: T): T => {
    mats.push(m);
    return m;
  };

  const bodyMat = track(
    new THREE.MeshStandardMaterial({
      color: weapon.bodyColor,
      map: tex?.gunMetalTex,
      roughness: 0.44,
      metalness: 0.48,
    })
  );
  const accentMat = track(
    new THREE.MeshStandardMaterial({
      color: weapon.accentColor,
      map: weapon.modelStyle === 'ak' ? tex?.woodGrainTex : tex?.polymerGripTex,
      roughness: weapon.modelStyle === 'ak' ? 0.56 : 0.78,
      metalness: weapon.modelStyle === 'ak' ? 0.08 : 0.14,
    })
  );
  const polymerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x202220,
      map: tex?.polymerGripTex,
      roughness: 0.82,
      metalness: 0.12,
    })
  );
  const steelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x35393d,
      map: tex?.gunMetalTex,
      roughness: 0.28,
      metalness: 0.88,
    })
  );
  const darkSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1a1c1e,
      roughness: 0.36,
      metalness: 0.82,
    })
  );
  const brassMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xbda158,
      roughness: 0.28,
      metalness: 0.9,
    })
  );
  const lensMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1f5266,
      emissive: 0x0d3647,
      emissiveIntensity: 0.65,
      roughness: 0.05,
      metalness: 0.95,
    })
  );
  const redDotMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xff3b30,
    })
  );
  const sleeveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pickCamo(faction, tex),
      roughness: 0.86,
      metalness: 0.04,
    })
  );
  const gloveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2c2b27,
      map: tex?.polymerGripTex,
      roughness: 0.78,
      metalness: 0.08,
    })
  );
  const knuckleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x454139,
      roughness: 0.58,
      metalness: 0.22,
    })
  );
  const flashMat = track(
    new THREE.MeshBasicMaterial({
      color: 0xffd080,
      transparent: true,
      opacity: 0.94,
      depthWrite: false,
    })
  );

  const addGeo = (
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    group.add(m);
    return m;
  };

  const addBox = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0
  ) => addGeo(new THREE.BoxGeometry(w, h, d), x, y, z, mat, rx, ry, rz);

  const addCyl = (
    rt: number,
    rb: number,
    len: number,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = Math.PI / 2,
    segs = 14
  ) => addGeo(new THREE.CylinderGeometry(rt, rb, len, segs), x, y, z, mat, rx);

  // Add segmented Picatinny rail teeth
  const addPicatinnyRail = (y: number, zStart: number, zEnd: number, width = 0.026) => {
    const len = Math.abs(zEnd - zStart);
    const zMid = (zStart + zEnd) / 2;
    addBox(width, 0.008, len, 0, y, zMid, darkSteelMat);
    const teeth = Math.max(4, Math.floor(len / 0.018));
    for (let i = 0; i < teeth; i++) {
      const tz = zStart - (i + 0.5) * (len / teeth);
      addBox(width + 0.002, 0.006, 0.008, 0, y + 0.006, tz, steelMat);
    }
  };

  // Add realistic first-person gloved tactical hands & camouflaged sleeves
  const addGlovedHand = (
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    isRight: boolean
  ): THREE.Group => {
    const handG = new THREE.Group();
    handG.position.set(x, y, z);
    handG.rotation.set(rx, ry, rz);

    // Palm
    const palm = new THREE.Mesh(makeBeveledBox(0.056, 0.068, 0.064, 0.01), gloveMat);
    handG.add(palm);
    // Hard-knuckle guard plate
    const kn = new THREE.Mesh(makeBeveledBox(0.058, 0.018, 0.026, 0.005), knuckleMat);
    kn.position.set(isRight ? 0.006 : -0.006, 0.022, -0.022);
    handG.add(kn);
    // Curled fingers gripping weapon
    for (let i = 0; i < 4; i++) {
      const f = new THREE.Mesh(new THREE.CapsuleGeometry(0.0085, 0.028, 4, 8), gloveMat);
      f.position.set(isRight ? -0.026 : 0.026, 0.012 - i * 0.016, -0.024);
      f.rotation.z = Math.PI / 2;
      handG.add(f);
    }
    // Thumb wrapped over top/side
    const thumb = new THREE.Mesh(new THREE.CapsuleGeometry(0.0095, 0.032, 4, 8), gloveMat);
    thumb.position.set(isRight ? -0.018 : 0.018, 0.034, 0.004);
    thumb.rotation.set(0.7, 0, isRight ? 0.5 : -0.5);
    handG.add(thumb);
    // Wrist strap / cuff
    const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.04, 0.042, 12), knuckleMat);
    cuff.rotation.x = Math.PI / 2;
    cuff.position.set(0, -0.005, 0.046);
    handG.add(cuff);
    // Tactical camo forearm sleeve extending back toward player camera
    const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.054, 0.34, 12), sleeveMat);
    sleeve.rotation.x = Math.PI / 2 + 0.14;
    sleeve.position.set(isRight ? 0.05 : -0.06, -0.042, 0.21);
    sleeve.rotation.z = isRight ? -0.18 : 0.26;
    handG.add(sleeve);

    group.add(handG);
    return handG;
  };

  // Articulated groups for live magazine-drop reload animation
  const magazine = new THREE.Group();
  group.add(magazine);
  let leftHand: THREE.Group;
  let chargingHandle: THREE.Object3D | undefined;
  let chargingHandleRestZ: number | undefined;

  const addMagMesh = (
    geo: THREE.BufferGeometry,
    x: number,
    y: number,
    z: number,
    mat: THREE.Material,
    rx = 0,
    ry = 0,
    rz = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    magazine.add(m);
    return m;
  };

  let muzzleZ = -0.78;
  const muzzleY = 0.028;

  if (weapon.modelStyle === 'pistol') {
    // Sculpted tactical pistol (slide serrations, frame rail, beveled trigger guard, night sights)
    addGeo(makeBeveledBox(0.035, 0.042, 0.23, 0.004), 0, 0.022, -0.06, steelMat);
    // Slide rear serrations
    for (let i = 0; i < 6; i++) {
      addBox(0.037, 0.028, 0.004, 0, 0.022, 0.015 + i * 0.007, darkSteelMat);
    }
    // Ejection port cutout with brass chamber
    addBox(0.012, 0.018, 0.055, 0.014, 0.03, -0.065, brassMat);
    // Lower polymer frame + rail
    addGeo(makeBeveledBox(0.031, 0.03, 0.20, 0.003), 0, -0.01, -0.045, polymerMat);
    addBox(0.022, 0.009, 0.06, 0, -0.026, -0.11, darkSteelMat);
    // Trigger guard & trigger
    addBox(0.012, 0.006, 0.058, 0, -0.052, -0.03, polymerMat);
    addBox(0.012, 0.03, 0.006, 0, -0.038, -0.058, polymerMat);
    addBox(0.006, 0.022, 0.006, 0, -0.036, -0.024, steelMat, 0.25);
    // Stippled angled grip + removable magazine
    addGeo(makeBeveledBox(0.032, 0.125, 0.052, 0.005), 0, -0.075, 0.032, accentMat, -0.24);
    addMagMesh(new THREE.BoxGeometry(0.026, 0.115, 0.044), 0, -0.088, 0.036, darkSteelMat, -0.24);
    addMagMesh(new THREE.BoxGeometry(0.034, 0.012, 0.056), 0, -0.138, 0.046, darkSteelMat, -0.24);
    // Threaded barrel
    addCyl(0.0095, 0.0095, 0.145, 0, 0.025, -0.175, darkSteelMat);
    // 3-dot tactical sights
    addBox(0.008, 0.011, 0.01, 0, 0.047, -0.165, darkSteelMat);
    addBox(0.004, 0.004, 0.004, 0, 0.049, -0.16, redDotMat);
    addBox(0.028, 0.011, 0.012, 0, 0.047, 0.045, darkSteelMat);
    muzzleZ = -0.25;

    // Two-handed tactical pistol grip stance
    addGlovedHand(0.0, -0.068, 0.038, 0.15, 0.08, 0.08, true);
    leftHand = addGlovedHand(-0.026, -0.074, 0.024, 0.2, -0.35, -0.28, false);
  } else if (weapon.modelStyle === 'gl') {
    // M32 MGL 6-shot rotary drum grenade launcher!
    addGeo(makeBeveledBox(0.058, 0.072, 0.22, 0.005), 0, 0.015, 0.03, bodyMat);
    // Collapsible tactical stock
    addCyl(0.017, 0.017, 0.22, 0, 0.012, 0.22, darkSteelMat);
    addBox(0.046, 0.125, 0.03, 0, -0.008, 0.33, polymerMat);
    // Short thick 40mm barrel + vented muzzle shroud
    addCyl(0.032, 0.034, 0.36, 0, 0.018, -0.34, darkSteelMat, Math.PI / 2, 16);
    addCyl(0.038, 0.038, 0.03, 0, 0.018, -0.51, steelMat, Math.PI / 2, 16);
    addPicatinnyRail(0.062, 0.08, -0.26, 0.028);
    // Revolving 6-chamber cylinder drum (drops out during reload!)
    const drumG = new THREE.Group();
    drumG.position.set(0, -0.012, -0.11);
    const drumBody = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.165, 18), steelMat);
    drumBody.rotation.x = Math.PI / 2;
    drumG.add(drumBody);
    for (let c = 0; c < 6; c++) {
      const a = (c / 6) * Math.PI * 2;
      const shell = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.172, 10), brassMat);
      shell.rotation.x = Math.PI / 2;
      shell.position.set(Math.cos(a) * 0.046, Math.sin(a) * 0.046, 0);
      drumG.add(shell);
    }
    magazine.add(drumG);
    // Pistol grip & forward vertical grip
    addGeo(makeBeveledBox(0.034, 0.12, 0.05, 0.005), 0, -0.078, 0.06, polymerMat, -0.2);
    addCyl(0.019, 0.019, 0.115, 0, -0.088, -0.29, polymerMat, 0.1);
    muzzleZ = -0.56;

    addGlovedHand(0.004, -0.072, 0.065, 0.15, 0.06, 0.06, true);
    leftHand = addGlovedHand(-0.018, -0.072, -0.29, 0.12, -0.24, -0.2, false);
  } else if (weapon.modelStyle === 'launcher') {
    const isRpg7 = weapon.id === 'rpg7';
    if (isRpg7) {
      // Iconic RPG-7V: steel launch tube, laminated wood heat shield, flared rear bell, PG-7V warhead!
      const woodHeatMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x7c4b27,
          map: tex?.woodGrainTex,
          roughness: 0.62,
          metalness: 0.06,
        })
      );
      const warheadMat = track(
        new THREE.MeshStandardMaterial({
          color: 0x4c5838,
          roughness: 0.45,
          metalness: 0.35,
        })
      );
      addCyl(0.036, 0.036, 0.96, 0, 0, -0.08, darkSteelMat, Math.PI / 2, 16);
      // Central wooden thermal heat shield wrap
      addCyl(0.052, 0.052, 0.38, 0, 0, -0.02, woodHeatMat, Math.PI / 2, 16);
      // Flared rear exhaust cone
      addCyl(0.04, 0.078, 0.22, 0, 0, 0.48, steelMat, Math.PI / 2, 16);
      // Removable PG-7V anti-tank rocket warhead protruding out the muzzle!
      const whStem = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.024, 0.2, 12), warheadMat);
      whStem.rotation.x = Math.PI / 2;
      whStem.position.set(0, 0, -0.62);
      magazine.add(whStem);
      const whRearCone = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.026, 0.14, 14), warheadMat);
      whRearCone.rotation.x = Math.PI / 2;
      whRearCone.position.set(0, 0, -0.76);
      magazine.add(whRearCone);
      const whNoseCone = new THREE.Mesh(new THREE.ConeGeometry(0.062, 0.22, 14), warheadMat);
      whNoseCone.rotation.x = -Math.PI / 2;
      whNoseCone.position.set(0, 0, -0.94);
      magazine.add(whNoseCone);
      const whTip = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.014, 0.08, 10), brassMat);
      whTip.rotation.x = -Math.PI / 2;
      whTip.position.set(0, 0, -1.07);
      magazine.add(whTip);
      // Dual wooden/bakelite grips + iron leaf sight
      addBox(0.036, 0.115, 0.05, 0, -0.088, -0.16, woodHeatMat, -0.16);
      addBox(0.034, 0.105, 0.046, 0, -0.084, 0.08, woodHeatMat, 0.12);
      addBox(0.016, 0.062, 0.014, 0, 0.066, -0.46, steelMat);
      addBox(0.018, 0.045, 0.016, 0, 0.058, 0.04, steelMat);
      muzzleZ = -1.05;
      addGlovedHand(0.0, -0.085, -0.16, 0.1, 0, 0, true);
      leftHand = addGlovedHand(-0.02, -0.08, 0.07, 0.16, -0.2, 0.12, false);
    } else {
      // Detailed shoulder tube launcher (RPG-42 / PCML / MAAWS / Titan / Vorona)
      addCyl(0.064, 0.064, 0.94, 0, 0.0, -0.14, bodyMat, Math.PI / 2, 18);
      for (const rz of [-0.46, -0.28, -0.08, 0.12]) {
        addCyl(0.07, 0.07, 0.035, 0, 0, rz, darkSteelMat, Math.PI / 2, 18);
      }
      addCyl(0.072, 0.095, 0.18, 0, 0.0, 0.36, darkSteelMat, Math.PI / 2, 18);
      addCyl(0.075, 0.07, 0.12, 0, 0.0, -0.58, accentMat, Math.PI / 2, 18);
      addBox(0.04, 0.12, 0.056, 0, -0.095, -0.11, polymerMat, -0.18);
      addBox(0.038, 0.10, 0.048, 0, -0.092, -0.36, polymerMat, 0.1);
      addGeo(makeBeveledBox(0.058, 0.088, 0.15, 0.005), -0.078, 0.066, -0.18, steelMat);
      addCyl(0.027, 0.027, 0.06, -0.078, 0.07, -0.265, lensMat);
      // Removable rear rocket pod visual for reload animation
      addMagMesh(new THREE.CylinderGeometry(0.052, 0.052, 0.38, 12), 0, 0, 0.25, accentMat, Math.PI / 2);
      muzzleZ = -0.68;

      addGlovedHand(0.0, -0.09, -0.1, 0.1, 0, 0, true);
      leftHand = addGlovedHand(-0.02, -0.09, -0.35, 0.18, -0.2, 0.15, false);
    }
  } else {
    const isBullpup = weapon.modelStyle === 'bullpup';
    const isMG = weapon.modelStyle === 'mg';
    const isSniper = weapon.modelStyle === 'sniper' || weapon.modelStyle === 'amr';
    const isSMG = weapon.modelStyle === 'smg';
    const isAK = weapon.modelStyle === 'ak';
    const bLen = Math.max(0.24, Math.min(0.88, weapon.barrelLength));

    // Upper & lower beveled receiver
    const recLen = isBullpup ? 0.43 : isSMG ? 0.27 : isSniper ? 0.45 : 0.35;
    const recH = isMG ? 0.096 : isSniper ? 0.076 : 0.074;
    const recW = isMG ? 0.068 : 0.054;
    addGeo(makeBeveledBox(recW, recH * 0.62, recLen, 0.005), 0, 0.028, -0.05, bodyMat);
    addGeo(makeBeveledBox(recW - 0.005, recH * 0.5, recLen * 0.88, 0.004), 0, -0.012, -0.035, isAK ? steelMat : bodyMat);

    // Ejection port + brass bolt carrier
    addBox(0.012, 0.022, 0.078, recW / 2 - 0.002, 0.03, -0.055, darkSteelMat);
    addBox(0.009, 0.016, 0.056, recW / 2 + 0.001, 0.03, -0.058, isAK ? steelMat : brassMat);

    // Top Picatinny rail teeth
    addPicatinnyRail(0.028 + recH * 0.31 + 0.004, recLen * 0.42 - 0.05, -recLen * 0.5 - 0.05, 0.028);

    // Sculpted buttstock + cheek rest + rubber buttpad
    if (!isBullpup) {
      const stockLen = isSMG ? 0.16 : isSniper ? 0.29 : 0.24;
      const stockZ = recLen / 2 + stockLen / 2 - 0.055;
      addGeo(
        makeBeveledBox(0.038, isSniper ? 0.074 : 0.062, stockLen, 0.005),
        0,
        0.004,
        stockZ,
        isAK ? accentMat : polymerMat
      );
      if (isSniper) {
        // Adjustable cheek riser
        addGeo(makeBeveledBox(0.042, 0.032, 0.11, 0.004), 0, 0.042, stockZ + 0.01, darkSteelMat);
      }
      addBox(0.046, 0.108, 0.028, 0, -0.008, recLen / 2 + stockLen - 0.045, darkSteelMat);
    } else {
      addGeo(makeBeveledBox(0.058, 0.122, 0.045, 0.006), 0, -0.008, recLen / 2 - 0.04, polymerMat);
    }

    // Handguard with cooling slots / wood laminate grip
    const hgLen = isSMG ? 0.15 : isSniper ? 0.35 : isMG ? 0.33 : 0.27;
    const hgZ = -recLen / 2 - hgLen / 2 + 0.025;
    addGeo(
      makeBeveledBox(isMG ? 0.072 : 0.05, isMG ? 0.072 : 0.054, hgLen, 0.006),
      0,
      0.018,
      hgZ,
      isAK ? accentMat : bodyMat
    );
    // Side rail cooling slots / heat shield detail
    const slotCount = isSMG ? 3 : 5;
    for (let i = 0; i < slotCount; i++) {
      const sz = hgZ + hgLen * 0.36 - i * (hgLen * 0.72) / slotCount;
      addBox(isMG ? 0.076 : 0.054, 0.011, 0.022, 0, 0.019, sz, darkSteelMat);
    }
    if (!isAK) {
      addPicatinnyRail(0.048, hgZ + hgLen * 0.45, hgZ - hgLen * 0.45, 0.024);
    }

    // Barrel + Gas block + Gas tube + Muzzle brake
    const barrelStartZ = hgZ - hgLen / 2;
    const barrelZ = barrelStartZ - bLen * 0.33;
    const barrelR = weapon.modelStyle === 'amr' ? 0.018 : isSniper ? 0.014 : isMG ? 0.013 : 0.0105;
    addCyl(barrelR, barrelR * 1.12, bLen, 0, 0.028, barrelZ, darkSteelMat);
    // Upper gas tube (AK / rifle silhouette)
    if (!isSMG && !isSniper) {
      addCyl(0.0085, 0.0085, hgLen * 0.95, 0, 0.048, hgZ - 0.04, steelMat);
      addBox(0.024, 0.036, 0.026, 0, 0.038, barrelStartZ - 0.045, steelMat);
    }
    // Muzzle brake / flash hider
    const mbZ = barrelZ - bLen / 2;
    if (weapon.modelStyle === 'amr') {
      addGeo(makeBeveledBox(0.052, 0.04, 0.095, 0.004), 0, 0.028, mbZ - 0.02, steelMat);
      addBox(0.055, 0.018, 0.016, 0, 0.028, mbZ - 0.005, darkSteelMat);
      addBox(0.055, 0.018, 0.016, 0, 0.028, mbZ - 0.038, darkSteelMat);
    } else {
      addCyl(barrelR * 1.48, barrelR * 1.35, 0.056, 0, 0.028, mbZ, steelMat);
      addBox(barrelR * 3.1, 0.008, 0.014, 0, 0.028, mbZ - 0.006, darkSteelMat);
    }
    muzzleZ = mbZ - 0.045;

    // Magazine (authentic curved AK/AR magazines inside removable magazine group!)
    if (isMG) {
      addMagMesh(makeBeveledBox(0.118, 0.132, 0.14, 0.006), 0, -0.088, -0.11, polymerMat);
      for (let b = 0; b < 5; b++) {
        addMagMesh(
          new THREE.CylinderGeometry(0.0055, 0.0055, 0.042, 8),
          0.042 + b * 0.004,
          -0.018 + b * 0.011,
          -0.095,
          brassMat,
          Math.PI / 2
        );
      }
    } else if (isBullpup) {
      addMagMesh(makeCurvedMagGeo(0.032, 0.16, 0.068, 0.025), 0, -0.012, 0.10, polymerMat);
    } else if (isAK) {
      addMagMesh(makeCurvedMagGeo(0.032, 0.195, 0.064, -0.068), 0, -0.016, -0.115, accentMat);
      addMagMesh(new THREE.BoxGeometry(0.036, 0.014, 0.068), 0, -0.19, -0.17, darkSteelMat, -0.45);
    } else if (isSniper) {
      addMagMesh(makeBeveledBox(0.038, 0.10, 0.115, 0.004), 0, -0.062, -0.09, steelMat);
    } else {
      addMagMesh(makeCurvedMagGeo(0.031, 0.165, 0.062, -0.032), 0, -0.016, -0.11, polymerMat);
    }

    // Pistol grip + trigger guard
    const gripZ = isBullpup ? -0.13 : 0.042;
    addGeo(makeBeveledBox(0.032, 0.118, 0.046, 0.005), 0, -0.072, gripZ, polymerMat, -0.25);
    addBox(0.014, 0.006, 0.056, 0, -0.048, gripZ - 0.045, darkSteelMat);

    // Folding bipod legs for MG / DMR / Sniper
    if (isMG || isSniper || weapon.modelStyle === 'dmr') {
      addCyl(0.008, 0.008, 0.21, -0.034, -0.032, hgZ - hgLen / 2 + 0.04, steelMat, 1.32);
      addCyl(0.008, 0.008, 0.21, 0.034, -0.032, hgZ - hgLen / 2 + 0.04, steelMat, 1.32);
      addCyl(0.013, 0.013, 0.025, -0.034, -0.058, hgZ - hgLen / 2 - 0.06, polymerMat, 1.32);
      addCyl(0.013, 0.013, 0.025, 0.034, -0.058, hgZ - hgLen / 2 - 0.06, polymerMat, 1.32);
    }

    // Charging handle knob (slides back during bolt-rack reload stage)
    chargingHandleRestZ = isAK ? -0.095 : 0.02;
    chargingHandle = addBox(0.028, 0.014, 0.02, 0.038, 0.034, chargingHandleRestZ, steelMat);

    // Iron sight post (when no optic)
    if (opticId === 'iron') {
      addBox(0.006, 0.034, 0.01, 0, 0.062, hgZ - hgLen / 2 + 0.015, steelMat);
      addBox(0.028, 0.028, 0.022, 0, 0.064, 0.052, steelMat);
      addBox(0.004, 0.006, 0.004, 0, 0.075, hgZ - hgLen / 2 + 0.015, redDotMat);
    }

    // Tactical gloved hands gripping pistol grip & handguard
    addGlovedHand(0.004, -0.064, gripZ + 0.01, 0.16, 0.08, 0.06, true);
    leftHand = addGlovedHand(-0.022, -0.018, hgZ - 0.02, 0.06, -0.45, -0.35, false);
  }

  // Optical Sight Attachments (Standoff-grade detailed tubes, turrets & reflective lenses)
  if (opticId === 'aco') {
    addGeo(makeBeveledBox(0.036, 0.022, 0.058, 0.003), 0, 0.076, -0.04, darkSteelMat);
    addBox(0.032, 0.032, 0.009, 0, 0.096, -0.062, steelMat);
    addBox(0.026, 0.024, 0.005, 0, 0.096, -0.065, lensMat);
    addBox(0.004, 0.004, 0.004, 0, 0.096, -0.052, redDotMat);
  } else if (opticId === 'holo') {
    addGeo(makeBeveledBox(0.048, 0.048, 0.082, 0.004), 0, 0.088, -0.042, darkSteelMat);
    addBox(0.04, 0.036, 0.008, 0, 0.092, -0.078, lensMat);
    addBox(0.005, 0.005, 0.004, 0, 0.092, -0.048, redDotMat);
    addBox(0.05, 0.008, 0.065, 0, 0.114, -0.042, steelMat);
  } else if (opticId === 'rco4x') {
    // ACOG-style RCO 4x with fiber strip & tapered objective bell
    addBox(0.034, 0.022, 0.075, 0, 0.074, -0.04, darkSteelMat);
    addCyl(0.022, 0.022, 0.145, 0, 0.096, -0.04, steelMat);
    addCyl(0.029, 0.022, 0.045, 0, 0.096, -0.125, steelMat);
    addCyl(0.024, 0.024, 0.009, 0, 0.096, -0.149, lensMat);
    addCyl(0.005, 0.005, 0.08, 0, 0.121, -0.04, redDotMat);
    addCyl(0.011, 0.011, 0.022, 0.025, 0.096, -0.045, darkSteelMat, 0);
  } else if (opticId === 'ams8x' || opticId === 'lrps16x') {
    const sLen = opticId === 'lrps16x' ? 0.36 : 0.28;
    // Dual scope rings
    addBox(0.038, 0.032, 0.024, 0, 0.08, -0.01, darkSteelMat);
    addBox(0.038, 0.032, 0.024, 0, 0.08, -0.14, darkSteelMat);
    // Main scope tube + sunshade bell
    addCyl(0.022, 0.022, sLen, 0, 0.104, -0.08, steelMat);
    addCyl(0.035, 0.023, 0.072, 0, 0.104, -0.08 - sLen / 2, steelMat);
    addCyl(0.031, 0.031, 0.01, 0, 0.104, -0.08 - sLen / 2 - 0.037, lensMat);
    // Elevation & windage adjustment turret knobs
    addCyl(0.015, 0.015, 0.032, 0, 0.132, -0.075, darkSteelMat, 0);
    addCyl(0.013, 0.013, 0.028, 0.029, 0.104, -0.075, darkSteelMat, 0, 12).rotation.z = Math.PI / 2;
  }

  // Ribbed tactical suppressor
  if (suppressed && weapon.canSuppress) {
    const supLen = weapon.modelStyle === 'pistol' ? 0.15 : 0.19;
    const supR = weapon.modelStyle === 'pistol' ? 0.018 : 0.023;
    addCyl(supR, supR, supLen, 0, muzzleY, muzzleZ - supLen / 2 + 0.02, darkSteelMat, Math.PI / 2, 16);
    for (let r = 0; r < 3; r++) {
      addCyl(
        supR + 0.0025,
        supR + 0.0025,
        0.012,
        0,
        muzzleY,
        muzzleZ - 0.02 - r * (supLen * 0.3),
        steelMat,
        Math.PI / 2,
        16
      );
    }
    muzzleZ -= supLen - 0.02;
  }

  // Muzzle flash star mesh
  const flashGeo = new THREE.OctahedronGeometry(suppressed ? 0.045 : 0.115, 0);
  const muzzleFlash = new THREE.Mesh(flashGeo, flashMat);
  muzzleFlash.position.set(0, muzzleY, muzzleZ - 0.04);
  muzzleFlash.scale.set(0.85, 0.85, 1.9);
  muzzleFlash.visible = false;
  group.add(muzzleFlash);

  const dispose = () => {
    group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
    mats.forEach((m) => m.dispose());
  };

  return {
    group,
    muzzleOffset: new THREE.Vector3(0, muzzleY, muzzleZ),
    muzzleFlash,
    magazine,
    leftHand: leftHand!,
    leftHandRest: leftHand!.position.clone(),
    leftHandRestRot: leftHand!.rotation.clone(),
    chargingHandle,
    chargingHandleRestZ,
    dispose,
  };
}

export interface SoldierRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  headGroup: THREE.Group;
  gunGroup: THREE.Group;
  leftLeg: THREE.Group;
  rightLeg: THREE.Group;
  leftArm: THREE.Group;
  rightArm: THREE.Group;
  muzzleFlash: THREE.Mesh;
  hitMeshes: THREE.Mesh[];
  nameTag: THREE.Sprite;
  faction: FactionId;
  setFaction: (f: FactionId, name: string, showTag: boolean, isEnemy?: boolean, hpRatio?: number) => void;
  setStance: (stance: 'stand' | 'crouch' | 'prone') => void;
  setWalkCycle: (speed: number, time: number, firing?: boolean, ads?: boolean) => void;
  dispose: () => void;
}

/**
 * Anatomically proportioned tactical soldier rig with camo uniform texture,
 * MOLLE plate carrier + mag pouches + radio antenna, rounded limbs with knee/elbow pads,
 * balaclava face, high-cut FAST ballistic helmet with rails & goggles, and rifle.
 */
export function buildSoldierModel(
  playerId: string,
  faction: FactionId,
  callsign: string,
  tex?: ProceduralTextures
): SoldierRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const meta = FACTION_META[faction];
  const uniformMat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : meta.uniformHex,
    map: pickCamo(faction, tex),
    roughness: 0.88,
    metalness: 0.04,
  });
  const gearMat = new THREE.MeshStandardMaterial({
    color: meta.gearHex,
    map: tex?.polymerGripTex,
    roughness: 0.72,
    metalness: 0.14,
  });
  const faceMat = new THREE.MeshStandardMaterial({
    color: tex ? 0xffffff : 0xc29979,
    map: tex?.soldierFaceTex,
    roughness: 0.78,
    metalness: 0.02,
  });
  const bootMat = new THREE.MeshStandardMaterial({
    color: 0x26211a,
    roughness: 0.76,
    metalness: 0.1,
  });
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x2d2b26,
    roughness: 0.6,
    metalness: 0.25,
  });
  const patchMat = new THREE.MeshStandardMaterial({
    color: meta.hex,
    roughness: 0.55,
    metalness: 0.12,
  });
  const gunMat = new THREE.MeshStandardMaterial({
    color: 0x26292c,
    map: tex?.gunMetalTex,
    roughness: 0.34,
    metalness: 0.84,
  });
  const goggleMat = new THREE.MeshStandardMaterial({
    color: 0x16242a,
    roughness: 0.12,
    metalness: 0.92,
  });

  const hitMeshes: THREE.Mesh[] = [];
  const tagHit = (mesh: THREE.Mesh, zone: 'head' | 'torso' | 'limb') => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { targetType: 'player', targetId: playerId, zone };
    hitMeshes.push(mesh);
  };

  // Multi-part articulated Legs (thigh -> knee pad -> shin -> laced boot)
  const buildLeg = (xPos: number): THREE.Group => {
    const leg = new THREE.Group();
    leg.position.set(xPos, 0.84, 0);

    const thigh = new THREE.Mesh(new THREE.CylinderGeometry(0.095, 0.082, 0.42, 10), uniformMat);
    thigh.position.y = -0.21;
    tagHit(thigh, 'limb');
    leg.add(thigh);

    const kneePad = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), padMat);
    kneePad.position.set(0, -0.43, -0.055);
    kneePad.scale.set(0.95, 1.05, 0.72);
    leg.add(kneePad);

    const shin = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.068, 0.38, 10), uniformMat);
    shin.position.y = -0.61;
    tagHit(shin, 'limb');
    leg.add(shin);

    const bootShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.07, 0.11, 10), bootMat);
    bootShaft.position.y = -0.77;
    bootShaft.castShadow = true;
    leg.add(bootShaft);

    const bootFoot = new THREE.Mesh(makeBeveledBox(0.135, 0.095, 0.27, 0.022), bootMat);
    bootFoot.position.set(0, -0.8, -0.06);
    bootFoot.castShadow = true;
    leg.add(bootFoot);

    bodyGroup.add(leg);
    return leg;
  };
  const leftLeg = buildLeg(-0.125);
  const rightLeg = buildLeg(0.125);

  // Pelvis / tactical belt with holster
  const pelvis = new THREE.Mesh(makeBeveledBox(0.41, 0.16, 0.26, 0.03), uniformMat);
  pelvis.position.set(0, 0.87, 0);
  tagHit(pelvis, 'torso');
  bodyGroup.add(pelvis);
  const belt = new THREE.Mesh(new THREE.BoxGeometry(0.43, 0.055, 0.28), padMat);
  belt.position.set(0, 0.94, 0);
  bodyGroup.add(belt);
  // Drop-leg holster
  const holster = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.15, 0.1), padMat);
  holster.position.set(0.21, 0.69, 0);
  bodyGroup.add(holster);

  // Sculpted Torso + Plate Carrier Vest + 3 Mag Pouches + Radio + Assault Pack
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.175, 0.56, 12), uniformMat);
  torso.scale.set(1.12, 1, 0.72);
  torso.position.set(0, 1.18, 0);
  tagHit(torso, 'torso');
  bodyGroup.add(torso);

  const vest = new THREE.Mesh(makeBeveledBox(0.44, 0.41, 0.30, 0.032), gearMat);
  vest.position.set(0, 1.19, 0);
  tagHit(vest, 'torso');
  bodyGroup.add(vest);

  // Front MOLLE triple magazine pouches
  for (const px of [-0.11, 0, 0.11]) {
    const pouch = new THREE.Mesh(makeBeveledBox(0.088, 0.135, 0.068, 0.01), gearMat);
    pouch.position.set(px, 1.07, -0.17);
    bodyGroup.add(pouch);
  }
  // Chest radio & flexible whip antenna
  const radio = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.12, 0.05), padMat);
  radio.position.set(-0.15, 1.25, -0.16);
  bodyGroup.add(radio);
  const antenna = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.32, 6), padMat);
  antenna.position.set(-0.17, 1.46, 0.15);
  antenna.rotation.x = -0.12;
  bodyGroup.add(antenna);

  // Assault Backpack
  const pack = new THREE.Mesh(makeBeveledBox(0.32, 0.39, 0.17, 0.032), gearMat);
  pack.position.set(0, 1.18, 0.22);
  pack.castShadow = true;
  bodyGroup.add(pack);
  const packPocket = new THREE.Mesh(makeBeveledBox(0.24, 0.18, 0.06, 0.015), gearMat);
  packPocket.position.set(0, 1.08, 0.31);
  bodyGroup.add(packPocket);

  // Multi-part Arms (shoulder pauldron -> bicep -> elbow pad -> forearm -> tactical glove)
  const buildArm = (isRight: boolean): THREE.Group => {
    const sign = isRight ? 1 : -1;
    const arm = new THREE.Group();
    arm.position.set(sign * 0.27, 1.36, 0);

    const shoulder = new THREE.Mesh(new THREE.SphereGeometry(0.085, 8, 8), uniformMat);
    shoulder.castShadow = true;
    arm.add(shoulder);

    // Faction ID patch armband
    const patch = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.072, 0.065, 10), patchMat);
    patch.position.set(0, -0.09, 0);
    arm.add(patch);

    const bicep = new THREE.Mesh(new THREE.CylinderGeometry(0.072, 0.062, 0.24, 10), uniformMat);
    bicep.position.set(0, -0.14, 0);
    tagHit(bicep, 'limb');
    arm.add(bicep);

    const elbow = new THREE.Mesh(new THREE.SphereGeometry(0.056, 8, 8), padMat);
    elbow.position.set(0, -0.27, 0.015);
    arm.add(elbow);

    const forearm = new THREE.Mesh(new THREE.CylinderGeometry(0.058, 0.048, 0.24, 10), uniformMat);
    forearm.position.set(0, -0.37, -0.05);
    forearm.rotation.x = 0.45;
    tagHit(forearm, 'limb');
    arm.add(forearm);

    const glove = new THREE.Mesh(new THREE.SphereGeometry(0.052, 8, 8), padMat);
    glove.position.set(0, -0.47, -0.1);
    arm.add(glove);

    arm.rotation.x = isRight ? 1.16 : 1.08;
    arm.rotation.z = isRight ? -0.12 : 0.24;
    bodyGroup.add(arm);
    return arm;
  };
  const lArm = buildArm(false);
  const rArm = buildArm(true);

  // Neck + Sculpted Head (balaclava) + High-cut FAST Ballistic Helmet + NVG mount + Goggles
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.12, 10), padMat);
  neck.position.set(0, 1.47, 0);
  bodyGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, 1.59, 0);
  bodyGroup.add(headGroup);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.125, 14, 12), faceMat);
  head.scale.set(0.95, 1.08, 1.02);
  // Rotate so face opening points forward along -Z
  head.rotation.y = Math.PI / 2;
  tagHit(head, 'head');
  headGroup.add(head);

  // High-cut ballistic FAST helmet dome
  const helmet = new THREE.Mesh(
    new THREE.SphereGeometry(0.156, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.62),
    gearMat
  );
  helmet.position.set(0, 0.035, 0.01);
  helmet.scale.set(1.02, 0.94, 1.1);
  tagHit(helmet, 'head');
  headGroup.add(helmet);

  // Helmet side ARC accessory rails + NVG front shroud
  for (const sx of [-0.145, 0.145]) {
    const rail = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.036, 0.13), padMat);
    rail.position.set(sx, 0.05, 0.01);
    headGroup.add(rail);
  }
  const nvgMount = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.06, 0.036), padMat);
  nvgMount.position.set(0, 0.088, -0.148);
  headGroup.add(nvgMount);

  // Bright faction band around helmet for crisp team recognition
  const helmetBand = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.015, 6, 16), patchMat);
  helmetBand.rotation.x = Math.PI / 2;
  helmetBand.position.set(0, 0.062, 0.01);
  headGroup.add(helmetBand);

  // Tinted ballistic goggles over eyes
  const visor = new THREE.Mesh(makeBeveledBox(0.20, 0.068, 0.068, 0.012), goggleMat);
  visor.position.set(0, 0.032, -0.12);
  headGroup.add(visor);

  // Detailed 3rd-person assault rifle in hands (points along -Z)
  const gunGroup = new THREE.Group();
  gunGroup.position.set(0.19, 1.22, -0.34);
  const gunBody = new THREE.Mesh(makeBeveledBox(0.054, 0.09, 0.56, 0.008), gunMat);
  gunGroup.add(gunBody);
  const gunStock = new THREE.Mesh(new THREE.BoxGeometry(0.042, 0.10, 0.22), padMat);
  gunStock.position.set(0, -0.02, 0.34);
  gunGroup.add(gunStock);
  const gunMag = new THREE.Mesh(makeCurvedMagGeo(0.03, 0.16, 0.062, -0.045), padMat);
  gunMag.position.set(0, -0.035, -0.11);
  gunGroup.add(gunMag);
  const gunOptic = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.13, 8), padMat);
  gunOptic.rotation.x = Math.PI / 2;
  gunOptic.position.set(0, 0.072, 0.0);
  gunGroup.add(gunOptic);
  const gunBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.44, 8), gunMat);
  gunBarrel.rotation.x = Math.PI / 2;
  gunBarrel.position.set(0, 0.016, -0.46);
  gunGroup.add(gunBarrel);
  const muzzleFlash = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.12, 0),
    new THREE.MeshBasicMaterial({ color: 0xffd27a, transparent: true, opacity: 0.92 })
  );
  muzzleFlash.position.set(0, 0.016, -0.72);
  muzzleFlash.scale.set(0.9, 0.9, 2.0);
  muzzleFlash.visible = false;
  gunGroup.add(muzzleFlash);
  bodyGroup.add(gunGroup);

  // Floating squad marker sprite
  let nameTag = createNameTagSprite(callsign, meta.color);
  nameTag.position.set(0, 2.12, 0);
  root.add(nameTag);

  let currentFaction = faction;
  let currentIsEnemy = false;
  let currentHpBucket = 10;
  let currentName = callsign;

  const rebuildTag = (name: string, f: FactionId, isEnemy: boolean, hpRatio: number) => {
    const m = FACTION_META[f];
    const tagColor = isEnemy ? '#ff5245' : m.color;
    const prevY = nameTag.position.y;
    root.remove(nameTag);
    (nameTag.material as THREE.SpriteMaterial).map?.dispose();
    nameTag.material.dispose();
    nameTag = createNameTagSprite(name, tagColor, isEnemy, hpRatio);
    nameTag.position.set(0, prevY, 0);
    root.add(nameTag);
  };

  const setFaction = (f: FactionId, name: string, showTag: boolean, isEnemy = false, hpRatio = 1) => {
    const hpBucket = Math.round(Math.max(0, Math.min(1, hpRatio)) * 10);
    if (f !== currentFaction) {
      currentFaction = f;
      const m = FACTION_META[f];
      if (tex) {
        uniformMat.map = pickCamo(f, tex) ?? null;
        uniformMat.needsUpdate = true;
      } else {
        uniformMat.color.setHex(m.uniformHex);
      }
      gearMat.color.setHex(m.gearHex);
      patchMat.color.setHex(m.hex);
      currentIsEnemy = isEnemy;
      currentHpBucket = hpBucket;
      currentName = name;
      rebuildTag(name, f, isEnemy, hpRatio);
    } else if (isEnemy !== currentIsEnemy || hpBucket !== currentHpBucket || name !== currentName) {
      currentIsEnemy = isEnemy;
      currentHpBucket = hpBucket;
      currentName = name;
      rebuildTag(name, f, isEnemy, hpRatio);
    }
    nameTag.visible = showTag;
  };

  let baseStance: 'stand' | 'crouch' | 'prone' = 'stand';

  const setStance = (stance: 'stand' | 'crouch' | 'prone') => {
    baseStance = stance;
    if (stance === 'stand') {
      bodyGroup.position.set(0, 0, 0);
      bodyGroup.rotation.x = 0;
      nameTag.position.y = 2.12;
    } else if (stance === 'crouch') {
      bodyGroup.position.set(0, -0.44, 0);
      bodyGroup.rotation.x = 0.08;
      nameTag.position.y = 1.68;
    } else {
      bodyGroup.position.set(0, -0.18, 0.25);
      bodyGroup.rotation.x = -Math.PI / 2 + 0.1;
      nameTag.position.y = 1.12;
    }
  };

  const setWalkCycle = (speed: number, time: number, firing = false, ads = false) => {
    const isMoving = speed > 0.25;
    const isSprinting = speed > 5.4;
    const freq = isSprinting ? 13.5 : 9.2;
    const amp = isMoving ? Math.min(0.8, speed * 0.13) : 0;
    const phase = time * freq;
    const swing = Math.sin(phase) * amp;

    leftLeg.rotation.x = swing;
    rightLeg.rotation.x = -swing;

    if (baseStance === 'stand') {
      const bob = isMoving ? Math.abs(Math.cos(phase)) * (isSprinting ? 0.09 : 0.045) : Math.sin(time * 2.1) * 0.012;
      bodyGroup.position.y = bob;
      bodyGroup.rotation.x = isSprinting ? -0.16 : isMoving ? -0.05 : 0;
    }

    const armPump = isMoving ? Math.cos(phase) * (isSprinting ? 0.18 : 0.06) : 0;
    lArm.rotation.x = ads ? 1.32 : isSprinting ? 0.92 + armPump : 1.08 + armPump;
    rArm.rotation.x = ads ? 1.38 : isSprinting ? 0.88 - armPump : 1.16 - armPump;

    const kick = firing ? Math.sin(time * 42) * 0.055 + 0.055 : 0;
    gunGroup.position.set(
      isSprinting ? 0.14 : 0.19,
      (ads ? 1.32 : isSprinting ? 1.14 : 1.22) + (isMoving ? Math.abs(Math.sin(phase)) * 0.024 : 0),
      -0.34 + kick
    );
    gunGroup.rotation.set(
      isSprinting ? -0.4 : firing ? 0.055 : 0,
      isSprinting ? 0.44 : 0,
      isSprinting ? 0.16 : 0
    );
    muzzleFlash.visible = firing && Math.sin(time * 55) > 0;
    if (muzzleFlash.visible) muzzleFlash.rotation.z = time * 17;
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
    uniformMat.dispose();
    gearMat.dispose();
    faceMat.dispose();
    bootMat.dispose();
    padMat.dispose();
    patchMat.dispose();
    gunMat.dispose();
    goggleMat.dispose();
    (muzzleFlash.material as THREE.Material).dispose();
    (nameTag.material as THREE.SpriteMaterial).map?.dispose();
    nameTag.material.dispose();
  };

  return {
    root,
    bodyGroup,
    headGroup,
    gunGroup,
    leftLeg,
    rightLeg,
    leftArm: lArm,
    rightArm: rArm,
    muzzleFlash,
    hitMeshes,
    nameTag,
    faction,
    setFaction,
    setStance,
    setWalkCycle,
    dispose,
  };
}

/**
 * Builds sculpted realistic 3D structures: bombed-out ruined houses,
 * burnt-out car wrecks, detailed intact houses/barns, bunkers, towers, radar & cover.
 */
export function buildObstacleMesh(
  o: StaticObstacle,
  tex: ProceduralTextures
): { group: THREE.Group; radarDish?: THREE.Object3D } {
  const group = new THREE.Group();
  group.position.set(o.x, o.y, o.z);
  group.rotation.y = o.rotY;

  const w = o.halfW * 2;
  const d = o.halfD * 2;
  const h = o.height;

  const concMat = new THREE.MeshStandardMaterial({
    map: tex.concrete,
    bumpMap: tex.wallBumpTex,
    bumpScale: 0.08,
    roughness: 0.9,
    metalness: 0.04,
  });
  const stoneMat = new THREE.MeshStandardMaterial({
    map: tex.stoneWall,
    bumpMap: tex.wallBumpTex,
    bumpScale: 0.06,
    roughness: 0.88,
    metalness: 0.02,
  });
  const brickRuinedMat = new THREE.MeshStandardMaterial({
    map: tex.brickRuinedTex,
    bumpMap: tex.wallBumpTex,
    bumpScale: 0.14,
    roughness: 0.94,
    metalness: 0.03,
    side: THREE.DoubleSide,
  });
  const roofMat = new THREE.MeshStandardMaterial({ map: tex.roofTile, roughness: 0.78, metalness: 0.05 });
  const tinRoofMat = new THREE.MeshStandardMaterial({
    map: tex.corrugatedRoofTex,
    roughness: 0.62,
    metalness: 0.58,
    side: THREE.DoubleSide,
  });
  const sandMat = new THREE.MeshStandardMaterial({ map: tex.sandbag, roughness: 0.95, metalness: 0.01 });
  const woodMat = new THREE.MeshStandardMaterial({ map: tex.woodCrate, roughness: 0.84, metalness: 0.05 });
  const charredWoodMat = new THREE.MeshStandardMaterial({ color: 0x2a231c, roughness: 0.96, metalness: 0.02 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x3b403c, roughness: 0.42, metalness: 0.78 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x202220, roughness: 0.52, metalness: 0.72 });
  const charredCarMat = new THREE.MeshStandardMaterial({
    map: tex.charredMetalTex,
    roughness: 0.82,
    metalness: 0.42,
    side: THREE.DoubleSide,
  });
  const rustRimMat = new THREE.MeshStandardMaterial({ color: 0x5c3723, roughness: 0.78, metalness: 0.55 });
  const vehMat = new THREE.MeshStandardMaterial({ color: 0x6f674e, roughness: 0.58, metalness: 0.38 });
  const glassMat = new THREE.MeshStandardMaterial({ color: 0x1e3038, roughness: 0.1, metalness: 0.92 });
  const scorchMat = new THREE.MeshBasicMaterial({
    color: 0x141210,
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
  });

  const addM = (mesh: THREE.Mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData = { targetType: 'obstacle', material: o.material };
    group.add(mesh);
    return mesh;
  };

  let radarDish: THREE.Object3D | undefined;

  if (o.kind === 'ruined_house') {
    // Bombed-out ruined brick house with jagged walls, exposed rebar, collapsed rafters & rubble piles
    const wallT = 0.42;

    // Ground soot scorch pad + rubble foundation
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(Math.max(w, d) * 0.74, 16), scorchMat);
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.05;
    group.add(scorch);

    const floorSlab = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.32, d + 0.3), concMat);
    floorSlab.position.y = -0.02;
    addM(floorSlab);

    // Jagged broken front wall (with blown-out window gaps)
    const makeJaggedWall = (len: number, pts: [number, number][]) => {
      const s = new THREE.Shape();
      s.moveTo(-len / 2, 0);
      s.lineTo(len / 2, 0);
      for (const [px, py] of pts) s.lineTo(px, py);
      s.closePath();
      return new THREE.ExtrudeGeometry(s, { depth: wallT, bevelEnabled: false });
    };

    const frontGeo = makeJaggedWall(w, [
      [w / 2, h * 0.72],
      [w * 0.25, h * 0.88],
      [w * 0.05, h * 0.34],
      [-w * 0.12, h * 0.48],
      [-w * 0.32, h * 0.96],
      [-w / 2, h * 0.84],
    ]);
    // Blown window cutout
    const frontWall = new THREE.Mesh(frontGeo, brickRuinedMat);
    frontWall.position.set(0, 0, d / 2 - wallT);
    addM(frontWall);

    const backGeo = makeJaggedWall(w, [
      [w / 2, h * 0.95],
      [w * 0.3, h * 0.92],
      [w * 0.08, h * 0.78],
      [-w * 0.18, h * 0.28],
      [-w * 0.4, h * 0.56],
      [-w / 2, h * 0.65],
    ]);
    const backWall = new THREE.Mesh(backGeo, brickRuinedMat);
    backWall.position.set(0, 0, -d / 2);
    addM(backWall);

    const leftGeo = makeJaggedWall(d, [
      [d / 2, h * 0.84],
      [d * 0.2, h * 0.98],
      [0, h * 0.74],
      [-d * 0.28, h * 0.86],
      [-d / 2, h * 0.65],
    ]);
    const leftWall = new THREE.Mesh(leftGeo, brickRuinedMat);
    leftWall.rotation.y = Math.PI / 2;
    leftWall.position.set(-w / 2, 0, 0);
    addM(leftWall);

    const rightGeo = makeJaggedWall(d, [
      [d / 2, h * 0.48],
      [d * 0.15, h * 0.24],
      [-d * 0.2, h * 0.44],
      [-d / 2, h * 0.76],
    ]);
    const rightWall = new THREE.Mesh(rightGeo, brickRuinedMat);
    rightWall.rotation.y = Math.PI / 2;
    rightWall.position.set(w / 2 - wallT, 0, 0);
    addM(rightWall);

    // Intact half window sills & charred window frames on standing walls
    const sill = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.14, 0.58), concMat);
    sill.position.set(-w * 0.32, h * 0.36, d / 2 - wallT * 0.5);
    addM(sill);
    const frameDark = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.3, 0.46), charredWoodMat);
    frameDark.position.set(-w * 0.32, h * 0.5, d / 2 - wallT * 0.5);
    addM(frameDark);

    // Exposed bent steel rebar rods jutting out of ruined edges
    const rebarGeo = new THREE.CylinderGeometry(0.032, 0.032, 1.15, 6);
    for (let i = 0; i < 6; i++) {
      const rod = new THREE.Mesh(rebarGeo, rustRimMat);
      rod.position.set(-w * 0.18 + i * 0.55, h * 0.46 + (i % 2) * 0.28, d / 2 - 0.18);
      rod.rotation.set(0.35 - (i % 3) * 0.25, 0, (i % 2 === 0 ? 1 : -1) * 0.42);
      addM(rod);
    }

    // Collapsed tilted charred roof rafters + crumpled corrugated tin roof slab
    for (let r = 0; r < 4; r++) {
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.26, d * 0.92), charredWoodMat);
      beam.position.set(-w * 0.35 + r * w * 0.22, h * (r < 2 ? 0.58 : 0.34), 0.1);
      beam.rotation.set(r < 2 ? 0.34 : -0.46, 0.06 * r, r === 2 ? 0.22 : 0);
      addM(beam);
    }
    const fallenTin = new THREE.Mesh(new THREE.BoxGeometry(w * 0.52, 0.09, d * 0.68), tinRoofMat);
    fallenTin.position.set(-w * 0.18, h * 0.62, -d * 0.08);
    fallenTin.rotation.set(0.32, 0.1, -0.34);
    addM(fallenTin);

    // Scattered brick & concrete rubble mounds inside and outside breach
    const rubbleGeo = new THREE.DodecahedronGeometry(0.55, 0);
    const rubbleSpots: [number, number, number, number][] = [
      [w * 0.38, 0.28, d * 0.46, 1.45],
      [w * 0.14, 0.22, d * 0.58, 1.15],
      [w * 0.44, 0.35, -d * 0.1, 1.55],
      [-w * 0.08, 0.26, -d * 0.48, 1.35],
      [-w * 0.25, 0.18, 0.2, 1.1],
      [w * 0.18, 0.32, -0.15, 1.3],
      [w * 0.56, 0.18, d * 0.25, 1.0],
    ];
    for (const [rx, ry, rz, rs] of rubbleSpots) {
      const m = new THREE.Mesh(rubbleGeo, rx % 2 > 0 ? concMat : brickRuinedMat);
      m.position.set(rx, ry, rz);
      m.scale.set(rs * 1.3, rs * 0.62, rs * 1.1);
      m.rotation.set(rx * 0.8, rz, 0.4);
      addM(m);
    }
  } else if (o.kind === 'burnt_car') {
    // Sculpted sedan/hatchback burnt-out car wreck with extruded side profile, gutted cabin & flat wheels
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(2.85, 16), scorchMat);
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.04;
    group.add(scorch);

    const chassisGroup = new THREE.Group();
    chassisGroup.rotation.z = 0.065; // tilted slightly onto flattened rim
    chassisGroup.rotation.x = -0.025;
    group.add(chassisGroup);

    const addCar = (m: THREE.Mesh) => {
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData = { targetType: 'obstacle', material: 'metal' };
      chassisGroup.add(m);
      return m;
    };

    // Sculpted lower hull profile extruded sideways (length 4.45m along Z)
    const bodyShape = new THREE.Shape();
    bodyShape.moveTo(-2.15, 0.32);
    bodyShape.lineTo(2.15, 0.32);
    bodyShape.lineTo(2.22, 0.82);
    bodyShape.lineTo(1.22, 0.92); // trunk deck
    bodyShape.lineTo(0.85, 0.92);
    bodyShape.lineTo(-0.92, 0.92);
    bodyShape.lineTo(-2.22, 0.78); // front nose
    bodyShape.closePath();
    const bodyGeo = new THREE.ExtrudeGeometry(bodyShape, {
      depth: 1.72,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.05,
      bevelSegments: 2,
    });
    bodyGeo.rotateY(Math.PI / 2);
    bodyGeo.translate(-0.86, 0, 0);
    addCar(new THREE.Mesh(bodyGeo, charredCarMat));

    // Gutted interior floor tub (visible through blown windows)
    addCar(new THREE.Mesh(new THREE.BoxGeometry(1.52, 0.25, 2.05), darkMetal)).position.set(0, 0.84, 0.05);

    // Bent roof slab + 6 slim window pillars (A, B, C)
    const roof = new THREE.Mesh(new THREE.BoxGeometry(1.56, 0.08, 1.72), charredCarMat);
    roof.position.set(0, 1.44, 0.14);
    roof.rotation.z = -0.04;
    addCar(roof);

    const pillarDefs: [number, number, number, number][] = [
      [-0.72, 1.18, -0.78, -0.45], // A-pillars
      [0.72, 1.18, -0.78, -0.45],
      [-0.74, 1.18, 0.14, 0], // B-pillars
      [0.74, 1.18, 0.14, 0],
      [-0.72, 1.18, 1.02, 0.38], // C-pillars
      [0.72, 1.18, 1.02, 0.38],
    ];
    for (const [px, py, pz, rx] of pillarDefs) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.62, 0.09), charredCarMat);
      p.position.set(px, py, pz);
      p.rotation.x = rx;
      addCar(p);
    }

    // Popped / crumpled open engine hood & dented bumpers
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.66, 0.07, 1.24), charredCarMat);
    hood.position.set(0, 1.04, -1.52);
    hood.rotation.x = 0.28;
    addCar(hood);
    const trunk = new THREE.Mesh(new THREE.BoxGeometry(1.64, 0.07, 0.84), charredCarMat);
    trunk.position.set(0, 1.0, 1.72);
    trunk.rotation.x = -0.22;
    addCar(trunk);

    const bumperGeo = new THREE.BoxGeometry(1.86, 0.22, 0.2);
    addCar(new THREE.Mesh(bumperGeo, darkMetal)).position.set(0, 0.42, -2.26);
    const rBumper = addCar(new THREE.Mesh(bumperGeo, darkMetal));
    rBumper.position.set(0, 0.38, 2.24);
    rBumper.rotation.z = -0.07;

    // Charred burnt-out steel wheel rims with shredded flat tires
    const rimGeo = new THREE.CylinderGeometry(0.28, 0.28, 0.26, 12);
    rimGeo.rotateZ(Math.PI / 2);
    const tireGeo = new THREE.TorusGeometry(0.32, 0.08, 6, 12);
    tireGeo.rotateY(Math.PI / 2);
    for (const [sx, sz, hasTire] of [
      [-0.86, -1.36, false],
      [0.86, -1.36, true],
      [-0.86, 1.32, true],
      [0.86, 1.32, false],
    ] as const) {
      const rim = new THREE.Mesh(rimGeo, rustRimMat);
      rim.position.set(sx, 0.32, sz);
      addCar(rim);
      if (hasTire) {
        const t = new THREE.Mesh(tireGeo, charredWoodMat);
        t.position.set(sx, 0.34, sz);
        addCar(t);
      }
    }
  } else if (o.kind === 'bunker') {
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concMat);
    body.position.y = h / 2 - 0.3;
    addM(body);
    // Reinforced blast apron & roof slab
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 0.85, 0.52, d + 0.85), concMat);
    roof.position.y = h - 0.14;
    addM(roof);
    const bag = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.48, 0.72), sandMat);
    bag.position.set(0, h + 0.34, d / 2 - 0.08);
    addM(bag);
    // Steel embrasure firing slit with hood
    const slit = new THREE.Mesh(new THREE.BoxGeometry(w * 0.58, 0.48, 0.42), darkMetal);
    slit.position.set(0, h * 0.6, d / 2 + 0.02);
    addM(slit);
    const slitLip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, 0.14, 0.65), concMat);
    slitLip.position.set(0, h * 0.78, d / 2 + 0.14);
    addM(slitLip);
  } else if (o.kind === 'house') {
    // Upgraded realistic village house with brick plinth foundation, framed windows, sills, eaves & chimney
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.28, 0.75, d + 0.28), concMat);
    plinth.position.y = 0.08;
    addM(plinth);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stoneMat);
    wall.position.y = h / 2 - 0.3;
    addM(wall);
    // Overhanging pitched terracotta roof
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.28, d * 0.66), roofMat);
    roofL.position.set(0, h + 0.24, -d * 0.24);
    roofL.rotation.x = -0.36;
    addM(roofL);
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.28, d * 0.66), roofMat);
    roofR.position.set(0, h + 0.24, d * 0.24);
    roofR.rotation.x = 0.36;
    addM(roofR);
    // Ridge beam & brick chimney
    const ridge = new THREE.Mesh(new THREE.BoxGeometry(w + 1.05, 0.22, 0.32), roofMat);
    ridge.position.y = h + 0.92;
    addM(ridge);
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.55, 0.85), brickRuinedMat);
    chimney.position.set(w * 0.28, h + 1.05, -d * 0.14);
    addM(chimney);
    // Recessed framed windows with sills & reflective glass
    for (const sx of [-w * 0.27, w * 0.27]) {
      for (const side of [1, -1]) {
        const frame = new THREE.Mesh(new THREE.BoxGeometry(1.32, 1.24, 0.16), darkMetal);
        frame.position.set(sx, h * 0.56, side * (d / 2 + 0.02));
        addM(frame);
        const pane = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.98, 0.18), glassMat);
        pane.position.set(sx, h * 0.56, side * (d / 2 + 0.03));
        group.add(pane);
        const sill = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.14, 0.32), concMat);
        sill.position.set(sx, h * 0.56 - 0.65, side * (d / 2 + 0.08));
        addM(sill);
      }
    }
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.26, 2.28, 0.16), woodMat);
    door.position.set(0, 0.85, d / 2 + 0.04);
    addM(door);
  } else if (o.kind === 'tower') {
    const legGeo = new THREE.BoxGeometry(0.28, h - 2.4, 0.28);
    for (const sx of [-o.halfW + 0.25, o.halfW - 0.25]) {
      for (const sz of [-o.halfD + 0.25, o.halfD - 0.25]) {
        const leg = new THREE.Mesh(legGeo, steelMat);
        leg.position.set(sx, (h - 2.4) / 2 - 0.3, sz);
        addM(leg);
      }
    }
    const deck = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.36, d + 0.7), steelMat);
    deck.position.y = h - 2.5;
    addM(deck);
    const guard = new THREE.Mesh(new THREE.BoxGeometry(w + 0.7, 0.92, 0.18), darkMetal);
    guard.position.set(0, h - 1.9, d / 2 + 0.25);
    addM(guard);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(w + 1.15, 0.24, d + 1.15), tinRoofMat);
    roof.position.y = h - 0.2;
    addM(roof);
  } else if (o.kind === 'radar') {
    const base = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.3, h * 0.62, 10), concMat);
    base.position.y = h * 0.31 - 0.4;
    addM(base);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 1.15, 2.2, 10), steelMat);
    neck.position.y = h * 0.68;
    addM(neck);
    const dishGroup = new THREE.Group();
    dishGroup.position.y = h * 0.84;
    const dish = new THREE.Mesh(
      new THREE.BoxGeometry(5.8, 1.7, 0.42),
      new THREE.MeshStandardMaterial({ color: 0xdeddd4, roughness: 0.5, metalness: 0.3 })
    );
    dish.castShadow = true;
    dishGroup.add(dish);
    const horn = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.45, 1.85), darkMetal);
    horn.position.set(0, 0, 0.92);
    dishGroup.add(horn);
    group.add(dishGroup);
    radarDish = dishGroup;
  } else if (o.kind === 'fueltank') {
    const tank = new THREE.Mesh(
      new THREE.CylinderGeometry(o.halfW * 0.88, o.halfW * 0.88, d, 18),
      new THREE.MeshStandardMaterial({ color: 0xc2b9a2, roughness: 0.42, metalness: 0.6 })
    );
    tank.rotation.x = Math.PI / 2;
    tank.position.y = o.halfW * 0.88 + 0.5;
    addM(tank);
    const bandMat = new THREE.MeshStandardMaterial({ color: 0xb04835, roughness: 0.5, metalness: 0.2 });
    const band = new THREE.Mesh(new THREE.CylinderGeometry(o.halfW * 0.9, o.halfW * 0.9, 0.72, 18), bandMat);
    band.rotation.x = Math.PI / 2;
    band.position.y = o.halfW * 0.88 + 0.5;
    addM(band);
    for (const sz of [-d * 0.34, d * 0.34]) {
      const stand = new THREE.Mesh(new THREE.BoxGeometry(w * 0.9, 1.15, 0.68), steelMat);
      stand.position.set(0, 0.35, sz);
      addM(stand);
    }
  } else if (o.kind === 'vehicle') {
    const hull = new THREE.Mesh(makeBeveledBox(2.38, 1.05, 5.1, 0.08), vehMat);
    hull.position.y = 1.06;
    addM(hull);
    const cabin = new THREE.Mesh(makeBeveledBox(2.18, 0.78, 2.9, 0.08), vehMat);
    cabin.position.set(0, 1.82, 0.15);
    addM(cabin);
    const windshield = new THREE.Mesh(new THREE.BoxGeometry(1.96, 0.52, 0.18), glassMat);
    windshield.position.set(0, 1.84, -1.26);
    windshield.rotation.x = -0.26;
    addM(windshield);
    const wheelGeo = new THREE.CylinderGeometry(0.55, 0.55, 0.42, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.15, 1.15]) {
      for (const sz of [-1.62, 1.62]) {
        const wh = new THREE.Mesh(wheelGeo, darkMetal);
        wh.position.set(sx, 0.55, sz);
        addM(wh);
      }
    }
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.48, 0.25, 12), darkMetal);
    ring.position.set(0, 2.3, 0.2);
    addM(ring);
  } else if (o.kind === 'wall') {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), concMat);
    wall.position.y = h / 2 - 0.3;
    addM(wall);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, 0.2, d + 0.18), concMat);
    cap.position.y = h - 0.22;
    addM(cap);
  } else if (o.kind === 'sandbag') {
    const base = new THREE.Mesh(makeBeveledBox(w, h * 0.56, d, 0.1), sandMat);
    base.position.y = h * 0.26;
    addM(base);
    const top = new THREE.Mesh(makeBeveledBox(w * 0.94, h * 0.48, d * 0.85, 0.1), sandMat);
    top.position.y = h * 0.74;
    addM(top);
  } else if (o.kind === 'dugout') {
    const postGeo = new THREE.CylinderGeometry(0.18, 0.21, h, 8);
    for (const sx of [-o.halfW + 0.35, o.halfW - 0.35]) {
      for (const sz of [-o.halfD + 0.35, o.halfD - 0.35]) {
        const post = new THREE.Mesh(postGeo, woodMat);
        post.position.set(sx, h / 2 - 0.15, sz);
        addM(post);
      }
    }
    const roofPlank = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.36, d + 0.4), woodMat);
    roofPlank.position.y = h - 0.1;
    addM(roofPlank);
    const bagTop = new THREE.Mesh(makeBeveledBox(w + 0.12, 0.48, d + 0.12, 0.08), sandMat);
    bagTop.position.y = h + 0.32;
    addM(bagTop);
  } else if (o.kind === 'duckboard') {
    const railGeo = new THREE.BoxGeometry(0.14, 0.08, d);
    for (const rx of [-w * 0.34, w * 0.34]) {
      const rail = new THREE.Mesh(railGeo, woodMat);
      rail.position.set(rx, 0.04, 0);
      rail.receiveShadow = true;
      group.add(rail);
    }
    const plankCount = Math.max(4, Math.round(d / 0.52));
    const plankGeo = new THREE.BoxGeometry(w, 0.06, 0.34);
    for (let i = 0; i < plankCount; i++) {
      const pz = -d / 2 + 0.26 + (i * (d - 0.52)) / Math.max(1, plankCount - 1);
      const plank = new THREE.Mesh(plankGeo, woodMat);
      plank.position.set(0, 0.09, pz);
      plank.receiveShadow = true;
      group.add(plank);
    }
  } else if (o.kind === 'wire') {
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x3b3630, roughness: 0.72, metalness: 0.75 });
    const postCount = Math.max(2, Math.round(w / 2.2) + 1);
    const stakeGeo = new THREE.BoxGeometry(0.12, h * 1.15, 0.12);
    for (let i = 0; i < postCount; i++) {
      const px = -w / 2 + 0.35 + (i * (w - 0.7)) / Math.max(1, postCount - 1);
      const s1 = new THREE.Mesh(stakeGeo, woodMat);
      s1.position.set(px, h * 0.48, 0);
      s1.rotation.x = 0.48;
      addM(s1);
      const s2 = new THREE.Mesh(stakeGeo, woodMat);
      s2.position.set(px, h * 0.48, 0);
      s2.rotation.x = -0.48;
      addM(s2);
    }
    const coilCount = Math.max(3, Math.round(w / 0.95));
    const coilGeo = new THREE.TorusGeometry(0.42, 0.032, 6, 12);
    for (let i = 0; i < coilCount; i++) {
      const cx = -w / 2 + 0.45 + (i * (w - 0.9)) / Math.max(1, coilCount - 1);
      const coil = new THREE.Mesh(coilGeo, wireMat);
      coil.position.set(cx, 0.48, i % 2 === 0 ? 0.08 : -0.08);
      coil.rotation.y = Math.PI / 2 + ((i % 3) - 1) * 0.25;
      group.add(coil);
    }
  } else if (o.kind === 'barn') {
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.3, 0.65, d + 0.3), concMat);
    plinth.position.y = 0.05;
    addM(plinth);
    const wall = new THREE.Mesh(new THREE.BoxGeometry(w, h * 0.72, d), woodMat);
    wall.position.y = h * 0.36 - 0.2;
    addM(wall);
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.3, d * 0.66), tinRoofMat);
    roofL.position.set(0, h * 0.85, -d * 0.24);
    roofL.rotation.x = -0.44;
    addM(roofL);
    const roofR = new THREE.Mesh(new THREE.BoxGeometry(w + 1.0, 0.3, d * 0.66), tinRoofMat);
    roofR.position.set(0, h * 0.85, d * 0.24);
    roofR.rotation.x = 0.44;
    addM(roofR);
    const door = new THREE.Mesh(new THREE.BoxGeometry(4.0, h * 0.56, 0.18), darkMetal);
    door.position.set(0, h * 0.26, d / 2 + 0.05);
    addM(door);
  } else if (o.kind === 'haybale') {
    const hayMat = new THREE.MeshStandardMaterial({ map: tex.hayTexture, roughness: 0.96, metalness: 0.0 });
    const bale = new THREE.Mesh(new THREE.CylinderGeometry(o.halfW * 0.95, o.halfW * 0.95, h * 1.1, 14), hayMat);
    bale.rotation.z = Math.PI / 2;
    bale.position.y = o.halfW * 0.9;
    addM(bale);
  } else if (o.kind === 'lamp') {
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, h, 8), steelMat);
    pole.position.y = h / 2;
    addM(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, 1.1), steelMat);
    arm.position.set(0, h - 0.15, 0.5);
    addM(arm);
    const bulb = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.1, 0.42),
      new THREE.MeshBasicMaterial({ color: 0xffe4ad })
    );
    bulb.position.set(0, h - 0.22, 0.95);
    group.add(bulb);
  } else if (o.kind === 'ammo_box') {
    // Military team-base ammo & medical resupply crate stack with amber stencil + white med cross
    const oliveMat = new THREE.MeshStandardMaterial({
      color: 0x3f4c34,
      map: tex.woodCrate,
      roughness: 0.72,
      metalness: 0.18,
    });
    const amberMat = new THREE.MeshBasicMaterial({ color: 0xf2b544 });
    const whiteMat = new THREE.MeshBasicMaterial({ color: 0xf2f4ee });
    const redCrossMat = new THREE.MeshBasicMaterial({ color: 0xd93829 });

    const pallet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.25, 0.16, d + 0.25), woodMat);
    pallet.position.y = 0.08;
    addM(pallet);

    const baseCrate = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, h * 0.76, d * 0.92), oliveMat);
    baseCrate.position.y = 0.16 + h * 0.38;
    addM(baseCrate);

    // Steel rim straps & bright amber "AMMO" band
    const band = new THREE.Mesh(new THREE.BoxGeometry(w * 0.94, 0.12, d * 0.94), amberMat);
    band.position.y = 0.16 + h * 0.56;
    group.add(band);

    // Companion white/red medkit case resting on top
    const medCase = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.32, 0.48), whiteMat);
    medCase.position.set(w * 0.2, 0.16 + h * 0.76 + 0.16, 0);
    addM(medCase);
    const crossH = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.06, 0.06), redCrossMat);
    crossH.position.set(w * 0.2, 0.16 + h * 0.76 + 0.33, 0);
    group.add(crossH);
    const crossV = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.26), redCrossMat);
    crossV.position.set(w * 0.2, 0.16 + h * 0.76 + 0.33, 0);
    group.add(crossV);

    // Floating green/amber tactical beacon ring at crate top
    const beacon = new THREE.Mesh(
      new THREE.TorusGeometry(0.32, 0.035, 6, 16),
      amberMat
    );
    beacon.rotation.x = Math.PI / 2;
    beacon.position.set(-w * 0.22, 0.16 + h * 0.78 + 0.12, 0);
    group.add(beacon);
  } else if (o.kind === 'base_flag') {
    const idLow = o.id.toLowerCase();
    const flagColor = idLow.includes('csat')
      ? FACTION_META.CSAT.hex
      : idLow.includes('aaf')
      ? FACTION_META.AAF.hex
      : FACTION_META.NATO.hex;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.1, h, 8), steelMat);
    pole.position.y = h / 2;
    pole.castShadow = true;
    group.add(pole);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.36, 10), concMat);
    base.position.y = 0.18;
    group.add(base);
    const banner = new THREE.Mesh(
      new THREE.BoxGeometry(2.6, 1.35, 0.06),
      new THREE.MeshStandardMaterial({ color: flagColor, roughness: 0.7, side: THREE.DoubleSide })
    );
    banner.position.set(1.32, h - 0.85, 0);
    group.add(banner);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 8), new THREE.MeshStandardMaterial({ color: 0xd99a38, metalness: 0.8, roughness: 0.2 }));
    finial.position.y = h + 0.12;
    group.add(finial);
  } else if (o.kind === 'wrecked_tank') {
    // Destroyed charred main battle tank along roadside with skewed turret & blown hatch
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(4.6, 16), scorchMat);
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.05;
    group.add(scorch);

    const chassis = new THREE.Group();
    chassis.rotation.z = 0.07;
    chassis.rotation.x = -0.04;
    group.add(chassis);

    const addT = (m: THREE.Mesh) => {
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData = { targetType: 'obstacle', material: 'metal' };
      chassis.add(m);
      return m;
    };

    const hull = new THREE.Mesh(makeBeveledBox(3.3, 1.05, 6.4, 0.12), charredCarMat);
    hull.position.y = 0.92;
    addT(hull);
    // Side tracks + road wheels
    for (const sx of [-1.62, 1.62]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.78, 6.5), darkMetal);
      track.position.set(sx, 0.56, 0);
      addT(track);
      for (const wz of [-2.4, -1.2, 0, 1.2, 2.4]) {
        const rw = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 0.62, 10), rustRimMat);
        rw.rotation.z = Math.PI / 2;
        rw.position.set(sx, 0.36, wz);
        addT(rw);
      }
    }
    // Skewed blown-out turret & bent 120mm cannon barrel
    const turret = new THREE.Group();
    turret.position.set(0.08, 1.62, 0.1);
    turret.rotation.y = 0.62;
    turret.rotation.z = -0.14;
    const tBody = new THREE.Mesh(makeBeveledBox(2.45, 0.72, 2.95, 0.12), charredCarMat);
    addT(tBody);
    turret.add(tBody);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.115, 4.1, 10), rustRimMat);
    barrel.rotation.x = Math.PI / 2 + 0.16;
    barrel.position.set(0, -0.05, -2.9);
    barrel.castShadow = true;
    turret.add(barrel);
    const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.08, 0.58), darkMetal);
    hatch.position.set(0.5, 0.58, 0.25);
    hatch.rotation.x = -1.1;
    turret.add(hatch);
    chassis.add(turret);
  } else if (o.kind === 'wrecked_apc') {
    // Destroyed 8x8 armored personnel carrier (BTR) along roadside
    const scorch = new THREE.Mesh(new THREE.CircleGeometry(4.2, 16), scorchMat);
    scorch.rotation.x = -Math.PI / 2;
    scorch.position.y = 0.05;
    group.add(scorch);

    const chassis = new THREE.Group();
    chassis.rotation.z = -0.08;
    group.add(chassis);

    const addA = (m: THREE.Mesh) => {
      m.castShadow = true;
      m.receiveShadow = true;
      m.userData = { targetType: 'obstacle', material: 'metal' };
      chassis.add(m);
      return m;
    };

    const body = new THREE.Mesh(makeBeveledBox(2.75, 1.15, 6.2, 0.14), charredCarMat);
    body.position.y = 1.1;
    addA(body);
    const nose = new THREE.Mesh(makeBeveledBox(2.65, 0.72, 1.5, 0.1), charredCarMat);
    nose.position.set(0, 0.96, -3.1);
    nose.rotation.x = 0.35;
    addA(nose);
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.92, 0.58, 10), rustRimMat);
    turret.position.set(0, 1.92, -0.45);
    addA(turret);
    const gun = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.06, 2.2, 8), darkMetal);
    gun.rotation.x = Math.PI / 2 + 0.18;
    gun.position.set(0, 1.95, -1.9);
    addA(gun);
    // 8 wheels (some burnt to bare rims)
    const rimGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.32, 10);
    rimGeo.rotateZ(Math.PI / 2);
    const tireGeo = new THREE.CylinderGeometry(0.52, 0.52, 0.34, 12);
    tireGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1.42, 1.42]) {
      for (const [wi, wz] of [-2.2, -0.75, 0.75, 2.2].entries()) {
        const bare = (wi + (sx > 0 ? 1 : 0)) % 3 === 0;
        const wh = new THREE.Mesh(bare ? rimGeo : tireGeo, bare ? rustRimMat : charredWoodMat);
        wh.position.set(sx, bare ? 0.38 : 0.52, wz);
        addA(wh);
      }
    }
  } else {
    const crate = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), woodMat);
    crate.position.y = h / 2 - 0.05;
    addM(crate);
  }

  return { group, radarDish };
}

export interface VehicleRig {
  root: THREE.Group;
  bodyGroup: THREE.Group;
  frontWheels: THREE.Group[];
  allWheelMeshes: THREE.Mesh[];
  brakeLights: THREE.Mesh[];
  steeringWheel: THREE.Group | null;
  driverSeatLocalPos: THREE.Vector3;
  glassPanes: THREE.Mesh[];
  shatterGlass: (glassIdx: number) => boolean;
  resetGlass: () => void;
  setDamagedState: (hpRatio: number, destroyed: boolean) => void;
  dispose: () => void;
}

/**
 * Builds a realistic drivable tactical vehicle (Tank / APC / MRAP / Truck / SUV)
 * with open interior cabin, contoured seats, dashboard gauges, turning steering wheel,
 * A/B/C pillars, wipers, side mirrors, fender arches, headlights/brake lamps,
 * and REAL transparent breakable glass windows!
 */
export function buildVehicleRig(snap: VehicleSnapshot, tex?: ProceduralTextures): VehicleRig {
  const root = new THREE.Group();
  const bodyGroup = new THREE.Group();
  root.add(bodyGroup);

  const meta = FACTION_META[snap.faction];
  const paintColor =
    snap.faction === 'NATO'
      ? 0x6f6c4f
      : snap.faction === 'CSAT'
      ? 0x6b4739
      : 0x45583d;
  const baseHullHex =
    snap.kind === 'suv'
      ? snap.faction === 'CSAT'
        ? 0x5c3c31
        : 0x465242
      : snap.kind === 'tank'
      ? snap.faction === 'NATO'
        ? 0x736c4c
        : snap.faction === 'CSAT'
        ? 0x5a3e33
        : 0x3e4f37
      : paintColor;

  const hullMat = new THREE.MeshStandardMaterial({
    color: baseHullHex,
    map: tex?.gunMetalTex,
    roughness: snap.kind === 'tank' || snap.kind === 'apc' ? 0.58 : 0.44,
    metalness: snap.kind === 'tank' || snap.kind === 'apc' ? 0.48 : 0.34,
  });
  const hullDarkMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseHullHex).multiplyScalar(0.76),
    roughness: 0.68,
    metalness: 0.35,
  });
  const canvasMat = new THREE.MeshStandardMaterial({
    color: snap.faction === 'NATO' ? 0x6f694e : snap.faction === 'CSAT' ? 0x564336 : 0x4a523c,
    roughness: 0.94,
    metalness: 0.02,
  });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x1a1c1a, roughness: 0.52, metalness: 0.68 });
  const rubberMat = new THREE.MeshStandardMaterial({ color: 0x151614, roughness: 0.92, metalness: 0.05 });
  const dashMat = new THREE.MeshStandardMaterial({ color: 0x191b1a, roughness: 0.78, metalness: 0.14 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x2a2924, roughness: 0.9, metalness: 0.04 });
  const rimMat = new THREE.MeshStandardMaterial({ color: 0x6f736a, roughness: 0.38, metalness: 0.82 });
  const metalDetailMat = new THREE.MeshStandardMaterial({ color: 0x4a4e47, roughness: 0.42, metalness: 0.8 });
  const gaugeMat = new THREE.MeshBasicMaterial({ color: 0x6ae078 });
  const gaugeAmberMat = new THREE.MeshBasicMaterial({ color: 0xf0ad45 });
  const patchMat = new THREE.MeshStandardMaterial({ color: meta.hex, roughness: 0.52, metalness: 0.18 });
  const headLightMat = new THREE.MeshBasicMaterial({ color: 0xfff5d4 });
  const fogLightMat = new THREE.MeshBasicMaterial({ color: 0xffe29a });
  const brakeMat = new THREE.MeshBasicMaterial({ color: 0x99221c });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xe8942a });
  const glassMaterials: THREE.MeshStandardMaterial[] = [];
  const glassPanes: THREE.Mesh[] = [];
  const shatteredFlags: boolean[] = [];

  const addGlassPane = (
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    rotX = 0,
    rotY = 0
  ) => {
    const gMat = new THREE.MeshStandardMaterial({
      color: 0xa0cae0,
      transparent: true,
      opacity: 0.32,
      roughness: 0.06,
      metalness: 0.28,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    glassMaterials.push(gMat);
    const pane = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), gMat);
    pane.position.set(x, y, z);
    pane.rotation.set(rotX, rotY, 0);
    const idx = glassPanes.length;
    pane.userData = { targetType: 'vehicle_glass', vehicleId: snap.id, glassIdx: idx };
    bodyGroup.add(pane);
    glassPanes.push(pane);
    shatteredFlags.push(false);
    return pane;
  };

  const isTank = snap.kind === 'tank';
  const isApc = snap.kind === 'apc';
  const isTruck = snap.kind === 'truck';
  const isSuv = snap.kind === 'suv';

  // Larger, imposing PUBG-realistic battlefield dimensions
  const hullW = isTank ? 4.15 : isApc ? 3.35 : isTruck ? 3.1 : isSuv ? 2.58 : 2.98;
  const hullL = isTank ? 8.4 : isApc ? 8.0 : isTruck ? 8.0 : isSuv ? 5.55 : 6.45;
  const wheelR = isTank ? 0.5 : isApc ? 0.68 : isTruck ? 0.78 : isSuv ? 0.62 : 0.74;
  const wheelZ = isTruck ? 2.55 : isSuv ? 1.85 : 2.15;
  const wheelX = hullW * 0.5 + 0.08;

  const tagVeh = (m: THREE.Mesh) => {
    m.userData = { targetType: 'vehicle', vehicleId: snap.id };
  };

  const frontWheels: THREE.Group[] = [];
  const allWheelMeshes: THREE.Mesh[] = [];
  const brakeLights: THREE.Mesh[] = [];
  let steeringWheel: THREE.Group | null = null;
  let driverSeatLocalPos = new THREE.Vector3(-0.58, wheelR + 1.65, -0.15);

  const addWheelAssembly = (sx: number, sz: number, r: number, width: number, isFront: boolean) => {
    const pivot = new THREE.Group();
    pivot.position.set(sx, r, sz);
    const wGeo = new THREE.CylinderGeometry(r, r, width, 16);
    wGeo.rotateZ(Math.PI / 2);
    const wheel = new THREE.Mesh(wGeo, rubberMat);
    wheel.castShadow = true;

    const rGeo = new THREE.CylinderGeometry(r * 0.56, r * 0.56, width + 0.03, 10);
    rGeo.rotateZ(Math.PI / 2);
    wheel.add(new THREE.Mesh(rGeo, rimMat));

    const hubGeo = new THREE.CylinderGeometry(r * 0.24, r * 0.24, width + 0.07, 8);
    hubGeo.rotateZ(Math.PI / 2);
    wheel.add(new THREE.Mesh(hubGeo, trimMat));

    pivot.add(wheel);
    root.add(pivot);
    allWheelMeshes.push(wheel);
    if (isFront) frontWheels.push(pivot);
  };

  const buildInteriorCockpit = (cabinZ: number, floorY: number, cabinW: number, driverX: number) => {
    // Two contoured front bucket seats
    for (const sx of [driverX, -driverX]) {
      const cushion = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.2, 0.68), seatMat);
      cushion.position.set(sx, floorY + 0.24, cabinZ + 0.42);
      bodyGroup.add(cushion);
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.82, 0.16), seatMat);
      back.position.set(sx, floorY + 0.68, cabinZ + 0.72);
      back.rotation.x = -0.15;
      bodyGroup.add(back);
      const headrest = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.26, 0.14), seatMat);
      headrest.position.set(sx, floorY + 1.15, cabinZ + 0.76);
      bodyGroup.add(headrest);
    }

    // Center console & gear shifter
    const consoleBox = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.38, 1.2), dashMat);
    consoleBox.position.set(0, floorY + 0.28, cabinZ + 0.08);
    bodyGroup.add(consoleBox);
    const shifter = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.44, 6), trimMat);
    shifter.position.set(0.05, floorY + 0.6, cabinZ - 0.14);
    shifter.rotation.x = 0.18;
    bodyGroup.add(shifter);
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 6), dashMat);
    knob.position.set(0.05, floorY + 0.82, cabinZ - 0.09);
    bodyGroup.add(knob);

    // Sculpted dashboard with glowing speedometer & tactical GPS
    const dash = new THREE.Mesh(new THREE.BoxGeometry(cabinW - 0.24, 0.42, 0.62), dashMat);
    dash.position.set(0, floorY + 0.68, cabinZ - 0.7);
    bodyGroup.add(dash);
    const hoodBinnacle = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.18, 0.34), dashMat);
    hoodBinnacle.position.set(driverX, floorY + 0.94, cabinZ - 0.66);
    bodyGroup.add(hoodBinnacle);

    const dialL = new THREE.Mesh(new THREE.CircleGeometry(0.082, 12), gaugeMat);
    dialL.position.set(driverX - 0.15, floorY + 0.88, cabinZ - 0.48);
    bodyGroup.add(dialL);
    const dialR = new THREE.Mesh(new THREE.CircleGeometry(0.082, 12), gaugeAmberMat);
    dialR.position.set(driverX + 0.15, floorY + 0.88, cabinZ - 0.48);
    bodyGroup.add(dialR);
    const gps = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.18), new THREE.MeshBasicMaterial({ color: 0x3b6e4c }));
    gps.position.set(0, floorY + 0.8, cabinZ - 0.38);
    bodyGroup.add(gps);

    // Steering column + rotating 3-spoke steering wheel
    const col = new THREE.Mesh(new THREE.CylinderGeometry(0.042, 0.048, 0.42, 8), trimMat);
    col.rotation.x = Math.PI / 2 - 0.36;
    col.position.set(driverX, floorY + 0.78, cabinZ - 0.38);
    bodyGroup.add(col);

    const swGrp = new THREE.Group();
    swGrp.position.set(driverX, floorY + 0.84, cabinZ - 0.21);
    swGrp.rotation.x = -0.36;
    const swRim = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.026, 8, 20), trimMat);
    swGrp.add(swRim);
    const swHub = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.068, 0.045, 10), dashMat);
    swHub.rotation.x = Math.PI / 2;
    swGrp.add(swHub);
    for (const ang of [Math.PI, Math.PI * 0.2, -Math.PI * 0.2]) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.032, 0.024), trimMat);
      spoke.position.set(Math.cos(ang) * 0.1, Math.sin(ang) * 0.1, 0);
      spoke.rotation.z = ang;
      swGrp.add(spoke);
    }
    const topMark = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.058, 0.056), brakeMat);
    topMark.position.set(0, 0.22, 0);
    swGrp.add(topMark);

    bodyGroup.add(swGrp);
    steeringWheel = swGrp;

    // Hanging rear-view mirror inside top center of windshield
    const rvmStem = new THREE.Mesh(new THREE.BoxGeometry(0.036, 0.16, 0.036), trimMat);
    rvmStem.position.set(0, floorY + 1.48, cabinZ - 0.64);
    bodyGroup.add(rvmStem);
    const rvm = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.095, 0.05), trimMat);
    rvm.position.set(0, floorY + 1.38, cabinZ - 0.64);
    bodyGroup.add(rvm);
  };

  if (isTank) {
    // COLOSSAL MAIN BATTLE TANK (T-72 / M1 hybrid) — ERA reactive armor, fuel drums, smoke pods, 120mm gun
    const chassis = new THREE.Mesh(makeBeveledBox(hullW, 1.24, hullL, 0.16), hullMat);
    chassis.position.y = 1.18;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    tagVeh(chassis);
    bodyGroup.add(chassis);

    // Sloped composite front glacis with ERA reactive armor bricks
    const glacis = new THREE.Mesh(makeBeveledBox(hullW - 0.14, 0.72, 2.05, 0.1), hullMat);
    glacis.position.set(0, 1.06, -hullL * 0.5 + 0.5);
    glacis.rotation.x = 0.44;
    tagVeh(glacis);
    bodyGroup.add(glacis);

    for (let bi = -2; bi <= 2; bi++) {
      const era = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.22, 0.36), hullDarkMat);
      era.position.set(bi * 0.68, 1.4, -hullL * 0.5 + 0.78);
      era.rotation.x = 0.44;
      bodyGroup.add(era);
    }

    // Engine deck louver grilles & twin stern fuel drums
    const deck = new THREE.Mesh(new THREE.BoxGeometry(hullW - 0.9, 0.14, 2.1), trimMat);
    deck.position.set(0, 1.82, hullL * 0.28);
    bodyGroup.add(deck);
    const drumGeo = new THREE.CylinderGeometry(0.32, 0.32, 1.05, 12);
    drumGeo.rotateZ(Math.PI / 2);
    for (const sx of [-0.92, 0.92]) {
      const drum = new THREE.Mesh(drumGeo, hullDarkMat);
      drum.position.set(sx, 1.56, hullL * 0.5 + 0.34);
      drum.castShadow = true;
      bodyGroup.add(drum);
      const strap = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.68, 0.68), trimMat);
      strap.position.set(sx, 1.56, hullL * 0.5 + 0.34);
      bodyGroup.add(strap);
    }

    // Heavy armored tracks + bolted side skirts + 7 road wheels + sprockets
    const rwGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.82, 12);
    rwGeo.rotateZ(Math.PI / 2);
    const sprocketGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.84, 10);
    sprocketGeo.rotateZ(Math.PI / 2);
    for (const sx of [-hullW * 0.5 - 0.12, hullW * 0.5 + 0.12]) {
      const track = new THREE.Mesh(new THREE.BoxGeometry(0.84, 1.06, hullL + 0.25), rubberMat);
      track.position.set(sx, 0.64, 0);
      track.castShadow = true;
      tagVeh(track);
      bodyGroup.add(track);

      // Segmented side skirt armor panels
      const skirtX = sx + (sx > 0 ? 0.38 : -0.38);
      for (let pi = 0; pi < 5; pi++) {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.64, 1.52), hullMat);
        panel.position.set(skirtX, 1.18, -3.2 + pi * 1.6);
        panel.castShadow = true;
        bodyGroup.add(panel);
      }

      // 7 road wheels + raised idler & sprocket
      for (let wi = 0; wi < 7; wi++) {
        const rw = new THREE.Mesh(rwGeo, rimMat);
        rw.position.set(sx, 0.48, -2.95 + wi * 0.98);
        root.add(rw);
        allWheelMeshes.push(rw);
      }
      for (const ez of [-hullL * 0.5 + 0.28, hullL * 0.5 - 0.28]) {
        const sp = new THREE.Mesh(sprocketGeo, metalDetailMat);
        sp.position.set(sx, 0.82, ez);
        root.add(sp);
        allWheelMeshes.push(sp);
      }
    }

    // Wide composite wedge turret with ERA cheek armor & bustle rack
    const turret = new THREE.Mesh(makeBeveledBox(3.18, 0.94, 4.05, 0.2), hullMat);
    turret.position.set(0, 2.22, -0.2);
    turret.castShadow = true;
    tagVeh(turret);
    bodyGroup.add(turret);

    // Angled turret cheek ERA blocks
    for (const sx of [-1.2, 1.2]) {
      const cheek = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.62, 1.45), hullDarkMat);
      cheek.position.set(sx, 2.2, -1.75);
      cheek.rotation.y = sx > 0 ? -0.36 : 0.36;
      bodyGroup.add(cheek);

      // 3-tube smoke grenade discharger pod
      for (let ti = 0; ti < 3; ti++) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.34, 8), trimMat);
        tube.position.set(sx * 1.32, 2.34, -0.95 + ti * 0.2);
        tube.rotation.z = sx > 0 ? -0.45 : 0.45;
        tube.rotation.x = -0.35;
        bodyGroup.add(tube);
      }
    }

    // Turret rear bustle ammo basket
    const bustle = new THREE.Mesh(new THREE.BoxGeometry(2.65, 0.62, 1.05), trimMat);
    bustle.position.set(0, 2.32, 2.15);
    bustle.castShadow = true;
    bodyGroup.add(bustle);

    // Massive 120mm smoothbore gun barrel + bore evacuator + muzzle tip
    const mantlet = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.65, 0.6), trimMat);
    mantlet.position.set(0, 2.24, -2.25);
    bodyGroup.add(mantlet);
    const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.105, 0.15, 5.8, 12), trimMat);
    cannon.rotation.x = Math.PI / 2;
    cannon.position.set(0, 2.24, -4.95);
    cannon.castShadow = true;
    bodyGroup.add(cannon);
    const fumeExt = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.92, 12), metalDetailMat);
    fumeExt.rotation.x = Math.PI / 2;
    fumeExt.position.set(0, 2.24, -4.45);
    bodyGroup.add(fumeExt);

    // Commander cupola + pintle MG + whip radio antenna
    const cupola = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 0.28, 12), trimMat);
    cupola.position.set(0.68, 2.82, 0.18);
    bodyGroup.add(cupola);
    const pintleMg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.035, 1.15, 6), trimMat);
    pintleMg.rotation.x = Math.PI / 2;
    pintleMg.position.set(0.68, 3.06, -0.5);
    bodyGroup.add(pintleMg);
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 2.4, 5), trimMat);
    ant.position.set(-1.18, 3.7, 1.3);
    bodyGroup.add(ant);

    // Breakable transparent commander periscope optic glass
    addGlassPane(1.18, 0.28, 0.08, 0, 2.48, -2.22, -0.12);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(1.75, 0.08, 0.8), patchMat);
    stripe.position.set(0, 2.71, -0.25);
    bodyGroup.add(stripe);

    // Armored brush guards over headlights
    for (const sx of [-1.42, 1.42]) {
      const guard = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.28, 0.22), trimMat);
      guard.position.set(sx, 1.38, -hullL * 0.5 - 0.02);
      bodyGroup.add(guard);
    }

    driverSeatLocalPos = new THREE.Vector3(0, 2.94, -0.55);
  } else if (isApc) {
    // HUGE PUBG-STYLE 8x8 BTR-80 AMPHIBIOUS ARMORED CARRIER
    const chassis = new THREE.Mesh(makeBeveledBox(hullW, 1.38, hullL, 0.22), hullMat);
    chassis.position.y = wheelR + 0.82;
    chassis.castShadow = true;
    chassis.receiveShadow = true;
    tagVeh(chassis);
    bodyGroup.add(chassis);

    // Lower boat-shaped sloped armored hull tub
    const lowerTub = new THREE.Mesh(new THREE.BoxGeometry(hullW - 0.55, 0.72, hullL - 0.4), hullDarkMat);
    lowerTub.position.y = wheelR + 0.14;
    tagVeh(lowerTub);
    bodyGroup.add(lowerTub);

    // Classic sloped BTR upper & lower glacis nose plates
    const noseUpper = new THREE.Mesh(makeBeveledBox(hullW - 0.16, 0.82, 1.9, 0.12), hullMat);
    noseUpper.position.set(0, wheelR + 0.68, -hullL * 0.5 - 0.38);
    noseUpper.rotation.x = 0.42;
    tagVeh(noseUpper);
    bodyGroup.add(noseUpper);
    const waveVane = new THREE.Mesh(new THREE.BoxGeometry(hullW - 0.4, 0.26, 0.1), trimMat);
    waveVane.position.set(0, wheelR + 0.94, -hullL * 0.5 - 0.95);
    waveVane.rotation.x = -0.3;
    bodyGroup.add(waveVane);

    // Twin armored front driver windshields (breakable transparent glass) + brow flaps
    addGlassPane(0.88, 0.42, 0.06, -0.74, wheelR + 1.24, -hullL * 0.5 + 0.05, -0.26);
    addGlassPane(0.88, 0.42, 0.06, 0.74, wheelR + 1.24, -hullL * 0.5 + 0.05, -0.26);
    for (const sx of [-0.74, 0.74]) {
      const brow = new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.08, 0.32), hullDarkMat);
      brow.position.set(sx, wheelR + 1.48, -hullL * 0.5 - 0.04);
      brow.rotation.x = -0.18;
      bodyGroup.add(brow);
    }

    // Side crew hatches, firing ports & stowage rails
    for (const sx of [-hullW * 0.5 - 0.04, hullW * 0.5 + 0.04]) {
      const hatch = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.78, 1.1), hullDarkMat);
      hatch.position.set(sx, wheelR + 0.88, 0.35);
      bodyGroup.add(hatch);
      const exhaust = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.26, 1.75), trimMat);
      exhaust.position.set(sx, wheelR + 1.32, 2.35);
      bodyGroup.add(exhaust);
      for (const fz of [-1.2, 1.5, 2.3]) {
        const port = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.14, 0.22), trimMat);
        port.position.set(sx, wheelR + 1.18, fz);
        bodyGroup.add(port);
      }
    }

    // Rear water-jet shroud & twin engine deck louvers
    const rearGrille = new THREE.Mesh(new THREE.BoxGeometry(hullW - 0.9, 0.14, 2.0), trimMat);
    rearGrille.position.set(0, wheelR + 1.52, hullL * 0.32);
    bodyGroup.add(rearGrille);
    const jet = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.44, 0.3), trimMat);
    jet.position.set(0, wheelR + 0.25, hullL * 0.5 + 0.1);
    bodyGroup.add(jet);

    // Conical BTR turret + long 30mm autocannon + smoke launchers + radio antenna
    const turret = new THREE.Mesh(new THREE.CylinderGeometry(0.88, 1.18, 0.72, 14), hullMat);
    turret.position.set(0, wheelR + 1.88, -0.6);
    turret.castShadow = true;
    tagVeh(turret);
    bodyGroup.add(turret);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.082, 3.05, 10), trimMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, wheelR + 1.92, -2.55);
    barrel.castShadow = true;
    bodyGroup.add(barrel);
    const coax = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.03, 1.35, 6), trimMat);
    coax.rotation.x = Math.PI / 2;
    coax.position.set(0.24, wheelR + 1.92, -1.75);
    bodyGroup.add(coax);
    for (const sx of [-0.95, 0.95]) {
      for (let ti = 0; ti < 3; ti++) {
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.28, 6), trimMat);
        tube.position.set(sx, wheelR + 1.86, -0.35 + ti * 0.18);
        tube.rotation.z = sx > 0 ? -0.5 : 0.5;
        tube.rotation.x = -0.3;
        bodyGroup.add(tube);
      }
    }
    const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 2.2, 5), trimMat);
    ant.position.set(-1.1, wheelR + 2.6, 2.1);
    bodyGroup.add(ant);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.5, 0.07, 1.1), patchMat);
    stripe.position.set(0, wheelR + 1.54, 1.4);
    bodyGroup.add(stripe);

    // Massive 8x8 off-road wheels (front 2 pairs steer!)
    for (const [wi, wz] of [-2.85, -0.95, 0.95, 2.85].entries()) {
      for (const sx of [-wheelX, wheelX]) {
        addWheelAssembly(sx, wz, wheelR, 0.48, wi === 0 || wi === 1);
      }
    }

    driverSeatLocalPos = new THREE.Vector3(-0.56, wheelR + 2.18, -1.35);
  } else {
    // LARGE PUBG-STYLE OPEN-CABIN SUV (UAZ) / MRAP / 6x6 MILITARY TRUCK
    const lowerH = isTruck ? 0.86 : 0.92;
    const floorY = wheelR + 0.62;
    const cabZ = isTruck ? -hullL * 0.24 : 0.08;
    const cabL = isTruck ? 2.38 : isSuv ? 3.1 : 3.55;
    const cabH = isTruck ? 1.58 : isSuv ? 1.32 : 1.46;
    const roofY = floorY + cabH;
    const cabW = hullW - 0.14;
    const driverX = -cabW * 0.23;

    // Solid chassis frame + flared fender step boards
    const floorPan = new THREE.Mesh(new THREE.BoxGeometry(hullW, 0.42, hullL), hullMat);
    floorPan.position.y = floorY - 0.15;
    floorPan.castShadow = true;
    floorPan.receiveShadow = true;
    tagVeh(floorPan);
    bodyGroup.add(floorPan);

    for (const sx of [-(hullW * 0.5 + 0.12), hullW * 0.5 + 0.12]) {
      const step = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.09, cabL * 0.88), trimMat);
      step.position.set(sx, wheelR + 0.18, cabZ);
      bodyGroup.add(step);
    }

    // Front engine hood (-Z) with sculpted power bulge
    const hoodL = isTruck ? 1.95 : isSuv ? 1.72 : 1.9;
    const hood = new THREE.Mesh(makeBeveledBox(hullW - 0.1, lowerH - 0.12, hoodL, 0.1), hullMat);
    hood.position.set(0, floorY + 0.3, -hullL * 0.5 + hoodL * 0.5);
    hood.castShadow = true;
    tagVeh(hood);
    bodyGroup.add(hood);
    const bulge = new THREE.Mesh(makeBeveledBox(hullW * 0.46, 0.14, hoodL * 0.78, 0.04), hullDarkMat);
    bulge.position.set(0, floorY + lowerH - 0.18, -hullL * 0.5 + hoodL * 0.5);
    bodyGroup.add(bulge);

    // Radiator grille with vertical slats + heavy winch bumper + tow hooks + bull-bar
    const grille = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.64, 0.52, 0.1), trimMat);
    grille.position.set(0, floorY + 0.3, -hullL * 0.5 - 0.02);
    bodyGroup.add(grille);
    for (let si = -2; si <= 2; si++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.42, 0.12), hullMat);
      slat.position.set(si * (hullW * 0.1), floorY + 0.3, -hullL * 0.5 - 0.04);
      bodyGroup.add(slat);
    }
    const bumper = new THREE.Mesh(new THREE.BoxGeometry(hullW + 0.24, 0.3, 0.34), trimMat);
    bumper.position.set(0, wheelR + 0.34, -hullL * 0.5 - 0.14);
    bumper.castShadow = true;
    tagVeh(bumper);
    bodyGroup.add(bumper);
    const bullBar = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.72, 0.58, 0.12), trimMat);
    bullBar.position.set(0, wheelR + 0.74, -hullL * 0.5 - 0.24);
    bodyGroup.add(bullBar);
    for (const fx of [-hullW * 0.2, hullW * 0.2]) {
      const fog = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.08, 10), fogLightMat);
      fog.rotation.x = Math.PI / 2;
      fog.position.set(fx, wheelR + 0.76, -hullL * 0.5 - 0.3);
      bodyGroup.add(fog);
    }

    // Lower door panels with handles
    for (const sx of [-(cabW * 0.5 - 0.07), cabW * 0.5 - 0.07]) {
      const door = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.7, cabL), hullMat);
      door.position.set(sx, floorY + 0.42, cabZ);
      door.castShadow = true;
      tagVeh(door);
      bodyGroup.add(door);
      const handle = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.22), trimMat);
      handle.position.set(sx + (sx > 0 ? 0.09 : -0.09), floorY + 0.64, cabZ + 0.18);
      bodyGroup.add(handle);
    }

    // Open-frame roof + A/B/C pillars framing large transparent breakable windows
    const roof = new THREE.Mesh(makeBeveledBox(cabW, 0.18, cabL, 0.08), hullMat);
    roof.position.set(0, roofY, cabZ);
    roof.castShadow = true;
    tagVeh(roof);
    bodyGroup.add(roof);

    const wsZ = cabZ - cabL * 0.5 + 0.14;
    const wsH = cabH - 0.52;
    const wsY = floorY + 0.72 + wsH * 0.5;
    for (const sx of [-(cabW * 0.5 - 0.08), cabW * 0.5 - 0.08]) {
      const ap = new THREE.Mesh(new THREE.BoxGeometry(0.13, wsH + 0.22, 0.13), hullMat);
      ap.position.set(sx, wsY, wsZ);
      ap.rotation.x = -0.22;
      bodyGroup.add(ap);
      const bp = new THREE.Mesh(new THREE.BoxGeometry(0.12, wsH + 0.18, 0.15), hullMat);
      bp.position.set(sx, wsY, cabZ + 0.18);
      bodyGroup.add(bp);
      const cp = new THREE.Mesh(new THREE.BoxGeometry(0.18, wsH + 0.18, 0.22), hullMat);
      cp.position.set(sx, wsY, cabZ + cabL * 0.5 - 0.1);
      bodyGroup.add(cp);
    }

    // Windshield wipers
    for (const wx of [-0.45, 0.35]) {
      const wiper = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.036, 0.036), trimMat);
      wiper.position.set(wx, floorY + 0.76, wsZ - 0.12);
      wiper.rotation.z = 0.12;
      bodyGroup.add(wiper);
    }

    // 4 real transparent breakable glass panes
    addGlassPane(cabW - 0.28, wsH, 0.045, 0, wsY, wsZ, -0.22);
    addGlassPane(0.045, wsH - 0.06, cabL - 0.52, -(cabW * 0.5 - 0.07), wsY, cabZ + 0.07);
    addGlassPane(0.045, wsH - 0.06, cabL - 0.52, cabW * 0.5 - 0.07, wsY, cabZ + 0.07);
    addGlassPane(cabW - 0.3, wsH - 0.08, 0.045, 0, wsY, cabZ + cabL * 0.5 - 0.09);

    buildInteriorCockpit(cabZ + 0.12, floorY, cabW, driverX);
    driverSeatLocalPos = new THREE.Vector3(driverX, floorY + 1.24, cabZ + 0.26);

    if (isTruck) {
      // Ribbed arched olive canvas cargo bed (PUBG Ural 6x6 look!)
      const bedFloor = new THREE.Mesh(new THREE.BoxGeometry(hullW + 0.06, 0.34, 4.75), hullDarkMat);
      bedFloor.position.set(0, floorY + 0.24, hullL * 0.2);
      bedFloor.castShadow = true;
      tagVeh(bedFloor);
      bodyGroup.add(bedFloor);

      const tarp = new THREE.Mesh(makeBeveledBox(hullW - 0.04, 1.92, 4.65, 0.22), canvasMat);
      tarp.position.set(0, floorY + 1.28, hullL * 0.2);
      tarp.castShadow = true;
      tagVeh(tarp);
      bodyGroup.add(tarp);

      // Canvas structural hoop ribs
      for (const rz of [-0.55, 0.75, 2.05, 3.35]) {
        const rib = new THREE.Mesh(new THREE.BoxGeometry(hullW + 0.02, 1.9, 0.09), trimMat);
        rib.position.set(0, floorY + 1.26, rz);
        bodyGroup.add(rib);
      }

      // Twin vertical exhaust stacks behind cab + under-chassis fuel drums
      for (const sx of [-(hullW * 0.5 + 0.08), hullW * 0.5 + 0.08]) {
        const exh = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 2.45, 8), trimMat);
        exh.position.set(sx, wheelR + 1.95, cabZ + cabL * 0.5 + 0.1);
        bodyGroup.add(exh);
        const fuelTank = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 1.4, 10), trimMat);
        fuelTank.rotation.x = Math.PI / 2;
        fuelTank.position.set(sx * 0.85, wheelR + 0.22, cabZ + cabL * 0.5 + 1.0);
        bodyGroup.add(fuelTank);
      }

      // 6x6 real wheels (front steer + dual rear axles!)
      for (const [wi, wz] of [-2.65, 0.95, 2.75].entries()) {
        for (const sx of [-wheelX, wheelX]) {
          addWheelAssembly(sx, wz, wheelR, 0.5, wi === 0);
        }
      }
    } else {
      // Rear cargo body + SUV roof rack / snorkel / jerrycan OR MRAP gun ring + light bar
      const rearBody = new THREE.Mesh(new THREE.BoxGeometry(hullW - 0.1, lowerH - 0.12, hullL * 0.24), hullMat);
      rearBody.position.set(0, floorY + 0.3, hullL * 0.5 - hullL * 0.12);
      rearBody.castShadow = true;
      tagVeh(rearBody);
      bodyGroup.add(rearBody);

      if (isSuv) {
        // PUBG UAZ iconic roof rack, snorkel pipe & jerrycan
        const rack = new THREE.Mesh(new THREE.BoxGeometry(cabW - 0.3, 0.12, cabL - 0.45), trimMat);
        rack.position.set(0, roofY + 0.14, cabZ);
        bodyGroup.add(rack);
        const jcan = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.26, 0.62), new THREE.MeshStandardMaterial({ color: 0x7c2f25, roughness: 0.7 }));
        jcan.position.set(-0.55, roofY + 0.3, cabZ + 0.5);
        bodyGroup.add(jcan);
        const snorkel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 1.4, 8), trimMat);
        snorkel.position.set(hullW * 0.5 + 0.02, floorY + 1.05, wsZ);
        bodyGroup.add(snorkel);
      } else {
        // MRAP armored roof cupola shield, stowage boxes & amber beacon light bar
        const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.58, 0.64, 0.32, 12), trimMat);
        ring.position.set(0, roofY + 0.22, cabZ + 0.25);
        bodyGroup.add(ring);
        const shield = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.48, 0.1), hullDarkMat);
        shield.position.set(0, roofY + 0.44, cabZ - 0.28);
        bodyGroup.add(shield);
        const beacon = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, 0.18), amberMat);
        beacon.position.set(0, roofY + 0.14, wsZ + 0.1);
        bodyGroup.add(beacon);
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.02, 2.0, 5), trimMat);
        ant.position.set(-hullW * 0.42, roofY + 1.05, cabZ + 1.1);
        bodyGroup.add(ant);
      }

      // 4 huge deep-tread wheels
      for (const [sx, sz, isFront] of [
        [-wheelX, -wheelZ, true],
        [wheelX, -wheelZ, true],
        [-wheelX, wheelZ, false],
        [wheelX, wheelZ, false],
      ] as const) {
        addWheelAssembly(sx, sz, wheelR, 0.48, isFront);
      }
    }

    // Side wing mirrors with brackets
    for (const sx of [-(hullW * 0.5 + 0.18), hullW * 0.5 + 0.18]) {
      const mirArm = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.05, 0.06), trimMat);
      mirArm.position.set(sx * 0.94, floorY + 0.95, wsZ + 0.22);
      bodyGroup.add(mirArm);
      const mir = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.3, 0.08), trimMat);
      mir.position.set(sx, floorY + 1.02, wsZ + 0.22);
      bodyGroup.add(mir);
    }

    // Rear spare wheel & faction hood patch
    if (!isTruck) {
      const spareGeo = new THREE.CylinderGeometry(wheelR * 0.88, wheelR * 0.88, 0.36, 14);
      spareGeo.rotateX(Math.PI / 2);
      const spare = new THREE.Mesh(spareGeo, rubberMat);
      spare.position.set(0, wheelR + 1.08, hullL * 0.5 + 0.18);
      bodyGroup.add(spare);
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(hullW * 0.46, 0.06, 0.72), patchMat);
    stripe.position.set(0, floorY + 0.78, -hullL * 0.34);
    bodyGroup.add(stripe);
  }

  // Headlights (front is -Z)
  for (const sx of [-hullW * 0.36, hullW * 0.36]) {
    const hl = new THREE.Mesh(
      isTank || isApc
        ? new THREE.BoxGeometry(0.38, 0.22, 0.08)
        : new THREE.CylinderGeometry(0.17, 0.17, 0.08, 12),
      headLightMat
    );
    if (!isTank && !isApc) hl.rotation.x = Math.PI / 2;
    hl.position.set(sx, isTank ? 1.38 : wheelR + 0.76, -hullL * 0.5 - 0.05);
    bodyGroup.add(hl);
  }
  // Brake lights (rear is +Z)
  for (const sx of [-hullW * 0.36, hullW * 0.36]) {
    const bl = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.08), brakeMat);
    bl.position.set(sx, isTank ? 1.38 : wheelR + 0.78, hullL * 0.5 + 0.05);
    bodyGroup.add(bl);
    brakeLights.push(bl);
  }

  const shatterGlass = (glassIdx: number): boolean => {
    if (glassIdx < 0 || glassIdx >= glassPanes.length || shatteredFlags[glassIdx]) return false;
    shatteredFlags[glassIdx] = true;
    glassPanes[glassIdx].visible = false;
    return true;
  };

  const resetGlass = () => {
    for (let i = 0; i < glassPanes.length; i++) {
      shatteredFlags[i] = false;
      glassPanes[i].visible = true;
    }
  };

  const setDamagedState = (hpRatio: number, destroyed: boolean) => {
    if (destroyed) {
      hullMat.color.setHex(0x1f1c1a);
      hullMat.roughness = 0.92;
      trimMat.color.setHex(0x141210);
      patchMat.color.setHex(0x2a2420);
      bodyGroup.rotation.z = 0.05;
      for (let i = 0; i < glassPanes.length; i++) shatterGlass(i);
    } else {
      const darkened = new THREE.Color(baseHullHex).lerp(
        new THREE.Color(0x2b241f),
        Math.max(0, 1 - hpRatio) * 0.45
      );
      hullMat.color.copy(darkened);
      hullMat.roughness = (isTank || isApc ? 0.58 : 0.44) + (1 - hpRatio) * 0.3;
      trimMat.color.setHex(0x1a1c1a);
      patchMat.color.setHex(meta.hex);
      bodyGroup.rotation.z = 0;
      if (hpRatio > 0.95) resetGlass();
    }
  };

  const dispose = () => {
    root.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
      }
    });
    hullMat.dispose();
    hullDarkMat.dispose();
    canvasMat.dispose();
    trimMat.dispose();
    rubberMat.dispose();
    dashMat.dispose();
    seatMat.dispose();
    rimMat.dispose();
    metalDetailMat.dispose();
    gaugeMat.dispose();
    gaugeAmberMat.dispose();
    patchMat.dispose();
    headLightMat.dispose();
    fogLightMat.dispose();
    brakeMat.dispose();
    amberMat.dispose();
    for (const gm of glassMaterials) gm.dispose();
  };

  return {
    root,
    bodyGroup,
    frontWheels,
    allWheelMeshes,
    brakeLights,
    steeringWheel,
    driverSeatLocalPos,
    glassPanes,
    shatterGlass,
    resetGlass,
    setDamagedState,
    dispose,
  };
}

/**
 * Generates a realistic asphalt road ribbon draped tightly over terrain elevation
 * with subtle shoulder edges and dashed center lane markings.
 */
export function buildRoadRibbonMesh(def: RoadPolylineDef, mapId: MapId): THREE.Group {
  const grp = new THREE.Group();
  const sampleStep = 14;
  const pts: [number, number][] = [];
  for (let i = 0; i < def.points.length - 1; i++) {
    const [x0, z0] = def.points[i];
    const [x1, z1] = def.points[i + 1];
    const dist = Math.hypot(x1 - x0, z1 - z0);
    const steps = Math.max(1, Math.ceil(dist / sampleStep));
    for (let s = 0; s < steps; s++) {
      const t = s / steps;
      pts.push([x0 + (x1 - x0) * t, z0 + (z1 - z0) * t]);
    }
  }
  pts.push(def.points[def.points.length - 1]);

  const hw = def.width * 0.5;
  const vertices: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let accDist = 0;

  for (let i = 0; i < pts.length; i++) {
    const [cx, cz] = pts[i];
    const prev = pts[Math.max(0, i - 1)];
    const next = pts[Math.min(pts.length - 1, i + 1)];
    if (i > 0) accDist += Math.hypot(cx - prev[0], cz - prev[1]);
    const tx = next[0] - prev[0];
    const tz = next[1] - prev[1];
    const len = Math.hypot(tx, tz) || 1;
    const nx = -tz / len;
    const nz = tx / len;
    const lx = cx - nx * hw;
    const lz = cz - nz * hw;
    const rx = cx + nx * hw;
    const rz = cz + nz * hw;
    const ly = groundHeightAt(lx, lz, mapId) + 0.14;
    const ry = groundHeightAt(rx, rz, mapId) + 0.14;
    vertices.push(lx, ly, lz, rx, ry, rz);
    uvs.push(0, accDist / 16, 1, accDist / 16);
    if (i < pts.length - 1) {
      const base = i * 2;
      indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  // Procedural asphalt texture with worn wheel tracks, dirt edges & dashed center stripe
  const cv = document.createElement('canvas');
  cv.width = 256;
  cv.height = 256;
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = '#4f514b';
  ctx.fillRect(0, 0, 256, 256);
  // Subtle dirt gravel shoulders
  const lg = ctx.createLinearGradient(0, 0, 42, 0);
  lg.addColorStop(0, '#786e55');
  lg.addColorStop(1, 'rgba(79,81,75,0)');
  ctx.fillStyle = lg;
  ctx.fillRect(0, 0, 42, 256);
  const rg = ctx.createLinearGradient(256, 0, 214, 0);
  rg.addColorStop(0, '#786e55');
  rg.addColorStop(1, 'rgba(79,81,75,0)');
  ctx.fillStyle = rg;
  ctx.fillRect(214, 0, 42, 256);
  // Grain noise
  for (let n = 0; n < 1800; n++) {
    const shade = 62 + Math.floor(Math.random() * 34);
    ctx.fillStyle = `rgba(${shade},${shade},${shade - 3},0.35)`;
    ctx.fillRect(Math.random() * 256, Math.random() * 256, 3, 3);
  }
  // Worn dark tire tracks
  ctx.fillStyle = 'rgba(28,30,28,0.22)';
  ctx.fillRect(68, 0, 34, 256);
  ctx.fillRect(154, 0, 34, 256);
  // Dashed faded yellow-white center marking
  ctx.fillStyle = 'rgba(225,216,184,0.68)';
  ctx.fillRect(124, 18, 8, 96);
  ctx.fillRect(124, 152, 8, 92);

  const tex = new THREE.CanvasTexture(cv);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  const mat = new THREE.MeshStandardMaterial({
    map: tex,
    roughness: 0.92,
    metalness: 0.04,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  });

  const road = new THREE.Mesh(geo, mat);
  road.receiveShadow = true;
  road.userData = { targetType: 'terrain' };
  grp.add(road);
  return grp;
}

export interface RangeTargetRig {
  id: string;
  group: THREE.Group;
  plate: THREE.Mesh;
  distanceLabel: number;
  downUntil: number;
  baseRotX: number;
}

export function buildRangeTarget(
  def: RangeTargetDef,
  groundY: number,
  targetSheet: THREE.CanvasTexture
): RangeTargetRig {
  const group = new THREE.Group();
  group.position.set(def.x, groundY, def.z);
  group.rotation.y = def.rotY;

  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3b34, roughness: 0.55, metalness: 0.7 });
  const plateMat = new THREE.MeshStandardMaterial({
    map: targetSheet,
    roughness: 0.48,
    metalness: 0.35,
  });

  const base = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.14, 0.65), poleMat);
  base.position.y = 0.07;
  base.receiveShadow = true;
  group.add(base);

  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.92, 1.55, 0.08), plateMat);
  plate.position.set(0, 0.92, 0);
  plate.castShadow = true;
  plate.userData = { targetType: 'range_target', targetId: def.id, distanceLabel: def.distanceLabel };
  group.add(plate);

  const flag = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.22, 0.03),
    new THREE.MeshBasicMaterial({ color: 0xd99a38 })
  );
  flag.position.set(0, 1.92, 0);
  group.add(flag);

  return {
    id: def.id,
    group,
    plate,
    distanceLabel: def.distanceLabel,
    downUntil: 0,
    baseRotX: 0,
  };
}
