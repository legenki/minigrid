import { describe, expect, it } from 'vitest';
import { evaluateSolution } from '../src/home/evaluator';
import { LEVELS } from '../src/home/levels';
import { CircuitDef } from '../src/home/types';

function mk(
  index: number,
  rail: CircuitDef['rail'],
  moduleType: CircuitDef['moduleType'],
  applianceIds: string[],
): CircuitDef {
  return {
    id: `C${index}`,
    index,
    rail,
    moduleType,
    color: '#38bdf8',
    applianceIds,
  };
}

describe('DOM // TRIP — 5-level solvability & rules', () => {
  it('Level 1 (Studio) passes with 3 DIN slots and rejects wrong Master-OFF rail', () => {
    const lvl = LEVELS[0];
    const valid = [
      mk(1, 'ALWAYS_ON', 'MCB_10', ['wifi', 'fridge']),
      mk(2, 'MASTER_OFF', 'MCB_16', ['kettle', 'living_sockets']),
      mk(3, 'MASTER_OFF', 'MCB_10', ['living_light', 'bath_light']),
    ];
    const res = evaluateSolution(lvl, valid);
    expect(res.allPassed).toBe(true);
    expect(res.usedSlots).toBe(3);
    expect(res.totalCableMeters).toBeGreaterThan(0);

    // Put fridge on MASTER_OFF -> fails MASTER_OFF
    const bad = [
      mk(1, 'ALWAYS_ON', 'MCB_10', ['wifi']),
      mk(2, 'MASTER_OFF', 'MCB_16', ['kettle', 'fridge']),
      mk(3, 'MASTER_OFF', 'MCB_16', ['living_sockets', 'living_light', 'bath_light']),
    ];
    const badRes = evaluateSolution(lvl, bad);
    expect(badRes.allPassed).toBe(false);
    expect(badRes.scenarioResults.find((s) => s.scenarioId === 'master')?.passed).toBe(false);
  });

  it('Level 2 (Euro-2br) passes exact 4-slot bin-packing and trips on overload', () => {
    const lvl = LEVELS[1];
    const valid = [
      mk(1, 'ALWAYS_ON', 'MCB_10', ['wifi', 'fridge', 'aquarium']), // 9A
      mk(2, 'MASTER_OFF', 'MCB_16', ['oven']), // 14A
      mk(3, 'MASTER_OFF', 'MCB_16', ['kitchen_soc', 'all_lights']), // 15A
      mk(4, 'MASTER_OFF', 'MCB_16', ['ac_bedroom', 'office_pc']), // 15A
    ];
    const res = evaluateSolution(lvl, valid);
    expect(res.allPassed).toBe(true);
    expect(res.usedSlots).toBe(4);

    // Overload 16A breaker (14 + 11 = 25A) -> trips C2
    const overloaded = [
      mk(1, 'ALWAYS_ON', 'MCB_10', ['wifi', 'fridge', 'aquarium']),
      mk(2, 'MASTER_OFF', 'MCB_16', ['oven', 'kitchen_soc']),
      mk(3, 'MASTER_OFF', 'MCB_16', ['ac_bedroom', 'office_pc', 'all_lights']),
    ];
    const ovRes = evaluateSolution(lvl, overloaded);
    expect(ovRes.allPassed).toBe(false);
    expect(ovRes.scenarioResults[0].trippedCircuitIds).toContain('C2');
  });

  it('Level 3 (Wet Zones & RCD) passes and enforces RCD + leakage isolation', () => {
    const lvl = LEVELS[2];
    const valid = [
      mk(1, 'ALWAYS_ON', 'MCB_10', ['wifi', 'fridge']), // 5A (1 slot)
      mk(2, 'ALWAYS_ON', 'RCBO_16', ['bath_floor']), // 5A (2 slots)
      mk(3, 'MASTER_OFF', 'RCBO_16', ['washer', 'dishwasher']), // 15A (2 slots)
      mk(4, 'MASTER_OFF', 'MCB_16', ['living_soc', 'all_lights']), // 13A (1 slot)
    ];
    const res = evaluateSolution(lvl, valid);
    expect(res.allPassed).toBe(true);
    expect(res.usedSlots).toBe(6);

    // Putting washer on plain MCB_16 fails LEAKAGE_FAULT
    const noRcd = [
      mk(1, 'ALWAYS_ON', 'MCB_10', ['wifi', 'fridge']),
      mk(2, 'ALWAYS_ON', 'RCBO_16', ['bath_floor']),
      mk(3, 'MASTER_OFF', 'MCB_16', ['washer', 'dishwasher']),
      mk(4, 'MASTER_OFF', 'MCB_16', ['living_soc', 'all_lights']),
    ];
    expect(
      evaluateSolution(lvl, noRcd).scenarioResults.find((s) => s.scenarioId === 'leak')?.passed,
    ).toBe(false);

    // Sharing RCBO between leaking washer and fridge fails leakage isolation
    const sharedLeak = [
      mk(1, 'ALWAYS_ON', 'MCB_10', ['wifi']),
      mk(2, 'ALWAYS_ON', 'RCBO_16', ['bath_floor', 'washer', 'fridge']),
      mk(3, 'MASTER_OFF', 'RCBO_16', ['dishwasher']),
      mk(4, 'MASTER_OFF', 'MCB_16', ['living_soc', 'all_lights']),
    ];
    expect(
      evaluateSolution(lvl, sharedLeak).scenarioResults.find((s) => s.scenarioId === 'leak')
        ?.passed,
    ).toBe(false);
  });

  it('Level 4 (2-Floor Townhouse) passes with 7 slots & 3 riser lines, rejects non-heavy on 25A and >3 risers', () => {
    const lvl = LEVELS[3];
    const valid = [
      mk(1, 'ALWAYS_ON', 'MCB_10', ['wifi', 'fridge']), // 5A, 1F
      mk(2, 'ALWAYS_ON', 'MCB_16', ['bed_2f', 'kids_2f']), // 13A, riser #1
      mk(3, 'ALWAYS_ON', 'MCB_10', ['study_2f']), // 7A, riser #2
      mk(4, 'MASTER_OFF', 'MCB_25', ['kitchen_stove']), // 20A heavy
      mk(5, 'MASTER_OFF', 'MCB_16', ['living_1f', 'hall_light']), // 11A
      mk(6, 'MASTER_OFF', 'RCBO_16', ['washer_1f', 'bath_2f_heat']), // 14A, riser #3
    ];
    const res = evaluateSolution(lvl, valid);
    expect(res.allPassed).toBe(true);
    expect(res.usedSlots).toBe(7);
    expect(res.usedRiserLines).toBe(3);

    // Putting ordinary 2F rooms on MCB_25 -> static error
    const bad25 = [
      mk(1, 'ALWAYS_ON', 'MCB_10', ['wifi', 'fridge']),
      mk(2, 'ALWAYS_ON', 'MCB_25', ['bed_2f', 'kids_2f', 'study_2f']),
      mk(3, 'MASTER_OFF', 'MCB_25', ['kitchen_stove']),
      mk(4, 'MASTER_OFF', 'MCB_16', ['living_1f', 'hall_light']),
      mk(5, 'MASTER_OFF', 'RCBO_16', ['washer_1f', 'bath_2f_heat']),
    ];
    const bad25Res = evaluateSolution(lvl, bad25);
    expect(bad25Res.allPassed).toBe(false);
    expect(bad25Res.staticErrors.some((e) => e.includes('25A'))).toBe(true);

    // 4 separate lines to 2nd floor -> exceeds maxRiserLines (3)
    const tooManyRisers = [
      mk(1, 'ALWAYS_ON', 'MCB_16', ['wifi', 'fridge', 'bed_2f']),
      mk(2, 'ALWAYS_ON', 'MCB_10', ['kids_2f']),
      mk(3, 'ALWAYS_ON', 'MCB_10', ['study_2f']),
      mk(4, 'MASTER_OFF', 'MCB_25', ['kitchen_stove']),
      mk(5, 'MASTER_OFF', 'MCB_16', ['living_1f', 'hall_light']),
      mk(6, 'MASTER_OFF', 'RCBO_16', ['washer_1f', 'bath_2f_heat']),
    ];
    const riserRes = evaluateSolution(lvl, tooManyRisers);
    expect(riserRes.allPassed).toBe(false);
    expect(riserRes.usedRiserLines).toBe(4);
    expect(riserRes.staticErrors.some((e) => e.includes('шахта'))).toBe(true);
  });

  it('Level 5 (Smart Cottage) passes 3-rail KM1/KM2 with 8 slots & 2 riser lines', () => {
    const lvl = LEVELS[4];
    const valid = [
      mk(1, 'ALWAYS_ON', 'MCB_16', ['wifi_cam', 'fridge', 'boiler_pump']), // 14A, 1 slot
      mk(2, 'VACATION_OFF', 'RCBO_16', ['water_heater', 'bath_2f_floor']), // 15A, 2 slots, riser #1
      mk(3, 'VACATION_OFF', 'MCB_16', ['master_2f', 'guest_2f']), // 15A, 1 slot, riser #2
      mk(4, 'MASTER_OFF', 'MCB_25', ['induction']), // 22A, 1 slot
      mk(5, 'MASTER_OFF', 'RCBO_16', ['dishwasher']), // 9A, 2 slots
      mk(6, 'MASTER_OFF', 'MCB_16', ['living_tv', 'lights_1f']), // 13A, 1 slot
    ];
    const res = evaluateSolution(lvl, valid);
    expect(res.allPassed).toBe(true);
    expect(res.usedSlots).toBe(8);
    expect(res.usedRiserLines).toBe(2);

    // Moving master_2f + guest_2f onto ALWAYS_ON fails VACATION_OFF scenario
    const wrongVacation = valid.map((c) =>
      c.id === 'C3' ? { ...c, rail: 'ALWAYS_ON' as const } : c,
    );
    const wvRes = evaluateSolution(lvl, wrongVacation);
    expect(wvRes.allPassed).toBe(false);
    expect(wvRes.scenarioResults.find((s) => s.scenarioId === 'vacation')?.passed).toBe(false);
  });
});
