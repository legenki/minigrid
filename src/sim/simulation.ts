import {
  canConnect,
  hasReachableActiveFault,
  propagateShortCircuit,
  recalculateGridCurrents,
} from './graph';
import { getInputPortPosition, getPortPositions, routeCable } from './routing';
import {
  createRng,
  findSpawnPosition,
  getSpawnIntervalSec,
  isPositionClear,
  pickLoadTypeAndCurrent,
} from './spawner';
import {
  BLACKOUT_WINDOW_SEC,
  BREAKER_RATINGS,
  BreakerRating,
  CABLE_REFUND_DELAY_SEC,
  CABLE_SPOOL_UNITS,
  CableRating,
  FAULT_REPAIR_SEC,
  FIXED_DT,
  GRID_SIZE,
  GridEdge,
  GridNode,
  LoadType,
  MAX_LOAD_NODES,
  RECLOSER_DELAY_SEC,
  SHIFT_DURATION_SEC,
  SimEvent,
  SimState,
} from './types';
import { applyUpgradeChoice, generateDraftOptions, getNextCableRating } from './upgrades';

export class GridSimulation {
  public state: SimState;
  private rng: () => number;
  private nextEdgeId = 1;
  private nextLoadId = 1;
  private nextQrId = 1;
  private spawnTimerSec = 1.5;

  constructor(seed = 420400) {
    this.rng = createRng(seed);
    this.state = this.createInitialState();
  }

  private createInitialState(): SimState {
    const nodes = new Map<string, GridNode>();
    const edges = new Map<string, GridEdge>();

    const tr1: GridNode = {
      id: 'TR1',
      kind: 'TRANSFORMER',
      label: 'TR-1',
      x: 640,
      y: 72,
      parentEdgeId: null,
      childEdgeIds: ['Q0_1'],
      maxCurrent: 100,
      currentLoad: 0,
      blackoutRemaining: BLACKOUT_WINDOW_SEC,
    };

    const bus1: GridNode = {
      id: 'BUS1',
      kind: 'BUSBAR',
      label: 'ГШ 400/230V',
      x: 640,
      y: 144,
      parentEdgeId: 'Q0_1',
      childEdgeIds: [],
      maxSlots: 4,
      isPowered: true,
    };

    const q0: GridEdge = {
      id: 'Q0_1',
      fromNodeId: 'TR1',
      toNodeId: 'BUS1',
      fromSlotIndex: 0,
      isMainFeeder: true,
      cableRating: 100,
      lengthPx: 64,
      cableCostUnits: 0,
      temperature: 0,
      currentFlow: 0,
      routePoints: [
        { x: 640, y: 92 },
        { x: 640, y: 136 },
      ],
      breakerPos: { x: 640, y: 114 },
      breaker: {
        rating: 100,
        state: 'ON',
        thermalBuffer: 0,
        hasRecloser: false,
        recloserTimer: 0,
        trippedByFault: false,
      },
    };

    nodes.set('TR1', tr1);
    nodes.set('BUS1', bus1);
    edges.set('Q0_1', q0);

    return {
      phase: 'TITLE',
      shift: 1,
      shiftElapsedSec: 0,
      totalElapsedSec: 0,
      cableStockUnits: 3 * CABLE_SPOOL_UNITS,
      pendingRefunds: [],
      inventory: {
        subPanelQR: 0,
        feederUpgrade: 2,
        recloser: 0,
        softStarter: 0,
        capacitorBank: 0,
      },
      nodes,
      edges,
      draftOptions: [],
      gameOver: null,
      metrics: {
        faultsTotal: 0,
        faultsIsolatedCleanly: 0,
        peakSystemCurrent: 0,
      },
    };
  }

  public reset(seed = Date.now()): void {
    this.rng = createRng(seed);
    this.nextEdgeId = 1;
    this.nextLoadId = 1;
    this.nextQrId = 1;
    this.spawnTimerSec = 1.5;
    this.state = this.createInitialState();
  }

  public startGame(): void {
    if (this.state.phase === 'TITLE') {
      this.state.phase = 'PLAYING';
    }
  }

