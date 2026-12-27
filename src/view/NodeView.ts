import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import {
  hasReachableActiveFault,
  isEdgeProtectionWarning,
  isEdgeSelectivityWarning,
} from '../sim/graph';
import { getPortPositions } from '../sim/routing';
import { GridEdge, GridNode, RECLOSER_DELAY_SEC, SimState } from '../sim/types';
import { MotionFX } from './MotionFX';
import { SceneTheme } from './themes';

export class NodeView {
  public readonly root = new Container();
  private readonly gfx = new Graphics();
  private readonly labelLayer = new Container();
  private readonly labels = new Map<string, Text>();
  private pulseTime = 0;

  private readonly styleSmall = new TextStyle({
    fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
    fontSize: 10,
    fontWeight: 'bold',
    fill: 0xf4f6f8,
  });

  private readonly styleMed = new TextStyle({
    fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
    fontSize: 11,
    fontWeight: 'bold',
    fill: 0xf4f6f8,
  });

  private readonly styleIcon = new TextStyle({
    fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
    fontSize: 14,
    fontWeight: 'bold',
    fill: 0xf4f6f8,
  });

  constructor() {
    this.root.addChild(this.gfx, this.labelLayer);
  }

  private getLabel(key: string, style: TextStyle): Text {
    let t = this.labels.get(key);
    if (!t) {
      t = new Text({ text: '', style: style.clone() });
      t.anchor.set(0.5, 0.5);
      this.labels.set(key, t);
      this.labelLayer.addChild(t);
    }
    return t;
  }

  public render(
    state: SimState,
    theme: SceneTheme,
    motion: MotionFX,
    dtReal: number,
    hoveredNodeId: string | null,
    hoveredBreakerEdgeId: string | null,
    activeTool: string | null,
  ): void {
    this.pulseTime += dtReal;
    const g = this.gfx;
    g.clear();

    const activeKeys = new Set<string>();
    const mark = (k: string, style: TextStyle): Text => {
      activeKeys.add(k);
      const t = this.getLabel(k, style);
      t.visible = true;
      return t;
    };

    for (const node of state.nodes.values()) {
      if (node.kind === 'TRANSFORMER') {
        this.drawTransformer(g, theme, node, mark);
      } else if (node.kind === 'BUSBAR') {
        this.drawBusbar(g, state, theme, node, hoveredNodeId, activeTool, mark);
      } else if (node.kind === 'SUB_PANEL_QR') {
        this.drawSubPanelQR(g, state, theme, motion, node, hoveredNodeId, activeTool, mark);
      } else if (node.kind === 'LOAD') {
        this.drawLoad(g, theme, motion, node, hoveredNodeId, mark);
      }
    }

    for (const edge of state.edges.values()) {
      this.drawBreaker(
        g,
        state,
        theme,
        motion,
        edge,
        edge.id === hoveredBreakerEdgeId,
        activeTool,
        mark,
      );
    }

    for (const [key, text] of this.labels.entries()) {
      if (!activeKeys.has(key)) {
        text.destroy();
        this.labels.delete(key);
      }
    }
  }

