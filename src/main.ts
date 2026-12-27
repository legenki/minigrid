import './style.css';
import { Application } from 'pixi.js';
import { SynthAudio } from './audio/SynthAudio';
import { canConnect, findFreeSlotIndex } from './sim/graph';
import { computeCableCost, getInputPortPosition, getPortPositions, routeCable } from './sim/routing';
import { GridSimulation } from './sim/simulation';
import { isPositionClear } from './sim/spawner';
import {
  BLACKOUT_WINDOW_SEC,
  CableRating,
  FIXED_DT,
  GRID_SIZE,
  Point,
  SimEvent,
} from './sim/types';
import { BlueprintView } from './view/BlueprintView';
import { ActiveTool, HUD } from './view/HUD';
import { MotionFX } from './view/MotionFX';
import { NodeView } from './view/NodeView';
import { getSceneTheme, SceneVariant } from './view/themes';

async function bootstrap(): Promise<void> {
  const appContainer = document.getElementById('app')!;
  const hudRoot = document.getElementById('hud-root')!;

  const app = new Application();
  await app.init({
    resizeTo: window,
    background: '#112236',
    antialias: true,
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });
  appContainer.appendChild(app.canvas);

  const sim = new GridSimulation();
  const audio = new SynthAudio();
  const blueprint = new BlueprintView();
  const nodeView = new NodeView();
  const motion = new MotionFX();

  app.stage.addChild(blueprint.root);
  blueprint.worldContainer.addChild(nodeView.root, motion.fxContainer);

  let isPaused = false;
  let speed: 1 | 2 = 1;
  let cableGauge: 16 | 32 = 16;
  let activeTool: ActiveTool = null;
  let sceneVariant: SceneVariant = 'blueprint';
  let accumulator = 0;

  let cursorWorld: Point = { x: 640, y: 360 };
  let hoveredNodeId: string | null = null;
  let hoveredBreakerEdgeId: string | null = null;
  let hoveredEdgeId: string | null = null;

  let dragFromNodeId: string | null = null;
  let dragStartPoint: Point | null = null;
  let dragSlotIndex = 0;

  const applySceneVariant = (variant: SceneVariant) => {
    sceneVariant = variant;
    const theme = getSceneTheme(variant);
    document.documentElement.dataset.scene = variant;
    app.renderer.background.color = theme.bgHex;
    blueprint.setSceneVariant(variant);
  };
  applySceneVariant('blueprint');

  const toggleTool = (tool: ActiveTool) => {
    activeTool = activeTool === tool ? null : tool;
  };

  const hud = new HUD(hudRoot, {
    onStartGame: () => {
      audio.unlock();
      sim.startGame();
    },
    onRestart: () => {
      audio.unlock();
      sim.reset();
      motion.reset();
      sim.startGame();
      isPaused = false;
      speed = 1;
      activeTool = null;
      accumulator = 0;
    },
    onTogglePause: () => {
      audio.unlock();
      isPaused = !isPaused;
    },
    onSetSpeed: (s) => {
      audio.unlock();
      isPaused = false;
      speed = s;
    },
    onToggleMute: () => {
      audio.unlock();
      audio.setMuted(!audio.isMuted());
    },
    onSetCableGauge: (g) => {
      cableGauge = g;
    },
    onSelectTool: (tool) => {
      audio.unlock();
      toggleTool(tool);
    },
    onSelectDraft: (index) => {
      audio.unlock();
      if (sim.selectDraftOption(index)) {
        audio.playCableConnect();
      }
    },
    onSetSceneVariant: (variant) => {
      audio.unlock();
      applySceneVariant(variant);
      audio.playRatingTick();
    },
  });

  const handleResize = () => {
    blueprint.resize(window.innerWidth, window.innerHeight);
  };
  handleResize();
  window.addEventListener('resize', handleResize);

  const handleSimEvents = (events: SimEvent[]) => {
    for (const ev of events) {
      switch (ev.type) {
        case 'SHORT_CIRCUIT_TRIP':
          motion.onShortCircuit(sim.state, ev.faultNodeId, ev.trippedEdgeIds, ev.q0Tripped);
          audio.playShortCircuitArc();
          audio.playTripCascade(ev.cascadeCount);
          break;
        case 'BREAKER_RETRIP':
          motion.onShortCircuit(sim.state, ev.faultNodeId, ev.trippedEdgeIds, false);
          audio.playShortCircuitArc();
          audio.playTripCascade(ev.trippedEdgeIds.length);
          break;
        case 'THERMAL_TRIP':
          motion.onThermalTrip(sim.state, ev.edgeId, ev.q0Tripped);
          audio.playTripCascade(1);
          break;
        case 'BREAKER_RESET':
          motion.onBreakerReset(sim.state, ev.edgeId, ev.auto);
          audio.playBreakerReset();
          break;
        case 'BREAKER_RATING_CHANGED':
          motion.onBreakerRatingChanged(sim.state, ev.edgeId, ev.rating);
          audio.playRatingTick();
          break;
        case 'CABLE_CONNECTED':
          motion.onCableConnected(ev.edgeId);
          audio.playCableConnect();
          break;
        case 'CABLE_REMOVED':
          audio.playCableRemove();
          break;
        case 'LOAD_SPAWNED':
          motion.onLoadSpawned(sim.state, ev.nodeId);
          break;
        case 'SHIFT_ENDED':
          audio.playShiftComplete();
          activeTool = null;
          break;
        case 'GAME_OVER':
          audio.playGameOver();
          activeTool = null;
          break;
      }
    }
  };

  const removeEdgeWithFX = (edgeId: string) => {
    const edge = sim.state.edges.get(edgeId);
    const pts = edge ? edge.routePoints.map((p) => ({ ...p })) : [];
    const refund = edge?.cableCostUnits ?? 0;
    const res = sim.removeEdge(edgeId);
    if (res.ok) {
      motion.onCableRemoved(pts, refund, blueprint.getTheme().peGreen);
      if (res.event) handleSimEvents([res.event]);
    }
  };

  // Hit-testing helpers
  const findBreakerAt = (p: Point): string | null => {
    for (const edge of sim.state.edges.values()) {
      const bx = edge.breakerPos.x;
      const by = edge.breakerPos.y;
      if (Math.abs(p.x - bx) <= 18 && Math.abs(p.y - by) <= 18) {
        return edge.id;
      }
    }
    return null;
  };

  const findNodeAt = (p: Point): string | null => {
    for (const node of sim.state.nodes.values()) {
      if (node.kind === 'BUSBAR') {
        if (Math.abs(p.x - node.x) <= 126 && Math.abs(p.y - node.y) <= 20) {
          return node.id;
        }
      } else if (node.kind === 'SUB_PANEL_QR') {
        if (Math.abs(p.x - node.x) <= 76 && Math.abs(p.y - node.y) <= 32) {
          return node.id;
        }
      } else if (node.kind === 'LOAD') {
        if (Math.hypot(p.x - node.x, p.y - node.y) <= 28) {
          return node.id;
        }
      }
    }
    return null;
  };

  const findSourceBusAt = (p: Point): { nodeId: string; port: Point; slotIndex: number } | null => {
    for (const node of sim.state.nodes.values()) {
      if (node.kind !== 'BUSBAR' && node.kind !== 'SUB_PANEL_QR') continue;
      const freeIdx = findFreeSlotIndex(sim.state.nodes, sim.state.edges, node.id);
      if (freeIdx === null) continue;
      const ports = getPortPositions(node);
      for (let i = 0; i < ports.length; i++) {
        if (Math.hypot(p.x - ports[i].x, p.y - ports[i].y) <= 16) {
          return { nodeId: node.id, port: ports[freeIdx], slotIndex: freeIdx };
        }
      }
      if (node.kind === 'BUSBAR' && Math.abs(p.x - node.x) <= 122 && Math.abs(p.y - node.y) <= 16) {
        return { nodeId: node.id, port: ports[freeIdx], slotIndex: freeIdx };
      }
      if (node.kind === 'SUB_PANEL_QR' && Math.abs(p.x - node.x) <= 72 && Math.abs(p.y - node.y) <= 27) {
        return { nodeId: node.id, port: ports[freeIdx], slotIndex: freeIdx };
      }
    }
    return null;
  };

  const updateHover = (p: Point) => {
    cursorWorld = p;
    hoveredBreakerEdgeId = findBreakerAt(p);
    hoveredNodeId = hoveredBreakerEdgeId ? null : findNodeAt(p);
    hoveredEdgeId =
      hoveredBreakerEdgeId || hoveredNodeId ? null : blueprint.getHoveredEdgeId(sim.state, p);
  };

  const canvas = app.canvas;

  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    audio.unlock();
    const rect = canvas.getBoundingClientRect();
    const p = blueprint.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    if (dragFromNodeId) {
      dragFromNodeId = null;
      dragStartPoint = null;
      return;
    }
    const eid = blueprint.getHoveredEdgeId(sim.state, p);
    if (eid) {
      removeEdgeWithFX(eid);
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const p = blueprint.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    updateHover(p);
  });

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    audio.unlock();
    const rect = canvas.getBoundingClientRect();
    const p = blueprint.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    updateHover(p);

    if (sim.state.phase !== 'PLAYING') return;

    if (activeTool) {
      if (activeTool === 'SUB_PANEL_QR') {
        const res = sim.placeSubPanelQR(p.x, p.y);
        if (res.ok && res.nodeId) {
          motion.onLoadSpawned(sim.state, res.nodeId);
          motion.onUpgradeInstalled(p.x, p.y, 'Щит QR');
          audio.playCableConnect();
          if (sim.state.inventory.subPanelQR <= 0) activeTool = null;
        }
        return;
      }
      if (activeTool === 'FEEDER_UPGRADE') {
        const targetEdgeId = hoveredBreakerEdgeId ?? hoveredEdgeId;
        if (targetEdgeId && sim.applyFeederUpgrade(targetEdgeId)) {
          const edge = sim.state.edges.get(targetEdgeId);
          if (edge) {
            motion.onUpgradeInstalled(edge.breakerPos.x, edge.breakerPos.y, `${edge.cableRating}A`);
          }
          audio.playRatingTick();
          if (sim.state.inventory.feederUpgrade <= 0) activeTool = null;
        }
        return;
      }
      if (activeTool === 'RECLOSER') {
        const targetEdgeId = hoveredBreakerEdgeId ?? hoveredEdgeId;
        if (targetEdgeId && sim.installRecloser(targetEdgeId)) {
          const edge = sim.state.edges.get(targetEdgeId);
          if (edge) {
            motion.onUpgradeInstalled(edge.breakerPos.x, edge.breakerPos.y, 'АПВ 0.5с');
          }
          audio.playCableConnect();
          if (sim.state.inventory.recloser <= 0) activeTool = null;
        }
        return;
      }
      if (activeTool === 'SOFT_STARTER') {
        const targetEdgeId = hoveredBreakerEdgeId ?? hoveredEdgeId;
        if (targetEdgeId && sim.installSoftStarter(targetEdgeId)) {
          const edge = sim.state.edges.get(targetEdgeId);
          if (edge) {
            motion.onUpgradeInstalled(edge.breakerPos.x, edge.breakerPos.y, 'SS ×1.3');
          }
          audio.playCableConnect();
          if (sim.state.inventory.softStarter <= 0) activeTool = null;
        }
        return;
      }
      if (activeTool === 'CAPACITOR_BANK') {
        if (hoveredNodeId && sim.installCapacitorBank(hoveredNodeId)) {
          const node = sim.state.nodes.get(hoveredNodeId);
          if (node) {
            motion.onUpgradeInstalled(node.x, node.y, '−20% ТОК');
          }
          audio.playCableConnect();
          if (sim.state.inventory.capacitorBank <= 0) activeTool = null;
        }
        return;
      }
    }

    if (hoveredBreakerEdgeId) {
      const edge = sim.state.edges.get(hoveredBreakerEdgeId);
      if (edge) {
        if (edge.breaker.state === 'TRIPPED') {
          const res = sim.resetBreaker(edge.id, false);
          if (res.event) handleSimEvents([res.event]);
        } else if (!edge.isMainFeeder) {
          const res = sim.cycleBreakerRating(edge.id, 1);
          if (res.event) handleSimEvents([res.event]);
        }
      }
      return;
    }

    const src = findSourceBusAt(p);
    if (src) {
      dragFromNodeId = src.nodeId;
      dragStartPoint = src.port;
      dragSlotIndex = src.slotIndex;
    }
  });

  window.addEventListener('pointerup', (e) => {
    if (e.button !== 0 || !dragFromNodeId) return;
    const rect = canvas.getBoundingClientRect();
    const p = blueprint.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
    const targetId = findNodeAt(p);
    if (targetId && targetId !== dragFromNodeId) {
      const targetNode = sim.state.nodes.get(targetId);
      const rating: CableRating =
        targetNode?.kind === 'SUB_PANEL_QR' && cableGauge === 16 ? 32 : cableGauge;
      const res = sim.connectNodes(dragFromNodeId, targetId, rating);
      if (res.ok && res.event) {
        handleSimEvents([res.event]);
      }
    }
    dragFromNodeId = null;
    dragStartPoint = null;
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      if (sim.state.phase !== 'PLAYING') return;
      const rect = canvas.getBoundingClientRect();
      const p = blueprint.screenToWorld(e.clientX - rect.left, e.clientY - rect.top);
      const bid = findBreakerAt(p);
      if (bid) {
        e.preventDefault();
        const delta = e.deltaY < 0 ? 1 : -1;
        const res = sim.cycleBreakerRating(bid, delta);
        if (res.event) handleSimEvents([res.event]);
      }
    },
    { passive: false },
  );

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space') {
      e.preventDefault();
      if (sim.state.phase === 'PLAYING') {
        audio.unlock();
        isPaused = !isPaused;
      }
      return;
    }
    if (e.key === '1') {
      if (sim.state.phase === 'DRAFT') {
        if (sim.selectDraftOption(0)) audio.playCableConnect();
      } else {
        isPaused = false;
        speed = 1;
      }
      return;
    }
    if (e.key === '2') {
      if (sim.state.phase === 'DRAFT') {
        if (sim.selectDraftOption(1)) audio.playCableConnect();
      } else {
        isPaused = false;
        speed = 2;
      }
      return;
    }
    if (e.key === '3' && sim.state.phase === 'DRAFT') {
      if (sim.selectDraftOption(2)) audio.playCableConnect();
      return;
    }
    if (e.key === 'q' || e.key === 'Q' || e.key === 'й' || e.key === 'Й') {
      cableGauge = cableGauge === 16 ? 32 : 16;
      return;
    }
    if (e.key === 'v' || e.key === 'V' || e.key === 'м' || e.key === 'М') {
      audio.unlock();
      applySceneVariant(sceneVariant === 'blueprint' ? 'mimic' : 'blueprint');
      audio.playRatingTick();
      return;
    }
    if (e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') {
      audio.unlock();
      audio.setMuted(!audio.isMuted());
      return;
    }
    if (e.key === 'Escape') {
      activeTool = null;
      dragFromNodeId = null;
      dragStartPoint = null;
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace' || e.key === 'x' || e.key === 'X') && hoveredEdgeId) {
      removeEdgeWithFX(hoveredEdgeId);
    }
  });

  app.ticker.add((ticker) => {
    const dtReal = Math.min(0.1, ticker.deltaMS / 1000);
    const simPlaying = sim.state.phase === 'PLAYING';

    if (simPlaying && !isPaused) {
      accumulator += dtReal * speed;
      while (accumulator >= FIXED_DT) {
        const events = sim.step(FIXED_DT);
        if (events.length > 0) handleSimEvents(events);
        accumulator -= FIXED_DT;
        if (sim.state.phase !== 'PLAYING') {
          accumulator = 0;
          break;
        }
      }
    }

    // Audio updates
    let maxTrRatio = 0;
    let blackoutUrgent = false;
    for (const node of sim.state.nodes.values()) {
      if (node.kind === 'TRANSFORMER') {
        const r = (node.currentLoad ?? 0) / (node.maxCurrent ?? 100);
        if (r > maxTrRatio) maxTrRatio = r;
        if ((node.blackoutRemaining ?? BLACKOUT_WINDOW_SEC) < BLACKOUT_WINDOW_SEC) {
          blackoutUrgent = true;
        }
      }
    }
    let minDowntime = 99;
    for (const node of sim.state.nodes.values()) {
      if (node.kind === 'LOAD' && node.loadType !== 'SOLAR_FV' && !node.isPowered) {
        const rem = node.downtimeRemaining ?? 25;
        if (rem < minDowntime) minDowntime = rem;
      }
    }
    audio.updateHum(maxTrRatio, isPaused, simPlaying);
    audio.updateBuzzer(dtReal, minDowntime, blackoutUrgent, simPlaying && !isPaused);

    // Update procedural micro-animations
    motion.update(sim.state, dtReal, isPaused, hoveredBreakerEdgeId);

    // Cable drag preview
    let cablePreview = null;
    if (dragFromNodeId && dragStartPoint) {
      const targetId = hoveredNodeId;
      const targetNode = targetId ? sim.state.nodes.get(targetId) : null;
      const endPt = targetNode ? getInputPortPosition(targetNode) : cursorWorld;
      const effectiveRating: CableRating =
        targetNode?.kind === 'SUB_PANEL_QR' && cableGauge === 16 ? 32 : cableGauge;
      const routed = routeCable(dragStartPoint, endPt, dragSlotIndex);
      const cost = computeCableCost(routed.lengthPx, effectiveRating);
      const valid = targetNode
        ? canConnect(sim.state, dragFromNodeId, targetNode.id, effectiveRating).ok
        : sim.state.cableStockUnits >= cost;
      cablePreview = {
        points: routed.points,
        valid,
        cost,
        rating: effectiveRating,
        cursor: cursorWorld,
        targetCenter: targetNode ? { x: targetNode.x, y: targetNode.y } : null,
      };
    }

    // QR placement preview
    let qrPreview = null;
    if (activeTool === 'SUB_PANEL_QR' && simPlaying) {
      const gx = Math.round(cursorWorld.x / GRID_SIZE) * GRID_SIZE;
      const gy = Math.round(cursorWorld.y / GRID_SIZE) * GRID_SIZE;
      qrPreview = {
        x: gx,
        y: gy,
        valid: isPositionClear(sim.state, gx, gy, 84),
      };
    }

    const theme = blueprint.getTheme();
    blueprint.render(
      sim.state,
      motion,
      dtReal,
      isPaused,
      hoveredEdgeId,
      hoveredBreakerEdgeId,
      cursorWorld,
      cablePreview,
      qrPreview,
    );
    nodeView.render(sim.state, theme, motion, dtReal, hoveredNodeId, hoveredBreakerEdgeId, activeTool);
    motion.render(theme);
    hud.update(sim.state, isPaused, speed, audio.isMuted(), cableGauge, activeTool, sceneVariant);
  });
}

void bootstrap();
