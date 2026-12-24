import type { WeaponDef } from '../shared/types.ts';

/**
 * 100% procedural Web Audio tactical sound engine.
 * Synthesizes layered caliber-scaled weapon acoustics (sub-bass thump, supersonic crack,
 * bolt clack, distant reverb tail), multi-stage reload foley, terrain-aware footsteps,
 * continuous diesel vehicle engine loop + horn/door, ambient wind bed, and explosions.
 */
class TacticalAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private pinkNoiseBuffer: AudioBuffer | null = null;

  // Continuous ambient & vehicle nodes
  private engineOsc: OscillatorNode | null = null;
  private engineSubOsc: OscillatorNode | null = null;
  private engineFilter: BiquadFilterNode | null = null;
  private engineGain: GainNode | null = null;
  private windSrc: AudioBufferSourceNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;

  public muted = false;
  public masterVolume = 0.85;
  public sfxVolume = 0.9;
  public uiVolume = 0.75;

  private getSfxGain(): number {
    return this.muted ? 0 : this.masterVolume * this.sfxVolume;
  }

  private getUiGain(): number {
    return this.muted ? 0 : this.masterVolume * this.uiVolume;
  }

  public unlock(): void {
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.createNoiseBuffers();
      this.initLoops();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffers(): void {
    if (!this.ctx) return;
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    const white = this.ctx.createBuffer(1, len, sr);
    const wd = white.getChannelData(0);
    const pink = this.ctx.createBuffer(1, len, sr);
    const pd = pink.getChannelData(0);

    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
    for (let i = 0; i < len; i++) {
      const n = Math.random() * 2 - 1;
      wd[i] = n;
      b0 = 0.99886 * b0 + n * 0.0555179;
      b1 = 0.99332 * b1 + n * 0.0750759;
      b2 = 0.96900 * b2 + n * 0.1538520;
      b3 = 0.86650 * b3 + n * 0.3104856;
      b4 = 0.55000 * b4 + n * 0.5329522;
      b5 = -0.7616 * b5 - n * 0.0168980;
      pd[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + n * 0.5362) * 0.09;
      b6 = n * 0.115926;
    }
    this.noiseBuffer = white;
    this.pinkNoiseBuffer = pink;
  }

  private initLoops(): void {
    if (!this.ctx || !this.pinkNoiseBuffer) return;

    // 1. Diesel vehicle engine loop (sawtooth + sub triangle through resonant lowpass)
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 34;

    this.engineSubOsc = this.ctx.createOscillator();
    this.engineSubOsc.type = 'triangle';
    this.engineSubOsc.frequency.value = 17;

    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 120;
    this.engineFilter.Q.value = 2.4;

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;

    this.engineOsc.connect(this.engineFilter);
    this.engineSubOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
    this.engineSubOsc.start();

    // 2. Ambient wind bed loop
    this.windSrc = this.ctx.createBufferSource();
    this.windSrc.buffer = this.pinkNoiseBuffer;
    this.windSrc.loop = true;

    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 280;
    this.windFilter.Q.value = 0.85;

    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;

    this.windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.ctx.destination);
    this.windSrc.start();
  }

  public updateEngine(speedRatio: number, active: boolean, throttle: boolean): void {
    if (!this.ctx || !this.engineGain || !this.engineOsc || !this.engineSubOsc || !this.engineFilter) return;
    const now = this.ctx.currentTime;
    const sfx = this.getSfxGain();
    if (!active || sfx <= 0.001) {
      this.engineGain.gain.setTargetAtTime(0, now, 0.12);
      return;
    }
    const r = Math.max(0, Math.min(1, speedRatio));
    const rev = throttle ? 1.16 : 0.94;
    const baseFreq = (32 + r * 68) * rev;
    this.engineOsc.frequency.setTargetAtTime(baseFreq, now, 0.07);
    this.engineSubOsc.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.07);
    this.engineFilter.frequency.setTargetAtTime(115 + r * 340 + (throttle ? 110 : 0), now, 0.08);
    const targetVol = (0.045 + r * 0.08 + (throttle ? 0.025 : 0)) * sfx;
    this.engineGain.gain.setTargetAtTime(targetVol, now, 0.08);
  }

  public updateWind(windSpeed: number): void {
    if (!this.ctx || !this.windGain || !this.windFilter) return;
    const now = this.ctx.currentTime;
    const sfx = this.getSfxGain();
    if (sfx <= 0.001) {
      this.windGain.gain.setTargetAtTime(0, now, 0.2);
      return;
    }
    const norm = Math.max(0, Math.min(1, windSpeed / 9));
    this.windFilter.frequency.setTargetAtTime(220 + norm * 320, now, 0.4);
    this.windGain.gain.setTargetAtTime((0.015 + norm * 0.038) * sfx, now, 0.35);
  }

  public stopLoops(): void {
    if (!this.ctx) return;
    const now = this.ctx.currentTime;
    this.engineGain?.gain.setTargetAtTime(0, now, 0.05);
    this.windGain?.gain.setTargetAtTime(0, now, 0.05);
  }

  public playVehicleDoor(): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // Heavy metallic latch + low door thud
    const thud = this.ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(115, t);
    thud.frequency.exponentialRampToValueAtTime(34, t + 0.11);
    const tg = this.ctx.createGain();
    tg.gain.setValueAtTime(0.28 * sfx, t);
    tg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
    thud.connect(tg).connect(this.ctx.destination);
    thud.start(t);
    thud.stop(t + 0.14);

    const clack = this.ctx.createBufferSource();
    clack.buffer = this.noiseBuffer;
    const cf = this.ctx.createBiquadFilter();
    cf.type = 'bandpass';
    cf.frequency.value = 1450;
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.14 * sfx, t + 0.015);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    clack.connect(cf).connect(cg).connect(this.ctx.destination);
    clack.start(t + 0.015);
    clack.stop(t + 0.07);
  }

  public playHorn(): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx) return;
    const t = this.ctx.currentTime;
    for (const freq of [340, 425]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, t);
      const lp = this.ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1150;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11 * sfx, t + 0.025);
      g.gain.setValueAtTime(0.11 * sfx, t + 0.34);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(lp).connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.44);
    }
  }

  public playGunshot(weapon: WeaponDef, suppressed: boolean, distanceMeters = 0): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer || !this.pinkNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const delay = distanceMeters > 25 ? Math.min(1.5, distanceMeters / 343) : 0;
    const atten = (distanceMeters <= 4 ? 1.0 : Math.max(0.05, 1 / (1 + distanceMeters * 0.018))) * sfx;
    const start = now + delay;

    if (weapon.isExplosive) {
      // RPG / launcher rocket whoosh + ignition thump
      const roar = this.ctx.createBufferSource();
      roar.buffer = this.pinkNoiseBuffer;
      const rf = this.ctx.createBiquadFilter();
      rf.type = 'bandpass';
      rf.frequency.setValueAtTime(420, start);
      rf.frequency.exponentialRampToValueAtTime(110, start + 0.72);
      const rg = this.ctx.createGain();
      rg.gain.setValueAtTime(0.58 * atten, start);
      rg.gain.exponentialRampToValueAtTime(0.001, start + 0.78);
      roar.connect(rf).connect(rg).connect(this.ctx.destination);
      roar.start(start);
      roar.stop(start + 0.8);

      const sub = this.ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(110, start);
      sub.frequency.exponentialRampToValueAtTime(32, start + 0.25);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.45 * atten, start);
      sg.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      sub.connect(sg).connect(this.ctx.destination);
      sub.start(start);
      sub.stop(start + 0.3);
      return;
    }

    const heavy =
      weapon.category === 'sniper' ||
      weapon.bulletMass > 14 ||
      weapon.id === 'gm6' ||
      weapon.id === 'm320';
    const mg = weapon.category === 'mg';
    const light = weapon.category === 'pistol' || weapon.category === 'smg';
    const distLowpass = Math.max(450, 5200 - distanceMeters * 16);

    // Layer 1: High-energy muzzle crack transient
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const cFilter = this.ctx.createBiquadFilter();
    cFilter.type = suppressed ? 'lowpass' : 'bandpass';
    cFilter.frequency.setValueAtTime(
      suppressed ? 760 : Math.min(distLowpass, heavy ? 980 : light ? 2250 : mg ? 1280 : 1620),
      start
    );
    cFilter.Q.value = suppressed ? 1.4 : 0.65;
    const cGain = this.ctx.createGain();
    const cVol = (suppressed ? 0.14 : heavy ? 0.62 : mg ? 0.48 : light ? 0.32 : 0.44) * atten;
    const cDecay = suppressed ? 0.065 : heavy ? 0.24 : 0.12;
    cGain.gain.setValueAtTime(Math.max(0.001, cVol), start);
    cGain.gain.exponentialRampToValueAtTime(0.001, start + cDecay);
    crack.connect(cFilter).connect(cGain).connect(this.ctx.destination);
    crack.start(start);
    crack.stop(start + cDecay + 0.02);

    // Layer 2: Low-mid chest punch body
    const punch = this.ctx.createOscillator();
    punch.type = heavy ? 'sawtooth' : 'triangle';
    punch.frequency.setValueAtTime(suppressed ? 175 : heavy ? 118 : mg ? 142 : 165, start);
    punch.frequency.exponentialRampToValueAtTime(34, start + (heavy ? 0.16 : 0.085));
    const pFilter = this.ctx.createBiquadFilter();
    pFilter.type = 'lowpass';
    pFilter.frequency.value = suppressed ? 340 : heavy ? 520 : 620;
    const pGain = this.ctx.createGain();
    pGain.gain.setValueAtTime(Math.max(0.001, (suppressed ? 0.15 : heavy ? 0.52 : 0.32) * atten), start);
    pGain.gain.exponentialRampToValueAtTime(0.001, start + (heavy ? 0.18 : 0.1));
    punch.connect(pFilter).connect(pGain).connect(this.ctx.destination);
    punch.start(start);
    punch.stop(start + 0.2);

    // Layer 3: Crisp mechanical bolt carrier clack (first-person / close range)
    if (distanceMeters < 18) {
      const boltDelay = suppressed ? 0.028 : 0.042;
      const bolt = this.ctx.createBufferSource();
      bolt.buffer = this.noiseBuffer;
      const bf = this.ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.frequency.value = light ? 3100 : 2300;
      bf.Q.value = 3.2;
      const bg = this.ctx.createGain();
      bg.gain.setValueAtTime(Math.max(0.001, 0.11 * atten), start + boltDelay);
      bg.gain.exponentialRampToValueAtTime(0.001, start + boltDelay + 0.032);
      bolt.connect(bf).connect(bg).connect(this.ctx.destination);
      bolt.start(start + boltDelay);
      bolt.stop(start + boltDelay + 0.04);
    }

    // Layer 4: Rolling open-terrain acoustic tail & echo
    if (!suppressed && distanceMeters < 420) {
      const tail = this.ctx.createBufferSource();
      tail.buffer = this.pinkNoiseBuffer;
      const tf = this.ctx.createBiquadFilter();
      tf.type = 'lowpass';
      tf.frequency.setValueAtTime(heavy ? 640 : 880, start + 0.06);
      tf.frequency.exponentialRampToValueAtTime(160, start + (heavy ? 1.15 : 0.65));
      const tg = this.ctx.createGain();
      tg.gain.setValueAtTime(Math.max(0.001, (heavy ? 0.22 : 0.11) * atten), start + 0.06);
      tg.gain.exponentialRampToValueAtTime(0.001, start + (heavy ? 1.25 : 0.72));
      tail.connect(tf).connect(tg).connect(this.ctx.destination);
      tail.start(start + 0.05);
      tail.stop(start + 1.3);
    }
  }

  public playReloadStage(stage: 'magOut' | 'magIn' | 'bolt'): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;

    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    const g = this.ctx.createGain();

    if (stage === 'magOut') {
      f.frequency.setValueAtTime(980, t);
      f.frequency.exponentialRampToValueAtTime(520, t + 0.09);
      f.Q.value = 1.8;
      g.gain.setValueAtTime(0.14 * sfx, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      n.connect(f).connect(g).connect(this.ctx.destination);
      n.start(t);
      n.stop(t + 0.12);
    } else if (stage === 'magIn') {
      f.frequency.setValueAtTime(620, t);
      f.frequency.exponentialRampToValueAtTime(1400, t + 0.07);
      f.Q.value = 2.4;
      g.gain.setValueAtTime(0.18 * sfx, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
      n.connect(f).connect(g).connect(this.ctx.destination);
      n.start(t);
      n.stop(t + 0.1);

      const lock = this.ctx.createOscillator();
      lock.type = 'square';
      lock.frequency.setValueAtTime(340, t + 0.03);
      lock.frequency.exponentialRampToValueAtTime(680, t + 0.055);
      const lg = this.ctx.createGain();
      lg.gain.setValueAtTime(0.06 * sfx, t + 0.03);
      lg.gain.exponentialRampToValueAtTime(0.001, t + 0.065);
      lock.connect(lg).connect(this.ctx.destination);
      lock.start(t + 0.03);
      lock.stop(t + 0.07);
    } else {
      // Bolt rack: crisp metallic slide + forward snap
      f.frequency.setValueAtTime(1900, t);
      f.frequency.exponentialRampToValueAtTime(2900, t + 0.06);
      f.Q.value = 3.0;
      g.gain.setValueAtTime(0.15 * sfx, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      n.connect(f).connect(g).connect(this.ctx.destination);
      n.start(t);
      n.stop(t + 0.09);

      const snap = this.ctx.createOscillator();
      snap.type = 'triangle';
      snap.frequency.setValueAtTime(920, t + 0.075);
      snap.frequency.exponentialRampToValueAtTime(360, t + 0.12);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.12 * sfx, t + 0.075);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.13);
      snap.connect(sg).connect(this.ctx.destination);
      snap.start(t + 0.075);
      snap.stop(t + 0.14);
    }
  }

  public playExplosion(distanceMeters = 0): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer || !this.pinkNoiseBuffer) return;
    const now = this.ctx.currentTime;
    const delay = distanceMeters > 20 ? Math.min(1.8, distanceMeters / 343) : 0;
    const atten = Math.max(0.12, 1 / (1 + distanceMeters * 0.009)) * sfx;
    const t = now + delay;

    // Deep billowing blast noise
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.pinkNoiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(520, t);
    f.frequency.exponentialRampToValueAtTime(52, t + 1.5);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, 0.85 * atten), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 1.65);
    noise.connect(f).connect(g).connect(this.ctx.destination);
    noise.start(t);
    noise.stop(t + 1.7);

    // Debris crackle burst
    const crackle = this.ctx.createBufferSource();
    crackle.buffer = this.noiseBuffer;
    const cf = this.ctx.createBiquadFilter();
    cf.type = 'highpass';
    cf.frequency.setValueAtTime(1350, t + 0.03);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(Math.max(0.001, 0.28 * atten), t + 0.02);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
    crackle.connect(cf).connect(cg).connect(this.ctx.destination);
    crackle.start(t + 0.02);
    crackle.stop(t + 0.48);

    // Sub shockwave
    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(102, t);
    boom.frequency.exponentialRampToValueAtTime(22, t + 0.55);
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(Math.max(0.001, 0.65 * atten), t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
    boom.connect(bg).connect(this.ctx.destination);
    boom.start(t);
    boom.stop(t + 0.64);
  }

  public playSupersonicCrack(): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2700, t);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, 0.24 * sfx), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.048);
    noise.connect(hp).connect(g).connect(this.ctx.destination);
    noise.start(t);
    noise.stop(t + 0.06);
  }

  public playSteelPing(distanceMeters = 100): void {
    const ui = this.getUiGain();
    if (ui <= 0.001 || !this.ctx) return;
    const delay = Math.min(0.85, distanceMeters / 343);
    const t = this.ctx.currentTime + delay;
    for (const ratio of [1, 1.48]) {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime((1480 + Math.random() * 120) * ratio, t);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(Math.max(0.001, (ratio === 1 ? 0.22 : 0.09) * ui), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + (ratio === 1 ? 0.36 : 0.18));
      osc.connect(g).connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + 0.38);
    }
  }

  public playHitmarker(headshot = false): void {
    const ui = this.getUiGain();
    if (ui <= 0.001 || !this.ctx) return;
    const t = this.ctx.currentTime;
    // Crisp tactical armor thud
    const thud = this.ctx.createOscillator();
    thud.type = 'triangle';
    thud.frequency.setValueAtTime(headshot ? 1950 : 880, t);
    thud.frequency.exponentialRampToValueAtTime(headshot ? 940 : 320, t + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, (headshot ? 0.26 : 0.17) * ui), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.068);
    thud.connect(g).connect(this.ctx.destination);
    thud.start(t);
    thud.stop(t + 0.075);

    if (headshot) {
      // Metallic helmet ding
      const ping = this.ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(2420, t + 0.01);
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(Math.max(0.001, 0.18 * ui), t + 0.01);
      pg.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
      ping.connect(pg).connect(this.ctx.destination);
      ping.start(t + 0.01);
      ping.stop(t + 0.2);
    }
  }

  public playReloadClick(): void {
    const ui = this.getUiGain();
    if (ui <= 0.001 || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(320, t);
    osc.frequency.setValueAtTime(510, t + 0.045);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(Math.max(0.001, 0.075 * ui), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.11);
  }

  public playFootstep(surface: 'grass' | 'road' | 'mud' = 'grass', sprinting = false): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass';
    const baseFreq = surface === 'road' ? 760 : surface === 'mud' ? 240 : 410;
    f.frequency.setValueAtTime(baseFreq + Math.random() * 160, t);
    f.Q.value = surface === 'road' ? 1.6 : 0.9;
    const g = this.ctx.createGain();
    const vol = (sprinting ? 0.125 : 0.075) * (surface === 'road' ? 1.1 : 1.0) * sfx;
    g.gain.setValueAtTime(Math.max(0.001, vol), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (surface === 'mud' ? 0.09 : 0.055));
    n.connect(f).connect(g).connect(this.ctx.destination);
    n.start(t);
    n.stop(t + 0.1);
  }

  public playHeal(kind: 'bandage' | 'medkit'): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    // Cloth / zipper rustle
    const wraps = kind === 'medkit' ? 3 : 2;
    for (let i = 0; i < wraps; i++) {
      const start = t + i * 0.24;
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(kind === 'medkit' ? 1200 + i * 250 : 950, start);
      f.Q.value = 1.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.001, start);
      g.gain.linearRampToValueAtTime(0.11 * sfx, start + 0.04);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
      n.connect(f).connect(g).connect(this.ctx.destination);
      n.start(start);
      n.stop(start + 0.2);
    }
    // Soft confirmation chime
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(kind === 'medkit' ? 580 : 480, t + 0.06);
    osc.frequency.exponentialRampToValueAtTime(kind === 'medkit' ? 860 : 660, t + 0.24);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.08 * sfx, t + 0.06);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    osc.connect(og).connect(this.ctx.destination);
    osc.start(t + 0.06);
    osc.stop(t + 0.36);
  }

  public playGrenadePin(): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = 2600;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.14 * sfx, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    n.connect(f).connect(g).connect(this.ctx.destination);
    n.start(t);
    n.stop(t + 0.09);

    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(2400, t + 0.02);
    osc.frequency.exponentialRampToValueAtTime(1400, t + 0.09);
    const og = this.ctx.createGain();
    og.gain.setValueAtTime(0.09 * sfx, t + 0.02);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    osc.connect(og).connect(this.ctx.destination);
    osc.start(t + 0.02);
    osc.stop(t + 0.12);
  }

  public playGrenadeBounce(): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1150 + Math.random() * 250, t);
    osc.frequency.exponentialRampToValueAtTime(420, t + 0.07);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.08 * sfx, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(g).connect(this.ctx.destination);
    osc.start(t);
    osc.stop(t + 0.09);
  }

  public playAmmoResupply(): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer) return;
    const t = this.ctx.currentTime;
    for (let i = 0; i < 2; i++) {
      const start = t + i * 0.11;
      const n = this.ctx.createBufferSource();
      n.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(i === 0 ? 1100 : 1850, start);
      f.Q.value = 2.6;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.18 * sfx, start);
      g.gain.exponentialRampToValueAtTime(0.001, start + 0.09);
      n.connect(f).connect(g).connect(this.ctx.destination);
      n.start(start);
      n.stop(start + 0.11);
    }
    const chime = this.ctx.createOscillator();
    chime.type = 'triangle';
    chime.frequency.setValueAtTime(520, t + 0.18);
    chime.frequency.exponentialRampToValueAtTime(780, t + 0.28);
    const cg = this.ctx.createGain();
    cg.gain.setValueAtTime(0.1 * sfx, t + 0.18);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.34);
    chime.connect(cg).connect(this.ctx.destination);
    chime.start(t + 0.18);
    chime.stop(t + 0.36);
  }

  public playGlassShatter(distanceMeters = 0): void {
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx || !this.noiseBuffer) return;
    const atten = Math.max(0.08, Math.min(1, 1 - distanceMeters / 90));
    const t = this.ctx.currentTime;

    // Initial crisp impact crack
    const n = this.ctx.createBufferSource();
    n.buffer = this.noiseBuffer;
    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(2200, t);
    const ng = this.ctx.createGain();
    ng.gain.setValueAtTime(0.42 * sfx * atten, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    n.connect(hp).connect(ng).connect(this.ctx.destination);
    n.start(t);
    n.stop(t + 0.2);

    // Sparkling falling glass tinkles
    for (let i = 0; i < 6; i++) {
      const st = t + 0.02 + Math.random() * 0.22;
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(2400 + Math.random() * 3400, st);
      osc.frequency.exponentialRampToValueAtTime(1400 + Math.random() * 1100, st + 0.08);
      const og = this.ctx.createGain();
      og.gain.setValueAtTime(0.065 * sfx * atten, st);
      og.gain.exponentialRampToValueAtTime(0.001, st + 0.09);
      osc.connect(og).connect(this.ctx.destination);
      osc.start(st);
      osc.stop(st + 0.1);
    }
  }

  public playVehicleExplode(distanceMeters = 0): void {
    this.playExplosion(distanceMeters * 0.65);
    const sfx = this.getSfxGain();
    if (sfx <= 0.001 || !this.ctx) return;
    const delay = distanceMeters > 20 ? Math.min(1.6, distanceMeters / 343) : 0;
    const atten = Math.max(0.16, 1 / (1 + distanceMeters * 0.007)) * sfx;
    const t = this.ctx.currentTime + delay;
    // Heavy steel crunch / low boom harmonic
    const boom = this.ctx.createOscillator();
    boom.type = 'sawtooth';
    boom.frequency.setValueAtTime(88, t);
    boom.frequency.exponentialRampToValueAtTime(18, t + 0.85);
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    const bg = this.ctx.createGain();
    bg.gain.setValueAtTime(0.45 * atten, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.95);
    boom.connect(lp).connect(bg).connect(this.ctx.destination);
    boom.start(t);
    boom.stop(t + 1.0);
  }
}

export const soundEngine = new TacticalAudio();
