import {
  BLACKOUT_WINDOW_SEC,
  CABLE_RATINGS,
  CableRating,
  DraftOption,
  GridEdge,
  GridNode,
  SimState,
  UpgradeType,
} from './types';

const UPGRADE_CATALOG: Record<UpgradeType, DraftOption> = {
  SUB_PANEL_QR: {
    type: 'SUB_PANEL_QR',
    title: 'Распред. щит (QR)',
    subtitle: '+1 щит на 4 слота',
    description:
      'Позволяет строить каскад селективности и подключать цеха без тяжёлых линий до главной шины.',
  },
  FEEDER_UPGRADE: {
    type: 'FEEDER_UPGRADE',
    title: 'Усиление фидера',
    subtitle: '+2 улучшения кабеля',
    description:
      'Повышает сечение выбранного кабеля на 1 шаг (16→32→63→100 A) и поднимает его автомат.',
  },
  NEW_TRANSFORMER: {
    type: 'NEW_TRANSFORMER',
    title: 'Второй трансформатор 20 kV',
    subtitle: '+100 A + шина 4 слота',
    description:
      'Добавляет новый независимый узел питания с вводным автоматом Q0 и главной шиной.',
  },
  RECLOSER: {
    type: 'RECLOSER',
    title: 'Модуль АПВ (Recloser)',
    subtitle: '+1 авто-взвод (0.5с)',
    description:
      'Устанавливается на любой автомат и автоматически взводит его через 0.5с после устранения КЗ.',
  },
  SOFT_STARTER: {
    type: 'SOFT_STARTER',
    title: 'Устройство плавного пуска',
    subtitle: '+1 Soft-Starter (×1.3)',
    description:
      'Срезает пусковой ток моторов MCC на ветке с ×3 (45 A) до ×1.3 (19.5 A).',
  },
  CAPACITOR_BANK: {
    type: 'CAPACITOR_BANK',
    title: 'Конденсаторная установка',
    subtitle: '−20% тока на шине',
    description:
      'Компенсация реактивной мощности (Rifasamento): снижает суммарный ток выбранной шины на 20%.',
  },
};

export function getNextCableRating(current: CableRating): CableRating | null {
  const idx = CABLE_RATINGS.indexOf(current);
  if (idx < 0 || idx >= CABLE_RATINGS.length - 1) return null;
  return CABLE_RATINGS[idx + 1];
}

export function generateDraftOptions(state: SimState, rng: () => number): DraftOption[] {
  let transformerCount = 0;
  let totalCap = 0;
  let totalLoad = 0;
  let freeSlots = 0;
  let hasUncappedBus = false;
  let hasMccWithoutSoft = false;

  for (const node of state.nodes.values()) {
    if (node.kind === 'TRANSFORMER') {
      transformerCount++;
      totalCap += node.maxCurrent ?? 100;
      totalLoad += node.currentLoad ?? 0;
    } else if (node.kind === 'BUSBAR' || node.kind === 'SUB_PANEL_QR') {
      freeSlots += Math.max(0, (node.maxSlots ?? 4) - node.childEdgeIds.length);
      if (!node.hasCapacitorBank) {
        hasUncappedBus = true;
      }
    } else if (node.kind === 'LOAD' && node.loadType === 'MOTOR_MCC') {
      const parentEdge = node.parentEdgeId ? state.edges.get(node.parentEdgeId) : null;
      if (!parentEdge?.hasSoftStarter) {
        hasMccWithoutSoft = true;
      }
    }
  }

  const eligible: UpgradeType[] = ['SUB_PANEL_QR', 'FEEDER_UPGRADE', 'RECLOSER', 'SOFT_STARTER'];
  if (transformerCount < 3) eligible.push('NEW_TRANSFORMER');
  if (hasUncappedBus) eligible.push('CAPACITOR_BANK');

  const picked: UpgradeType[] = [];
  const addUnique = (t: UpgradeType) => {
    if (eligible.includes(t) && !picked.includes(t) && picked.length < 3) {
      picked.push(t);
    }
  };

  // Smart survival guarantees
  if (totalCap > 0 && totalLoad / totalCap > 0.7) {
    if (eligible.includes('NEW_TRANSFORMER') && rng() < 0.65) {
      addUnique('NEW_TRANSFORMER');
    } else if (eligible.includes('CAPACITOR_BANK')) {
      addUnique('CAPACITOR_BANK');
    }
  }
  if (freeSlots <= 2) {
    addUnique('SUB_PANEL_QR');
  }
  if (hasMccWithoutSoft && rng() < 0.55) {
    addUnique('SOFT_STARTER');
  }

  // Fill remaining slots randomly without duplicates
  const pool = eligible.filter((t) => !picked.includes(t));
  while (picked.length < 3 && pool.length > 0) {
    const idx = Math.floor(rng() * pool.length);
    const [choice] = pool.splice(idx, 1);
    picked.push(choice);
  }

  return picked.map((t) => ({ ...UPGRADE_CATALOG[t] }));
}

export function applyUpgradeChoice(state: SimState, type: UpgradeType): void {
  switch (type) {
    case 'SUB_PANEL_QR':
      state.inventory.subPanelQR += 1;
      break;
    case 'FEEDER_UPGRADE':
      state.inventory.feederUpgrade += 2;
      break;
    case 'RECLOSER':
      state.inventory.recloser += 1;
      break;
    case 'SOFT_STARTER':
      state.inventory.softStarter += 1;
      break;
    case 'CAPACITOR_BANK':
      state.inventory.capacitorBank += 1;
      break;
    case 'NEW_TRANSFORMER': {
      let existingTr = 0;
      for (const n of state.nodes.values()) {
        if (n.kind === 'TRANSFORMER') existingTr++;
      }
      if (existingTr >= 3) break;

      const trIndex = existingTr + 1;
      const x = trIndex === 2 ? 264 : 1016;
      const trId = `TR${trIndex}`;
      const busId = `BUS${trIndex}`;
      const q0Id = `Q0_${trIndex}`;

      const trNode: GridNode = {
        id: trId,
        kind: 'TRANSFORMER',
        label: `TR-${trIndex}`,
        x,
        y: 72,
        parentEdgeId: null,
        childEdgeIds: [q0Id],
        maxCurrent: 100,
        currentLoad: 0,
        blackoutRemaining: BLACKOUT_WINDOW_SEC,
      };

      const busNode: GridNode = {
        id: busId,
        kind: 'BUSBAR',
        label: `Шина ${trIndex}`,
        x,
        y: 144,
        parentEdgeId: q0Id,
        childEdgeIds: [],
        maxSlots: 4,
        isPowered: true,
      };

      const q0Edge: GridEdge = {
        id: q0Id,
        fromNodeId: trId,
        toNodeId: busId,
        fromSlotIndex: 0,
        isMainFeeder: true,
        cableRating: 100,
        lengthPx: 64,
        cableCostUnits: 0,
        temperature: 0,
        currentFlow: 0,
        routePoints: [
          { x, y: 92 },
          { x, y: 136 },
        ],
        breakerPos: { x, y: 114 },
        breaker: {
          rating: 100,
          state: 'ON',
          thermalBuffer: 0,
          hasRecloser: false,
          recloserTimer: 0,
          trippedByFault: false,
        },
      };

      state.nodes.set(trId, trNode);
      state.nodes.set(busId, busNode);
      state.edges.set(q0Id, q0Edge);
      break;
    }
  }
}
