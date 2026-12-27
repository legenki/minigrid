import { CableRating, GridNode, Point, PX_PER_CABLE_UNIT } from './types';

export function getPortPositions(node: GridNode): Point[] {
  const slots = node.maxSlots ?? 4;
  if (node.kind === 'BUSBAR') {
    const width = 240;
    const span = width - 48;
    const startX = node.x - span / 2;
    const step = slots > 1 ? span / (slots - 1) : 0;
    return Array.from({ length: slots }, (_, i) => ({
      x: Math.round(startX + i * step),
      y: node.y + 8,
    }));
  }
  if (node.kind === 'SUB_PANEL_QR') {
    const width = 144;
    const span = width - 36;
    const startX = node.x - span / 2;
    const step = slots > 1 ? span / (slots - 1) : 0;
    return Array.from({ length: slots }, (_, i) => ({
      x: Math.round(startX + i * step),
      y: node.y + 27,
    }));
  }
  return [];
}

export function getInputPortPosition(node: GridNode): Point {
  if (node.kind === 'LOAD') {
    return { x: node.x, y: node.y - 24 };
  }
  if (node.kind === 'SUB_PANEL_QR') {
    return { x: node.x, y: node.y - 27 };
  }
  if (node.kind === 'BUSBAR') {
    return { x: node.x, y: node.y - 8 };
  }
  return { x: node.x, y: node.y };
}

function deduplicatePoints(points: Point[]): Point[] {
  const out: Point[] = [];
  for (const pt of points) {
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.5) {
      out.push({ x: Math.round(pt.x), y: Math.round(pt.y) });
    }
  }
  return out;
}

export function computePolylineLength(points: Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++) {
    const dx = points[i].x - points[i - 1].x;
    const dy = points[i].y - points[i - 1].y;
    total += Math.hypot(dx, dy);
  }
  return total;
}

export function routeCable(
  start: Point,
  end: Point,
  slotIndex: number,
): { points: Point[]; lengthPx: number; breakerPos: Point } {
  const stubY = start.y + 42;
  const breakerPos: Point = { x: start.x, y: start.y + 26 };
  const dx = end.x - start.x;
  const absDx = Math.abs(dx);
  const signX = dx >= 0 ? 1 : -1;

  const rawPoints: Point[] = [start, { x: start.x, y: stubY }];

  if (end.y > stubY + 14) {
    const availableDrop = end.y - stubY;
    const stagger = (slotIndex - 1.5) * 14;
    const midY = Math.max(
      stubY + 12,
      Math.min(end.y - 12, stubY + availableDrop * 0.45 + stagger),
    );

    if (absDx < 2) {
      rawPoints.push(end);
    } else {
      const maxVertBefore = Math.max(0, midY - stubY);
      const maxVertAfter = Math.max(0, end.y - midY);
      const chamfer = Math.min(absDx / 2, Math.max(10, availableDrop * 0.28), 36, maxVertBefore + 8, maxVertAfter + 8);
      const c = Math.max(0, Math.min(chamfer, absDx / 2));

      if (c >= 4) {
        const turn1Y = Math.max(stubY, midY - c);
        const turn2Y = Math.min(end.y, midY + c);
        rawPoints.push({ x: start.x, y: turn1Y });
        rawPoints.push({ x: start.x + signX * c, y: midY });
        rawPoints.push({ x: end.x - signX * c, y: midY });
        rawPoints.push({ x: end.x, y: turn2Y });
        rawPoints.push(end);
      } else {
        rawPoints.push({ x: start.x, y: midY });
        rawPoints.push({ x: end.x, y: midY });
        rawPoints.push(end);
      }
    }
  } else {
    // Side or upward wrap-around when target is above or near stubY
    const sideOffset = absDx < 48 ? (slotIndex % 2 === 0 ? -64 : 64) : 0;
    const approachX = end.x + sideOffset;
    const dropY = stubY + 20 + slotIndex * 8;
    const chamfer = Math.min(18, Math.abs(approachX - start.x) / 2);

    if (Math.abs(approachX - start.x) >= 2 && chamfer >= 4) {
      rawPoints.push({ x: start.x, y: dropY - chamfer });
      rawPoints.push({
        x: start.x + Math.sign(approachX - start.x) * chamfer,
        y: dropY,
      });
      rawPoints.push({
        x: approachX - Math.sign(approachX - start.x) * chamfer,
        y: dropY,
      });
      rawPoints.push({ x: approachX, y: dropY - chamfer });
    } else {
      rawPoints.push({ x: start.x, y: dropY });
      rawPoints.push({ x: approachX, y: dropY });
    }

    const topApproachY = end.y - 16;
    rawPoints.push({ x: approachX, y: topApproachY });
    if (sideOffset !== 0) {
      rawPoints.push({ x: end.x, y: topApproachY });
    }
    rawPoints.push(end);
  }

  const points = deduplicatePoints(rawPoints);
  const lengthPx = computePolylineLength(points);
  return { points, lengthPx, breakerPos };
}

export function computeCableCost(lengthPx: number, cableRating: CableRating): number {
  const base = Math.max(10, Math.round(lengthPx / PX_PER_CABLE_UNIT));
  const multiplier = cableRating >= 32 ? 1.5 : 1.0;
  return Math.round(base * multiplier);
}

export function pointToSegmentDistance(p: Point, a: Point, b: Point): number {
  const vx = b.x - a.x;
  const vy = b.y - a.y;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 0.0001) {
    return Math.hypot(p.x - a.x, p.y - a.y);
  }
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
  const projX = a.x + t * vx;
  const projY = a.y + t * vy;
  return Math.hypot(p.x - projX, p.y - projY);
}

export function pointToPolylineDistance(p: Point, points: Point[]): number {
  if (points.length === 0) return Infinity;
  if (points.length === 1) return Math.hypot(p.x - points[0].x, p.y - points[0].y);
  let best = Infinity;
  for (let i = 1; i < points.length; i++) {
    const d = pointToSegmentDistance(p, points[i - 1], points[i]);
    if (d < best) best = d;
  }
  return best;
}

export function samplePolyline(points: Point[], t: number): Point {
  if (points.length === 0) return { x: 0, y: 0 };
  if (points.length === 1) return points[0];
  const clamped = Math.max(0, Math.min(1, t));
  const totalLen = computePolylineLength(points);
  if (totalLen <= 0.0001) return points[0];

  let target = clamped * totalLen;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const segLen = Math.hypot(b.x - a.x, b.y - a.y);
    if (target <= segLen || i === points.length - 1) {
      const ratio = segLen > 0.0001 ? target / segLen : 0;
      return {
        x: a.x + (b.x - a.x) * ratio,
        y: a.y + (b.y - a.y) * ratio,
      };
    }
    target -= segLen;
  }
  return points[points.length - 1];
}
