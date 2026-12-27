import './home.css';
import { SynthAudio } from '../audio/SynthAudio';
import {
  countUsedRiserLines,
  countUsedSlots,
  evaluateSolution,
} from './evaluator';
import { FloorPlanView } from './FloorPlanView';
import { LEVELS } from './levels';
import { PanelView } from './PanelView';
import { routeCircuitWires } from './router';
import {
  CIRCUIT_COLORS,
  CircuitDef,
  EvaluationResult,
  LevelDef,
  MODULE_SPECS,
  ModuleType,
  RailType,
  ScenarioResult,
} from './types';

const STORAGE_KEY = 'dom_trip_completed_levels';

class HomeApp {
  private readonly root: HTMLElement;
  private readonly audio = new SynthAudio();

  private levelIdx = 0;
  private completedLevels = new Set<number>();
  private circuits: CircuitDef[] = [];
  private nextCircuitSeq = 1;
  private selectedCircuitId: string | null = null;
  private hoveredCircuitId: string | null = null;

  private km1On = true;
  private km2On = true;
  private showHint = false;

  private lastEval: EvaluationResult | null = null;
  private activeScenarioIdx: number | null = null;
  private playbackTimer: number | null = null;

  private headerEl!: HTMLElement;
  private floorContainer!: HTMLElement;
  private toastEl!: HTMLElement;
  private sidebarEl!: HTMLElement;
  private panelEl!: HTMLElement;

  private floorView!: FloorPlanView;
  private panelView!: PanelView;

  constructor(root: HTMLElement) {
    this.root = root;
    this.loadProgress();
    this.buildShell();
    this.loadLevel(0);
    this.bindKeys();
  }

