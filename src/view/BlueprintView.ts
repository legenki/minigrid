import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { computePolylineLength, samplePolyline } from '../sim/routing';
import {
  CableRating,
  GRID_SIZE,
  GridEdge,
  PE_BUS_Y,
  Point,
  SimState,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../sim/types';
import { MotionFX } from './MotionFX';
import { getCableColor, getCableWidth } from './palette';
import { getSceneTheme, SceneTheme, SceneVariant } from './themes';

export class BlueprintView {
  public readonly root = new Container();
  public readonly worldContainer = new Container();

  private readonly gridGfx = new Graphics();
  private readonly cablesGfx = new Graphics();
  private readonly particlesGfx = new Graphics();
  private readonly telemetryGfx = new Graphics();
  private readonly previewGfx = new Graphics();
  private readonly vignetteGfx = new Graphics();
  private readonly coordLabels = new Container();
  private readonly bayLabels = new Container();

  private readonly previewLabel: Text;
  private readonly peLabel: Text;
  private readonly telemetryTitle: Text;
  private readonly telemetryReadout: Text;
  private readonly pauseTag: Text;

  private theme: SceneTheme = getSceneTheme('blueprint');
  private worldScale = 1;
  private worldOffsetX = 0;
  private worldOffsetY = 0;
  private animTime = 0;

  constructor() {
    this.root.addChild(this.worldContainer, this.vignetteGfx);
    this.worldContainer.addChild(
      this.gridGfx,
      this.coordLabels,
      this.bayLabels,
      this.telemetryGfx,
      this.cablesGfx,
      this.particlesGfx,
      this.previewGfx,
    );

    const monoStyle = new TextStyle({
      fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
      fontSize: 10,
      fill: this.theme.labelMuted,
    });

    const cols = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'];
    for (let i = 0; i < cols.length; i++) {
      const t = new Text({ text: cols[i], style: monoStyle });
      t.anchor.set(0.5, 0.5);
      t.position.set(72 + i * 120, 20);
      this.coordLabels.addChild(t);
    }
    for (let r = 0; r < 6; r++) {
      const t = new Text({ text: `${r + 1}`, style: monoStyle });
      t.anchor.set(0.5, 0.5);
      t.position.set(16, 72 + r * 120);
      this.coordLabels.addChild(t);
    }

    const baySpecs = [
      { y: 42, label: 'BAY 01 // 20 kV INFEED' },
      { y: 124, label: 'BAY 02 // 400V BUSBAR & SWITCHGEAR' },
      { y: 236, label: 'BAY 03 // PRODUCTION FLOOR' },
      { y: 660, label: 'BAY 04 // PE EARTH RAIL' },
    ];
    for (const b of baySpecs) {
      const t = new Text({
        text: b.label,
        style: new TextStyle({
          fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
          fontSize: 9,
          fontWeight: 'bold',
          fill: 0x64748b,
        }),
      });
      t.anchor.set(0, 0.5);
      t.position.set(42, b.y);
      this.bayLabels.addChild(t);
    }

    this.peLabel = new Text({
      text: 'PE // ЗАЩИТНОЕ ЗАЗЕМЛЕНИЕ (TN-S)',
      style: new TextStyle({
        fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
        fontSize: 11,
        fontWeight: 'bold',
        fill: this.theme.peGreen,
      }),
    });
    this.peLabel.anchor.set(0, 0.5);
    this.peLabel.position.set(48, PE_BUS_Y + 14);
    this.worldContainer.addChild(this.peLabel);

    this.telemetryTitle = new Text({
      text: 'GRID // TRIP · 400/230V · 50Hz',
      style: new TextStyle({
        fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
        fontSize: 9,
        fontWeight: 'bold',
        fill: this.theme.labelMuted,
      }),
    });
    this.telemetryTitle.anchor.set(0, 0.5);
    this.telemetryTitle.position.set(1038, 616);
    this.worldContainer.addChild(this.telemetryTitle);

    this.telemetryReadout = new Text({
      text: '400.0V · 50.00Hz',
      style: new TextStyle({
        fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
        fontSize: 12,
        fontWeight: 'bold',
        fill: this.theme.peGreen,
      }),
    });
    this.telemetryReadout.anchor.set(0, 0.5);
    this.telemetryReadout.position.set(1038, 644);
    this.worldContainer.addChild(this.telemetryReadout);

    this.pauseTag = new Text({
      text: 'ТАКТИЧЕСКАЯ ПАУЗА // РЕДАКТИРОВАНИЕ СХЕМЫ',
      style: new TextStyle({
        fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
        fontSize: 10,
        fontWeight: 'bold',
        fill: this.theme.hvAccent,
      }),
    });
    this.pauseTag.anchor.set(1, 0.5);
    this.pauseTag.position.set(WORLD_WIDTH - 42, 44);
    this.pauseTag.visible = false;
    this.worldContainer.addChild(this.pauseTag);

    this.previewLabel = new Text({
      text: '',
      style: new TextStyle({
        fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
        fontSize: 12,
        fontWeight: 'bold',
        fill: this.theme.busbar,
      }),
    });
    this.previewLabel.visible = false;
    this.worldContainer.addChild(this.previewLabel);

    this.drawStaticBackdrop();
  }

  public getTheme(): SceneTheme {
    return this.theme;
  }

  public setSceneVariant(variant: SceneVariant): void {
    this.theme = getSceneTheme(variant);
    this.peLabel.style.fill = this.theme.peGreen;
    this.telemetryTitle.style.fill = this.theme.labelMuted;
    this.pauseTag.style.fill = this.theme.hvAccent;
    this.drawStaticBackdrop();
  }

  public resize(screenWidth: number, screenHeight: number): void {
    const pad = 8;
    const availW = Math.max(320, screenWidth - pad * 2);
    const availH = Math.max(240, screenHeight - pad * 2);
    this.worldScale = Math.min(availW / WORLD_WIDTH, availH / WORLD_HEIGHT);
    this.worldOffsetX = (screenWidth - WORLD_WIDTH * this.worldScale) / 2;
    this.worldOffsetY = (screenHeight - WORLD_HEIGHT * this.worldScale) / 2;
    this.worldContainer.scale.set(this.worldScale);
    this.worldContainer.position.set(this.worldOffsetX, this.worldOffsetY);
  }

  public applyShake(shakeX: number, shakeY: number): void {
    this.worldContainer.position.set(
      this.worldOffsetX + shakeX * this.worldScale,
      this.worldOffsetY + shakeY * this.worldScale,
    );
  }

  public screenToWorld(sx: number, sy: number): Point {
    return {
      x: (sx - this.worldOffsetX) / this.worldScale,
      y: (sy - this.worldOffsetY) / this.worldScale,
    };
  }

  private drawStaticBackdrop(): void {
    const g = this.gridGfx;
    const th = this.theme;
    g.clear();

    this.bayLabels.visible = th.showZoneBays;
    this.coordLabels.visible = th.gridStyle === 'lines';

    if (th.gridStyle === 'lines') {
      for (let x = 0; x <= WORLD_WIDTH; x += GRID_SIZE) {
        const isMajor = x % (GRID_SIZE * 5) === 0;
        g.moveTo(x, 0).lineTo(x, WORLD_HEIGHT).stroke({
          width: isMajor ? 1.1 : 0.7,
          color: isMajor ? th.gridMajor : th.gridMinor,
          alpha: isMajor ? 0.85 : 0.55,
        });
      }
      for (let y = 0; y <= WORLD_HEIGHT; y += GRID_SIZE) {
        const isMajor = y % (GRID_SIZE * 5) === 0;
        g.moveTo(0, y).lineTo(WORLD_WIDTH, y).stroke({
          width: isMajor ? 1.1 : 0.7,
          color: isMajor ? th.gridMajor : th.gridMinor,
          alpha: isMajor ? 0.85 : 0.55,
        });
      }
      // Registration crosshairs at major intersections
      for (let x = GRID_SIZE * 5; x < WORLD_WIDTH; x += GRID_SIZE * 5) {
        for (let y = GRID_SIZE * 5; y < WORLD_HEIGHT; y += GRID_SIZE * 5) {
          g.moveTo(x - 4, y).lineTo(x + 4, y).stroke({ width: 1, color: th.crosshair, alpha: 0.7 });
          g.moveTo(x, y - 4).lineTo(x, y + 4).stroke({ width: 1, color: th.crosshair, alpha: 0.7 });
        }
      }
      // Double DIN technical blueprint frame
      g.rect(28, 30, WORLD_WIDTH - 56, WORLD_HEIGHT - 44).stroke({
        width: 1.5,
        color: th.gridMajor,
        alpha: 0.95,
      });
      g.rect(32, 34, WORLD_WIDTH - 64, WORLD_HEIGHT - 52).stroke({
        width: 0.8,
        color: th.gridMinor,
        alpha: 0.9,
      });
    } else {
      // SCADA Mimic Panel: Zone bays + dot matrix + DIN rails + bolts
      const bays = [
        { y: 32, h: 78 },
        { y: 114, h: 108 },
        { y: 226, h: 422 },
        { y: 652, h: 52 },
      ];
      for (const b of bays) {
        g.rect(30, b.y, WORLD_WIDTH - 60, b.h)
          .fill({ color: 0x111720, alpha: 0.65 })
          .stroke({ width: 1.2, color: th.gridMajor, alpha: 0.9 });
      }
      // Perforated dot grid
      for (let x = GRID_SIZE * 2; x <= WORLD_WIDTH - GRID_SIZE * 2; x += GRID_SIZE) {
        for (let y = GRID_SIZE * 2; y <= WORLD_HEIGHT - GRID_SIZE * 2; y += GRID_SIZE) {
          const isMajor = x % (GRID_SIZE * 5) === 0 && y % (GRID_SIZE * 5) === 0;
          g.circle(x, y, isMajor ? 1.5 : 0.9).fill({
            color: isMajor ? th.crosshair : th.gridMinor,
            alpha: isMajor ? 0.85 : 0.7,
          });
        }
      }
      // DIN Mounting Rails behind Busbar tier (y = 144)
      g.rect(48, 138, WORLD_WIDTH - 96, 12)
        .fill({ color: 0x1e293b, alpha: 0.7 })
        .stroke({ width: 1, color: 0x334155, alpha: 0.9 });

      // Corner mounting hex bolts
      const bolts: Point[] = [
        { x: 40, y: 42 },
        { x: WORLD_WIDTH - 40, y: 42 },
        { x: 40, y: WORLD_HEIGHT - 26 },
        { x: WORLD_WIDTH - 40, y: WORLD_HEIGHT - 26 },
      ];
      for (const bp of bolts) {
        g.circle(bp.x, bp.y, 4.5).fill({ color: 0x1e293b }).stroke({ width: 1.2, color: 0x475569 });
        g.moveTo(bp.x - 2.5, bp.y).lineTo(bp.x + 2.5, bp.y).stroke({ width: 1, color: 0x64748b });
      }
    }

    // PE Ground bus strip at bottom
    g.moveTo(40, PE_BUS_Y)
      .lineTo(WORLD_WIDTH - 40, PE_BUS_Y)
      .stroke({ width: 3, color: th.peGreen, alpha: 0.9 });

    // IEC Earth symbols along PE strip
    for (let gx = 420; gx <= 980; gx += 180) {
      g.moveTo(gx, PE_BUS_Y).lineTo(gx, PE_BUS_Y + 8).stroke({ width: 2, color: th.peGreen });
      g.moveTo(gx - 10, PE_BUS_Y + 8).lineTo(gx + 10, PE_BUS_Y + 8).stroke({ width: 2, color: th.peGreen });
      g.moveTo(gx - 6, PE_BUS_Y + 12).lineTo(gx + 6, PE_BUS_Y + 12).stroke({ width: 2, color: th.peGreen });
      g.moveTo(gx - 2, PE_BUS_Y + 16).lineTo(gx + 2, PE_BUS_Y + 16).stroke({ width: 2, color: th.peGreen });
    }
  }

  private drawPolyline(g: Graphics, pts: Point[], jitterAmp = 0): void {
    if (pts.length < 2) return;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const jx =
        jitterAmp > 0 && i > 0 && i < pts.length - 1
          ? Math.sin(this.animTime * 48 + i * 3.1) * jitterAmp
          : 0;
      const jy =
        jitterAmp > 0 && i > 0 && i < pts.length - 1
          ? Math.cos(this.animTime * 53 + i * 2.7) * jitterAmp
          : 0;
      if (i === 0) g.moveTo(p.x + jx, p.y + jy);
      else g.lineTo(p.x + jx, p.y + jy);
    }
  }

  private drawPartialPolyline(g: Graphics, pts: Point[], progress: number): void {
    if (pts.length < 2 || progress <= 0) return;
    if (progress >= 0.999) {
      this.drawPolyline(g, pts, 0);
      return;
    }
    const totalLen = computePolylineLength(pts);
    let remaining = totalLen * progress;
    g.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const seg = Math.hypot(b.x - a.x, b.y - a.y);
      if (remaining >= seg) {
        g.lineTo(b.x, b.y);
        remaining -= seg;
      } else {
        const r = seg > 0.0001 ? remaining / seg : 0;
        g.lineTo(a.x + (b.x - a.x) * r, a.y + (b.y - a.y) * r);
        break;
      }
    }
  }

  private collectSubtreeEdges(state: SimState, rootEdgeId: string | null): Set<string> {
    const out = new Set<string>();
    if (!rootEdgeId) return out;
    const queue: string[] = [rootEdgeId];
    while (queue.length > 0) {
      const eid = queue.shift()!;
      if (out.has(eid)) continue;
      out.add(eid);
      const edge = state.edges.get(eid);
      if (!edge) continue;
      const toNode = state.nodes.get(edge.toNodeId);
      if (!toNode) continue;
      for (const childEid of toNode.childEdgeIds) {
        queue.push(childEid);
      }
    }
    return out;
  }

  public render(
    state: SimState,
    motion: MotionFX,
    dtReal: number,
    isPaused: boolean,
    hoveredEdgeId: string | null,
    hoveredBreakerEdgeId: string | null,
    cursorWorld: Point,
    cablePreview: {
      points: Point[];
      valid: boolean;
      cost: number;
      rating: CableRating;
      cursor: Point;
      targetCenter: Point | null;
    } | null,
    qrPreview: { x: number; y: number; valid: boolean } | null,
  ): void {
    if (!isPaused && state.phase === 'PLAYING') {
      this.animTime += dtReal;
    }

    this.applyShake(motion.shakeX, motion.shakeY);
    this.pauseTag.visible = isPaused && state.phase === 'PLAYING';

    const highlightedSubtree = this.collectSubtreeEdges(state, hoveredBreakerEdgeId);

    this.renderCables(state, motion, hoveredEdgeId, highlightedSubtree);
    this.renderParticles(state);
    this.renderTelemetryWidget(state, isPaused);
    this.renderPreviews(isPaused, state.phase === 'PLAYING', cursorWorld, cablePreview, qrPreview);
    this.renderVignette(state, motion);
  }

  private renderCables(
    state: SimState,
    motion: MotionFX,
    hoveredEdgeId: string | null,
    highlightedSubtree: Set<string>,
  ): void {
    const g = this.cablesGfx;
    const th = this.theme;
    g.clear();

    for (const edge of state.edges.values()) {
      const pts = edge.routePoints;
      if (pts.length < 2) continue;

      const toNode = state.nodes.get(edge.toNodeId);
      const isPowered = edge.breaker.state === 'ON' && (toNode?.isPowered ?? false);
      const width = getCableWidth(edge.cableRating);
      const color = isPowered ? getCableColor(edge.temperature, th) : th.unpowered;
      const jitter = edge.temperature > 75 && isPowered ? 1.8 : 0;
      const drawProg = motion.getEdgeDrawProgress(edge.id);

      // Subtree blast-radius highlight on breaker hover
      if (highlightedSubtree.has(edge.id)) {
        this.drawPolyline(g, pts, 0);
        g.stroke({ width: width + 7, color: th.hvAccent, alpha: 0.22 });
      }

      // Hover highlight
      if (edge.id === hoveredEdgeId && !edge.isMainFeeder) {
        this.drawPolyline(g, pts, 0);
        g.stroke({ width: width + 6, color: 0xffffff, alpha: 0.18 });
      }

      // Multi-pass heat glow
      if (isPowered && edge.temperature > 20) {
        const heatAlpha = Math.min(0.45, ((edge.temperature - 20) / 80) * 0.45);
        this.drawPolyline(g, pts, jitter);
        g.stroke({ width: width + 8, color, alpha: heatAlpha * 0.5 });
        this.drawPolyline(g, pts, jitter);
        g.stroke({ width: width + 4, color, alpha: heatAlpha });
      }

      // Core cable line (supports rapid draw-in on connect)
      if (drawProg < 0.999) {
        this.drawPartialPolyline(g, pts, drawProg);
      } else {
        this.drawPolyline(g, pts, jitter);
      }
      g.stroke({
        width,
        color,
        alpha: isPowered ? 0.95 : 0.72,
        cap: 'round',
        join: 'round',
      });

      // Energize surge wave
      const surge = motion.getEdgeSurgeProgress(edge.id);
      if (surge >= 0 && surge <= 1 && isPowered) {
        const sp = samplePolyline(pts, surge);
        g.circle(sp.x, sp.y, width + 3.5).fill({ color: 0xffffff, alpha: (1 - surge) * 0.9 });
        g.circle(sp.x, sp.y, width + 7).fill({ color: th.peGreen, alpha: (1 - surge) * 0.45 });
      }
    }
  }

  private renderParticles(state: SimState): void {
    const g = this.particlesGfx;
    const th = this.theme;
    g.clear();

    for (const edge of state.edges.values()) {
      if (edge.breaker.state !== 'ON' || edge.currentFlow <= 0.1) continue;
      const toNode = state.nodes.get(edge.toNodeId);
      if (!toNode?.isPowered) continue;

      const isSolar = toNode.kind === 'LOAD' && toNode.loadType === 'SOLAR_FV';
      const dotColor = isSolar
        ? th.peGreen
        : edge.temperature > 45
          ? th.warnAmber
          : th.busbar;

      const speed = 0.22 + Math.min(1.4, edge.currentFlow / 40);
      const dotCount = Math.max(2, Math.min(7, Math.round(edge.currentFlow / 10) + 1));

      for (let i = 0; i < dotCount; i++) {
        let t = (this.animTime * speed + i / dotCount) % 1;
        if (isSolar) t = 1 - t;

        // 3-segment directional comet tail
        for (let tail = 2; tail >= 0; tail--) {
          const offset = tail * 0.022 * (isSolar ? -1 : 1);
          const tt = (t - offset + 1) % 1;
          const pos = samplePolyline(edge.routePoints, tt);
          const r = (isSolar ? 3.2 : 2.6) * (1 - tail * 0.25);
          const alpha = 0.92 - tail * 0.28;
          g.circle(pos.x, pos.y, r).fill({ color: dotColor, alpha });
        }
      }
    }
  }

  private renderTelemetryWidget(state: SimState, isPaused: boolean): void {
    const g = this.telemetryGfx;
    const th = this.theme;
    g.clear();

    // Bottom-right corner telemetry box
    const bx = 1028;
    const by = 606;
    const bw = 204;
    const bh = 62;
    g.rect(bx, by, bw, bh)
      .fill({ color: th.panelFill, alpha: 0.92 })
      .stroke({ width: 1.2, color: th.panelStroke });

    let maxLoadRatio = 0;
    let q0Tripped = false;
    let anyInrush = false;
    for (const n of state.nodes.values()) {
      if (n.kind === 'TRANSFORMER') {
        maxLoadRatio = Math.max(maxLoadRatio, (n.currentLoad ?? 0) / (n.maxCurrent ?? 100));
        if ((n.blackoutRemaining ?? 6) < 6) q0Tripped = true;
      } else if (n.kind === 'LOAD' && (n.motorInrushRemaining ?? 0) > 0) {
        anyInrush = true;
      }
    }

    if (th.telemetryStyle === 'oscilloscope') {
      this.telemetryReadout.visible = false;
      const ox = bx + 10;
      const oy = by + 40;
      const ow = bw - 20;
      g.moveTo(ox, oy).lineTo(ox + ow, oy).stroke({ width: 0.8, color: th.gridMajor });
      const waveColor = q0Tripped
        ? th.faultRed
        : maxLoadRatio > 0.9
          ? th.hvAccent
          : th.peGreen;
      const amp = q0Tripped ? 1.5 : Math.min(13, 7 + maxLoadRatio * 4.5);
      const samples = 44;
      for (let i = 0; i <= samples; i++) {
        const u = i / samples;
        const x = ox + u * ow;
        const phase = u * Math.PI * 6 - (isPaused ? 0 : this.animTime * 10);
        const harmonic = maxLoadRatio > 0.85 ? Math.sin(phase * 3) * 2.2 : 0;
        const y = oy + Math.sin(phase) * amp + harmonic;
        if (i === 0) g.moveTo(x, y);
        else g.lineTo(x, y);
      }
      g.stroke({ width: 1.6, color: waveColor, alpha: 0.95 });
    } else {
      this.telemetryReadout.visible = true;
      const voltage = q0Tripped ? 0 : anyInrush ? 391.4 - maxLoadRatio * 4 : 400.0 - maxLoadRatio * 2.4;
      const freq = q0Tripped ? 0 : 50.0 + Math.sin(this.animTime * 3) * 0.02;
      this.telemetryReadout.text = `${voltage.toFixed(1)}V · ${freq.toFixed(2)}Hz`;
      this.telemetryReadout.style.fill = q0Tripped
        ? th.faultRed
        : anyInrush
          ? th.warnAmber
          : th.peGreen;

      // Status LED dot
      g.circle(bx + bw - 16, by + 38, 4.5).fill({
        color: q0Tripped ? th.faultRed : th.peGreen,
      });
    }
  }

  private renderPreviews(
    isPaused: boolean,
    isPlaying: boolean,
    cursorWorld: Point,
    cablePreview: {
      points: Point[];
      valid: boolean;
      cost: number;
      rating: CableRating;
      cursor: Point;
      targetCenter: Point | null;
    } | null,
    qrPreview: { x: number; y: number; valid: boolean } | null,
  ): void {
    const g = this.previewGfx;
    const th = this.theme;
    g.clear();
    this.previewLabel.visible = false;

    // Tactical Pause crosshair guides
    if (isPaused && isPlaying) {
      g.rect(28, 30, WORLD_WIDTH - 56, WORLD_HEIGHT - 44).stroke({
        width: 2,
        color: th.hvAccent,
        alpha: 0.32,
      });
      g.moveTo(cursorWorld.x, 34)
        .lineTo(cursorWorld.x, WORLD_HEIGHT - 18)
        .stroke({ width: 0.8, color: th.hvAccent, alpha: 0.16 });
      g.moveTo(32, cursorWorld.y)
        .lineTo(WORLD_WIDTH - 32, cursorWorld.y)
        .stroke({ width: 0.8, color: th.hvAccent, alpha: 0.16 });
    }

    if (cablePreview && cablePreview.points.length >= 2) {
      const color = cablePreview.valid ? th.peGreen : th.faultRed;
      const totalLen = computePolylineLength(cablePreview.points);
      const dashCount = Math.max(4, Math.floor(totalLen / 18));
      const offset = (this.animTime * 3.5) % 1;

      for (let i = 0; i < dashCount; i++) {
        const t0 = Math.max(0, (i + offset - 0.3) / dashCount);
        const t1 = Math.min(1, (i + offset + 0.35) / dashCount);
        if (t1 <= t0) continue;
        const p0 = samplePolyline(cablePreview.points, t0);
        const p1 = samplePolyline(cablePreview.points, t1);
        g.moveTo(p0.x, p0.y).lineTo(p1.x, p1.y).stroke({
          width: getCableWidth(cablePreview.rating),
          color,
          alpha: 0.9,
        });
      }

      // Magnetic target lock-on brackets
      if (cablePreview.targetCenter && cablePreview.valid) {
        const tc = cablePreview.targetCenter;
        const r = 27 + Math.sin(this.animTime * 10) * 2.5;
        const arm = 8;
        const corners = [
          { dx: -1, dy: -1 },
          { dx: 1, dy: -1 },
          { dx: 1, dy: 1 },
          { dx: -1, dy: 1 },
        ];
        for (const c of corners) {
          const cx = tc.x + c.dx * r;
          const cy = tc.y + c.dy * r;
          g.moveTo(cx, cy - c.dy * arm)
            .lineTo(cx, cy)
            .lineTo(cx - c.dx * arm, cy)
            .stroke({ width: 2.2, color: th.peGreen });
        }
      }

      this.previewLabel.visible = true;
      this.previewLabel.text = `${cablePreview.rating}A · ${cablePreview.cost}м`;
      this.previewLabel.style.fill = color;
      this.previewLabel.position.set(
        cablePreview.cursor.x + 14,
        cablePreview.cursor.y - 18,
      );
    }

    if (qrPreview) {
      const color = qrPreview.valid ? th.peGreen : th.faultRed;
      g.rect(qrPreview.x - 72, qrPreview.y - 27, 144, 54)
        .fill({ color, alpha: 0.14 })
        .stroke({ width: 2, color, alpha: 0.9 });
    }
  }

  private renderVignette(state: SimState, motion: MotionFX): void {
    const g = this.vignetteGfx;
    g.clear();

    let minDowntime = 99;
    let q0Blackout = false;
    for (const n of state.nodes.values()) {
      if (n.kind === 'LOAD' && n.loadType !== 'SOLAR_FV' && !n.isPowered) {
        minDowntime = Math.min(minDowntime, n.downtimeRemaining ?? 25);
      }
      if (n.kind === 'TRANSFORMER' && (n.blackoutRemaining ?? 6) < 6) {
        q0Blackout = true;
      }
    }

    const pulseAlpha =
      q0Blackout || minDowntime < 5
        ? (0.14 + 0.14 * Math.abs(Math.sin(this.animTime * (q0Blackout ? 10 : 6))))
        : 0;
    const totalAlpha = Math.max(motion.redFlash, pulseAlpha);
    if (totalAlpha <= 0.01) return;

    const w = window.innerWidth;
    const h = window.innerHeight;
    g.rect(0, 0, w, h).stroke({
      width: 28,
      color: this.theme.faultRed,
      alpha: totalAlpha,
    });
  }

  public getHoveredEdgeId(state: SimState, worldPos: Point): string | null {
    return findNearestEdge(state.edges, worldPos, 11);
  }
}

function findNearestEdge(
  edges: Map<string, GridEdge>,
  p: Point,
  maxDist: number,
): string | null {
  let bestId: string | null = null;
  let bestDist = maxDist;
  for (const edge of edges.values()) {
    if (edge.isMainFeeder) continue;
    const pts = edge.routePoints;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1];
      const b = pts[i];
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const lenSq = vx * vx + vy * vy;
      const t =
        lenSq <= 0.0001
          ? 0
          : Math.max(0, Math.min(1, ((p.x - a.x) * vx + (p.y - a.y) * vy) / lenSq));
      const d = Math.hypot(p.x - (a.x + t * vx), p.y - (a.y + t * vy));
      if (d < bestDist) {
        bestDist = d;
        bestId = edge.id;
      }
    }
  }
  return bestId;
}
