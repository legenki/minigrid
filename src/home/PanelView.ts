import { countUsedSlots, getCircuitAmps, isRailPowered } from './evaluator';
import {
  CircuitDef,
  LevelDef,
  MODULE_SPECS,
  ModuleType,
  RailType,
  ScenarioResult,
} from './types';

export interface PanelCallbacks {
  onAddCircuit: (rail: RailType, moduleType: ModuleType) => void;
  onSelectCircuit: (circuitId: string) => void;
  onHoverCircuit: (circuitId: string | null) => void;
  onDeleteCircuit: (circuitId: string) => void;
  onCycleModule: (circuitId: string) => void;
  onMoveRail: (circuitId: string) => void;
  onToggleKm1: () => void;
  onToggleKm2: () => void;
}

export interface PanelRenderState {
  level: LevelDef;
  circuits: CircuitDef[];
  selectedCircuitId: string | null;
  hoveredCircuitId: string | null;
  km1On: boolean;
  km2On: boolean;
  activeScenario: ScenarioResult | null;
}

const RAIL_META: Record<
  RailType,
  { title: string; badge: string; accent: string; desc: string }
> = {
  ALWAYS_ON: {
    title: 'НЕОТКЛЮЧАЕМАЯ ШИНА',
    badge: '🔒 ДО МАСТЕР-СВИТЧА',
    accent: '#34d399',
    desc: 'Работает всегда (даже при выключении KM1 и KM2)',
  },
  VACATION_OFF: {
    title: 'ШИНА «ОТПУСК» (KM2)',
    badge: '✈ ОСТАЁТСЯ ПРИ KM1',
    accent: '#38bdf8',
    desc: 'Остаётся при «Уходе», гаснет при «Отпуске»',
  },
  MASTER_OFF: {
    title: 'ОТКЛЮЧАЕМАЯ ШИНА (KM1)',
    badge: '⏻ МАСТЕР-ВЫКЛЮЧАТЕЛЬ',
    accent: '#f59e0b',
    desc: 'Обесточивается щелчком Мастер-выключателя KM1',
  },
};

export class PanelView {
  private readonly container: HTMLElement;
  private readonly cb: PanelCallbacks;

  constructor(container: HTMLElement, cb: PanelCallbacks) {
    this.container = container;
    this.cb = cb;
  }

