import { Container, Graphics, Text, TextStyle } from 'pixi.js';
import { computePolylineLength, samplePolyline } from '../sim/routing';
import { PE_BUS_Y, Point, SimState } from '../sim/types';
import { SceneTheme } from './themes';

export interface BreakerSpringState {
  angle: number;
  vel: number;
  target: number;
  recoilY: number;
  scalePop: number;
  hoverT: number;
}

interface NodeAnimState {
  spawnT: number;
  energizeT: number;
  wasPowered: boolean;
  rotorAngle: number;
  inrushFlashTimer: number;
}

interface EdgeAnimState {
  drawT: number;
  surgeT: number;
  emberAccum: number;
}

interface SparkParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: number;
  size: number;
}

interface EmberParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  color: number;
  phase: number;
}

interface RippleEffect {
  x: number;
  y: number;
  startR: number;
  endR: number;
  life: number;
  maxLife: number;
  color: number;
  lineWidth: number;
}

interface CalloutEffect {
  id: number;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: number;
  life: number;
  maxLife: number;
}

interface GhostCable {
  points: Point[];
  life: number;
  maxLife: number;
  color: number;
}

interface FractalArcSegment {
  points: Point[];
  breakerPos: Point;
  delay: number;
  triggered: boolean;
  edgeId: string;
}

interface FractalArc {
  segments: FractalArcSegment[];
  peTargetX: number;
  life: number;
  maxLife: number;
  jitterSeed: number;
  jitterTimer: number;
  peShockTriggered: boolean;
}

interface PeShockwave {
  originX: number;
  life: number;
  maxLife: number;
  color: number;
}

export function elasticOut(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  if (c === 0 || c === 1) return c;
  const c4 = (2 * Math.PI) / 3;
  return Math.pow(2, -10 * c) * Math.sin((c * 10 - 0.75) * c4) + 1;
}

export function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - c, 3);
}

export class MotionFX {
  public readonly fxContainer = new Container();
  private readonly fxGfx = new Graphics();
  private readonly calloutLayer = new Container();
  private readonly calloutTexts = new Map<number, Text>();

  private readonly breakerSprings = new Map<string, BreakerSpringState>();
  private readonly nodeAnims = new Map<string, NodeAnimState>();
  private readonly edgeAnims = new Map<string, EdgeAnimState>();

  public readonly sparks: SparkParticle[] = [];
  public readonly embers: EmberParticle[] = [];
  public readonly ripples: RippleEffect[] = [];
  public readonly callouts: CalloutEffect[] = [];
  public readonly ghostCables: GhostCable[] = [];
  public readonly fractalArcs: FractalArc[] = [];
  public readonly peShockwaves: PeShockwave[] = [];

  public shakeX = 0;
  public shakeY = 0;
  public redFlash = 0;
  private trauma = 0;
  private time = 0;
  private nextCalloutId = 1;

  constructor() {
    this.fxContainer.addChild(this.fxGfx, this.calloutLayer);
  }

  public reset(): void {
    this.breakerSprings.clear();
    this.nodeAnims.clear();
    this.edgeAnims.clear();
    this.sparks.length = 0;
    this.embers.length = 0;
    this.ripples.length = 0;
    this.callouts.length = 0;
    this.ghostCables.length = 0;
    this.fractalArcs.length = 0;
    this.peShockwaves.length = 0;
    this.shakeX = 0;
    this.shakeY = 0;
    this.redFlash = 0;
    this.trauma = 0;

    for (const txt of this.calloutTexts.values()) {
      txt.destroy();
    }
    this.calloutTexts.clear();
  }

  public getBreakerSpring(edgeId: string): BreakerSpringState {
    let s = this.breakerSprings.get(edgeId);
    if (!s) {
      s = { angle: 0, vel: 0, target: 0, recoilY: 0, scalePop: 0, hoverT: 0 };
      this.breakerSprings.set(edgeId, s);
    }
    return s;
  }

  public getNodeScale(nodeId: string): number {
    const n = this.nodeAnims.get(nodeId);
    if (!n) return 1;
    const spawnScale = n.spawnT < 1 ? 0.25 + 0.75 * elasticOut(n.spawnT) : 1;
    const energizeBump = n.energizeT < 1 ? Math.sin(n.energizeT * Math.PI) * 0.14 : 0;
    return spawnScale + energizeBump;
  }

