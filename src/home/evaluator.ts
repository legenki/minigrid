import { routeCircuitWires } from './router';
import {
  ApplianceDef,
  CircuitDef,
  EvaluationResult,
  LevelDef,
  MODULE_SPECS,
  ScenarioResult,
} from './types';

export function countUsedSlots(circuits: CircuitDef[]): number {
  return circuits.reduce((sum, c) => sum + MODULE_SPECS[c.moduleType].slots, 0);
}

export function countUsedRiserLines(level: LevelDef, circuits: CircuitDef[]): number {
  const floorById = new Map<string, 1 | 2>();
  for (const a of level.appliances) floorById.set(a.id, a.floor);

  let count = 0;
  for (const c of circuits) {
    if (c.applianceIds.some((id) => floorById.get(id) === 2)) {
      count++;
    }
  }
  return count;
}

export function getCircuitAmps(level: LevelDef, circuit: CircuitDef): number {
  const ampsById = new Map<string, number>();
  for (const a of level.appliances) ampsById.set(a.id, a.amps);
  return circuit.applianceIds.reduce((s, id) => s + (ampsById.get(id) ?? 0), 0);
}

export function isRailPowered(
  rail: CircuitDef['rail'],
  km1On: boolean,
  km2On: boolean,
): boolean {
  if (rail === 'ALWAYS_ON') return true;
  if (rail === 'VACATION_OFF') return km2On;
  // MASTER_OFF is off when either KM1 or KM2 is off
  return km1On && km2On;
}