  private rollFaultCooldown(loadType: LoadType): number {
    const shiftReduction = Math.min(18, (this.state.shift - 1) * 3);
    const minSec = Math.max(20, (loadType === 'BASIC' ? 40 : 35) - shiftReduction);
    const maxSec = Math.max(32, (loadType === 'BASIC' ? 60 : 55) - shiftReduction);
    return minSec + this.rng() * (maxSec - minSec);
  }

  public spawnLoadNode(
    loadType: LoadType,
    baseCurrent: number,
    x: number,
    y: number,
  ): GridNode {
    const id = `L${this.nextLoadId++}`;
    const maxDowntime = loadType === 'CRITICAL_UPS' ? 12 : 25;
    const prefix =
      loadType === 'MOTOR_MCC'
        ? 'M'
        : loadType === 'CRITICAL_UPS'
          ? 'UPS'
          : loadType === 'SOLAR_FV'
            ? 'FV'
            : 'Ц';
    const node: GridNode = {
      id,
      kind: 'LOAD',
      label: `${prefix}-${this.nextLoadId - 1}`,
      x,
      y,
      parentEdgeId: null,
      childEdgeIds: [],
      loadType,
      baseCurrent,
      currentDraw: 0,
      isPowered: false,
      downtimeRemaining: maxDowntime,
      maxDowntime,
      faultRemaining: 0,
      motorCycleTimer: loadType === 'MOTOR_MCC' ? 10 + this.rng() * 5 : undefined,
      motorInrushRemaining: 0,
      faultCooldown: loadType === 'SOLAR_FV' ? Infinity : this.rollFaultCooldown(loadType),
    };
    this.state.nodes.set(id, node);
    return node;
  }

  public connectNodes(
    fromNodeId: string,
    toNodeId: string,
    requestedRating?: CableRating,
  ): { ok: boolean; edgeId?: string; reason?: string; event?: SimEvent } {
    if (this.state.phase === 'GAME_OVER') {
      return { ok: false, reason: 'Игра окончена' };
    }
    const toNode = this.state.nodes.get(toNodeId);
    let cableRating: CableRating =
      requestedRating ?? (toNode?.kind === 'SUB_PANEL_QR' ? 32 : 16);

    let check = canConnect(this.state, fromNodeId, toNodeId, cableRating);
    if (!check.ok && !requestedRating && cableRating === 32) {
      const fallbackCheck = canConnect(this.state, fromNodeId, toNodeId, 16);
      if (fallbackCheck.ok) {
        cableRating = 16;
        check = fallbackCheck;
      }
    }

    if (!check.ok || check.slotIndex === undefined || check.cost === undefined) {
      return { ok: false, reason: check.reason };
    }

    const fromNode = this.state.nodes.get(fromNodeId)!;
    const targetNode = this.state.nodes.get(toNodeId)!;
    const ports = getPortPositions(fromNode);
    const start = ports[check.slotIndex] ?? { x: fromNode.x, y: fromNode.y + 8 };
    const end = getInputPortPosition(targetNode);
    const { points, lengthPx, breakerPos } = routeCable(start, end, check.slotIndex);

    const edgeId = `E${this.nextEdgeId++}`;
    const defaultBreakerRating: BreakerRating = cableRating === 32 ? 32 : 16;

    const edge: GridEdge = {
      id: edgeId,
      fromNodeId,
      toNodeId,
      fromSlotIndex: check.slotIndex,
      cableRating,
      lengthPx,
      cableCostUnits: check.cost,
      temperature: 0,
      currentFlow: 0,
      routePoints: points,
      breakerPos,
      breaker: {
        rating: defaultBreakerRating,
        state: 'ON',
        thermalBuffer: 0,
        hasRecloser: false,
        recloserTimer: 0,
        trippedByFault: false,
      },
    };

    this.state.cableStockUnits -= check.cost;
    this.state.edges.set(edgeId, edge);
    fromNode.childEdgeIds.push(edgeId);
    targetNode.parentEdgeId = edgeId;

    recalculateGridCurrents(this.state.nodes, this.state.edges);
    return {
      ok: true,
      edgeId,
      event: { type: 'CABLE_CONNECTED', edgeId },
    };
  }