  public getMotorRotorAngle(nodeId: string): number {
    return this.nodeAnims.get(nodeId)?.rotorAngle ?? 0;
  }

  public getEdgeDrawProgress(edgeId: string): number {
    return this.edgeAnims.get(edgeId)?.drawT ?? 1;
  }

  public getEdgeSurgeProgress(edgeId: string): number {
    return this.edgeAnims.get(edgeId)?.surgeT ?? -1;
  }

  public addCallout(x: number, y: number, text: string, color: number, maxLife = 0.85): void {
    this.callouts.push({
      id: this.nextCalloutId++,
      x,
      y,
      vy: -34,
      text,
      color,
      life: maxLife,
      maxLife,
    });
  }

  public addRipple(
    x: number,
    y: number,
    startR: number,
    endR: number,
    color: number,
    maxLife = 0.45,
    lineWidth = 2.4,
  ): void {
    this.ripples.push({ x, y, startR, endR, life: maxLife, maxLife, color, lineWidth });
  }

  public emitSparks(x: number, y: number, count: number, color: number, speedScale = 1): void {
    for (let i = 0; i < count; i++) {
      const a = ((i / count) * Math.PI * 2) + ((i * 1.618) % 0.6);
      const speed = (75 + ((i * 37) % 125)) * speedScale;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - 40,
        life: 0.28 + ((i * 13) % 18) * 0.01,
        maxLife: 0.44,
        color: i % 3 === 0 ? 0xffffff : color,
        size: i % 2 === 0 ? 2.2 : 1.5,
      });
    }
  }

  public onShortCircuit(
    state: SimState,
    faultNodeId: string,
    trippedEdgeIds: string[],
    q0Tripped: boolean,
  ): void {
    const faultNode = state.nodes.get(faultNodeId);
    const segments: FractalArcSegment[] = [];

    trippedEdgeIds.forEach((eid, idx) => {
      const edge = state.edges.get(eid);
      if (!edge) return;
      segments.push({
        points: edge.routePoints.map((p) => ({ ...p })),
        breakerPos: { ...edge.breakerPos },
        delay: idx * 0.06,
        triggered: idx === 0,
        edgeId: eid,
      });

      if (idx === 0) {
        const sp = this.getBreakerSpring(eid);
        sp.target = 0.68;
        sp.vel = 16;
        sp.recoilY = 4.5;
        this.emitSparks(edge.breakerPos.x, edge.breakerPos.y, 12, 0xf97316, 1.1);
        this.addRipple(edge.breakerPos.x, edge.breakerPos.y, 6, 30, 0xef4444, 0.35, 2.5);
      }
    });

    if (faultNode) {
      this.addCallout(faultNode.x, faultNode.y - 28, 'КЗ!', 0xef4444, 0.9);
      this.addRipple(faultNode.x, faultNode.y, 12, 46, 0xef4444, 0.45, 3);
    }

    this.fractalArcs.push({
      segments,
      peTargetX: faultNode ? faultNode.x : 640,
      life: 0.52,
      maxLife: 0.52,
      jitterSeed: Math.floor(this.time * 1000) + 7,
      jitterTimer: 0,
      peShockTriggered: false,
    });

    const cascade = trippedEdgeIds.length;
    this.trauma = Math.min(1, this.trauma + (q0Tripped ? 0.95 : cascade > 1 ? 0.6 : 0.3));
    if (q0Tripped) {
      this.redFlash = 0.45;
    }
  }

  public onThermalTrip(state: SimState, edgeId: string, q0Tripped: boolean): void {
    const edge = state.edges.get(edgeId);
    if (!edge) return;
    const sp = this.getBreakerSpring(edgeId);
    sp.target = 0.68;
    sp.vel = 14;
    sp.recoilY = 3.5;
    this.emitSparks(edge.breakerPos.x, edge.breakerPos.y, 8, 0xf59e0b, 0.85);
    this.addRipple(edge.breakerPos.x, edge.breakerPos.y, 6, 26, 0xf59e0b, 0.35, 2);
    this.addCallout(edge.breakerPos.x, edge.breakerPos.y - 18, 'ПЕРЕГРУЗ!', 0xf59e0b, 0.85);
    this.trauma = Math.min(1, this.trauma + (q0Tripped ? 0.85 : 0.25));
    if (q0Tripped) this.redFlash = 0.4;
  }

  public onBreakerReset(state: SimState, edgeId: string, auto: boolean): void {
    const edge = state.edges.get(edgeId);
    const sp = this.getBreakerSpring(edgeId);
    sp.target = 0;
    sp.vel = -15;
    sp.recoilY = -2.5;
    sp.scalePop = 0.2;

    const anim = this.edgeAnims.get(edgeId) ?? { drawT: 1, surgeT: -1, emberAccum: 0 };
    anim.surgeT = 0;
    this.edgeAnims.set(edgeId, anim);

    if (edge) {
      this.addRipple(edge.breakerPos.x, edge.breakerPos.y, 4, 24, 0x38b764, 0.32, 2);
      if (auto) {
        this.addCallout(edge.breakerPos.x, edge.breakerPos.y - 18, 'АПВ ON', 0x38b764, 0.75);
      }
    }
  }

  public onBreakerRatingChanged(state: SimState, edgeId: string, rating: number): void {
    const edge = state.edges.get(edgeId);
    const sp = this.getBreakerSpring(edgeId);
    sp.scalePop = 0.25;
    if (edge) {
      this.addCallout(edge.breakerPos.x, edge.breakerPos.y - 16, `${rating}A`, 0xf4f6f8, 0.55);
    }
  }

  public onCableConnected(edgeId: string): void {
    this.edgeAnims.set(edgeId, { drawT: 0, surgeT: 0, emberAccum: 0 });
  }

  public onCableRemoved(routePoints: Point[], refundUnits: number, color = 0x38b764): void {
    if (routePoints.length >= 2) {
      this.ghostCables.push({
        points: routePoints.map((p) => ({ ...p })),
        life: 0.22,
        maxLife: 0.22,
        color,
      });
      const mid = samplePolyline(routePoints, 0.5);
      if (refundUnits > 0) {
        this.addCallout(mid.x, mid.y - 8, `+${refundUnits}м (3с)`, color, 0.95);
      }
    }
  }

  public onLoadSpawned(state: SimState, nodeId: string): void {
    const node = state.nodes.get(nodeId);
    this.nodeAnims.set(nodeId, {
      spawnT: 0,
      energizeT: 1,
      wasPowered: false,
      rotorAngle: 0,
      inrushFlashTimer: 0,
    });
    if (node) {
      this.addRipple(node.x, node.y, 10, 48, 0xf4f6f8, 0.55, 2);
      this.addRipple(node.x, node.y, 4, 30, 0x38b764, 0.4, 1.5);
    }
  }

  public onUpgradeInstalled(x: number, y: number, label: string): void {
    this.addRipple(x, y, 8, 42, 0x38b764, 0.45, 2.5);
    this.addCallout(x, y - 18, label, 0x38b764, 0.85);
  }

  public update(
    state: SimState,
    dtReal: number,
    isPaused: boolean,
    hoveredBreakerEdgeId: string | null,
  ): void {
    const dt = Math.min(0.05, Math.max(0, dtReal));
    this.time += dt;

    // 1. Breaker springs
    const stiffness = 340;
    const damping = 18;
    for (const edge of state.edges.values()) {
      const sp = this.getBreakerSpring(edge.id);
      sp.target = edge.breaker.state === 'TRIPPED' ? 0.68 : 0;
      const force = -stiffness * (sp.angle - sp.target) - damping * sp.vel;
      sp.vel += force * dt;
      sp.angle += sp.vel * dt;
      sp.recoilY *= Math.exp(-16 * dt);
      sp.scalePop *= Math.exp(-14 * dt);

      const targetHover = edge.id === hoveredBreakerEdgeId ? 1 : 0;
      sp.hoverT += (targetHover - sp.hoverT) * Math.min(1, dt * 16);
    }

    // Cleanup removed breaker springs
    for (const eid of this.breakerSprings.keys()) {
      if (!state.edges.has(eid)) this.breakerSprings.delete(eid);
    }

    // 2. Node lifecycle & motor rotors
    for (const node of state.nodes.values()) {
      let na = this.nodeAnims.get(node.id);
      if (!na) {
        na = {
          spawnT: 1,
          energizeT: 1,
          wasPowered: Boolean(node.isPowered),
          rotorAngle: 0,
          inrushFlashTimer: 0,
        };
        this.nodeAnims.set(node.id, na);
      }

      if (na.spawnT < 1) {
        na.spawnT = Math.min(1, na.spawnT + dt / 0.32);
      }
      const poweredNow = Boolean(node.isPowered);
      if (poweredNow && !na.wasPowered) {
        na.energizeT = 0;
        this.addRipple(node.x, node.y, 12, 36, 0x38b764, 0.35, 2);
      }
      na.wasPowered = poweredNow;
      if (na.energizeT < 1) {
        na.energizeT = Math.min(1, na.energizeT + dt / 0.28);
      }

      if (node.kind === 'LOAD' && node.loadType === 'MOTOR_MCC' && !isPaused && state.phase === 'PLAYING') {
        const inrush = (node.motorInrushRemaining ?? 0) > 0;
        if (poweredNow) {
          const speed = inrush ? 14.0 : 4.0;
          na.rotorAngle = (na.rotorAngle + speed * dt) % (Math.PI * 2);
          if (inrush) {
            na.inrushFlashTimer -= dt;
            if (na.inrushFlashTimer <= 0) {
              na.inrushFlashTimer = 0.45;
              this.addRipple(node.x, node.y, 18, 42, 0xe88d2a, 0.38, 2.2);
            }
          } else {
            na.inrushFlashTimer = 0;
          }
        }
      }
    }

    for (const nid of this.nodeAnims.keys()) {
      if (!state.nodes.has(nid)) this.nodeAnims.delete(nid);
    }

    // 3. Edge draw-in, surge waves & thermal embers
    for (const edge of state.edges.values()) {
      let ea = this.edgeAnims.get(edge.id);
      if (!ea) {
        ea = { drawT: 1, surgeT: -1, emberAccum: 0 };
        this.edgeAnims.set(edge.id, ea);
      }
      if (ea.drawT < 1) {
        ea.drawT = Math.min(1, ea.drawT + dt / 0.18);
      }
      if (ea.surgeT >= 0) {
        ea.surgeT += dt / 0.26;
        if (ea.surgeT >= 1) ea.surgeT = -1;
      }

      const toNode = state.nodes.get(edge.toNodeId);
      const isPowered = edge.breaker.state === 'ON' && Boolean(toNode?.isPowered);
      if (isPowered && edge.temperature > 45 && !isPaused && state.phase === 'PLAYING') {
        const rate = ((edge.temperature - 45) / 55) * 14;
        ea.emberAccum += rate * dt;
        while (ea.emberAccum >= 1) {
          ea.emberAccum -= 1;
          const pt = samplePolyline(edge.routePoints, (this.time * 1.73 + ea.emberAccum) % 1);
          this.embers.push({
            x: pt.x,
            y: pt.y,
            vx: (Math.sin(this.time * 19 + pt.x) * 16),
            vy: -24 - (edge.temperature * 0.25),
            life: 0.55,
            maxLife: 0.55,
            color: edge.temperature > 75 ? 0xef4444 : 0xf59e0b,
            phase: this.time * 10,
          });
        }
      }
    }

    for (const eid of this.edgeAnims.keys()) {
      if (!state.edges.has(eid)) this.edgeAnims.delete(eid);
    }

    // 4. Staggered fractal arcs
    for (let i = this.fractalArcs.length - 1; i >= 0; i--) {
      const arc = this.fractalArcs[i];
      arc.life -= dt;
      arc.jitterTimer -= dt;
      if (arc.jitterTimer <= 0) {
        arc.jitterTimer = 0.035;
        arc.jitterSeed = (arc.jitterSeed * 1664525 + 1013904223) >>> 0;
      }
      const elapsed = arc.maxLife - arc.life;
      for (const seg of arc.segments) {
        if (!seg.triggered && elapsed >= seg.delay) {
          seg.triggered = true;
          const sp = this.getBreakerSpring(seg.edgeId);
          sp.target = 0.68;
          sp.vel = 16;
          sp.recoilY = 4.5;
          this.emitSparks(seg.breakerPos.x, seg.breakerPos.y, 10, 0xf97316, 1.0);
          this.addRipple(seg.breakerPos.x, seg.breakerPos.y, 6, 28, 0xef4444, 0.32, 2.2);
        }
      }
      if (!arc.peShockTriggered && elapsed >= 0.05) {
        arc.peShockTriggered = true;
        this.peShockwaves.push({
          originX: arc.peTargetX,
          life: 0.42,
          maxLife: 0.42,
          color: 0x38b764,
        });
      }
      if (arc.life <= 0) {
        this.fractalArcs.splice(i, 1);
      }
    }

    // 5. Sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      s.vy += 260 * dt;
      s.vx *= Math.exp(-3.5 * dt);
      s.vy *= Math.exp(-2.0 * dt);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
    }

    // 6. Embers
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const e = this.embers[i];
      e.life -= dt;
      if (e.life <= 0) {
        this.embers.splice(i, 1);
        continue;
      }
      e.x += (e.vx + Math.sin(this.time * 8 + e.phase) * 14) * dt;
      e.y += e.vy * dt;
    }

    // 7. Ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.life -= dt;
      if (r.life <= 0) this.ripples.splice(i, 1);
    }

    // 8. Ghost cables
    for (let i = this.ghostCables.length - 1; i >= 0; i--) {
      const gc = this.ghostCables[i];
      gc.life -= dt;
      if (gc.life <= 0) this.ghostCables.splice(i, 1);
    }

    // 9. PE shockwaves
    for (let i = this.peShockwaves.length - 1; i >= 0; i--) {
      const sw = this.peShockwaves[i];
      sw.life -= dt;
      if (sw.life <= 0) this.peShockwaves.splice(i, 1);
    }

    // 10. Callouts
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life -= dt;
      if (c.life <= 0) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y += c.vy * dt;
      c.vy *= Math.exp(-2.5 * dt);
    }

    // 11. Camera shake & red flash decay
    if (this.trauma > 0.001) {
      const mag = this.trauma * this.trauma * 9.5;
      this.shakeX = Math.sin(this.time * 95) * mag;
      this.shakeY = Math.cos(this.time * 113) * mag;
      this.trauma = Math.max(0, this.trauma - dt * 2.4);
    } else {
      this.trauma = 0;
      this.shakeX = 0;
      this.shakeY = 0;
    }
    this.redFlash = Math.max(0, this.redFlash - dt * 1.4);
  }

  public render(theme: SceneTheme): void {
    const g = this.fxGfx;
    g.clear();

    // Ghost retracting cables
    for (const gc of this.ghostCables) {
      const prog = Math.max(0, gc.life / gc.maxLife);
      const total = computePolylineLength(gc.points);
      if (total <= 1) continue;
      const steps = 12;
      for (let s = 0; s < steps; s++) {
        const t0 = (s / steps) * prog;
        const t1 = ((s + 0.6) / steps) * prog;
        if (t1 <= t0) continue;
        const p0 = samplePolyline(gc.points, t0);
        const p1 = samplePolyline(gc.points, t1);
        g.moveTo(p0.x, p0.y).lineTo(p1.x, p1.y).stroke({
          width: 2.5,
          color: gc.color,
          alpha: prog * 0.85,
        });
      }
    }

    // Ripples
    for (const r of this.ripples) {
      const t = 1 - r.life / r.maxLife;
      const radius = r.startR + (r.endR - r.startR) * easeOutCubic(t);
      const alpha = Math.max(0, (1 - t) * 0.85);
      g.circle(r.x, r.y, radius).stroke({
        width: r.lineWidth * (1 - t * 0.5),
        color: r.color,
        alpha,
      });
    }

    // PE Ground Shockwaves
    for (const sw of this.peShockwaves) {
      const t = 1 - sw.life / sw.maxLife;
      const dist = easeOutCubic(t) * 320;
      const alpha = Math.max(0, 1 - t);
      g.circle(sw.originX - dist, PE_BUS_Y, 4.5).fill({ color: 0xffffff, alpha });
      g.circle(sw.originX + dist, PE_BUS_Y, 4.5).fill({ color: 0xffffff, alpha });
      g.moveTo(Math.max(40, sw.originX - dist), PE_BUS_Y)
        .lineTo(Math.min(1240, sw.originX + dist), PE_BUS_Y)
        .stroke({ width: 5, color: sw.color, alpha: alpha * 0.55 });
    }

    // Fractal Short-Circuit Arcs
    for (const arc of this.fractalArcs) {
      const alpha = Math.max(0, arc.life / arc.maxLife);
      let seed = arc.jitterSeed;
      const nextRand = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return (seed & 0xffff) / 0xffff - 0.5;
      };

      for (const seg of arc.segments) {
        if (!seg.triggered || seg.points.length < 2) continue;
        const jagged: Point[] = [];
        for (let i = 0; i < seg.points.length; i++) {
          const p = seg.points[i];
          if (i > 0 && i < seg.points.length - 1) {
            jagged.push({ x: p.x + nextRand() * 14, y: p.y + nextRand() * 14 });
          } else {
            jagged.push(p);
          }
          if (i < seg.points.length - 1) {
            const np = seg.points[i + 1];
            jagged.push({
              x: (p.x + np.x) * 0.5 + nextRand() * 16,
              y: (p.y + np.y) * 0.5 + nextRand() * 16,
            });
          }
        }
        // Outer glow + core arc
        for (let i = 0; i < jagged.length; i++) {
          if (i === 0) g.moveTo(jagged[i].x, jagged[i].y);
          else g.lineTo(jagged[i].x, jagged[i].y);
        }
        g.stroke({ width: 8, color: theme.faultRed, alpha: alpha * 0.45 });
        for (let i = 0; i < jagged.length; i++) {
          if (i === 0) g.moveTo(jagged[i].x, jagged[i].y);
          else g.lineTo(jagged[i].x, jagged[i].y);
        }
        g.stroke({ width: 2.6, color: 0xfff3c4, alpha: alpha * 0.95 });
      }

      // Ground discharge bolt to PE bus
      const basePts = arc.segments[0]?.points;
      if (basePts && basePts.length > 0) {
        const bottom = basePts[basePts.length - 1];
        const midX = (bottom.x + arc.peTargetX) * 0.5 + nextRand() * 22;
        const midY = (bottom.y + PE_BUS_Y) * 0.5;
        g.moveTo(bottom.x, bottom.y)
          .lineTo(midX, midY)
          .lineTo(arc.peTargetX, PE_BUS_Y)
          .stroke({ width: 3, color: theme.peGreen, alpha: alpha * 0.9 });
      }
    }

    // Ballistic Sparks
    for (const s of this.sparks) {
      const alpha = Math.max(0, s.life / s.maxLife);
      const tailX = s.x - s.vx * 0.028;
      const tailY = s.y - s.vy * 0.028;
      g.moveTo(tailX, tailY)
        .lineTo(s.x, s.y)
        .stroke({ width: s.size, color: s.color, alpha });
    }

    // Thermal Embers
    for (const e of this.embers) {
      const alpha = Math.max(0, e.life / e.maxLife) * 0.85;
      g.circle(e.x, e.y, 2.2).fill({ color: e.color, alpha });
    }

    // Pooled Floating Callouts
    const activeIds = new Set<number>();
    for (const c of this.callouts) {
      activeIds.add(c.id);
      let txt = this.calloutTexts.get(c.id);
      if (!txt) {
        txt = new Text({
          text: c.text,
          style: new TextStyle({
            fontFamily: 'JetBrains Mono, SF Mono, Menlo, monospace',
            fontSize: 11,
            fontWeight: 'bold',
            fill: c.color,
          }),
        });
        txt.anchor.set(0.5, 0.5);
        this.calloutTexts.set(c.id, txt);
        this.calloutLayer.addChild(txt);
      }
      txt.position.set(c.x, c.y);
      txt.alpha = Math.min(1, (c.life / c.maxLife) * 1.4);
    }

    for (const [id, txt] of this.calloutTexts.entries()) {
      if (!activeIds.has(id)) {
        txt.destroy();
        this.calloutTexts.delete(id);
      }
    }
  }
}
