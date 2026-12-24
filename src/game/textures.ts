import * as THREE from 'three';

export interface ProceduralTextures {
  concrete: THREE.CanvasTexture;
  sandbag: THREE.CanvasTexture;
  stoneWall: THREE.CanvasTexture;
  roofTile: THREE.CanvasTexture;
  woodCrate: THREE.CanvasTexture;
  targetSheet: THREE.CanvasTexture;
  terrainDetail: THREE.CanvasTexture;
  terrainBump: THREE.CanvasTexture;
  trenchMudDetail: THREE.CanvasTexture;
  frontierDetail: THREE.CanvasTexture;
  hayTexture: THREE.CanvasTexture;
  cloudPuff: THREE.CanvasTexture;
  skyMap: THREE.CanvasTexture;
  skyMapTrench: THREE.CanvasTexture;
  // Realistic PBR overhaul textures
  barkTex: THREE.CanvasTexture;
  leafClusterTex: THREE.CanvasTexture;
  pineBoughTex: THREE.CanvasTexture;
  bushFoliageTex: THREE.CanvasTexture;
  brickRuinedTex: THREE.CanvasTexture;
  wallBumpTex: THREE.CanvasTexture;
  corrugatedRoofTex: THREE.CanvasTexture;
  charredMetalTex: THREE.CanvasTexture;
  gunMetalTex: THREE.CanvasTexture;
  woodGrainTex: THREE.CanvasTexture;
  polymerGripTex: THREE.CanvasTexture;
  camoNATO: THREE.CanvasTexture;
  camoCSAT: THREE.CanvasTexture;
  camoAAF: THREE.CanvasTexture;
  soldierFaceTex: THREE.CanvasTexture;
  sunHalo: THREE.CanvasTexture;
  smokeWisp: THREE.CanvasTexture;
  dispose: () => void;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

function seededRand(seed: number): () => number {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function drawLeaf(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  angle: number,
  fill: string,
  vein: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.moveTo(0, -ry);
  ctx.bezierCurveTo(rx * 1.15, -ry * 0.45, rx * 0.95, ry * 0.55, 0, ry);
  ctx.bezierCurveTo(-rx * 0.95, ry * 0.55, -rx * 1.15, -ry * 0.45, 0, -ry);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = vein;
  ctx.lineWidth = Math.max(1, rx * 0.14);
  ctx.beginPath();
  ctx.moveTo(0, -ry * 0.8);
  ctx.lineTo(0, ry * 0.82);
  ctx.stroke();
  ctx.restore();
}

export function createProceduralTextures(maxAniso: number): ProceduralTextures {
  const all: THREE.Texture[] = [];
  const prep = (
    canvas: HTMLCanvasElement,
    repeatX = 1,
    repeatY = 1,
    isColor = true,
    clamp = false
  ) => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    tex.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
    if (!clamp) tex.repeat.set(repeatX, repeatY);
    if (isColor) tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = Math.min(8, maxAniso);
    all.push(tex);
    return tex;
  };

  // Terrain high-frequency micro-detail (multiplied over vertex colors)
  const [tdc, tdctx] = makeCanvas(512, 512);
  const randT = seededRand(909);
  tdctx.fillStyle = '#d8d8d0';
  tdctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 900; i++) {
    const v = 165 + Math.floor(randT() * 82);
    tdctx.fillStyle = `rgba(${v},${v - 2},${v - 10},0.16)`;
    tdctx.beginPath();
    tdctx.arc(randT() * 512, randT() * 512, 4 + randT() * 18, 0, Math.PI * 2);
    tdctx.fill();
  }
  for (let i = 0; i < 4500; i++) {
    const shade = randT() > 0.45 ? 245 : 130;
    tdctx.fillStyle = `rgba(${shade},${shade - 3},${shade - 12},0.22)`;
    tdctx.fillRect(randT() * 512, randT() * 512, 1 + randT() * 3.5, 1 + randT() * 6);
  }
  const terrainDetail = prep(tdc, 64, 64, true);