  public removeEdge(edgeId: string): { ok: boolean; event?: SimEvent } {
    if (this.state.phase === 'GAME_OVER') return { ok: false };
    const edge = this.state.edges.get(edgeId);
    if (!edge || edge.isMainFeeder) return { ok: false };

    const fromNode = this.state.nodes.get(edge.fromNodeId);
    const toNode = this.state.nodes.get(edge.toNodeId);
    if (fromNode) {
      fromNode.childEdgeIds = fromNode.childEdgeIds.filter((id) => id !== edgeId);
    }
    if (toNode && toNode.parentEdgeId === edgeId) {
      toNode.parentEdgeId = null;
    }

    this.state.edges.delete(edgeId);
    if (edge.cableCostUnits > 0) {
      this.state.pendingRefunds.push({
        amountUnits: edge.cableCostUnits,
        remainingSec: CABLE_REFUND_DELAY_SEC,
      });
    }

    recalculateGridCurrents(this.state.nodes, this.state.edges);
    return {
      ok: true,
      event: {
        type: 'CABLE_REMOVED',
        edgeId,
        refundUnits: edge.cableCostUnits,
      },
    };
  }

  public setBreakerRating(
    edgeId: string,
    rating: BreakerRating,
  ): { ok: boolean; event?: SimEvent } {
    if (this.state.phase === 'GAME_OVER') return { ok: false };
    const edge = this.state.edges.get(edgeId);
    if (!edge || edge.isMainFeeder) return { ok: false };
    edge.breaker.rating = rating;
    return {
      ok: true,
      event: { type: 'BREAKER_RATING_CHANGED', edgeId, rating },
    };
  }

  public cycleBreakerRating(
    edgeId: string,
    delta: 1 | -1 = 1,
  ): { ok: boolean; event?: SimEvent } {
    const edge = this.state.edges.get(edgeId);
    if (!edge || edge.isMainFeeder) return { ok: false };
    const idx = BREAKER_RATINGS.indexOf(edge.breaker.rating);
    const nextIdx = (idx + delta + BREAKER_RATINGS.length) % BREAKER_RATINGS.length;
    return this.setBreakerRating(edgeId, BREAKER_RATINGS[nextIdx]);
  }

  public resetBreaker(
    edgeId: string,
    auto = false,
  ): { ok: boolean; event?: SimEvent } {
    if (this.state.phase === 'GAME_OVER') return { ok: false };
    const edge = this.state.edges.get(edgeId);
    if (!edge || edge.breaker.state !== 'TRIPPED') return { ok: false };

    edge.breaker.state = 'ON';
    edge.breaker.thermalBuffer = 0;
    edge.breaker.recloserTimer = 0;

    const activeFaultNodeId = hasReachableActiveFault(
      this.state.nodes,
      this.state.edges,
      edgeId,
    );
    if (activeFaultNodeId) {
      const result = propagateShortCircuit(
        this.state.nodes,
        this.state.edges,
        activeFaultNodeId,
      );
      recalculateGridCurrents(this.state.nodes, this.state.edges);
      return {
        ok: false,
        event: {
          type: 'BREAKER_RETRIP',
          edgeId,
          faultNodeId: activeFaultNodeId,
          trippedEdgeIds: result.trippedEdgeIds,
        },
      };
    }

    edge.breaker.trippedByFault = false;
    if (edge.isMainFeeder) {
      const parentTr = this.state.nodes.get(edge.fromNodeId);
      if (parentTr && parentTr.kind === 'TRANSFORMER') {
        parentTr.blackoutRemaining = BLACKOUT_WINDOW_SEC;
      }
    }
    recalculateGridCurrents(this.state.nodes, this.state.edges);
    return {
      ok: true,
      event: { type: 'BREAKER_RESET', edgeId, auto },
    };
  }

