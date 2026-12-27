import { GRID_SIZE, LoadType, Point, SimState } from './types';

export function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function getSpawnIntervalSec(totalElapsedSec: number): number {
  if (totalElapsedSec < 120) return 18;
  if (totalElapsedSec < 180) return 15;
  if (totalElapsedSec < 240) return 12;
  return 10;
}

export function pickLoadTypeAndCurrent(
  totalElapsedSec: number,
  rng: () => number,
): { loadType: LoadType; baseCurrent: number } {
  if (totalElapsedSec < 120) {
    const choices = totalElapsedSec < 75 ? [10, 12, 14, 15] : [14, 16, 18, 20];
    const baseCurrent = choices[Math.floor(rng() * choices.length)];
    return { loadType: 'BASIC', baseCurrent };
  }

  const roll = rng();
  if (roll < 0.4) {
    const choices = [12, 14, 16, 18, 20];
    return {
      loadType: 'BASIC',
      baseCurrent: choices[Math.floor(rng() * choices.length)],
    };
  }
  if (roll < 0.65) {
    return { loadType: 'MOTOR_MCC', baseCurrent: 15 };
  }
  if (roll < 0.83) {
    return { loadType: 'CRITICAL_UPS', baseCurrent: 20 };
  }
  return { loadType: 'SOLAR_FV', baseCurrent: 15 };
}

export function isPositionClear(state: SimState, x: number, y: number, minDist = 92): boolean {
  if (x < 96 || x > 1184 || y < 240 || y > 636) return false;
  for (const node of state.nodes.values()) {
    const dist = Math.hypot(node.x - x, node.y - y);
    if (node.kind === 'BUSBAR') {
      if (Math.abs(node.x - x) < 140 && Math.abs(node.y - y) < 88) {
        return false;
      }
    } else if (dist < minDist) {
      return false;
    }
  }
  return true;
}

export function findSpawnPosition(state: SimState, rng: () => number): Point | null {
  const early = state.totalElapsedSec < 75;
  const minX = early ? 360 : 120;
  const maxX = early ? 912 : 1152;
  const minY = early ? 288 : 264;
  const maxY = early ? 480 : 600;

  for (let attempt = 0; attempt < 90; attempt++) {
    const rx = minX + rng() * (maxX - minX);
    const ry = minY + rng() * (maxY - minY);
    const gx = Math.round(rx / GRID_SIZE) * GRID_SIZE;
    const gy = Math.round(ry / GRID_SIZE) * GRID_SIZE;
    if (isPositionClear(state, gx, gy, 96)) {
      return { x: gx, y: gy };
    }
  }

  // Fallback full-board scan
  for (let attempt = 0; attempt < 120; attempt++) {
    const rx = 120 + rng() * (1152 - 120);
    const ry = 264 + rng() * (600 - 264);
    const gx = Math.round(rx / GRID_SIZE) * GRID_SIZE;
    const gy = Math.round(ry / GRID_SIZE) * GRID_SIZE;
    if (isPositionClear(state, gx, gy, 80)) {
      return { x: gx, y: gy };
    }
  }

  return null;
}
