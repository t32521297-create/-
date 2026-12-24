import type { Vec3, WeaponDef, WindState } from '../shared/types.ts';

export const GRAVITY = 9.81; // m/s^2
export const SPEED_OF_SOUND = 343; // m/s

export interface BallisticSample {
  dropMeters: number;
  flightTimeSec: number;
  remainingVelocity: number;
  windDriftMeters: number;
}

/**
 * Integrates a single Arma-3 style projectile step with gravity,
 * quadratic airFriction drag (negative coefficient), and wind drift.
 */
export function stepProjectile(
  pos: Vec3,
  vel: Vec3,
  airFriction: number,
  gravityScale: number,
  wind: WindState,
  dt: number
): void {
  // Relative velocity against air mass (wind blows toward wind.x, wind.z)
  const rvx = vel.x - wind.x;
  const rvy = vel.y;
  const rvz = vel.z - wind.z;
  const speed = Math.hypot(rvx, rvy, rvz);

  // Quadratic drag: a = airFriction * |v_rel| * v_rel (airFriction < 0)
  const dragFactor = airFriction * speed;
  const ax = dragFactor * rvx;
  const ay = dragFactor * rvy - GRAVITY * gravityScale;
  const az = dragFactor * rvz;

  vel.x += ax * dt;
  vel.y += ay * dt;
  vel.z += az * dt;

  pos.x += vel.x * dt;
  pos.y += vel.y * dt;
  pos.z += vel.z * dt;
}

/**
 * Simulates a flat horizontal shot to compute exact vertical drop,
 * flight time, retained velocity, and crosswind drift at `distanceMeters`.
 */
export function simulateDropTable(
  weapon: WeaponDef,
  distanceMeters: number,
  crosswindSpeed = 0,
  suppressed = false
): BallisticSample {
  const v0 = suppressed ? weapon.muzzleVelocity * 0.96 : weapon.muzzleVelocity;
  const drag = suppressed ? weapon.airFriction * 0.92 : weapon.airFriction;
  const pos: Vec3 = { x: 0, y: 0, z: 0 };
  const vel: Vec3 = { x: 0, y: 0, z: -v0 };
  const wind: WindState = { speed: crosswindSpeed, dirRad: 0, x: crosswindSpeed, z: 0 };

  const dt = 0.004;
  let t = 0;
  while (-pos.z < distanceMeters && t < 6.0) {
    stepProjectile(pos, vel, drag, weapon.gravityScale, wind, dt);
    t += dt;
  }

  return {
    dropMeters: Math.max(0, -pos.y),
    flightTimeSec: t,
    remainingVelocity: Math.hypot(vel.x, vel.y, vel.z),
    windDriftMeters: pos.x,
  };
}

/**
 * Computes upward elevation angle (in radians) so that a projectile
 * launched from eye/bore height crosses the line of sight at `zeroRangeMeters`.
 */
export function computeZeroAngleRad(
  weapon: WeaponDef,
  zeroRangeMeters: number,
  suppressed = false
): number {
  if (zeroRangeMeters <= 5) return 0;
  const sample = simulateDropTable(weapon, zeroRangeMeters, 0, suppressed);
  // Bore offset below scope optic line (~0.06 m)
  const boreOffset = 0.055;
  return Math.atan2(sample.dropMeters + boreOffset, zeroRangeMeters);
}

/**
 * Computes drop in milliradians (mrad) for optical Mil-Dot holdover display.
 */
export function computeMilDrop(dropMeters: number, distanceMeters: number): number {
  if (distanceMeters <= 1) return 0;
  return (dropMeters / distanceMeters) * 1000;
}

/**
 * Kinetic damage multiplier based on retained velocity vs muzzle velocity.
 * Subsonic/heavy bullets retain energy better; launchers keep full blast damage.
 */
export function computeDamageAtVelocity(
  weapon: WeaponDef,
  remainingVelocity: number,
  zone: 'head' | 'torso' | 'limb',
  suppressed = false
): number {
  if (weapon.isExplosive) return weapon.damage;
  const v0 = suppressed ? weapon.muzzleVelocity * 0.96 : weapon.muzzleVelocity;
  const vRatio = Math.max(0.32, Math.min(1.05, remainingVelocity / Math.max(1, v0)));
  // Kinetic energy scales closer to v^1.45 in game balance for fair high-range sniper power
  const energyFactor = Math.pow(vRatio, 1.35);
  const zoneMult = zone === 'head' ? 2.4 : zone === 'limb' ? 0.68 : 1.0;
  return Math.max(4, Math.round(weapon.damage * energyFactor * zoneMult));
}
