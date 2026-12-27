import { describe, expect, it } from 'vitest';
import { GridSimulation } from '../src/sim/simulation';
import { MotionFX, elasticOut } from '../src/view/MotionFX';
import { getCableColor } from '../src/view/palette';
import { SCENE_THEMES, getSceneTheme } from '../src/view/themes';

describe('dual scene themes', () => {
  it('defines distinct blueprint and mimic scene themes and interpolates cable heat colors', () => {
    const bp = getSceneTheme('blueprint');
    const mm = getSceneTheme('mimic');

    expect(bp.id).toBe('blueprint');
    expect(mm.id).toBe('mimic');
    expect(bp.bgHex).not.toBe(mm.bgHex);
    expect(bp.gridStyle).toBe('lines');
    expect(mm.gridStyle).toBe('dots');
    expect(mm.showDinRails).toBe(true);
    expect(mm.showZoneBays).toBe(true);
    expect(SCENE_THEMES.blueprint.telemetryStyle).toBe('oscilloscope');
    expect(SCENE_THEMES.mimic.telemetryStyle).toBe('digital_meter');

    expect(getCableColor(0, bp)).toBe(bp.cableNominal);
    expect(getCableColor(0, mm)).toBe(mm.cableNominal);
    expect(getCableColor(100, mm)).toBe(mm.faultRed);
  });
});

describe('MotionFX micro-animations', () => {
  it('animates breaker spring lever open with overshoot and settles back to 0 on reset', () => {
    const sim = new GridSimulation(77);
    sim.startGame();
    const load = sim.spawnLoadNode('BASIC', 15, 640, 360);
    const conn = sim.connectNodes('BUS1', load.id, 16);
    const eid = conn.edgeId!;

    const fx = new MotionFX();
    const edge = sim.state.edges.get(eid)!;
    edge.breaker.state = 'TRIPPED';
    fx.onThermalTrip(sim.state, eid, false);
    expect(fx.sparks.length).toBeGreaterThan(0);

    let maxAngle = 0;
    for (let i = 0; i < 40; i++) {
      fx.update(sim.state, 1 / 60, false, null);
      const a = fx.getBreakerSpring(eid).angle;
      expect(Number.isFinite(a)).toBe(true);
      if (a > maxAngle) maxAngle = a;
    }
    // Should overshoot target 0.68 rad during spring kick
    expect(maxAngle).toBeGreaterThan(0.68);

    // Reset breaker -> spring returns to 0
    edge.breaker.state = 'ON';
    fx.onBreakerReset(sim.state, eid, false);
    for (let i = 0; i < 60; i++) {
      fx.update(sim.state, 1 / 60, false, null);
    }
    expect(Math.abs(fx.getBreakerSpring(eid).angle)).toBeLessThan(0.05);
  });

  it('triggers 60ms staggered cascade arcs, PE shockwave, and decaying camera shake', () => {
    const sim = new GridSimulation(88);
    sim.startGame();
    sim.state.inventory.subPanelQR = 1;
    const qr = sim.placeSubPanelQR(600, 312);
    const load = sim.spawnLoadNode('BASIC', 15, 600, 480);
    const e1 = sim.connectNodes('BUS1', qr.nodeId!, 32);
    const e2 = sim.connectNodes(qr.nodeId!, load.id, 16);

    const fx = new MotionFX();
    sim.state.edges.get(e2.edgeId!)!.breaker.state = 'TRIPPED';
    sim.state.edges.get(e1.edgeId!)!.breaker.state = 'TRIPPED';
    fx.onShortCircuit(sim.state, load.id, [e2.edgeId!, e1.edgeId!], false);

    // First segment triggered immediately, second after 60ms
    expect(fx.fractalArcs[0].segments[0].triggered).toBe(true);
    expect(fx.fractalArcs[0].segments[1].triggered).toBe(false);

    for (let i = 0; i < 5; i++) {
      fx.update(sim.state, 1 / 60, false, null);
    }
    expect(fx.fractalArcs[0].segments[1].triggered).toBe(true);
    expect(fx.peShockwaves.length).toBe(1);
    expect(Math.hypot(fx.shakeX, fx.shakeY)).toBeGreaterThan(0);

    // Decay shake back to 0
    for (let i = 0; i < 60; i++) {
      fx.update(sim.state, 1 / 60, false, null);
    }
    expect(fx.shakeX).toBe(0);
    expect(fx.shakeY).toBe(0);
  });

  it('spawns retracting ghost cable on removal and clears all FX on reset()', () => {
    const sim = new GridSimulation(99);
    sim.startGame();
    const load = sim.spawnLoadNode('BASIC', 15, 640, 360);
    const conn = sim.connectNodes('BUS1', load.id, 16);
    const edge = sim.state.edges.get(conn.edgeId!)!;

    const fx = new MotionFX();
    fx.onLoadSpawned(sim.state, load.id);
    expect(elasticOut(1)).toBe(1);

    fx.onCableRemoved(edge.routePoints, edge.cableCostUnits);
    expect(fx.ghostCables.length).toBe(1);
    expect(fx.callouts.length).toBe(1);

    for (let i = 0; i < 20; i++) {
      fx.update(sim.state, 1 / 60, false, null);
    }
    expect(fx.ghostCables.length).toBe(0);

    fx.reset();
    expect(fx.callouts.length).toBe(0);
    expect(fx.ripples.length).toBe(0);
  });
});