  public placeSubPanelQR(
    x: number,
    y: number,
  ): { ok: boolean; nodeId?: string; reason?: string } {
    if (this.state.phase === 'GAME_OVER') {
      return { ok: false, reason: 'Игра окончена' };
    }
    if (this.state.inventory.subPanelQR <= 0) {
      return { ok: false, reason: 'Нет доступных щитов QR' };
    }
    const gx = Math.round(x / GRID_SIZE) * GRID_SIZE;
    const gy = Math.round(y / GRID_SIZE) * GRID_SIZE;
    if (!isPositionClear(this.state, gx, gy, 84)) {
      return { ok: false, reason: 'Место занято или вне рабочей зоны' };
    }

    const id = `QR${this.nextQrId++}`;
    const qr: GridNode = {
      id,
      kind: 'SUB_PANEL_QR',
      label: `QR-${this.nextQrId - 1}`,
      x: gx,
      y: gy,
      parentEdgeId: null,
      childEdgeIds: [],
      maxSlots: 4,
      isPowered: false,
    };
    this.state.nodes.set(id, qr);
    this.state.inventory.subPanelQR -= 1;
    return { ok: true, nodeId: id };
  }

  public applyFeederUpgrade(edgeId: string): boolean {
    if (this.state.phase === 'GAME_OVER') return false;
    if (this.state.inventory.feederUpgrade <= 0) return false;
    const edge = this.state.edges.get(edgeId);
    if (!edge || edge.isMainFeeder) return false;
    const next = getNextCableRating(edge.cableRating);
    if (!next) return false;

    const oldCable = edge.cableRating;
    edge.cableRating = next;
    if (edge.breaker.rating === oldCable) {
      edge.breaker.rating = next;
    }
    this.state.inventory.feederUpgrade -= 1;
    return true;
  }

  public installRecloser(edgeId: string): boolean {
    if (this.state.phase === 'GAME_OVER') return false;
    if (this.state.inventory.recloser <= 0) return false;
    const edge = this.state.edges.get(edgeId);
    if (!edge || edge.breaker.hasRecloser) return false;
    edge.breaker.hasRecloser = true;
    this.state.inventory.recloser -= 1;
    return true;
  }

  public installSoftStarter(edgeId: string): boolean {
    if (this.state.phase === 'GAME_OVER') return false;
    if (this.state.inventory.softStarter <= 0) return false;
    const edge = this.state.edges.get(edgeId);
    if (!edge || edge.isMainFeeder || edge.hasSoftStarter) return false;
    edge.hasSoftStarter = true;
    this.state.inventory.softStarter -= 1;
    recalculateGridCurrents(this.state.nodes, this.state.edges);
    return true;
  }

  public installCapacitorBank(nodeId: string): boolean {
    if (this.state.phase === 'GAME_OVER') return false;
    if (this.state.inventory.capacitorBank <= 0) return false;
    const node = this.state.nodes.get(nodeId);
    if (!node || (node.kind !== 'BUSBAR' && node.kind !== 'SUB_PANEL_QR')) return false;
    if (node.hasCapacitorBank) return false;
    node.hasCapacitorBank = true;
    this.state.inventory.capacitorBank -= 1;
    recalculateGridCurrents(this.state.nodes, this.state.edges);
    return true;
  }

  public selectDraftOption(index: number): boolean {
    if (this.state.phase !== 'DRAFT') return false;
    const option = this.state.draftOptions[index];
    if (!option) return false;

    applyUpgradeChoice(this.state, option.type);
    this.state.cableStockUnits += CABLE_SPOOL_UNITS;
    this.state.shift += 1;
    this.state.shiftElapsedSec = 0;
    this.state.draftOptions = [];
    this.state.phase = 'PLAYING';
    recalculateGridCurrents(this.state.nodes, this.state.edges);
    return true;
  }

  private triggerGameOver(
    events: SimEvent[],
    reason: 'CABLE_FIRE' | 'LOAD_DOWNTIME' | 'TOTAL_BLACKOUT',
    sourceId: string,
    details: string,
  ): void {
    this.state.phase = 'GAME_OVER';
    this.state.gameOver = { reason, sourceId, details };
    events.push({ type: 'GAME_OVER', reason, sourceId, details });
  }