  private loadProgress(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw) as number[];
        arr.forEach((n) => this.completedLevels.add(n));
      }
    } catch {
      // ignore storage errors
    }
  }

  private saveProgress(): void {
    try {
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(Array.from(this.completedLevels)),
      );
    } catch {
      // ignore
    }
  }

  private get level(): LevelDef {
    return LEVELS[this.levelIdx];
  }

  private buildShell(): void {
    this.root.innerHTML = `
      <header id="home-header" class="home-header"></header>
      <main class="home-workspace">
        <section class="floorplan-wrap">
          <div id="floorplan-container" style="width:100%;height:100%;display:flex;align-items:center;justify-content:center;"></div>
          <div id="active-wire-toast" class="active-wire-toast"></div>
        </section>
        <aside id="mission-sidebar" class="mission-sidebar"></aside>
      </main>
      <section id="panel-dock" class="panel-dock"></section>
    `;

    this.headerEl = this.root.querySelector('#home-header')!;
    this.floorContainer = this.root.querySelector('#floorplan-container')!;
    this.toastEl = this.root.querySelector('#active-wire-toast')!;
    this.sidebarEl = this.root.querySelector('#mission-sidebar')!;
    this.panelEl = this.root.querySelector('#panel-dock')!;

    this.floorView = new FloorPlanView(
      this.floorContainer,
      (appId) => this.handleApplianceClick(appId),
      (cid) => {
        if (this.hoveredCircuitId !== cid) {
          this.hoveredCircuitId = cid;
          this.renderAll();
        }
      },
    );

    this.panelView = new PanelView(this.panelEl, {
      onAddCircuit: (rail, mod) => this.addCircuit(rail, mod),
      onSelectCircuit: (cid) => {
        this.audio.unlock();
        this.selectedCircuitId = cid;
        this.audio.playRatingTick();
        this.renderAll();
      },
      onHoverCircuit: (cid) => {
        if (this.hoveredCircuitId !== cid) {
          this.hoveredCircuitId = cid;
          this.renderAll();
        }
      },
      onDeleteCircuit: (cid) => this.deleteCircuit(cid),
      onCycleModule: (cid) => this.cycleCircuitModule(cid),
      onMoveRail: (cid) => this.moveCircuitRail(cid),
      onToggleKm1: () => {
        this.audio.unlock();
        this.clearTestPreview();
        this.km1On = !this.km1On;
        this.audio.playTripCascade(1);
        this.renderAll();
      },
      onToggleKm2: () => {
        this.audio.unlock();
        this.clearTestPreview();
        this.km2On = !this.km2On;
        this.audio.playTripCascade(1);
        this.renderAll();
      },
    });
  }

  private bindKeys(): void {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'm' || e.key === 'M' || e.key === 'ь' || e.key === 'Ь') {
        this.audio.unlock();
        this.audio.setMuted(!this.audio.isMuted());
        this.renderHeader();
      }
    });
  }

  private clearTestPreview(): void {
    if (this.playbackTimer !== null) {
      window.clearTimeout(this.playbackTimer);
      this.playbackTimer = null;
    }
    this.activeScenarioIdx = null;
    this.lastEval = null;
  }

  private loadLevel(idx: number): void {
    this.clearTestPreview();
    this.levelIdx = Math.max(0, Math.min(LEVELS.length - 1, idx));
    this.circuits = [];
    this.nextCircuitSeq = 1;
    this.km1On = true;
    this.km2On = true;
    this.showHint = false;

    // Seed two starter circuits so player can click appliances immediately
    const c1 = this.createCircuit('ALWAYS_ON', 'MCB_16');
    this.createCircuit('MASTER_OFF', 'MCB_16');
    this.selectedCircuitId = c1.id;
    this.renderAll();
  }

  private reindexCircuits(): void {
    this.circuits.forEach((c, i) => {
      c.index = i + 1;
      c.color = CIRCUIT_COLORS[i % CIRCUIT_COLORS.length];
    });
  }

  private createCircuit(rail: RailType, moduleType: ModuleType): CircuitDef {
    const idx = this.circuits.length;
    const circuit: CircuitDef = {
      id: `C${this.nextCircuitSeq++}`,
      index: idx + 1,
      rail,
      moduleType,
      color: CIRCUIT_COLORS[idx % CIRCUIT_COLORS.length],
      applianceIds: [],
    };
    this.circuits.push(circuit);
    return circuit;
  }

  private addCircuit(rail: RailType, moduleType: ModuleType): void {
    this.audio.unlock();
    this.clearTestPreview();
    const spec = MODULE_SPECS[moduleType];
    if (countUsedSlots(this.circuits) + spec.slots > this.level.maxDinSlots) {
      return;
    }
    const created = this.createCircuit(rail, moduleType);
    this.selectedCircuitId = created.id;
    this.audio.playCableConnect();
    this.renderAll();
  }

  private deleteCircuit(cid: string): void {
    this.audio.unlock();
    this.clearTestPreview();
    this.circuits = this.circuits.filter((c) => c.id !== cid);
    this.reindexCircuits();
    if (this.selectedCircuitId === cid) {
      this.selectedCircuitId = this.circuits[0]?.id ?? null;
    }
    this.audio.playCableRemove();
    this.renderAll();
  }

  private cycleCircuitModule(cid: string): void {
    this.audio.unlock();
    this.clearTestPreview();
    const c = this.circuits.find((x) => x.id === cid);
    if (!c) return;
    const avail = this.level.availableModules;
    const curIdx = avail.indexOf(c.moduleType);
    const otherSlots = countUsedSlots(this.circuits) - MODULE_SPECS[c.moduleType].slots;

    for (let step = 1; step <= avail.length; step++) {
      const nextMod = avail[(curIdx + step) % avail.length];
      if (otherSlots + MODULE_SPECS[nextMod].slots <= this.level.maxDinSlots) {
        c.moduleType = nextMod;
        this.audio.playRatingTick();
        this.renderAll();
        return;
      }
    }
  }

  private moveCircuitRail(cid: string): void {
    this.audio.unlock();
    this.clearTestPreview();
    const c = this.circuits.find((x) => x.id === cid);
    if (!c) return;
    const rails = this.level.availableRails;
    const nextIdx = (rails.indexOf(c.rail) + 1) % rails.length;
    c.rail = rails[nextIdx];
    this.audio.playRatingTick();
    this.renderAll();
  }

  private handleApplianceClick(appId: string): void {
    this.audio.unlock();
    this.clearTestPreview();
    if (!this.selectedCircuitId) {
      if (this.circuits.length > 0) {
        this.selectedCircuitId = this.circuits[0].id;
      } else {
        return;
      }
    }
    const targetCircuit = this.circuits.find((c) => c.id === this.selectedCircuitId);
    if (!targetCircuit) return;

    const alreadyInTarget = targetCircuit.applianceIds.includes(appId);
    // Remove from any circuit first
    for (const c of this.circuits) {
      c.applianceIds = c.applianceIds.filter((id) => id !== appId);
    }
    if (!alreadyInTarget) {
      targetCircuit.applianceIds.push(appId);
      this.audio.playCableConnect();
    } else {
      this.audio.playCableRemove();
    }
    this.renderAll();
  }

  private runAnimatedTests(): void {
    this.audio.unlock();
    this.clearTestPreview();

    const result = evaluateSolution(this.level, this.circuits);
    this.lastEval = result;
    this.activeScenarioIdx = 0;

    const stepScenario = (idx: number) => {
      if (!this.lastEval) return;
      this.activeScenarioIdx = idx;
      const sc = this.lastEval.scenarioResults[idx];

      if (sc) {
        if (sc.trippedCircuitIds.length > 0) {
          this.audio.playShortCircuitArc();
          this.audio.playTripCascade(sc.trippedCircuitIds.length);
        } else if (sc.passed) {
          this.audio.playBreakerReset();
        } else {
          this.audio.playTripCascade(2);
        }
      }

      this.renderAll();

      if (idx + 1 < this.lastEval.scenarioResults.length) {
        this.playbackTimer = window.setTimeout(() => stepScenario(idx + 1), 950);
      } else {
        this.playbackTimer = null;
        if (this.lastEval.allPassed) {
          this.completedLevels.add(this.level.id);
          this.saveProgress();
          this.audio.playShiftComplete();
          this.renderAll();
        }
      }
    };

    stepScenario(0);
  }

  private getActiveScenario(): ScenarioResult | null {
    if (!this.lastEval || this.activeScenarioIdx === null) return null;
    return this.lastEval.scenarioResults[this.activeScenarioIdx] ?? null;
  }

  private renderAll(): void {
    this.renderHeader();
    this.renderFloorPlan();
    this.renderSidebar();
    this.renderPanel();
  }

  private renderHeader(): void {
    const usedSlots = countUsedSlots(this.circuits);
    const slotsOver = usedSlots > this.level.maxDinSlots;
    const usedRiser = countUsedRiserLines(this.level, this.circuits);
    const riserOver =
      this.level.maxRiserLines !== null && usedRiser > this.level.maxRiserLines;

    let totalMeters = 0;
    this.circuits.forEach((c, idx) => {
      totalMeters += routeCircuitWires(this.level, c, idx).lengthMeters;
    });

    const tabsHtml = LEVELS.map((lvl, idx) => {
      const active = idx === this.levelIdx;
      const done = this.completedLevels.has(lvl.id);
      return `<button type="button" class="lvl-btn ${active ? 'is-active' : ''} ${done ? 'is-done' : ''}" data-lvl-idx="${idx}">
        0${lvl.id}${done ? ' ✓' : ''}
      </button>`;
    }).join('');

    this.headerEl.innerHTML = `
      <div class="home-brand">
        <span class="brand-tag">230V / DIN</span>
        <span>DOM // TRIP</span>
        <div class="level-tabs">${tabsHtml}</div>
      </div>
      <div class="header-metrics">
        <span class="metric-pill ${slotsOver ? 'is-over' : ''}">
          DIN-СЛОТЫ: <strong>${usedSlots}/${this.level.maxDinSlots}</strong>
        </span>
        ${
          this.level.maxRiserLines !== null
            ? `<span class="metric-pill ${riserOver ? 'is-over' : ''}">
                ШАХТА 2Э: <strong>${usedRiser}/${this.level.maxRiserLines}</strong>
              </span>`
            : ''
        }
        <span class="metric-pill">КАБЕЛЬ: <strong>${totalMeters}м</strong></span>
        <button id="btn-mute-home" type="button" class="hdr-btn">
          ${this.audio.isMuted() ? 'БЕЗ ЗВУКА' : 'ЗВУК'}
        </button>
        <a href="/classic.html" class="hdr-btn">GRID // TRIP ↗</a>
      </div>
    `;

    this.headerEl.querySelectorAll<HTMLButtonElement>('[data-lvl-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.loadLevel(Number(btn.dataset.lvlIdx));
      });
    });

    this.headerEl.querySelector('#btn-mute-home')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.setMuted(!this.audio.isMuted());
      this.renderHeader();
    });
  }

  private renderFloorPlan(): void {
    const activeSc = this.getActiveScenario();
    const scDef = activeSc
      ? this.level.scenarios.find((s) => s.id === activeSc.scenarioId)
      : null;

    this.floorView.render({
      level: this.level,
      circuits: this.circuits,
      selectedCircuitId: this.selectedCircuitId,
      hoveredCircuitId: this.hoveredCircuitId,
      km1On: this.km1On,
      km2On: this.km2On,
      activeScenario: activeSc,
      leakageActive: scDef?.kind === 'LEAKAGE_FAULT',
    });

    const sel = this.circuits.find((c) => c.id === this.selectedCircuitId);
    if (activeSc) {
      this.toastEl.textContent = `ТЕСТ: ${activeSc.title} — ${activeSc.passed ? 'ПРОЙДЕН ✓' : 'ОШИБКА ✕'}`;
    } else if (sel) {
      const spec = MODULE_SPECS[sel.moduleType];
      this.toastEl.textContent = `Активна линия #${sel.index} (${spec.label}) — кликайте по приборам на плане для подключения`;
    } else {
      this.toastEl.textContent = 'Добавьте автомат на DIN-рейку внизу и выберите его';
    }
  }

  private renderSidebar(): void {
    const evalRes = this.lastEval;
    const scenariosHtml = this.level.scenarios
      .map((sc, idx) => {
        const res = evalRes?.scenarioResults[idx] ?? null;
        const isActive = this.activeScenarioIdx === idx;
        const cls = res
          ? res.passed
            ? 'is-pass'
            : 'is-fail'
          : '';
        const statusIcon = res ? (res.passed ? '✓' : '✕') : `${idx + 1}`;
        const msgsHtml = res
          ? `<ul class="sc-msgs ${res.passed ? 'is-ok' : ''}">
              ${res.messages.map((m) => `<li>${m}</li>`).join('')}
            </ul>`
          : '';

        return `
          <button type="button" class="scenario-card ${cls} ${isActive ? 'is-active' : ''}" data-sc-idx="${idx}">
            <div class="sc-head">
              <span>${sc.title}</span>
              <span>${statusIcon}</span>
            </div>
            <div class="sc-desc">${sc.description}</div>
            ${msgsHtml}
          </button>
        `;
      })
      .join('');

    const victoryHtml = evalRes?.allPassed
      ? `
        <div class="victory-banner">
          <div class="victory-title">✓ ОБЪЕКТ СДАН БЕЗ ЗАМЕЧАНИЙ!</div>
          <div style="font-size:11px;color:#cbdcf0;">
            Щиток: ${evalRes.usedSlots}/${this.level.maxDinSlots} сл. · Кабель: ${evalRes.totalCableMeters}м
          </div>
          ${
            this.levelIdx + 1 < LEVELS.length
              ? `<button id="btn-next-level" type="button" class="next-lvl-btn">СЛЕДУЮЩИЙ УРОВЕНЬ →</button>`
              : `<div style="font-size:11.5px;color:var(--amber);font-weight:700;">Все 5 уровней прототипа пройдены!</div>`
          }
        </div>
      `
      : '';

    this.sidebarEl.innerHTML = `
      <div>
        <h2 class="mission-title">${this.level.title}</h2>
        <div class="mission-sub">${this.level.subtitle}</div>
      </div>
      <p class="mission-brief">${this.level.brief}</p>
      <div class="legend-row">
        <span class="legend-chip">🔒 Неоткл.</span>
        ${this.level.availableRails.includes('VACATION_OFF') ? '<span class="legend-chip">✈ Отпуск</span>' : ''}
        <span class="legend-chip">💧 УЗО</span>
        <span class="legend-chip">⚡ Сила 25A</span>
      </div>
      <button id="btn-run-test" type="button" class="run-test-btn">▶ ПРОВЕРИТЬ СХЕМУ</button>
      <div class="sidebar-tools">
        <button id="btn-hint" type="button" class="hdr-btn">💡 ПОДСКАЗКА</button>
        <button id="btn-reset" type="button" class="hdr-btn">↺ СБРОС</button>
      </div>
      ${this.showHint ? `<div class="hint-box">${this.level.hint}</div>` : ''}
      ${victoryHtml}
      <div class="scenarios-list">${scenariosHtml}</div>
    `;

    this.sidebarEl.querySelector('#btn-run-test')?.addEventListener('click', () => {
      this.runAnimatedTests();
    });
    this.sidebarEl.querySelector('#btn-hint')?.addEventListener('click', () => {
      this.showHint = !this.showHint;
      this.renderSidebar();
    });
    this.sidebarEl.querySelector('#btn-reset')?.addEventListener('click', () => {
      this.audio.unlock();
      this.loadLevel(this.levelIdx);
    });
    this.sidebarEl.querySelector('#btn-next-level')?.addEventListener('click', () => {
      this.audio.unlock();
      this.loadLevel(this.levelIdx + 1);
    });
    this.sidebarEl.querySelectorAll<HTMLButtonElement>('[data-sc-idx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!this.lastEval) return;
        this.activeScenarioIdx = Number(btn.dataset.scIdx);
        this.renderAll();
      });
    });
  }

  private renderPanel(): void {
    this.panelView.render({
      level: this.level,
      circuits: this.circuits,
      selectedCircuitId: this.selectedCircuitId,
      hoveredCircuitId: this.hoveredCircuitId,
      km1On: this.km1On,
      km2On: this.km2On,
      activeScenario: this.getActiveScenario(),
    });
  }
}

const root = document.getElementById('home-app');
if (root) {
  new HomeApp(root);
}
