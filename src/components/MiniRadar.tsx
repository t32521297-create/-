import { useEffect, useRef } from 'react';
import {
  FACTION_META,
  type CapturePointSnapshot,
  type FactionId,
  type GameMode,
  type PlayerSnapshot,
} from '../shared/types.ts';

interface MiniRadarProps {
  youId: string;
  youFaction: FactionId;
  mode: GameMode;
  playerX: number;
  playerZ: number;
  headingDeg: number;
  players: PlayerSnapshot[];
  capturePoints?: CapturePointSnapshot[];
  showEnemies: boolean;
}

const SIZE = 112;
const RANGE_M = 120;

export function MiniRadar({
  youId,
  youFaction,
  mode,
  playerX,
  playerZ,
  headingDeg,
  players,
  capturePoints,
  showEnemies,
}: MiniRadarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const half = SIZE / 2;
    const rad = half - 4;
    ctx.clearRect(0, 0, SIZE, SIZE);

    // Circular radar background
    ctx.save();
    ctx.beginPath();
    ctx.arc(half, half, rad, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(11, 16, 12, 0.80)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(185, 198, 175, 0.42)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.clip();

    // Distance rings
    ctx.strokeStyle = 'rgba(140, 158, 134, 0.22)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(half, half, rad * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    // Forward FOV wedge
    ctx.fillStyle = 'rgba(217, 154, 56, 0.14)';
    ctx.beginPath();
    ctx.moveTo(half, half);
    ctx.arc(half, half, rad, -Math.PI / 2 - 0.48, -Math.PI / 2 + 0.48);
    ctx.closePath();
    ctx.fill();

    // Rotate relative to player heading (heading-up radar)
    const headRad = (headingDeg * Math.PI) / 180;
    const cosH = Math.cos(headRad);
    const sinH = Math.sin(headRad);
    const scale = rad / RANGE_M;

    // A, B, C Capture Point markers
    if (capturePoints && mode === 'tdm') {
      for (const cp of capturePoints) {
        const dx = cp.x - playerX;
        const dz = cp.z - playerZ;
        const rx = dx * cosH + dz * sinH;
        const rz = -dx * sinH + dz * cosH;
        let px = rx * scale;
        let py = rz * scale;
        const d = Math.hypot(px, py);
        if (d > rad - 9) {
          px = (px / d) * (rad - 9);
          py = (py / d) * (rad - 9);
        }
        const col = cp.contesting
          ? '#f2b84b'
          : cp.owner
          ? FACTION_META[cp.owner].color
          : '#d6d2c4';
        ctx.fillStyle = 'rgba(12, 16, 13, 0.85)';
        ctx.strokeStyle = col;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(half + px, half + py, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = col;
        ctx.font = 'bold 9px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(cp.label, half + px, half + py + 0.5);
      }
    }

    for (const p of players) {
      if (!p.alive || p.id === youId) continue;
      const isEnemy = mode === 'ffa' || (mode === 'tdm' && p.faction !== youFaction);
      if (isEnemy && !showEnemies) continue;

      const dx = p.x - playerX;
      const dz = p.z - playerZ;
      // Rotate world delta into screen heading-up coordinates
      const rx = dx * cosH + dz * sinH;
      const rz = -dx * sinH + dz * cosH;

      let px = rx * scale;
      let py = rz * scale;
      const d = Math.hypot(px, py);
      const clampedEdge = d > rad - 6;
      if (clampedEdge) {
        px = (px / d) * (rad - 6);
        py = (py / d) * (rad - 6);
      }

      ctx.fillStyle = isEnemy ? '#ff5245' : FACTION_META[p.faction].color;
      ctx.beginPath();
      if (isEnemy) {
        // Sharp red triangle for enemies
        ctx.moveTo(half + px, half + py - 4);
        ctx.lineTo(half + px + 3.8, half + py + 3);
        ctx.lineTo(half + px - 3.8, half + py + 3);
        ctx.closePath();
      } else {
        ctx.arc(half + px, half + py, 3, 0, Math.PI * 2);
      }
      ctx.fill();
    }

    // Player dot at center
    ctx.fillStyle = '#f2f4ec';
    ctx.beginPath();
    ctx.arc(half, half, 3, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }, [youId, youFaction, mode, playerX, playerZ, headingDeg, players, capturePoints, showEnemies]);

  return (
    <canvas
      ref={canvasRef}
      width={SIZE}
      height={SIZE}
      className="pointer-events-none block"
      style={{ width: SIZE, height: SIZE }}
    />
  );
}
