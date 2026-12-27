import { computeCableCost, getInputPortPosition, getPortPositions, routeCable } from './routing';
import { CableRating, GridEdge, GridNode, SimState } from './types';

export function wouldCreateCycle(
  nodes: Map<string, GridNode>,
  edges: Map<string, GridEdge>,
  fromNodeId: string,
  toNodeId: string,
): boolean {
  if (fromNodeId === toNodeId) return true;
  let cursor: string | null = fromNodeId;
  const visited = new Set<string>();
  while (cursor) {
    if (cursor === toNodeId) return true;
    if (visited.has(cursor)) return true;
    visited.add(cursor);
    const node = nodes.get(cursor);
    if (!node || !node.parentEdgeId) break;
    const edge = edges.get(node.parentEdgeId);
    if (!edge) break;
    cursor = edge.fromNodeId;
  }
  return false;
}

export function findFreeSlotIndex(
  nodes: Map<string, GridNode>,
  edges: Map<string, GridEdge>,
  parentNodeId: string,
): number | null {
  const parent = nodes.get(parentNodeId);
  if (!parent) return null;
  const maxSlots = parent.maxSlots ?? 4;
  const used = new Set<number>();
  for (const edgeId of parent.childEdgeIds) {
    const edge = edges.get(edgeId);
    if (edge) used.add(edge.fromSlotIndex);
  }
  for (let i = 0; i < maxSlots; i++) {
    if (!used.has(i)) return i;
  }
  return null;
}

export function canConnect(
  state: SimState,
  fromNodeId: string,
  toNodeId: string,
  cableRating: CableRating,
): { ok: boolean; reason?: string; slotIndex?: number; cost?: number } {
  const fromNode = state.nodes.get(fromNodeId);
  const toNode = state.nodes.get(toNodeId);
  if (!fromNode || !toNode) {
    return { ok: false, reason: 'Узел не найден' };
  }
  if (fromNode.kind !== 'BUSBAR' && fromNode.kind !== 'SUB_PANEL_QR') {
    return { ok: false, reason: 'Подключать можно только от шины или щита QR' };
  }
  if (toNode.kind !== 'LOAD' && toNode.kind !== 'SUB_PANEL_QR') {
    return { ok: false, reason: 'Подключать можно только к потребителю или щиту QR' };
  }
  if (toNode.parentEdgeId !== null) {
    return { ok: false, reason: 'Узел уже подключён' };
  }
  if (wouldCreateCycle(state.nodes, state.edges, fromNodeId, toNodeId)) {
    return { ok: false, reason: 'Циклы в дереве питания запрещены' };
  }
  const slotIndex = findFreeSlotIndex(state.nodes, state.edges, fromNodeId);
  if (slotIndex === null) {
    return { ok: false, reason: 'Нет свободных слотов на шине' };
  }
  const ports = getPortPositions(fromNode);
  const start = ports[slotIndex] ?? { x: fromNode.x, y: fromNode.y + 8 };
  const end = getInputPortPosition(toNode);
  const { lengthPx } = routeCable(start, end, slotIndex);
  const cost = computeCableCost(lengthPx, cableRating);
  if (state.cableStockUnits < cost) {
    return { ok: false, reason: `Недостаточно кабеля (нужно ${cost}м)` };
  }
  return { ok: true, slotIndex, cost };
}

function markSubtreeUnpowered(
  nodes: Map<string, GridNode>,
  edges: Map<string, GridEdge>,
  nodeId: string,
): void {
  const node = nodes.get(nodeId);
  if (!node) return;
  if (node.kind === 'LOAD') {
    node.isPowered = false;
    node.currentDraw = 0;
  } else {
    node.isPowered = false;
  }
  for (const edgeId of node.childEdgeIds) {
    const edge = edges.get(edgeId);
    if (!edge) continue;
    edge.currentFlow = 0;
    markSubtreeUnpowered(nodes, edges, edge.toNodeId);
  }
}

function dfsComputeCurrent(
  nodes: Map<string, GridNode>,
  edges: Map<string, GridEdge>,
  nodeId: string,
  softStarterActive: boolean,
): number {
  const node = nodes.get(nodeId);
  if (!node) return 0;

  if (node.kind === 'LOAD') {
    node.isPowered = true;
    const base = node.baseCurrent ?? 0;
    if (node.loadType === 'SOLAR_FV') {
      node.currentDraw = base;
      return -base;
    }
    if (node.loadType === 'MOTOR_MCC') {
      const inrush = (node.motorInrushRemaining ?? 0) > 0;
      const mult = inrush ? (softStarterActive ? 1.3 : 3.0) : 1.0;
      const draw = base * mult;
      node.currentDraw = draw;
      return draw;
    }
    node.currentDraw = base;
    return base;
  }

  node.isPowered = true;
  let sum = 0;
  for (const edgeId of node.childEdgeIds) {
    const edge = edges.get(edgeId);
    if (!edge) continue;
    if (edge.breaker.state === 'TRIPPED') {
      edge.currentFlow = 0;
      markSubtreeUnpowered(nodes, edges, edge.toNodeId);
      continue;
    }
    const childSoft = softStarterActive || Boolean(edge.hasSoftStarter);
    const childNet = dfsComputeCurrent(nodes, edges, edge.toNodeId, childSoft);
    const childNode = nodes.get(edge.toNodeId);
    if (childNode?.kind === 'LOAD' && childNode.loadType === 'SOLAR_FV') {
      edge.currentFlow = childNode.baseCurrent ?? 15;
    } else {
      edge.currentFlow = Math.max(0, childNet);
    }
    sum += childNet;
  }

  let net = Math.max(0, sum);
  if ((node.kind === 'BUSBAR' || node.kind === 'SUB_PANEL_QR') && node.hasCapacitorBank) {
    net *= 0.8;
  }
  return net;
}