  private drawTransformer(
    g: Graphics,
    theme: SceneTheme,
    node: GridNode,
    mark: (k: string, s: TextStyle) => Text,
  ): void {
    const load = node.currentLoad ?? 0;
    const max = node.maxCurrent ?? 100;
    const ratio = max > 0 ? load / max : 0;
    const isOver = ratio > 1.0;
    const isNear = ratio > 0.9;

    // Breathing electromagnetic flux ring
    const fluxAlpha = 0.08 + Math.min(0.28, ratio * 0.22) * (0.7 + 0.3 * Math.sin(this.pulseTime * (4 + ratio * 6)));
    g.circle(node.x, node.y, 24).stroke({
      width: isNear ? 7 : 4,
      color: isOver ? theme.faultRed : theme.hvAccent,
      alpha: fluxAlpha,
    });

    if (theme.showElevationShadow) {
      g.circle(node.x + 2, node.y - 6, 14).fill({ color: 0x000000, alpha: 0.35 });
      g.circle(node.x + 2, node.y + 10, 14).fill({ color: 0x000000, alpha: 0.35 });
    }

    const ringColor = isOver ? theme.faultRed : theme.hvAccent;
    const jx = isOver ? Math.sin(this.pulseTime * 55) * 1.2 : 0;
    g.circle(node.x + jx, node.y - 8, 14).stroke({ width: 2.5, color: ringColor });
    g.circle(node.x + jx, node.y + 8, 14).stroke({ width: 2.5, color: ringColor });

    const title = mark(`tr_title_${node.id}`, this.styleSmall);
    title.text = `${node.label} 20kV`;
    title.style.fill = theme.hvAccent;
    title.position.set(node.x - 66, node.y - 8);

    const amps = mark(`tr_amps_${node.id}`, this.styleMed);
    amps.text = `${Math.round(load)}/${max}A`;
    amps.style.fill = isOver ? theme.faultRed : theme.busbar;
    amps.position.set(node.x + 64, node.y - 6);

    const barW = 74;
    const barX = node.x + 27;
    const barY = node.y + 6;
    g.rect(barX, barY, barW, 6)
      .fill({ color: 0x0a121d })
      .stroke({ width: 1, color: theme.panelStroke });
    const fillW = Math.min(barW, barW * ratio);
    if (fillW > 0) {
      g.rect(barX, barY, fillW, 6).fill({
        color: isOver ? theme.faultRed : ratio > 0.75 ? theme.warnAmber : theme.peGreen,
      });
    }

    if ((node.blackoutRemaining ?? 6) < 6.0) {
      const blink = Math.sin(this.pulseTime * 16) > 0;
      const warn = mark(`tr_bo_${node.id}`, this.styleMed);
      warn.text = `Q0 БЛЭКАУТ ${(node.blackoutRemaining ?? 0).toFixed(1)}s`;
      warn.style.fill = blink ? theme.faultRed : 0xfca5a5;
      warn.position.set(node.x, node.y - 34);
    }
  }

  private drawBusbar(
    g: Graphics,
    state: SimState,
    theme: SceneTheme,
    node: GridNode,
    hoveredNodeId: string | null,
    activeTool: string | null,
    mark: (k: string, s: TextStyle) => Text,
  ): void {
    const powered = node.isPowered ?? false;
    const busColor = powered ? theme.busbar : theme.unpowered;
    const width = 240;

    if (activeTool === 'CAPACITOR_BANK' && !node.hasCapacitorBank && hoveredNodeId === node.id) {
      g.rect(node.x - width / 2 - 8, node.y - 12, width + 16, 28).stroke({
        width: 2,
        color: theme.peGreen,
      });
    }

    if (theme.showElevationShadow) {
      g.moveTo(node.x - width / 2, node.y + 3)
        .lineTo(node.x + width / 2, node.y + 3)
        .stroke({ width: 7, color: 0x000000, alpha: 0.45 });
    }

    g.moveTo(node.x - width / 2, node.y)
      .lineTo(node.x + width / 2, node.y)
      .stroke({ width: 5.5, color: busColor });

    g.circle(node.x, node.y - 8, 4).fill({ color: busColor });

    const usedSlots = new Set<number>();
    for (const eid of node.childEdgeIds) {
      const e = state.edges.get(eid);
      if (e) usedSlots.add(e.fromSlotIndex);
    }
    const ports = getPortPositions(node);
    ports.forEach((p, idx) => {
      const free = !usedSlots.has(idx);
      const highlight = free && hoveredNodeId === node.id;
      const breathe = free ? Math.sin(this.pulseTime * 4 + idx) * 0.6 : 0;
      g.circle(p.x, p.y, (highlight ? 6.2 : 4.5) + breathe)
        .fill({ color: free ? (highlight ? theme.peGreen : theme.bgHex) : busColor })
        .stroke({ width: 1.8, color: free ? theme.peGreen : busColor });
    });

    const lbl = mark(`bus_lbl_${node.id}`, this.styleSmall);
    lbl.text = node.label;
    lbl.style.fill = powered ? theme.labelMuted : theme.unpowered;
    lbl.position.set(node.x - width / 2 + 42, node.y - 14);

    if (node.hasCapacitorBank) {
      const cx = node.x + width / 2 + 16;
      const cy = node.y;
      const capAlpha = 0.7 + 0.3 * Math.sin(this.pulseTime * 5);
      g.moveTo(node.x + width / 2, cy).lineTo(cx - 5, cy).stroke({ width: 1.8, color: theme.peGreen });
      g.moveTo(cx - 5, cy - 8).lineTo(cx - 5, cy + 8).stroke({ width: 2, color: theme.peGreen, alpha: capAlpha });
      g.moveTo(cx + 3, cy - 8).lineTo(cx + 3, cy + 8).stroke({ width: 2, color: theme.peGreen, alpha: capAlpha });
      const capLbl = mark(`bus_cap_${node.id}`, this.styleSmall);
      capLbl.text = '-20%';
      capLbl.style.fill = theme.peGreen;
      capLbl.position.set(cx + 2, cy - 16);
    }
  }

