import { describe, expect, it } from 'vitest';
import { GridSimulation } from '../src/sim/simulation';
import { FIXED_DT } from '../src/sim/types';

function stepSeconds(sim: GridSimulation, seconds: number) {
  const ticks = Math.round(seconds / FIXED_DT);
  const allEvents = [];
  for (let i = 0; i < ticks; i++) {
    const evs = sim.step(FIXED_DT);
    allEvents.push(...evs);
    if (sim.state.phase !== 'PLAYING') break;
  }
  return allEvents;
}

describe('simulation physics & game loop', () => {
  it('trips breaker before cable fire when I_n <= I_max, and burns cable when I_n > I_max', () => {
    // 1. Proper protection: 16A cable, 16A breaker, 32A load -> breaker trips first
    const simSafe = new GridSimulation(10);
    simSafe.startGame();
    const load1 = simSafe.spawnLoadNode('BASIC', 32, 640, 360);
    load1.faultCooldown = 999;
    const conn1 = simSafe.connectNodes('BUS1', load1.id, 16);
    simSafe.setBreakerRating(conn1.edgeId!, 16);

    const evs1 = stepSeconds(simSafe, 5);
    expect(simSafe.state.phase).toBe('PLAYING');
    expect(simSafe.state.edges.get(conn1.edgeId!)!.breaker.state).toBe('TRIPPED');
    expect(evs1.some((e) => e.type === 'THERMAL_TRIP')).toBe(true);

    // 2. Oversized breaker: 16A cable, 63A breaker, 32A load -> cable catches fire!
    const simFire = new GridSimulation(11);
    simFire.startGame();
    const load2 = simFire.spawnLoadNode('BASIC', 32, 640, 360);
    load2.faultCooldown = 999;
    const conn2 = simFire.connectNodes('BUS1', load2.id, 16);
    simFire.setBreakerRating(conn2.edgeId!, 63);

    stepSeconds(simFire, 6);
    expect(simFire.state.phase).toBe('GAME_OVER');
    expect(simFire.state.gameOver?.reason).toBe('CABLE_FIRE');
  });

  it('cools cable at 8%/s when load is within rating', () => {
    const sim = new GridSimulation(12);
    sim.startGame();
    const load = sim.spawnLoadNode('BASIC', 10, 640, 360);
    load.faultCooldown = 999;
    const conn = sim.connectNodes('BUS1', load.id, 16);
    const edge = sim.state.edges.get(conn.edgeId!)!;
    edge.temperature = 40;

    stepSeconds(sim, 2);
    expect(edge.temperature).toBeCloseTo(24, 1);
  });

  it('handles Motor MCC 45A inrush and Soft-Starter reduction', () => {
    // Without soft-starter on 16A cable + 16A breaker -> trips during 45A inrush
    const sim1 = new GridSimulation(13);
    sim1.startGame();
    const m1 = sim1.spawnLoadNode('MOTOR_MCC', 15, 640, 360);
    m1.faultCooldown = 999;
    m1.motorCycleTimer = 0.05;
    const c1 = sim1.connectNodes('BUS1', m1.id, 16);
    sim1.setBreakerRating(c1.edgeId!, 16);

    stepSeconds(sim1, 1.5);
    expect(sim1.state.edges.get(c1.edgeId!)!.breaker.state).toBe('TRIPPED');

    // With Soft-Starter on 16A cable + 25A breaker -> 19.5A inrush survives!
    const sim2 = new GridSimulation(14);
    sim2.startGame();
    sim2.state.inventory.softStarter = 1;
    const m2 = sim2.spawnLoadNode('MOTOR_MCC', 15, 640, 360);
    m2.faultCooldown = 999;
    m2.motorCycleTimer = 0.05;
    const c2 = sim2.connectNodes('BUS1', m2.id, 16);
    sim2.setBreakerRating(c2.edgeId!, 25);
    expect(sim2.installSoftStarter(c2.edgeId!)).toBe(true);

    stepSeconds(sim2, 2.0);
    expect(sim2.state.phase).toBe('PLAYING');
    expect(sim2.state.edges.get(c2.edgeId!)!.breaker.state).toBe('ON');
  });

  it('re-trips on premature reset during active fault, and auto-resets with Recloser after clearance', () => {
    const sim = new GridSimulation(15);
    sim.startGame();
    sim.state.inventory.recloser = 1;

    const load = sim.spawnLoadNode('BASIC', 15, 640, 360);
    const conn = sim.connectNodes('BUS1', load.id, 16);
    const edgeId = conn.edgeId!;
    sim.installRecloser(edgeId);

    // Trigger fault manually via cooldown
    load.faultCooldown = 0.01;
    stepSeconds(sim, 0.1);
    expect(sim.state.edges.get(edgeId)!.breaker.state).toBe('TRIPPED');
    expect(load.faultRemaining!).toBeGreaterThan(3.5);

    // Premature manual reset should re-trip
    const resetRes = sim.resetBreaker(edgeId, false);
    expect(resetRes.ok).toBe(false);
    expect(resetRes.event?.type).toBe('BREAKER_RETRIP');
    expect(sim.state.edges.get(edgeId)!.breaker.state).toBe('TRIPPED');

    // Wait 4.0s repair + 0.5s recloser delay -> auto-resets
    stepSeconds(sim, 4.7);
    expect(load.faultRemaining).toBe(0);
    expect(sim.state.edges.get(edgeId)!.breaker.state).toBe('ON');
  });

  it('triggers TOTAL_BLACKOUT if Q0 stays tripped for 6 seconds, and allows Q0 reset if child faulted edge stays tripped', () => {
    const sim = new GridSimulation(16);
    sim.startGame();
    const load = sim.spawnLoadNode('BASIC', 15, 640, 360);
    const conn = sim.connectNodes('BUS1', load.id, 16);
    sim.setBreakerRating(conn.edgeId!, 100); // bad selectivity -> trips Q0 too

    load.faultCooldown = 0.01;
    stepSeconds(sim, 0.1);
    expect(sim.state.edges.get('Q0_1')!.breaker.state).toBe('TRIPPED');

    // Resetting Q0 while child edge is still TRIPPED succeeds and stops blackout timer
    const q0Reset = sim.resetBreaker('Q0_1', false);
    expect(q0Reset.ok).toBe(true);
    expect(sim.state.nodes.get('TR1')!.blackoutRemaining).toBe(6.0);

    // If Q0 is tripped and NOT reset for 6.0s -> TOTAL_BLACKOUT
    sim.state.edges.get('Q0_1')!.breaker.state = 'TRIPPED';
    stepSeconds(sim, 6.2);
    expect(sim.state.phase).toBe('GAME_OVER');
    expect(sim.state.gameOver?.reason).toBe('TOTAL_BLACKOUT');
  });

  it('refunds cable spool after 3s on removal', () => {
    const sim = new GridSimulation(17);
    sim.startGame();
    const load = sim.spawnLoadNode('BASIC', 15, 640, 360);
    const initialStock = sim.state.cableStockUnits;
    const conn = sim.connectNodes('BUS1', load.id, 16);
    const afterConnect = sim.state.cableStockUnits;
    expect(afterConnect).toBeLessThan(initialStock);

    sim.removeEdge(conn.edgeId!);
    expect(sim.state.cableStockUnits).toBe(afterConnect);
    stepSeconds(sim, 3.1);
    expect(sim.state.cableStockUnits).toBe(initialStock);
  });

  it('enforces downtime Game Over: 12s for CRITICAL_UPS, never for SOLAR_FV', () => {
    const sim = new GridSimulation(18);
    sim.startGame();
    const solar = sim.spawnLoadNode('SOLAR_FV', 15, 480, 360);
    const ups = sim.spawnLoadNode('CRITICAL_UPS', 20, 720, 360);

    stepSeconds(sim, 11.0);
    expect(sim.state.phase).toBe('PLAYING');
    expect(ups.downtimeRemaining!).toBeLessThan(1.5);
    expect(solar.downtimeRemaining).toBe(25); // solar does not tick down

    stepSeconds(sim, 1.5);
    expect(sim.state.phase).toBe('GAME_OVER');
    expect(sim.state.gameOver?.reason).toBe('LOAD_DOWNTIME');
  });

  it('ends shift at 75s with 3 distinct draft options and grants +150m spool on selection', () => {
    const sim = new GridSimulation(19);
    sim.startGame();
    // Connect a dummy load or keep board clear of downtime by removing unpowered loads?
    // Keep any spawned loads powered so we reach 75s cleanly:
    for (let i = 0; i < Math.round(75.5 / FIXED_DT); i++) {
      const evs = sim.step(FIXED_DT);
      for (const ev of evs) {
        if (ev.type === 'LOAD_SPAWNED') {
          sim.connectNodes('BUS1', ev.nodeId, 16);
        }
      }
      if (sim.state.phase === 'DRAFT') break;
    }

    expect(sim.state.phase).toBe('DRAFT');
    expect(sim.state.draftOptions.length).toBe(3);
    const types = new Set(sim.state.draftOptions.map((o) => o.type));
    expect(types.size).toBe(3);

    const stockBefore = sim.state.cableStockUnits;
    expect(sim.selectDraftOption(0)).toBe(true);
    expect(sim.state.phase).toBe('PLAYING');
    expect(sim.state.shift).toBe(2);
    expect(sim.state.cableStockUnits).toBe(stockBefore + 150);
  });
});
