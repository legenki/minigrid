import { ApplianceDef, CircuitDef, LevelDef, Point } from './types';

export interface RoutedCircuit {
  circuitId: string;
  segments: Point[][];
  lengthMeters: number;
  usesRiser: boolean;
}

function polylineLengthPx(pts: Point[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return len;
}

export function routeCircuitWires(
  level: LevelDef,
  circuit: CircuitDef,
  orderIndex: number,
): RoutedCircuit {
  const byId = new Map<string, ApplianceDef>();
  for (const a of level.appliances) byId.set(a.id, a);

  const f1Apps: ApplianceDef[] = [];
  const f2Apps: ApplianceDef[] = [];
  for (const aid of circuit.applianceIds) {
    const a = byId.get(aid);
    if (!a) continue;
    if (a.floor === 2) f2Apps.push(a);
    else f1Apps.push(a);
  }

  const laneOffset = (orderIndex - 2.5) * 6;
  const corr1Y = level.corridorY1 + laneOffset;
  const corr2Y = (level.corridorY2 ?? level.corridorY1) + laneOffset;
  const segments: Point[][] = [];
  let totalPx = 0;

  // Floor 1 backbone from panel along corridor to furthest x (including riser if f2 used)
  const f1TargetsX: number[] = f1Apps.map((a) => a.x);
  const usesRiser = f2Apps.length > 0 && Boolean(level.riser1Pos && level.riser2Pos);
  if (usesRiser && level.riser1Pos) {
    f1TargetsX.push(level.riser1Pos.x);
  }

  if (f1TargetsX.length > 0) {
    const minX = Math.min(level.panelPos.x, ...f1TargetsX);
    const maxX = Math.max(level.panelPos.x, ...f1TargetsX);

    // Stub from panel into corridor lane
    const panelDrop: Point[] = [
      { x: level.panelPos.x, y: level.panelPos.y },
      { x: level.panelPos.x, y: corr1Y },
    ];
    segments.push(panelDrop);
    totalPx += polylineLengthPx(panelDrop);

    // Horizontal corridor trunk
    if (maxX - minX > 1) {
      const trunk: Point[] = [
        { x: minX, y: corr1Y },
        { x: maxX, y: corr1Y },
      ];
      segments.push(trunk);
      totalPx += polylineLengthPx(trunk);
    }

    // Vertical drops to each floor-1 appliance
    for (const app of f1Apps) {
      const drop: Point[] = [
        { x: app.x, y: corr1Y },
        { x: app.x, y: app.y },
      ];
      segments.push(drop);
      totalPx += polylineLengthPx(drop);
    }

    // Connection into riser shaft 1
    if (usesRiser && level.riser1Pos) {
      const riserStub: Point[] = [
        { x: level.riser1Pos.x, y: corr1Y },
        { x: level.riser1Pos.x, y: level.riser1Pos.y },
      ];
      segments.push(riserStub);
      totalPx += polylineLengthPx(riserStub) + 54; // +3m vertical rise between floors
    }
  }

  // Floor 2 backbone from riser2Pos along corridor2 to all floor-2 appliances
  if (usesRiser && level.riser2Pos && f2Apps.length > 0) {
    const f2TargetsX = f2Apps.map((a) => a.x);
    const minX = Math.min(level.riser2Pos.x, ...f2TargetsX);
    const maxX = Math.max(level.riser2Pos.x, ...f2TargetsX);

    const riser2Drop: Point[] = [
      { x: level.riser2Pos.x, y: level.riser2Pos.y },
      { x: level.riser2Pos.x, y: corr2Y },
    ];
    segments.push(riser2Drop);
    totalPx += polylineLengthPx(riser2Drop);

    if (maxX - minX > 1) {
      const trunk2: Point[] = [
        { x: minX, y: corr2Y },
        { x: maxX, y: corr2Y },
      ];
      segments.push(trunk2);
      totalPx += polylineLengthPx(trunk2);
    }

    for (const app of f2Apps) {
      const drop: Point[] = [
        { x: app.x, y: corr2Y },
        { x: app.x, y: app.y },
      ];
      segments.push(drop);
      totalPx += polylineLengthPx(drop);
    }
  }

  const lengthMeters =
    circuit.applianceIds.length === 0 ? 0 : Math.max(2, Math.round(totalPx / 18));

  return {
    circuitId: circuit.id,
    segments,
    lengthMeters,
    usesRiser,
  };
}