  private drawSubPanelQR(
    g: Graphics,
    state: SimState,
    theme: SceneTheme,
    motion: MotionFX,
    node: GridNode,
    hoveredNodeId: string | null,
    activeTool: string | null,
    mark: (k: string, s: TextStyle) => Text,
  ): void {
    const powered = node.isPowered ?? false;
    const strokeCol = powered ? theme.busbar : theme.unpowered;
    const scale = motion.getNodeScale(node.id);
    const w = 144 * scale;
    const h = 54 * scale;

    if (
      (hoveredNodeId === node.id && node.parentEdgeId === null) ||
      (activeTool === 'CAPACITOR_BANK' && !node.hasCapacitorBank && hoveredNodeId === node.id)
    ) {
      g.rect(node.x - w / 2 - 4, node.y - h / 2 - 4, w + 8, h + 8).stroke({
        width: 2,
        color: theme.peGreen,
        alpha: 0.9,
      });
    }

    if (theme.showElevationShadow) {
      g.rect(node.x - w / 2 + 3, node.y - h / 2 + 4, w, h).fill({ color: 0x000000, alpha: 0.4 });
    }

    g.rect(node.x - w / 2, node.y - h / 2, w, h)
      .fill({ color: theme.panelFill, alpha: 0.96 })
      .stroke({ width: 2, color: strokeCol });

    if (theme.showBolts) {
      const r = 1.6;
      const offX = w / 2 - 6;
      const offY = h / 2 - 6;
      g.circle(node.x - offX, node.y - offY, r).fill({ color: 0x64748b });
      g.circle(node.x + offX, node.y - offY, r).fill({ color: 0x64748b });
      g.circle(node.x - offX, node.y + offY, r).fill({ color: 0x64748b });
      g.circle(node.x + offX, node.y + offY, r).fill({ color: 0x64748b });
      // Live status LED
      g.circle(node.x + w / 2 - 14, node.y - 12, 3).fill({
        color: powered ? theme.peGreen : theme.unpowered,
      });
    }

    g.moveTo(node.x - w / 2 + 14, node.y + 4)
      .lineTo(node.x + w / 2 - 14, node.y + 4)
      .stroke({ width: 3.5, color: strokeCol });

    g.circle(node.x, node.y - h / 2, 4.5)
      .fill({ color: node.parentEdgeId ? strokeCol : theme.bgHex })
      .stroke({ width: 1.8, color: strokeCol });

    const usedSlots = new Set<number>();
    for (const eid of node.childEdgeIds) {
      const e = state.edges.get(eid);
      if (e) usedSlots.add(e.fromSlotIndex);
    }
    const ports = getPortPositions(node);
    ports.forEach((p, idx) => {
      const free = !usedSlots.has(idx);
      g.circle(p.x, p.y, 4.2)
        .fill({ color: free ? theme.bgHex : strokeCol })
        .stroke({ width: 1.6, color: free ? theme.peGreen : strokeCol });
    });

    const lbl = mark(`qr_lbl_${node.id}`, this.styleSmall);
    lbl.text = node.label;
    lbl.style.fill = strokeCol;
    lbl.position.set(node.x, node.y - 12);

    if (node.hasCapacitorBank) {
      const capLbl = mark(`qr_cap_${node.id}`, this.styleSmall);
      capLbl.text = '-20%';
      capLbl.style.fill = theme.peGreen;
      capLbl.position.set(node.x + w / 2 + 18, node.y);
    }
  }