  // Trench mud & gravel micro-detail
  const [tmc, tmctx] = makeCanvas(512, 512);
  const randM = seededRand(777);
  tmctx.fillStyle = '#c4bab0';
  tmctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1200; i++) {
    const v = 135 + Math.floor(randM() * 90);
    tmctx.fillStyle = `rgba(${v},${v - 8},${v - 16},0.2)`;
    tmctx.beginPath();
    tmctx.arc(randM() * 512, randM() * 512, 3 + randM() * 14, 0, Math.PI * 2);
    tmctx.fill();
  }
  for (let i = 0; i < 5000; i++) {
    const dark = randM() > 0.5 ? 105 : 215;
    tmctx.fillStyle = `rgba(${dark},${dark - 8},${dark - 14},0.24)`;
    tmctx.fillRect(randM() * 512, randM() * 512, 2 + randM() * 3, 2 + randM() * 3);
  }
  const trenchMudDetail = prep(tmc, 62, 62, true);

  // Frontier rich agricultural field & meadow micro-detail
  const [fdc, fdctx] = makeCanvas(512, 512);
  const randF = seededRand(515);
  fdctx.fillStyle = '#d4d3c8';
  fdctx.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 8) {
    fdctx.fillStyle = y % 16 === 0 ? 'rgba(248,244,230,0.16)' : 'rgba(130,122,102,0.16)';
    fdctx.fillRect(0, y, 512, 4);
  }
  for (let i = 0; i < 4800; i++) {
    const shade = randF() > 0.48 ? 242 : 122;
    fdctx.fillStyle = `rgba(${shade},${shade - 2},${shade - 10},0.2)`;
    fdctx.fillRect(randF() * 512, randF() * 512, 2 + randF() * 3, 2 + randF() * 6);
  }
  const frontierDetail = prep(fdc, 118, 118, true);

  // Procedural terrain bump map
  const [tbc, tbctx] = makeCanvas(256, 256);
  const randB = seededRand(313);
  tbctx.fillStyle = '#808080';
  tbctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3600; i++) {
    const g = 70 + Math.floor(randB() * 130);
    tbctx.fillStyle = `rgb(${g},${g},${g})`;
    tbctx.fillRect(randB() * 256, randB() * 256, 2 + randB() * 4, 2 + randB() * 4);
  }
  const terrainBump = prep(tbc, 96, 96, false);

  // Golden hay bale texture
  const [hc, hctx] = makeCanvas(256, 256);
  const randH = seededRand(828);
  hctx.fillStyle = '#c8a653';
  hctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3200; i++) {
    hctx.fillStyle = randH() > 0.5 ? 'rgba(232,205,120,0.45)' : 'rgba(138,108,42,0.42)';
    hctx.fillRect(randH() * 256, randH() * 256, 2 + randH() * 18, 1.5 + randH() * 2);
  }
  hctx.strokeStyle = 'rgba(72,56,28,0.6)';
  hctx.lineWidth = 4;
  hctx.strokeRect(0, 64, 256, 2);
  hctx.strokeRect(0, 192, 256, 2);
  const hayTexture = prep(hc, 2, 1);

  // Concrete bunker / wall texture (weathered with water streaks & tie holes)
  const [cc, cctx] = makeCanvas(256, 256);
  const rand1 = seededRand(101);
  cctx.fillStyle = '#929085';
  cctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4200; i++) {
    const v = 108 + Math.floor(rand1() * 58);
    cctx.fillStyle = `rgba(${v},${v - 2},${v - 8},0.25)`;
    cctx.fillRect(rand1() * 256, rand1() * 256, 2 + rand1() * 4, 2 + rand1() * 4);
  }
  for (let x = 16; x < 256; x += 38) {
    const sg = cctx.createLinearGradient(0, 0, 0, 90 + rand1() * 110);
    sg.addColorStop(0, 'rgba(42,40,34,0.34)');
    sg.addColorStop(1, 'rgba(42,40,34,0)');
    cctx.fillStyle = sg;
    cctx.fillRect(x, 0, 6 + rand1() * 8, 180);
  }
  cctx.strokeStyle = 'rgba(50,48,42,0.42)';
  cctx.lineWidth = 2;
  cctx.strokeRect(1, 1, 254, 126);
  cctx.strokeRect(1, 129, 254, 126);
  cctx.fillStyle = 'rgba(38,36,30,0.65)';
  for (const [tx, ty] of [[24, 30], [232, 30], [24, 158], [232, 158]]) {
    cctx.beginPath();
    cctx.arc(tx, ty, 3, 0, Math.PI * 2);
    cctx.fill();
  }
  const concrete = prep(cc, 2, 1);

  // Sandbag weave
  const [sc, sctx] = makeCanvas(256, 256);
  const rand2 = seededRand(202);
  sctx.fillStyle = '#b9a37a';
  sctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    const bg = sctx.createLinearGradient(0, y, 0, y + 32);
    bg.addColorStop(0, '#8d7854');
    bg.addColorStop(0.28, '#cbb58c');
    bg.addColorStop(0.8, '#b59d74');
    bg.addColorStop(1, '#6f5d3e');
    sctx.fillStyle = bg;
    sctx.fillRect(0, y, 256, 32);
    const offset = ((y / 32) % 2) * 32;
    for (let x = -32; x < 288; x += 64) {
      sctx.fillStyle = 'rgba(55,44,26,0.45)';
      sctx.fillRect(x + offset, y, 3, 32);
    }
  }
  for (let i = 0; i < 2400; i++) {
    sctx.fillStyle = rand2() > 0.5 ? 'rgba(232,216,180,0.16)' : 'rgba(90,74,48,0.18)';
    sctx.fillRect(rand2() * 256, rand2() * 256, 2, 2);
  }
  const sandbag = prep(sc, 2, 1);

  // Plastered stone wall with realistic grime & masonry hints
  const [wc, wctx] = makeCanvas(256, 256);
  const rand3 = seededRand(303);
  wctx.fillStyle = '#d0c6b0';
  wctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 3400; i++) {
    const shade = 158 + Math.floor(rand3() * 64);
    wctx.fillStyle = `rgba(${shade},${shade - 6},${shade - 18},0.25)`;
    wctx.fillRect(rand3() * 256, rand3() * 256, 3 + rand3() * 6, 3 + rand3() * 5);
  }
  // Subtle plaster cracks
  wctx.strokeStyle = 'rgba(85,78,66,0.35)';
  wctx.lineWidth = 1.4;
  for (let c = 0; c < 6; c++) {
    let cx = rand3() * 256;
    let cy = rand3() * 200;
    wctx.beginPath();
    wctx.moveTo(cx, cy);
    for (let s = 0; s < 5; s++) {
      cx += (rand3() - 0.5) * 26;
      cy += rand3() * 18;
      wctx.lineTo(cx, cy);
    }
    wctx.stroke();
  }
  const gDirt = wctx.createLinearGradient(0, 165, 0, 256);
  gDirt.addColorStop(0, 'rgba(92,80,60,0)');
  gDirt.addColorStop(1, 'rgba(88,76,56,0.62)');
  wctx.fillStyle = gDirt;
  wctx.fillRect(0, 165, 256, 91);
  const stoneWall = prep(wc, 2, 1);

  // Terracotta roof tiles
  const [rc, rctx] = makeCanvas(256, 256);
  rctx.fillStyle = '#9e5336';
  rctx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 24) {
    const grad = rctx.createLinearGradient(x, 0, x + 24, 0);
    grad.addColorStop(0, '#5d2a19');
    grad.addColorStop(0.5, '#c26c49');
    grad.addColorStop(1, '#68301c');
    rctx.fillStyle = grad;
    rctx.fillRect(x, 0, 24, 256);
  }
  for (let y = 0; y < 256; y += 32) {
    rctx.fillStyle = 'rgba(35,15,8,0.4)';
    rctx.fillRect(0, y, 256, 3);
  }
  const roofTile = prep(rc, 2, 2);

  // Wooden military crate
  const [kc, kctx] = makeCanvas(256, 256);
  kctx.fillStyle = '#6f5a3e';
  kctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    kctx.fillStyle = y % 64 === 0 ? 'rgba(92,76,52,0.44)' : 'rgba(135,112,80,0.38)';
    kctx.fillRect(0, y, 256, 30);
    kctx.fillStyle = '#362b1d';
    kctx.fillRect(0, y + 30, 256, 2);
  }
  kctx.strokeStyle = '#3a3022';
  kctx.lineWidth = 14;
  kctx.strokeRect(7, 7, 242, 242);
  kctx.fillStyle = '#dfd099';
  kctx.font = 'bold 28px monospace';
  kctx.textAlign = 'center';
  kctx.fillText('AMMO', 128, 118);
  kctx.font = 'bold 18px monospace';
  kctx.fillText('6.5 / 7.62', 128, 152);
  const woodCrate = prep(kc, 1, 1);

  // Steel pop-up target silhouette sheet
  const [tc, tctx] = makeCanvas(256, 384);
  tctx.fillStyle = '#3f4a39';
  tctx.fillRect(0, 0, 256, 384);
  tctx.strokeStyle = '#e6e2d2';
  tctx.lineWidth = 8;
  tctx.strokeRect(10, 10, 236, 364);
  tctx.fillStyle = '#efe6cc';
  tctx.beginPath();
  tctx.arc(128, 66, 34, 0, Math.PI * 2);
  tctx.fill();
  tctx.fillRect(46, 118, 164, 210);
  tctx.fillStyle = '#c43e30';
  tctx.beginPath();
  tctx.arc(128, 218, 52, 0, Math.PI * 2);
  tctx.fill();
  tctx.fillStyle = '#efe6cc';
  tctx.beginPath();
  tctx.arc(128, 218, 26, 0, Math.PI * 2);
  tctx.fill();
  tctx.fillStyle = '#1b2019';
  tctx.beginPath();
  tctx.arc(128, 218, 10, 0, Math.PI * 2);
  tctx.fill();
  const targetSheet = prep(tc, 1, 1, true, true);

  // Soft volumetric cloud puff texture
  const [clc, clctx] = makeCanvas(256, 128);
  const cg = clctx.createRadialGradient(128, 64, 10, 128, 64, 110);
  cg.addColorStop(0, 'rgba(255,253,246,0.92)');
  cg.addColorStop(0.55, 'rgba(242,240,235,0.45)');
  cg.addColorStop(1, 'rgba(242,240,235,0)');
  clctx.fillStyle = cg;
  clctx.fillRect(0, 0, 256, 128);
  const cloudPuff = prep(clc, 1, 1, true, true);

  // Rich daylight sky dome
  const [skc, skctx] = makeCanvas(64, 256);
  const skyGrad = skctx.createLinearGradient(0, 0, 0, 256);
  skyGrad.addColorStop(0.0, '#184482');
  skyGrad.addColorStop(0.28, '#4686cc');
  skyGrad.addColorStop(0.47, '#b5d3e6');
  skyGrad.addColorStop(0.53, '#efe5d0');
  skyGrad.addColorStop(1.0, '#858f7d');
  skctx.fillStyle = skyGrad;
  skctx.fillRect(0, 0, 64, 256);
  const skyMap = prep(skc, 1, 1, true, true);

  // Trenches dramatic overcast-amber frontlines sky dome
  const [skc2, skctx2] = makeCanvas(64, 256);
  const skyGrad2 = skctx2.createLinearGradient(0, 0, 0, 256);
  skyGrad2.addColorStop(0.0, '#364452');
  skyGrad2.addColorStop(0.32, '#647380');
  skyGrad2.addColorStop(0.49, '#b0a99d');
  skyGrad2.addColorStop(0.55, '#d6bda0');
  skyGrad2.addColorStop(1.0, '#6a6156');
  skctx2.fillStyle = skyGrad2;
  skctx2.fillRect(0, 0, 64, 256);
  const skyMapTrench = prep(skc2, 1, 1, true, true);

  // ==================== REALISTIC PBR OVERHAUL TEXTURES ====================

  // 1. Furrowed Oak / Pine Bark
  const [bkc, bkctx] = makeCanvas(256, 512);
  const randBk = seededRand(1212);
  bkctx.fillStyle = '#473628';
  bkctx.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 180; i++) {
    const x = randBk() * 256;
    const w = 3 + randBk() * 9;
    const dark = randBk() > 0.45;
    bkctx.fillStyle = dark ? 'rgba(30,22,15,0.65)' : 'rgba(104,84,62,0.5)';
    bkctx.fillRect(x, 0, w, 512);
  }
  for (let i = 0; i < 2400; i++) {
    const x = randBk() * 256;
    const y = randBk() * 512;
    bkctx.fillStyle = randBk() > 0.5 ? 'rgba(130,108,82,0.32)' : 'rgba(24,18,12,0.45)';
    bkctx.fillRect(x, y, 2 + randBk() * 4, 8 + randBk() * 26);
  }
  // Subtle green lichen patches near bark base
  for (let i = 0; i < 28; i++) {
    bkctx.fillStyle = 'rgba(72,88,52,0.28)';
    bkctx.beginPath();
    bkctx.ellipse(randBk() * 256, 360 + randBk() * 140, 8 + randBk() * 14, 4 + randBk() * 10, 0, 0, Math.PI * 2);
    bkctx.fill();
  }
  const barkTex = prep(bkc, 2, 2);

  // 2. Alpha-Cutout Broadleaf Foliage Card (512x512 crisp twigs + shaded leaves)
  const [lfc, lfctx] = makeCanvas(512, 512);
  const randLf = seededRand(2424);
  lfctx.clearRect(0, 0, 512, 512);
  // Dark branching internal twigs
  lfctx.strokeStyle = '#3b2e21';
  lfctx.lineCap = 'round';
  const branchAngles = [-1.1, -0.65, -0.25, 0.25, 0.65, 1.1];
  for (const ang of branchAngles) {
    lfctx.lineWidth = 6 + randLf() * 4;
    lfctx.beginPath();
    lfctx.moveTo(256, 470);
    const ex = 256 + Math.sin(ang) * (180 + randLf() * 40);
    const ey = 290 - Math.cos(ang) * (160 + randLf() * 45);
    lfctx.quadraticCurveTo(256 + Math.sin(ang) * 70, 340, ex, ey);
    lfctx.stroke();
  }
  // Outer dark shadow leaves then sunlit bright leaves
  const leafPalette = ['#2d4a1e', '#3a5d25', '#4b702f', '#5d8237', '#6c9240', '#3f6229'];
  const leafVeins = ['#1d3213', '#2a451a', '#355421', '#446326', '#53732f', '#2f491e'];
  for (let i = 0; i < 290; i++) {
    const a = randLf() * Math.PI * 2;
    const rad = Math.pow(randLf(), 0.58) * 208;
    const lx = 256 + Math.cos(a) * rad * 1.05;
    const ly = 248 + Math.sin(a) * rad * 0.96;
    if (lx < 22 || lx > 490 || ly < 22 || ly > 480) continue;
    const isOuter = ly < 220;
    const pIdx = isOuter ? 2 + Math.floor(randLf() * 3) : Math.floor(randLf() * 3);
    const sz = 18 + randLf() * 20;
    drawLeaf(lfctx, lx, ly, sz * 0.55, sz, randLf() * Math.PI * 2, leafPalette[pIdx], leafVeins[pIdx]);
  }
  const leafClusterTex = prep(lfc, 1, 1, true, true);

  // 3. Alpha-Cutout Pine Bough Spray (512x512 drooping radiating conifer needles)
  const [pbc, pbctx] = makeCanvas(512, 512);
  const randPb = seededRand(3636);
  pbctx.clearRect(0, 0, 512, 512);
  // Central radial woody pine boughs
  for (let b = 0; b < 9; b++) {
    const ang = -Math.PI + (b / 8) * Math.PI * 2 + (randPb() - 0.5) * 0.18;
    const len = 185 + randPb() * 55;
    const x2 = 256 + Math.cos(ang) * len;
    const y2 = 256 + Math.sin(ang) * len;
    pbctx.strokeStyle = '#3d2d20';
    pbctx.lineWidth = 7;
    pbctx.beginPath();
    pbctx.moveTo(256, 256);
    pbctx.lineTo(x2, y2);
    pbctx.stroke();

    // Dense needles along each branch
    const steps = 42;
    for (let s = 3; s <= steps; s++) {
      const t = s / steps;
      const bx = 256 + Math.cos(ang) * len * t;
      const by = 256 + Math.sin(ang) * len * t;
      const needleLen = (36 - t * 18) * (0.8 + randPb() * 0.45);
      for (const side of [-1, 1]) {
        const na = ang + side * (0.55 + randPb() * 0.45);
        const shade = t > 0.65 ? '#486832' : t > 0.35 ? '#314c22' : '#213618';
        pbctx.strokeStyle = shade;
        pbctx.lineWidth = 4.2;
        pbctx.beginPath();
        pbctx.moveTo(bx, by);
        pbctx.lineTo(bx + Math.cos(na) * needleLen, by + Math.sin(na) * needleLen);
        pbctx.stroke();
      }
    }
  }
  const pineBoughTex = prep(pbc, 1, 1, true, true);

  // 4. Alpha-Cutout Bush Shrub Card
  const [bsc, bsctx] = makeCanvas(512, 512);
  const randBs = seededRand(4848);
  bsctx.clearRect(0, 0, 512, 512);
  bsctx.strokeStyle = '#3f3224';
  bsctx.lineWidth = 5;
  for (let i = 0; i < 8; i++) {
    const dx = (randBs() - 0.5) * 320;
    bsctx.beginPath();
    bsctx.moveTo(256, 485);
    bsctx.quadraticCurveTo(256 + dx * 0.45, 340, 256 + dx, 160 + randBs() * 140);
    bsctx.stroke();
  }
  for (let i = 0; i < 240; i++) {
    const x = 40 + randBs() * 432;
    const y = 90 + Math.pow(randBs(), 0.7) * 380;
    const dist = Math.hypot((x - 256) / 215, (y - 310) / 205);
    if (dist > 1.0) continue;
    const pIdx = Math.floor(randBs() * leafPalette.length);
    const sz = 16 + randBs() * 16;
    drawLeaf(bsctx, x, y, sz * 0.52, sz, randBs() * Math.PI * 2, leafPalette[pIdx], leafVeins[pIdx]);
  }
  const bushFoliageTex = prep(bsc, 1, 1, true, true);

  // 5. Exposed Broken Brick & Crumbling Plaster (bombed-out ruined houses)
  const [brc, brctx] = makeCanvas(512, 512);
  const randBr = seededRand(5656);
  brctx.fillStyle = '#5c4d41'; // mortar base
  brctx.fillRect(0, 0, 512, 512);
  const bh = 24;
  const bw = 56;
  for (let row = 0; row < 512 / bh; row++) {
    const y = row * bh;
    const off = (row % 2) * (bw / 2);
    for (let x = -bw; x < 512 + bw; x += bw) {
      const rCol = 122 + Math.floor(randBr() * 48);
      const gCol = 58 + Math.floor(randBr() * 28);
      const bCol = 42 + Math.floor(randBr() * 22);
      brctx.fillStyle = `rgb(${rCol},${gCol},${bCol})`;
      brctx.fillRect(x + off + 2, y + 2, bw - 4, bh - 4);
      if (randBr() > 0.72) {
        // dark burnt / cracked brick
        brctx.fillStyle = 'rgba(28,22,18,0.48)';
        brctx.fillRect(x + off + 2, y + 2, bw - 4, bh - 4);
      }
    }
  }
  // Surviving peeling grey-beige plaster islands
  for (let i = 0; i < 6; i++) {
    const px = randBr() * 512;
    const py = randBr() * 512;
    brctx.fillStyle = 'rgba(176,168,150,0.92)';
    brctx.beginPath();
    brctx.ellipse(px, py, 58 + randBr() * 88, 42 + randBr() * 72, randBr(), 0, Math.PI * 2);
    brctx.fill();
  }
  // Heavy smoke/soot scorch streaks near top & random corners
  for (let s = 0; s < 10; s++) {
    const sx = randBr() * 512;
    const sy = randBr() * 340;
    const sg = brctx.createRadialGradient(sx, sy, 12, sx, sy, 85 + randBr() * 90);
    sg.addColorStop(0, 'rgba(18,16,15,0.68)');
    sg.addColorStop(1, 'rgba(18,16,15,0)');
    brctx.fillStyle = sg;
    brctx.fillRect(0, 0, 512, 512);
  }
  const brickRuinedTex = prep(brc, 2, 1.5);

  // 6. Brick/Plaster Micro-Relief Bump Map (linear)
  const [wbc, wbctx] = makeCanvas(256, 256);
  wbctx.fillStyle = '#505050';
  wbctx.fillRect(0, 0, 256, 256);
  for (let row = 0; row < 256 / 16; row++) {
    const y = row * 16;
    const off = (row % 2) * 18;
    for (let x = -36; x < 292; x += 36) {
      wbctx.fillStyle = '#d2d2d2';
      wbctx.fillRect(x + off + 2, y + 2, 32, 12);
    }
  }
  const wallBumpTex = prep(wbc, 3, 2, false);

  // 7. Weathered Rusted Corrugated Tin Roof
  const [crc, crctx] = makeCanvas(256, 256);
  const randCr = seededRand(6161);
  for (let x = 0; x < 256; x += 16) {
    const g = crctx.createLinearGradient(x, 0, x + 16, 0);
    g.addColorStop(0, '#3e4244');
    g.addColorStop(0.5, '#8a8e8c');
    g.addColorStop(1, '#34383a');
    crctx.fillStyle = g;
    crctx.fillRect(x, 0, 16, 256);
  }
  for (let i = 0; i < 40; i++) {
    const rx = randCr() * 256;
    const ry = randCr() * 256;
    const rg = crctx.createRadialGradient(rx, ry, 4, rx, ry, 20 + randCr() * 32);
    rg.addColorStop(0, 'rgba(116,58,28,0.65)');
    rg.addColorStop(1, 'rgba(116,58,28,0)');
    crctx.fillStyle = rg;
    crctx.fillRect(0, 0, 256, 256);
  }
  const corrugatedRoofTex = prep(crc, 2, 2);

  // 8. Charred / Burnt & Rusted Car Metal Texture
  const [cmc, cmctx] = makeCanvas(512, 512);
  const randCm = seededRand(7272);
  cmctx.fillStyle = '#25211e';
  cmctx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 120; i++) {
    const px = randCm() * 512;
    const py = randCm() * 512;
    const r = 18 + randCm() * 68;
    const rg = cmctx.createRadialGradient(px, py, 2, px, py, r);
    const isRust = randCm() > 0.36;
    if (isRust) {
      rg.addColorStop(0, 'rgba(122,56,28,0.62)');
      rg.addColorStop(0.6, 'rgba(78,38,20,0.34)');
      rg.addColorStop(1, 'rgba(30,24,20,0)');
    } else {
      rg.addColorStop(0, 'rgba(78,76,72,0.52)'); // ash/blistered paint
      rg.addColorStop(1, 'rgba(20,18,16,0)');
    }
    cmctx.fillStyle = rg;
    cmctx.fillRect(0, 0, 512, 512);
  }
  for (let i = 0; i < 3200; i++) {
    cmctx.fillStyle = randCm() > 0.5 ? 'rgba(18,14,12,0.35)' : 'rgba(138,76,40,0.22)';
    cmctx.fillRect(randCm() * 512, randCm() * 512, 2 + randCm() * 4, 2 + randCm() * 4);
  }
  const charredMetalTex = prep(cmc, 1.5, 1.5);

  // 9. Brushed Gunmetal Steel (weapons)
  const [gmc, gmctx] = makeCanvas(256, 256);
  const randGm = seededRand(8181);
  gmctx.fillStyle = '#333638';
  gmctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y++) {
    const shade = 38 + Math.floor(randGm() * 34);
    gmctx.fillStyle = `rgba(${shade},${shade + 2},${shade + 4},0.28)`;
    gmctx.fillRect(0, y, 256, 1);
  }
  // Micro wear scratches
  gmctx.strokeStyle = 'rgba(175,180,186,0.22)';
  gmctx.lineWidth = 1;
  for (let i = 0; i < 65; i++) {
    const sx = randGm() * 256;
    const sy = randGm() * 256;
    gmctx.beginPath();
    gmctx.moveTo(sx, sy);
    gmctx.lineTo(sx + (randGm() - 0.5) * 44, sy + (randGm() - 0.5) * 6);
    gmctx.stroke();
  }
  const gunMetalTex = prep(gmc, 2, 1);

  // 10. Laminated AK / Walnut Wood Grain
  const [wgc, wgctx] = makeCanvas(256, 256);
  const randWg = seededRand(8484);
  wgctx.fillStyle = '#754120';
  wgctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 3) {
    const v = Math.sin(y * 0.12) * 18 + (randWg() - 0.5) * 20;
    wgctx.fillStyle = `rgb(${Math.min(255, Math.max(40, 118 + v))},${Math.min(255, Math.max(20, 64 + v * 0.55))},${Math.min(255, Math.max(10, 32 + v * 0.3))})`;
    wgctx.fillRect(0, y, 256, 3);
  }
  const woodGrainTex = prep(wgc, 1.5, 1);

  // 11. Stippled Polymer Grip Texture
  const [pgc, pgctx] = makeCanvas(256, 256);
  const randPg = seededRand(8888);
  pgctx.fillStyle = '#252624';
  pgctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 5500; i++) {
    const g = randPg() > 0.5 ? 58 : 22;
    pgctx.fillStyle = `rgb(${g},${g},${g})`;
    pgctx.fillRect(randPg() * 256, randPg() * 256, 2, 2);
  }
  const polymerGripTex = prep(pgc, 2, 2);

  // 12. Woven Tactical Camouflage Fabrics per Faction
  const makeCamo = (base: string, palette: string[], seed: number) => {
    const [fc, fctx] = makeCanvas(256, 256);
    const rf = seededRand(seed);
    fctx.fillStyle = base;
    fctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) {
      fctx.fillStyle = palette[Math.floor(rf() * palette.length)];
      fctx.beginPath();
      fctx.ellipse(rf() * 256, rf() * 256, 8 + rf() * 26, 6 + rf() * 18, rf() * Math.PI, 0, Math.PI * 2);
      fctx.fill();
    }
    // Fine ripstop weave grid
    fctx.strokeStyle = 'rgba(0,0,0,0.09)';
    fctx.lineWidth = 1;
    for (let p = 0; p < 256; p += 8) {
      fctx.beginPath();
      fctx.moveTo(p, 0);
      fctx.lineTo(p, 256);
      fctx.moveTo(0, p);
      fctx.lineTo(256, p);
      fctx.stroke();
    }
    return prep(fc, 2, 2);
  };
  const camoNATO = makeCamo('#948a6b', ['#6f664b', '#b5aa85', '#585c43', '#7a6548', '#c6bc98'], 9101);
  const camoCSAT = makeCamo('#785544', ['#4f3529', '#9b745d', '#634739', '#3d2c26', '#8d4d3f'], 9202);
  const camoAAF = makeCamo('#5c6c46', ['#3d4a2d', '#7a8756', '#4c5238', '#2f3822', '#8e845c'], 9303);

  // 13. Realistic Soldier Face + Balaclava Texture
  const [sfc, sfctx] = makeCanvas(256, 256);
  // Dark olive/charcoal balaclava base
  sfctx.fillStyle = '#2c2f29';
  sfctx.fillRect(0, 0, 256, 256);
  // Ribbed knit shading
  for (let x = 0; x < 256; x += 6) {
    sfctx.fillStyle = 'rgba(0,0,0,0.12)';
    sfctx.fillRect(x, 0, 2, 256);
  }
  // Skin opening around eyes
  sfctx.fillStyle = '#c49674';
  sfctx.beginPath();
  sfctx.roundRect(44, 72, 168, 56, 22);
  sfctx.fill();
  // Subtle eye brow shadow & eyes
  sfctx.fillStyle = '#5c412d';
  sfctx.fillRect(62, 82, 48, 9);
  sfctx.fillRect(146, 82, 48, 9);
  sfctx.fillStyle = '#eef0ea';
  sfctx.beginPath();
  sfctx.ellipse(86, 102, 16, 9, 0, 0, Math.PI * 2);
  sfctx.ellipse(170, 102, 16, 9, 0, 0, Math.PI * 2);
  sfctx.fill();
  sfctx.fillStyle = '#263036';
  sfctx.beginPath();
  sfctx.arc(86, 102, 6, 0, Math.PI * 2);
  sfctx.arc(170, 102, 6, 0, Math.PI * 2);
  sfctx.fill();
  const soldierFaceTex = prep(sfc, 1, 1, true, true);

  // 14. Glowing Sun Disc Halo
  const [shc, shctx] = makeCanvas(256, 256);
  const shg = shctx.createRadialGradient(128, 128, 6, 128, 128, 124);
  shg.addColorStop(0, 'rgba(255,252,235,1)');
  shg.addColorStop(0.18, 'rgba(255,235,180,0.92)');
  shg.addColorStop(0.42, 'rgba(255,212,135,0.34)');
  shg.addColorStop(1, 'rgba(255,205,120,0)');
  shctx.fillStyle = shg;
  shctx.fillRect(0, 0, 256, 256);
  const sunHalo = prep(shc, 1, 1, true, true);

  // 15. Dark Billowing Wreck Smoke Wisp
  const [swc, swctx] = makeCanvas(256, 256);
  const randSw = seededRand(9911);
  swctx.clearRect(0, 0, 256, 256);
  for (let i = 0; i < 6; i++) {
    const px = 128 + (randSw() - 0.5) * 60;
    const py = 128 + (randSw() - 0.5) * 60;
    const rg = swctx.createRadialGradient(px, py, 8, px, py, 82);
    rg.addColorStop(0, 'rgba(34,32,30,0.52)');
    rg.addColorStop(0.55, 'rgba(48,45,42,0.28)');
    rg.addColorStop(1, 'rgba(48,45,42,0)');
    swctx.fillStyle = rg;
    swctx.fillRect(0, 0, 256, 256);
  }
  const smokeWisp = prep(swc, 1, 1, true, true);

  return {
    concrete,
    sandbag,
    stoneWall,
    roofTile,
    woodCrate,
    targetSheet,
    terrainDetail,
    terrainBump,
    trenchMudDetail,
    frontierDetail,
    hayTexture,
    cloudPuff,
    skyMap,
    skyMapTrench,
    barkTex,
    leafClusterTex,
    pineBoughTex,
    bushFoliageTex,
    brickRuinedTex,
    wallBumpTex,
    corrugatedRoofTex,
    charredMetalTex,
    gunMetalTex,
    woodGrainTex,
    polymerGripTex,
    camoNATO,
    camoCSAT,
    camoAAF,
    soldierFaceTex,
    sunHalo,
    smokeWisp,
    dispose: () => {
      all.forEach((t) => t.dispose());
    },
  };
}