export function evaluateSolution(
  level: LevelDef,
  circuits: CircuitDef[],
): EvaluationResult {
  const appById = new Map<string, ApplianceDef>();
  for (const a of level.appliances) appById.set(a.id, a);

  const circuitByAppId = new Map<string, CircuitDef>();
  for (const c of circuits) {
    for (const aid of c.applianceIds) {
      circuitByAppId.set(aid, c);
    }
  }

  const usedSlots = countUsedSlots(circuits);
  const usedRiserLines = countUsedRiserLines(level, circuits);
  let totalCableMeters = 0;
  circuits.forEach((c, idx) => {
    totalCableMeters += routeCircuitWires(level, c, idx).lengthMeters;
  });

  const staticErrors: string[] = [];

  // 1. Check all appliances connected
  const unconnected = level.appliances.filter((a) => !circuitByAppId.has(a.id));
  if (unconnected.length > 0) {
    staticErrors.push(
      `Не подключены приборы: ${unconnected.map((a) => a.shortName).join(', ')}`,
    );
  }

  // 2. DIN slot limit
  if (usedSlots > level.maxDinSlots) {
    staticErrors.push(
      `Превышен размер щитка: занято ${usedSlots} слотов из ${level.maxDinSlots}.`,
    );
  }

  // 3. Riser shaft limit
  if (level.maxRiserLines !== null && usedRiserLines > level.maxRiserLines) {
    staticErrors.push(
      `Переполнена межэтажная шахта: ${usedRiserLines} линий при лимите ${level.maxRiserLines}.`,
    );
  }

  // 4. Max 16A protection rule for ordinary (non-heavy) appliances
  for (const c of circuits) {
    if (c.moduleType === 'MCB_25') {
      const nonHeavy = c.applianceIds
        .map((id) => appById.get(id))
        .filter((a): a is ApplianceDef => Boolean(a && !a.isHeavy));
      if (nonHeavy.length > 0) {
        staticErrors.push(
          `Линия #${c.index} (25A): обычные розетки/свет (${nonHeavy.map((a) => a.shortName).join(', ')}) нельзя защищать автоматом 25A (макс. 16A).`,
        );
      }
    }
  }

  // Run each scenario
  const scenarioResults: ScenarioResult[] = level.scenarios.map((sc) => {
    const km1On = sc.kind === 'PEAK_LOAD' || sc.kind === 'LEAKAGE_FAULT';
    const km2On = sc.kind !== 'VACATION_OFF';

    const trippedCircuitIds: string[] = [];
    const circuitAmps: Record<string, number> = {};
    const messages: string[] = [];
    const failedApplianceIds: string[] = [];

    // Compute amps & thermal trips on powered rails
    let totalPanelAmps = 0;
    for (const c of circuits) {
      const powered = isRailPowered(c.rail, km1On, km2On);
      const amps = powered ? getCircuitAmps(level, c) : 0;
      circuitAmps[c.id] = amps;
      const spec = MODULE_SPECS[c.moduleType];
      if (powered && amps > spec.amps) {
        trippedCircuitIds.push(c.id);
        messages.push(
          `Перегрузка линии #${c.index} (${spec.label}): ток ${amps}A > ${spec.amps}A — автомат выбило!`,
        );
      } else if (powered) {
        totalPanelAmps += amps;
      }
    }

    if (totalPanelAmps > level.mainBreakerAmps) {
      messages.push(
        `Превышен вводной автомат дома: ${totalPanelAmps}A > ${level.mainBreakerAmps}A.`,
      );
    }

    // Leakage fault trips RCBO on fault source circuit
    if (sc.kind === 'LEAKAGE_FAULT') {
      const leakSources = level.appliances.filter((a) => a.leakFaultSource);
      for (const src of leakSources) {
        const c = circuitByAppId.get(src.id);
        if (!c) {
          failedApplianceIds.push(src.id);
          messages.push(`${src.name} не подключён.`);
          continue;
        }
        const spec = MODULE_SPECS[c.moduleType];
        if (!spec.hasRcd) {
          failedApplianceIds.push(src.id);
          messages.push(
            `Опасность поражения током! На линии с «${src.name}» нет УЗО — утечка не отключена.`,
          );
        } else if (!trippedCircuitIds.includes(c.id)) {
          trippedCircuitIds.push(c.id);
        }
      }
    }

    const trippedSet = new Set(trippedCircuitIds);
    const poweredApplianceIds: string[] = [];
    for (const a of level.appliances) {
      const c = circuitByAppId.get(a.id);
      if (!c) continue;
      if (isRailPowered(c.rail, km1On, km2On) && !trippedSet.has(c.id)) {
        poweredApplianceIds.push(a.id);
      }
    }
    const poweredSet = new Set(poweredApplianceIds);

    // Scenario-specific assertions
    if (sc.kind === 'PEAK_LOAD') {
      for (const a of level.appliances) {
        if (!poweredSet.has(a.id)) {
          failedApplianceIds.push(a.id);
        }
        if (a.requiresRcd) {
          const c = circuitByAppId.get(a.id);
          if (c && !MODULE_SPECS[c.moduleType].hasRcd) {
            failedApplianceIds.push(a.id);
            messages.push(`Мокрая зона «${a.shortName}» 💧 требует дифавтомат УЗО 16A.`);
          }
        }
      }
      if (staticErrors.length > 0) {
        messages.push(...staticErrors);
      }
    } else if (sc.kind === 'MASTER_OFF') {
      for (const a of level.appliances) {
        const shouldBeOn = a.behavior === 'ALWAYS_ON' || a.behavior === 'VACATION_OFF';
        const isOn = poweredSet.has(a.id);
        if (shouldBeOn && !isOn) {
          failedApplianceIds.push(a.id);
          messages.push(`«${a.shortName}» должен остаться включённым при Мастер-OFF!`);
        } else if (!shouldBeOn && isOn) {
          failedApplianceIds.push(a.id);
          messages.push(`«${a.shortName}» должен отключаться при Мастер-OFF!`);
        }
      }
    } else if (sc.kind === 'VACATION_OFF') {
      for (const a of level.appliances) {
        const shouldBeOn = a.behavior === 'ALWAYS_ON';
        const isOn = poweredSet.has(a.id);
        if (shouldBeOn && !isOn) {
          failedApplianceIds.push(a.id);
          messages.push(`«${a.shortName}» должен работать даже в режиме «Отпуск»!`);
        } else if (!shouldBeOn && isOn) {
          failedApplianceIds.push(a.id);
          messages.push(`«${a.shortName}» должен отключаться в режиме «Отпуск»!`);
        }
      }
    } else if (sc.kind === 'LEAKAGE_FAULT') {
      for (const a of level.appliances) {
        if (a.mustSurviveLeak && !poweredSet.has(a.id)) {
          failedApplianceIds.push(a.id);
          messages.push(
            `«${a.shortName}» обесточился из-за утечки! Вынесите его на отдельную линию от аварийного УЗО.`,
          );
        }
      }
    }

    const uniqueFailed = Array.from(new Set(failedApplianceIds));
    const passed = messages.length === 0 && uniqueFailed.length === 0;
    if (passed) {
      messages.push('Все условия сценария выполнены.');
    }

    return {
      scenarioId: sc.id,
      title: sc.title,
      passed,
      messages,
      trippedCircuitIds,
      poweredApplianceIds,
      failedApplianceIds: uniqueFailed,
      circuitAmps,
      km1On,
      km2On,
    };
  });

  const allPassed =
    staticErrors.length === 0 && scenarioResults.every((r) => r.passed);

  return {
    allPassed,
    usedSlots,
    usedRiserLines,
    totalCableMeters,
    staticErrors,
    scenarioResults,
  };
}
