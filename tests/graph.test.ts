import { describe, expect, it } from 'vitest';
import {
  canConnect,
  propagateShortCircuit,
  recalculateGridCurrents,
  wouldCreateCycle,
} from '../src/sim/graph';
import { GridSimulation } from '../src/sim/simulation';

describe('graph & selectivity', () => {
  it('prevents cycles in the power tree', () => {
    const sim = new GridSimulation(1);
    sim.startGame();
    sim.state.inventory.subPanelQR = 2;

    const qr1 = sim.placeSubPanelQR(480, 312);
    const qr2 = sim.placeSubPanelQR(480, 456);
    expect(qr1.ok).toBe(true);
    expect(qr2.ok).toBe(true);

    sim.connectNodes('BUS1', qr1.nodeId!, 32);
    sim.connectNodes(qr1.nodeId!, qr2.nodeId!, 16);

    expect(wouldCreateCycle(sim.state.nodes, sim.state.edges, qr2.nodeId!, qr1.nodeId!)).toBe(true);
    const check = canConnect(sim.state, qr2.nodeId!, qr1.nodeId!, 16);
    expect(check.ok).toBe(false);
  });

  it('sums currents bottom-up, isolates TRIPPED subtrees, handles SOLAR_FV and CAPACITOR_BANK', () => {
    const sim = new GridSimulation(2);
    sim.startGame();
    sim.state.inventory.subPanelQR = 1;
    sim.state.inventory.capacitorBank = 1;

    const qr = sim.placeSubPanelQR(600, 312);
    const l1 = sim.spawnLoadNode('BASIC', 20, 480, 480);
    const l2 = sim.spawnLoadNode('SOLAR_FV', 15, 720, 480);

    const eBusQr = sim.connectNodes('BUS1', qr.nodeId!, 32);
    const eQrL1 = sim.connectNodes(qr.nodeId!, l1.id, 16);
    const eQrL2 = sim.connectNodes(qr.nodeId!, l2.id, 16);

    expect(eBusQr.ok && eQrL1.ok && eQrL2.ok).toBe(true);
    recalculateGridCurrents(sim.state.nodes, sim.state.edges);

    // 20A load - 15A solar = 5A net at QR and TR1, while solar's own edge carries 15A
    expect(sim.state.edges.get(eQrL2.edgeId!)!.currentFlow).toBe(15);
    expect(sim.state.edges.get(eBusQr.edgeId!)!.currentFlow).toBe(5);
    expect(sim.state.nodes.get('TR1')!.currentLoad).toBe(5);

    // Capacitor bank reduces busbar net current by 20%
    expect(sim.installCapacitorBank('BUS1')).toBe(true);
    expect(sim.state.nodes.get('TR1')!.currentLoad).toBeCloseTo(4, 3);

    // Tripping QR feeder isolates L1 and L2
    sim.state.edges.get(eBusQr.edgeId!)!.breaker.state = 'TRIPPED';
    recalculateGridCurrents(sim.state.nodes, sim.state.edges);
    expect(sim.state.nodes.get(l1.id)!.isPowered).toBe(false);
    expect(sim.state.nodes.get(l2.id)!.isPowered).toBe(false);
    expect(sim.state.nodes.get('TR1')!.currentLoad).toBe(0);
  });

  it('enforces selectivity cascade: 16 < 32 < 100 stops at 16; 32 <= 32 < 100 trips both; 100 <= 100 trips Q0', () => {
    const sim = new GridSimulation(3);
    sim.startGame();
    sim.state.inventory.subPanelQR = 1;
    const qr = sim.placeSubPanelQR(600, 312);
    const l1 = sim.spawnLoadNode('BASIC', 15, 600, 480);

    const eParent = sim.connectNodes('BUS1', qr.nodeId!, 32);
    const eChild = sim.connectNodes(qr.nodeId!, l1.id, 16);

    // Case 1: 16 < 32 < 100 -> only child trips
    sim.setBreakerRating(eChild.edgeId!, 16);
    sim.setBreakerRating(eParent.edgeId!, 32);
    let res = propagateShortCircuit(sim.state.nodes, sim.state.edges, l1.id);
    expect(res.trippedEdgeIds).toEqual([eChild.edgeId!]);
    expect(res.extinguishedAtEdgeId).toBe(eParent.edgeId!);
    expect(res.q0Tripped).toBe(false);

    // Reset
    sim.state.edges.get(eChild.edgeId!)!.breaker.state = 'ON';

    // Case 2: 32 <= 32 < 100 -> child AND parent trip, extinguished at Q0
    sim.setBreakerRating(eChild.edgeId!, 32);
    sim.setBreakerRating(eParent.edgeId!, 32);
    res = propagateShortCircuit(sim.state.nodes, sim.state.edges, l1.id);
    expect(res.trippedEdgeIds).toEqual([eChild.edgeId!, eParent.edgeId!]);
    expect(res.extinguishedAtEdgeId).toBe('Q0_1');
    expect(res.q0Tripped).toBe(false);

    // Reset
    sim.state.edges.get(eChild.edgeId!)!.breaker.state = 'ON';
    sim.state.edges.get(eParent.edgeId!)!.breaker.state = 'ON';

    // Case 3: 100 <= 100 -> trips all the way to Q0!
    sim.setBreakerRating(eChild.edgeId!, 100);
    sim.setBreakerRating(eParent.edgeId!, 100);
    res = propagateShortCircuit(sim.state.nodes, sim.state.edges, l1.id);
    expect(res.trippedEdgeIds).toEqual([eChild.edgeId!, eParent.edgeId!, 'Q0_1']);
    expect(res.q0Tripped).toBe(true);
  });
});