export function recalculateGridCurrents(
  nodes: Map<string, GridNode>,
  edges: Map<string, GridEdge>,
): void {
  for (const node of nodes.values()) {
    if (node.kind === 'TRANSFORMER') {
      node.currentLoad = 0;
    } else {
      node.isPowered = false;
      if (node.kind === 'LOAD') {
        node.currentDraw = 0;
      }
    }
  }
  for (const edge of edges.values()) {
    edge.currentFlow = 0;
  }

  for (const node of nodes.values()) {
    if (node.kind !== 'TRANSFORMER') continue;
    let total = 0;
    for (const edgeId of node.childEdgeIds) {
      const edge = edges.get(edgeId);
      if (!edge) continue;
      if (edge.breaker.state === 'TRIPPED') {
        edge.currentFlow = 0;
        markSubtreeUnpowered(nodes, edges, edge.toNodeId);
        continue;
      }
      const busNet = dfsComputeCurrent(nodes, edges, edge.toNodeId, Boolean(edge.hasSoftStarter));
      edge.currentFlow = Math.max(0, busNet);
      total += edge.currentFlow;
    }
    node.currentLoad = total;
  }
}

export function getAncestorEdgeChain(
  nodes: Map<string, GridNode>,
  edges: Map<string, GridEdge>,
  nodeId: string,
): GridEdge[] {
  const chain: GridEdge[] = [];
  let cursor: string | null = nodeId;
  const visited = new Set<string>();
  while (cursor) {
    if (visited.has(cursor)) break;
    visited.add(cursor);
    const node = nodes.get(cursor);
    if (!node || !node.parentEdgeId) break;
    const edge = edges.get(node.parentEdgeId);
    if (!edge) break;
    chain.push(edge);
    cursor = edge.fromNodeId;
  }
  return chain;
}

export function hasReachableActiveFault(
  nodes: Map<string, GridNode>,
  edges: Map<string, GridEdge>,
  edgeId: string,
): string | null {
  const rootEdge = edges.get(edgeId);
  if (!rootEdge) return null;

  const queue: string[] = [rootEdge.toNodeId];
  const visited = new Set<string>();
  while (queue.length > 0) {
    const nid = queue.shift()!;
    if (visited.has(nid)) continue;
    visited.add(nid);
    const node = nodes.get(nid);
    if (!node) continue;
    if (node.kind === 'LOAD' && (node.faultRemaining ?? 0) > 0) {
      return node.id;
    }
    for (const childEdgeId of node.childEdgeIds) {
      const childEdge = edges.get(childEdgeId);
      if (!childEdge || childEdge.breaker.state !== 'ON') continue;
      queue.push(childEdge.toNodeId);
    }
  }
  return null;
}

export function isEdgeSelectivityWarning(
  nodes: Map<string, GridNode>,
  edges: Map<string, GridEdge>,
  edgeId: string,
): boolean {
  const edge = edges.get(edgeId);
  if (!edge || edge.isMainFeeder) return false;
  const parentNode = nodes.get(edge.fromNodeId);
  if (!parentNode || !parentNode.parentEdgeId) return false;
  const parentEdge = edges.get(parentNode.parentEdgeId);
  if (!parentEdge) return false;
  return edge.breaker.rating >= parentEdge.breaker.rating;
}

export function isEdgeProtectionWarning(edge: GridEdge): boolean {
  return !edge.isMainFeeder && edge.breaker.rating > edge.cableRating;
}

export function propagateShortCircuit(
  nodes: Map<string, GridNode>,
  edges: Map<string, GridEdge>,
  faultNodeId: string,
): { trippedEdgeIds: string[]; extinguishedAtEdgeId: string | null; q0Tripped: boolean } {
  const chain = getAncestorEdgeChain(nodes, edges, faultNodeId);
  const trippedEdgeIds: string[] = [];
  let extinguishedAtEdgeId: string | null = null;
  let q0Tripped = false;

  if (chain.length === 0) {
    return { trippedEdgeIds, extinguishedAtEdgeId, q0Tripped };
  }

  let prevTrippedRating: number | null = null;

  for (let i = 0; i < chain.length; i++) {
    const edge = chain[i];
    if (edge.breaker.state === 'TRIPPED') {
      break;
    }

    if (i === 0) {
      edge.breaker.state = 'TRIPPED';
      edge.breaker.thermalBuffer = 0;
      edge.breaker.trippedByFault = true;
      edge.breaker.recloserTimer = 0;
      trippedEdgeIds.push(edge.id);
      if (edge.isMainFeeder) q0Tripped = true;
      prevTrippedRating = edge.breaker.rating;
      continue;
    }

    if (prevTrippedRating !== null && edge.breaker.rating <= prevTrippedRating) {
      edge.breaker.state = 'TRIPPED';
      edge.breaker.thermalBuffer = 0;
      edge.breaker.trippedByFault = true;
      edge.breaker.recloserTimer = 0;
      trippedEdgeIds.push(edge.id);
      if (edge.isMainFeeder) q0Tripped = true;
      prevTrippedRating = edge.breaker.rating;
    } else {
      extinguishedAtEdgeId = edge.id;
      break;
    }
  }

  return { trippedEdgeIds, extinguishedAtEdgeId, q0Tripped };
}