  private drawLoad(
    g: Graphics,
    theme: SceneTheme,
    motion: MotionFX,
    node: GridNode,
    hoveredNodeId: string | null,
    mark: (k: string, s: TextStyle) => Text,
  ): void {
    const powered = node.isPowered ?? false;
    const fault = (node.faultRemaining ?? 0) > 0;
    const inrush = (node.motorInrushRemaining ?? 0) > 0;
    const preInrush =
      node.loadType === 'MOTOR_MCC' &&
      powered &&
      !inrush &&
      (node.motorCycleTimer ?? 15) <= 1.5;

    const strokeCol = fault
      ? theme.faultRed
      : powered
        ? node.loadType === 'SOLAR_FV'
          ? theme.peGreen
          : theme.cableNominal
        : theme.unpowered;

    const s = motion.getNodeScale(node.id);
    const jx = inrush && powered ? Math.sin(this.pulseTime * 55) * 0.9 : 0;
    const nx = node.x + jx;
    const ny = node.y;

    if (hoveredNodeId === node.id && node.parentEdgeId === null) {
      g.circle(nx, ny, 30 * s).stroke({ width: 2, color: theme.peGreen, alpha: 0.85 });
    }

    // Motor pre-inrush telegraph ring (1.5s before start)
    if (preInrush) {
      const tp = 0.35 + 0.35 * Math.sin(this.pulseTime * 14);
      g.circle(nx, ny, 25 * s).stroke({ width: 2, color: theme.warnAmber, alpha: tp });
    }

    // Motor inrush surge ring
    if (powered && inrush) {
      const p = 0.45 + 0.4 * Math.sin(this.pulseTime * 22);
      g.circle(nx, ny, 28 * s).stroke({ width: 4, color: theme.hvAccent, alpha: p });
    }

    // Downtime radial warning arc & critical heartbeat
    if (!powered && node.loadType !== 'SOLAR_FV') {
      const maxD = node.maxDowntime ?? 25;
      const rem = node.downtimeRemaining ?? maxD;
      const frac = Math.max(0, Math.min(1, rem / maxD));
      const arcCol =
        rem < 5 ? theme.faultRed : rem < 10 ? theme.warnAmber : theme.unpowered;
      const startAngle = -Math.PI / 2;
      const endAngle = startAngle + Math.PI * 2 * frac;
      if (frac > 0.01) {
        g.arc(nx, ny, 27, startAngle, endAngle).stroke({
          width: rem < 5 ? 3.5 : 2.5,
          color: arcCol,
        });
      }
      if (rem < 5) {
        const beat = Math.abs(Math.sin(this.pulseTime * 8));
        g.circle(nx, ny, 27 + beat * 8).stroke({
          width: 1.5,
          color: theme.faultRed,
          alpha: (1 - beat) * 0.7,
        });
      }
      const dtLbl = mark(`load_dt_${node.id}`, this.styleSmall);
      dtLbl.text = `${Math.ceil(rem)}s`;
      dtLbl.style.fill = arcCol;
      dtLbl.position.set(nx, ny + 34);
    }

    // Elevation shadow for Mimic mode
    if (theme.showElevationShadow) {
      if (node.loadType === 'MOTOR_MCC') {
        g.circle(nx + 2.5, ny + 3.5, 20 * s).fill({ color: 0x000000, alpha: 0.4 });
      } else {
        const hs = 19 * s;
        g.rect(nx - hs + 2.5, ny - hs + 3.5, hs * 2, hs * 2).fill({ color: 0x000000, alpha: 0.4 });
      }
    }

    // Symbol shape
    if (node.loadType === 'MOTOR_MCC') {
      const r = 20 * s;
      g.circle(nx, ny, r)
        .fill({ color: theme.panelFill })
        .stroke({ width: 2.2, color: strokeCol });

      // Rotating 3-pole rotor markers inside motor casing
      const rot = motion.getMotorRotorAngle(node.id);
      for (let p = 0; p < 3; p++) {
        const a = rot + (p * Math.PI * 2) / 3;
        const rIn = r * 0.65;
        const rOut = r * 0.92;
        g.moveTo(nx + Math.cos(a) * rIn, ny + Math.sin(a) * rIn)
          .lineTo(nx + Math.cos(a) * rOut, ny + Math.sin(a) * rOut)
          .stroke({
            width: 2,
            color: inrush ? theme.hvAccent : powered ? theme.peGreen : theme.unpowered,
            alpha: powered ? 0.85 : 0.35,
          });
      }

      const icon = mark(`load_ico_${node.id}`, this.styleIcon);
      icon.text = 'M';
      icon.style.fill = inrush ? theme.hvAccent : strokeCol;
      icon.position.set(nx, ny);
    } else if (node.loadType === 'CRITICAL_UPS') {
      const h = 20 * s;
      const hi = 15 * s;
      g.rect(nx - h, ny - h, h * 2, h * 2)
        .fill({ color: theme.panelFill })
        .stroke({ width: 2, color: strokeCol });
      g.rect(nx - hi, ny - hi, hi * 2, hi * 2).stroke({ width: 1.2, color: strokeCol });
      const icon = mark(`load_ico_${node.id}`, this.styleSmall);
      icon.text = 'UPS';
      icon.style.fill = strokeCol;
      icon.position.set(nx, ny);
    } else if (node.loadType === 'SOLAR_FV') {
      const h = 19 * s;
      g.rect(nx - h, ny - h, h * 2, h * 2)
        .fill({ color: theme.panelFill })
        .stroke({ width: 2, color: strokeCol });
      g.moveTo(nx - h, ny).lineTo(nx + h, ny).stroke({ width: 1, color: strokeCol, alpha: 0.55 });
      g.moveTo(nx, ny - h).lineTo(nx, ny + h).stroke({ width: 1, color: strokeCol, alpha: 0.55 });
      const icon = mark(`load_ico_${node.id}`, this.styleSmall);
      icon.text = 'FV';
      icon.style.fill = strokeCol;
      icon.position.set(nx, ny);
    } else {
      const h = 18 * s;
      g.rect(nx - h, ny - h, h * 2, h * 2)
        .fill({ color: theme.panelFill })
        .stroke({ width: 2.2, color: strokeCol });
      const icon = mark(`load_ico_${node.id}`, this.styleSmall);
      icon.text = node.label;
      icon.style.fill = strokeCol;
      icon.position.set(nx, ny);
    }

    // Mimic LED indicator on top-right of load
    if (theme.showBolts) {
      g.circle(nx + 13 * s, ny - 13 * s, 2.4).fill({
        color: fault ? theme.faultRed : powered ? theme.peGreen : theme.unpowered,
      });
    }

    // Input terminal
    g.circle(nx, ny - 24, 3.5)
      .fill({ color: node.parentEdgeId ? strokeCol : theme.bgHex })
      .stroke({ width: 1.5, color: strokeCol });

    // Current readout
    const cur = powered ? (node.currentDraw ?? node.baseCurrent ?? 0) : (node.baseCurrent ?? 0);
    const ampTxt = mark(`load_amp_${node.id}`, this.styleSmall);
    ampTxt.text = node.loadType === 'SOLAR_FV' ? `-${Math.round(cur)}A` : `${Math.round(cur)}A`;
    ampTxt.style.fill = fault
      ? theme.faultRed
      : inrush
        ? theme.hvAccent
        : powered
          ? strokeCol
          : theme.unpowered;
    ampTxt.position.set(nx, ny + (powered || node.loadType === 'SOLAR_FV' ? 30 : -36));

    // Active Fault countdown ring
    if (fault) {
      const rem = node.faultRemaining ?? 0;
      const frac = Math.max(0, Math.min(1, rem / 4.0));
      g.circle(nx, ny, 26).stroke({ width: 3, color: theme.faultRed, alpha: 0.35 });
      g.arc(nx, ny, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac).stroke({
        width: 3.5,
        color: theme.faultRed,
      });
      const fTxt = mark(`load_flt_${node.id}`, this.styleSmall);
      fTxt.text = `КЗ ${rem.toFixed(1)}s`;
      fTxt.style.fill = theme.faultRed;
      fTxt.position.set(nx + 38, ny - 16);
    }
  }