export function createNameTagSprite(
  text: string,
  color: string,
  isEnemy = false,
  hpRatio = 1
): THREE.Sprite {
  const [c, ctx] = makeCanvas(256, 72);
  ctx.clearRect(0, 0, 256, 72);

  ctx.fillStyle = color;
  ctx.beginPath();
  if (isEnemy) {
    ctx.moveTo(116, 4);
    ctx.lineTo(140, 4);
    ctx.lineTo(128, 22);
    ctx.closePath();
  } else {
    ctx.moveTo(128, 4);
    ctx.lineTo(138, 14);
    ctx.lineTo(128, 24);
    ctx.lineTo(118, 14);
    ctx.closePath();
  }
  ctx.fill();
  ctx.strokeStyle = '#111';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = isEnemy ? 'rgba(34, 12, 10, 0.78)' : 'rgba(12, 18, 14, 0.74)';
  ctx.fillRect(24, 26, 208, 34);
  ctx.fillStyle = color;
  ctx.fillRect(24, 57, Math.max(8, Math.round(208 * Math.max(0, Math.min(1, hpRatio)))), 4);

  ctx.font = 'bold 21px "IBM Plex Sans", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = isEnemy ? '#ffebe8' : '#f2f4ec';
  ctx.fillText(text.slice(0, 14), 128, 42);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(2.15, 0.6, 1);
  return sprite;
}