  public step(dt: number = FIXED_DT): SimEvent[] {
    const events: SimEvent[] = [];
    if (this.state.phase !== 'PLAYING') return events;

    this.state.totalElapsedSec += dt;
    this.state.shiftElapsedSec += dt;

    // 1. Cable refunds
    for (let i = this.state.pendingRefunds.length - 1; i >= 0; i--) {
      const refund = this.state.pendingRefunds[i];
      refund.remainingSec -= dt;
      if (refund.remainingSec <= 0) {
        this.state.cableStockUnits += refund.amountUnits;
        this.state.pendingRefunds.splice(i, 1);
      }
    }

    // 2. Spawner
    let loadCount = 0;
    for (const n of this.state.nodes.values()) {
      if (n.kind === 'LOAD') loadCount++;
    }
    this.spawnTimerSec -= dt;
    if (this.spawnTimerSec <= 0) {
      if (loadCount < MAX_LOAD_NODES) {
        const pos = findSpawnPosition(this.state, this.rng);
        if (pos) {
          const { loadType, baseCurrent } = pickLoadTypeAndCurrent(
            this.state.totalElapsedSec,
            this.rng,
          );
          const spawned = this.spawnLoadNode(loadType, baseCurrent, pos.x, pos.y);
          events.push({
            type: 'LOAD_SPAWNED',
            nodeId: spawned.id,
            loadType,
          });
        }
      }
      this.spawnTimerSec = getSpawnIntervalSec(this.state.totalElapsedSec);
    }

    // 3. Motor MCC cycles & active fault timers
    for (const node of this.state.nodes.values()) {
      if (node.kind !== 'LOAD') continue;

      if ((node.faultRemaining ?? 0) > 0) {
        node.faultRemaining = Math.max(0, (node.faultRemaining ?? 0) - dt);
      }

      if (node.loadType === 'MOTOR_MCC' && node.isPowered) {
        if ((node.motorInrushRemaining ?? 0) > 0) {
          node.motorInrushRemaining = Math.max(0, (node.motorInrushRemaining ?? 0) - dt);
        } else {
          node.motorCycleTimer = (node.motorCycleTimer ?? 15) - dt;
          if (node.motorCycleTimer <= 0) {
            node.motorInrushRemaining = 1.5;
            node.motorCycleTimer = 15.0;
          }
        }
      }
    }

    // 4. Recalculate currents across the tree
    recalculateGridCurrents(this.state.nodes, this.state.edges);

    let totalSystemLoad = 0;
    for (const node of this.state.nodes.values()) {
      if (node.kind === 'TRANSFORMER') {
        totalSystemLoad += node.currentLoad ?? 0;
      }
    }
    if (totalSystemLoad > this.state.metrics.peakSystemCurrent) {
      this.state.metrics.peakSystemCurrent = Math.round(totalSystemLoad);
    }

    // 5. Thermal model for cables and breakers
    let trippedAny = false;
    for (const edge of this.state.edges.values()) {
      const kCable = edge.currentFlow / edge.cableRating;
      if (kCable <= 1.0) {
        edge.temperature = Math.max(0, edge.temperature - 8 * dt);
      } else {
        edge.temperature = Math.min(100, edge.temperature + 12 * (kCable * kCable - 1) * dt);
      }

      if (!edge.isMainFeeder && edge.temperature >= 100) {
        this.triggerGameOver(
          events,
          'CABLE_FIRE',
          edge.id,
          `Кабель ${edge.id} (${edge.cableRating}A) перегрелся до 100% при токе ${edge.currentFlow.toFixed(1)}A.`,
        );
        return events;
      }

      if (edge.breaker.state === 'ON') {
        const kBreaker = edge.currentFlow / edge.breaker.rating;
        if (kBreaker > 1.0) {
          edge.breaker.thermalBuffer += 18 * (kBreaker * kBreaker - 1) * dt;
          if (edge.breaker.thermalBuffer >= 100) {
            edge.breaker.state = 'TRIPPED';
            edge.breaker.thermalBuffer = 0;
            edge.breaker.trippedByFault = false;
            trippedAny = true;
            events.push({
              type: 'THERMAL_TRIP',
              edgeId: edge.id,
              q0Tripped: Boolean(edge.isMainFeeder),
            });
          }
        } else {
          edge.breaker.thermalBuffer = Math.max(0, edge.breaker.thermalBuffer - 15 * dt);
        }
      }
    }

    if (trippedAny) {
      recalculateGridCurrents(this.state.nodes, this.state.edges);
    }

    // 6. Auto-Recloser (АПВ) check
    for (const edge of this.state.edges.values()) {
      if (
        edge.breaker.state === 'TRIPPED' &&
        edge.breaker.hasRecloser &&
        edge.breaker.trippedByFault
      ) {
        const parentNode = this.state.nodes.get(edge.fromNodeId);
        const parentPowered =
          parentNode?.kind === 'TRANSFORMER' ? true : Boolean(parentNode?.isPowered);
        if (
          parentPowered &&
          hasReachableActiveFault(this.state.nodes, this.state.edges, edge.id) === null
        ) {
          edge.breaker.recloserTimer += dt;
          if (edge.breaker.recloserTimer >= RECLOSER_DELAY_SEC) {
            const res = this.resetBreaker(edge.id, true);
            if (res.event) events.push(res.event);
          }
        } else {
          edge.breaker.recloserTimer = 0;
        }
      }
    }

    // 7. Random short-circuit fault spawner
    for (const node of this.state.nodes.values()) {
      if (
        node.kind !== 'LOAD' ||
        !node.isPowered ||
        (node.faultRemaining ?? 0) > 0 ||
        node.loadType === 'SOLAR_FV'
      ) {
        continue;
      }

      node.faultCooldown = (node.faultCooldown ?? 45) - dt;
      if (node.faultCooldown <= 0) {
        node.faultRemaining = FAULT_REPAIR_SEC;
        node.faultCooldown = this.rollFaultCooldown(node.loadType ?? 'BASIC');

        const result = propagateShortCircuit(this.state.nodes, this.state.edges, node.id);
        this.state.metrics.faultsTotal += 1;
        if (result.trippedEdgeIds.length === 1) {
          this.state.metrics.faultsIsolatedCleanly += 1;
        }

        recalculateGridCurrents(this.state.nodes, this.state.edges);
        events.push({
          type: 'SHORT_CIRCUIT_TRIP',
          faultNodeId: node.id,
          trippedEdgeIds: result.trippedEdgeIds,
          extinguishedAtEdgeId: result.extinguishedAtEdgeId,
          cascadeCount: result.trippedEdgeIds.length,
          q0Tripped: result.q0Tripped,
        });
      }
    }

    // 8. Consumer downtime timers
    for (const node of this.state.nodes.values()) {
      if (node.kind !== 'LOAD' || node.loadType === 'SOLAR_FV') continue;
      const maxD = node.maxDowntime ?? 25;
      if (node.isPowered) {
        node.downtimeRemaining = Math.min(maxD, (node.downtimeRemaining ?? maxD) + 4.0 * dt);
      } else {
        node.downtimeRemaining = Math.max(0, (node.downtimeRemaining ?? maxD) - dt);
        if (node.downtimeRemaining <= 0) {
          this.triggerGameOver(
            events,
            'LOAD_DOWNTIME',
            node.id,
            `Потребитель ${node.label} оставался без питания слишком долго.`,
          );
          return events;
        }
      }
    }

    // 9. Transformer Q0 6s blackout window
    for (const node of this.state.nodes.values()) {
      if (node.kind !== 'TRANSFORMER') continue;
      const q0Edge = node.childEdgeIds
        .map((id) => this.state.edges.get(id))
        .find((e) => e?.isMainFeeder);
      if (!q0Edge) continue;

      if (q0Edge.breaker.state === 'TRIPPED') {
        node.blackoutRemaining = Math.max(
          0,
          (node.blackoutRemaining ?? BLACKOUT_WINDOW_SEC) - dt,
        );
        if (node.blackoutRemaining <= 0) {
          this.triggerGameOver(
            events,
            'TOTAL_BLACKOUT',
            node.id,
            `Вводной автомат Q0 (${node.label}) не был взведён за ${BLACKOUT_WINDOW_SEC} сек.`,
          );
          return events;
        }
      } else {
        node.blackoutRemaining = BLACKOUT_WINDOW_SEC;
      }
    }

    // 10. End of shift -> Draft
    if (this.state.shiftElapsedSec >= SHIFT_DURATION_SEC) {
      this.state.phase = 'DRAFT';
      this.state.draftOptions = generateDraftOptions(this.state, this.rng);
      events.push({
        type: 'SHIFT_ENDED',
        shift: this.state.shift,
        options: this.state.draftOptions,
      });
    }

    return events;
  }
}