  private drawBreaker(
    g: Graphics,
    state: SimState,
    theme: SceneTheme,
    motion: MotionFX,
    edge: GridEdge,
    isHovered: boolean,
    activeTool: string | null,
    mark: (k: string, s: TextStyle) => Text,
  ): void {
    const sp = motion.getBreakerSpring(edge.id);
    const x = edge.breakerPos.x;
    const y = edge.breakerPos.y + sp.recoilY;
    const scale = 1 + sp.scalePop + sp.hoverT * 0.08;

    const isTripped = edge.breaker.state === 'TRIPPED';
    const hasActiveFault = isTripped
      ? hasReachableActiveFault(state.nodes, state.edges, edge.id) !== null
      : false;

    const protWarn = isEdgeProtectionWarning(edge);
    const selWarn = isEdgeSelectivityWarning(state.nodes, state.edges, edge.id);

    const col = isTripped
      ? theme.faultRed
      : protWarn
        ? theme.faultRed
        : selWarn
          ? theme.warnAmber
          : theme.cableNominal;

    const hw = 11 * scale;
    const hh = 12 * scale;

    if (theme.showElevationShadow) {
      g.rect(x - hw + 2, y - hh + 2.5, hw * 2, hh * 2).fill({ color: 0x000000, alpha: 0.4 });
    }

    g.rect(x - hw, y - hh, hw * 2, hh * 2)
      .fill({ color: theme.panelFill, alpha: 0.96 })
      .stroke({
        width: isHovered ? 2 : 1.2,
        color: isHovered
          ? activeTool
            ? theme.peGreen
            : theme.busbar
          : isTripped
            ? theme.faultRed
            : theme.panelStroke,
      });

    // Flashing ring when tripped
    if (isTripped) {
      const pulse = 0.35 + 0.55 * Math.abs(Math.sin(this.pulseTime * 8));
      g.circle(x, y, 16).stroke({
        width: 2.2,
        color: hasActiveFault ? theme.hvAccent : theme.faultRed,
        alpha: pulse,
      });
    }

    // Recloser 0.5s radial wind-up arc
    if (
      isTripped &&
      edge.breaker.hasRecloser &&
      edge.breaker.trippedByFault &&
      edge.breaker.recloserTimer > 0
    ) {
      const frac = Math.min(1, edge.breaker.recloserTimer / RECLOSER_DELAY_SEC);
      g.arc(x, y, 17, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac).stroke({
        width: 2.8,
        color: theme.peGreen,
      });
    }

    // IEC Breaker 'X' contact
    g.moveTo(x - 4, y - 9).lineTo(x + 4, y - 3).stroke({ width: 1.8, color: col });
    g.moveTo(x + 4, y - 9).lineTo(x - 4, y - 3).stroke({ width: 1.8, color: col });

    // Spring-driven hinged switch arm (pivots around (x, y + 8))
    const pivotY = y + 8;
    const armLen = 14;
    const tipX = x + Math.sin(sp.angle) * armLen;
    const tipY = pivotY - Math.cos(sp.angle) * armLen;
    g.moveTo(x, pivotY).lineTo(tipX, tipY).stroke({
      width: 2.5,
      color: isTripped ? theme.faultRed : col,
      cap: 'round',
    });

    // Mimic LED dot on breaker housing
    if (theme.showBolts) {
      g.circle(x - 7, y + 8, 2).fill({
        color: isTripped ? theme.faultRed : theme.peGreen,
      });
    }

    // Thermal buffer mini bar
    if (edge.breaker.thermalBuffer > 5 && !isTripped) {
      const h = Math.min(20, (edge.breaker.thermalBuffer / 100) * 20);
      g.rect(x - 15, y + 10 - h, 3, h).fill({ color: theme.warnAmber });
    }

    const rLbl = mark(`brk_r_${edge.id}`, this.styleSmall);
    rLbl.text = edge.isMainFeeder ? `Q0 ${edge.breaker.rating}A` : `${edge.breaker.rating}A`;
    rLbl.style.fill = col;
    rLbl.position.set(x + (edge.isMainFeeder ? 40 : 28), y - 5);

    if (!edge.isMainFeeder) {
      const cLbl = mark(`brk_c_${edge.id}`, this.styleSmall);
      cLbl.text = `max ${edge.cableRating}A`;
      cLbl.style.fill = protWarn ? theme.faultRed : theme.labelMuted;
      cLbl.position.set(x + 32, y + 7);
    }

    if (edge.breaker.hasRecloser) {
      const rec = mark(`brk_rec_${edge.id}`, this.styleSmall);
      rec.text = '↻';
      rec.style.fill = theme.peGreen;
      rec.position.set(x - 18, y - 6);
    }

    if (edge.hasSoftStarter) {
      const ss = mark(`brk_ss_${edge.id}`, this.styleSmall);
      ss.text = 'SS';
      ss.style.fill = theme.peGreen;
      ss.position.set(x - 19, y + 7);
    }

    if (protWarn || selWarn) {
      const warn = mark(`brk_w_${edge.id}`, this.styleSmall);
      warn.text = protWarn ? '!' : '⚡';
      warn.style.fill = protWarn ? theme.faultRed : theme.warnAmber;
      warn.position.set(x - 18, y);
    }
  }
}