  public render(st: PanelRenderState): void {
    const {
      level,
      circuits,
      selectedCircuitId,
      hoveredCircuitId,
      km1On,
      km2On,
      activeScenario,
    } = st;

    const effKm1 = activeScenario ? activeScenario.km1On : km1On;
    const effKm2 = activeScenario ? activeScenario.km2On : km2On;
    const trippedSet = new Set<string>(activeScenario?.trippedCircuitIds ?? []);
    const usedSlots = countUsedSlots(circuits);
    const hasVacation = level.availableRails.includes('VACATION_OFF');

    const switchesHtml = `
      <div class="din-switches">
        <span class="din-title">ЭЛЕКТРОЩИТОК · DIN-РЕЙКА (${usedSlots}/${level.maxDinSlots} слотов)</span>
        <div class="din-switch-group">
          <button id="btn-km1" type="button" class="km-switch ${effKm1 ? 'is-on' : 'is-off'}">
            <span class="km-dot"></span>
            KM1 МАСТЕР-СВИТЧ: <strong>${effKm1 ? 'ВКЛ' : 'ВЫКЛ'}</strong>
          </button>
          ${
            hasVacation
              ? `<button id="btn-km2" type="button" class="km-switch km2 ${effKm2 ? 'is-on' : 'is-off'}">
                  <span class="km-dot"></span>
                  KM2 ОТПУСК: <strong>${effKm2 ? 'ВКЛ' : 'ВЫКЛ'}</strong>
                </button>`
              : ''
          }
        </div>
      </div>
    `;

    const railsHtml = level.availableRails
      .map((rail) => {
        const meta = RAIL_META[rail];
        const railCircuits = circuits.filter((c) => c.rail === rail);
        const powered = isRailPowered(rail, effKm1, effKm2);

        const addButtons = level.availableModules
          .map((mType) => {
            const spec = MODULE_SPECS[mType];
            const fits = usedSlots + spec.slots <= level.maxDinSlots;
            return `<button type="button" class="add-mod-btn" data-add-rail="${rail}" data-add-mod="${mType}" ${fits ? '' : 'disabled'} title="Добавить ${spec.label} (${spec.slots} слот)">
              +${spec.shortLabel}
            </button>`;
          })
          .join('');

        const cardsHtml =
          railCircuits.length === 0
            ? `<div class="rail-empty">Добавьте автомат кнопкой выше, затем кликайте по приборам на плане</div>`
            : railCircuits
                .map((c) => {
                  const spec = MODULE_SPECS[c.moduleType];
                  const amps = getCircuitAmps(level, c);
                  const over = amps > spec.amps;
                  const tripped = trippedSet.has(c.id);
                  const isSel = c.id === selectedCircuitId;
                  const isHov = c.id === hoveredCircuitId;
                  const pct = Math.min(100, Math.round((amps / spec.amps) * 100));

                  return `
                    <div class="din-breaker ${spec.slots === 2 ? 'is-wide' : ''} ${isSel ? 'is-selected' : ''} ${isHov ? 'is-hovered' : ''} ${tripped ? 'is-tripped' : ''} ${!powered ? 'is-unpowered' : ''}"
                         data-circuit-id="${c.id}"
                         style="--wire-col:${c.color};">
                      <div class="brk-top">
                        <span class="brk-num" style="background:${c.color};">#${c.index}</span>
                        <span class="brk-slot-tag">${spec.slots}M</span>
                        <div class="brk-actions">
                          <button type="button" class="brk-icon-btn" data-move-id="${c.id}" title="Перенести на другую шину">⇄</button>
                          <button type="button" class="brk-icon-btn brk-del" data-del-id="${c.id}" title="Удалить автомат">×</button>
                        </div>
                      </div>

                      <div class="brk-body">
                        <button type="button" class="brk-mod-pill ${spec.hasRcd ? 'is-rcd' : ''}" data-cycle-id="${c.id}" title="Кликните для смены номинала">
                          ${spec.label}
                        </button>
                        <div class="brk-lever ${tripped || !powered ? 'is-down' : 'is-up'}">
                          <span>${tripped ? 'TRIP' : powered ? 'ON' : 'OFF'}</span>
                        </div>
                      </div>

                      <div class="brk-meter">
                        <div class="brk-meter-row">
                          <span class="${over ? 'txt-danger' : ''}">${amps}/${spec.amps}A</span>
                          <span class="txt-muted">${c.applianceIds.length} пр.</span>
                        </div>
                        <div class="brk-bar-track">
                          <div class="brk-bar-fill ${over || tripped ? 'is-danger' : ''}" style="width:${pct}%"></div>
                        </div>
                      </div>
                    </div>
                  `;
                })
                .join('');

        return `
          <div class="din-rail-zone ${powered ? 'is-live' : 'is-cut'}" style="--rail-accent:${meta.accent};">
            <div class="rail-header">
              <div class="rail-head-left">
                <span class="rail-dot"></span>
                <span class="rail-name">${meta.title}</span>
                <span class="rail-badge">${meta.badge}</span>
              </div>
              <div class="rail-add-group">${addButtons}</div>
            </div>
            <div class="din-track">${cardsHtml}</div>
          </div>
        `;
      })
      .join('');

    this.container.innerHTML = `
      ${switchesHtml}
      <div class="din-rails-grid cols-${level.availableRails.length}">${railsHtml}</div>
    `;

    // Bind events
    this.container.querySelector('#btn-km1')?.addEventListener('click', () => this.cb.onToggleKm1());
    this.container.querySelector('#btn-km2')?.addEventListener('click', () => this.cb.onToggleKm2());

    this.container.querySelectorAll<HTMLButtonElement>('[data-add-rail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const rail = btn.dataset.addRail as RailType;
        const mod = btn.dataset.addMod as ModuleType;
        this.cb.onAddCircuit(rail, mod);
      });
    });

    this.container.querySelectorAll<HTMLElement>('.din-breaker').forEach((card) => {
      const cid = card.dataset.circuitId!;
      card.addEventListener('click', (e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button')) return;
        this.cb.onSelectCircuit(cid);
      });
      card.addEventListener('mouseenter', () => this.cb.onHoverCircuit(cid));
      card.addEventListener('mouseleave', () => this.cb.onHoverCircuit(null));
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-del-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onDeleteCircuit(btn.dataset.delId!);
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-move-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onMoveRail(btn.dataset.moveId!);
      });
    });

    this.container.querySelectorAll<HTMLButtonElement>('[data-cycle-id]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.cb.onCycleModule(btn.dataset.cycleId!);
      });
    });
  }
}
