import { CableRating, DraftOption, GameOverReason, SHIFT_DURATION_SEC, SimState } from '../sim/types';
import { SCENE_THEMES, SceneVariant } from './themes';

export type ActiveTool =
  | null
  | 'SUB_PANEL_QR'
  | 'FEEDER_UPGRADE'
  | 'RECLOSER'
  | 'SOFT_STARTER'
  | 'CAPACITOR_BANK';

export interface HudCallbacks {
  onStartGame: () => void;
  onRestart: () => void;
  onTogglePause: () => void;
  onSetSpeed: (speed: 1 | 2) => void;
  onToggleMute: () => void;
  onSetCableGauge: (rating: 16 | 32) => void;
  onSelectTool: (tool: ActiveTool) => void;
  onSelectDraft: (index: number) => void;
  onSetSceneVariant: (variant: SceneVariant) => void;
}

export class HUD {
  private readonly root: HTMLElement;
  private readonly cb: HudCallbacks;

  private topBar!: HTMLElement;
  private shiftValEl!: HTMLElement;
  private shiftTimeEl!: HTMLElement;
  private shiftFillEl!: HTMLElement;
  private spoolEl!: HTMLElement;
  private refundEl!: HTMLElement;
  private pauseBtn!: HTMLButtonElement;
  private speed1Btn!: HTMLButtonElement;
  private speed2Btn!: HTMLButtonElement;
  private muteBtn!: HTMLButtonElement;
  private gauge16Btn!: HTMLButtonElement;
  private gauge32Btn!: HTMLButtonElement;
  private sceneBtn!: HTMLButtonElement;
  private legendBtn!: HTMLButtonElement;
  private pickBlueprintBtn!: HTMLButtonElement;
  private pickMimicBtn!: HTMLButtonElement;

  private toolBannerEl!: HTMLElement;
  private toolTextEl!: HTMLElement;
  private invQrBtn!: HTMLButtonElement;
  private invFeederBtn!: HTMLButtonElement;
  private invRecloserBtn!: HTMLButtonElement;
  private invSoftBtn!: HTMLButtonElement;
  private invCapBtn!: HTMLButtonElement;

  private titleModal!: HTMLElement;
  private draftModal!: HTMLElement;
  private draftCardsEl!: HTMLElement;
  private draftHeaderEl!: HTMLElement;
  private gameOverModal!: HTMLElement;
  private gameOverTitleEl!: HTMLElement;
  private gameOverDescEl!: HTMLElement;
  private gameOverStatsEl!: HTMLElement;
  private legendPopover!: HTMLElement;

  private lastPhase: string = '';
  private lastDraftSignature = '';
  private lastSpoolUnits = -1;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.cb = callbacks;
    this.buildDom();
  }

  private buildDom(): void {
    this.root.innerHTML = `
      <div class="hud-topbar hud-interactive">
        <div class="hud-group">
          <div class="hud-brand">
            <span class="hud-brand-badge">400V TN-S</span>
            <span>GRID // TRIP</span>
          </div>
          <div class="hud-pill">
            <span id="hud-shift">СМЕНА 01</span>
            <div class="shift-progress-track"><div id="hud-shift-fill" class="shift-progress-fill" style="width:0%"></div></div>
            <span id="hud-shift-time">75s</span>
          </div>
          <div class="hud-pill">
            <span>БУХТА: <strong id="hud-spool">450м</strong></span>
            <span id="hud-refund" class="refund-tag hidden"></span>
          </div>
        </div>

        <div class="hud-group">
          <div class="hud-pill" style="gap:6px;padding:3px 6px;">
            <span style="font-size:11px;color:var(--muted);">КАБЕЛЬ [Q]:</span>
            <button id="btn-gauge-16" class="hud-btn active" type="button">16A</button>
            <button id="btn-gauge-32" class="hud-btn" type="button">32A (×1.5)</button>
          </div>
          <button id="btn-pause" class="hud-btn" type="button">❚❚ ПРОБЕЛ</button>
          <button id="btn-speed-1" class="hud-btn active" type="button">1×</button>
          <button id="btn-speed-2" class="hud-btn" type="button">2×</button>
          <button id="btn-scene" class="hud-btn" type="button">СЦЕНА A: ЧЕРТЁЖ [V]</button>
          <button id="btn-mute" class="hud-btn" type="button">ЗВУК</button>
          <button id="btn-legend" class="hud-btn" type="button">?</button>
        </div>
      </div>

      <div class="hud-bottom">
        <div id="tool-banner" class="tool-banner hud-interactive hidden">
          <span id="tool-banner-text"></span>
          <button id="btn-cancel-tool" class="hud-btn" type="button">ОТМЕНА [ESC]</button>
        </div>
        <div class="inventory-dock hud-interactive">
          <button id="inv-qr" class="hud-btn" type="button">Щит QR <span class="inv-count">0</span></button>
          <button id="inv-feeder" class="hud-btn" type="button">Усилить кабель <span class="inv-count">0</span></button>
          <button id="inv-recloser" class="hud-btn" type="button">АПВ (0.5с) <span class="inv-count">0</span></button>
          <button id="inv-soft" class="hud-btn" type="button">Плавный пуск <span class="inv-count">0</span></button>
          <button id="inv-cap" class="hud-btn" type="button">Конденсатор −20% <span class="inv-count">0</span></button>
        </div>
      </div>

      <div id="legend-popover" class="legend-popover hidden">
        <h4>СПРАВОЧНИК ИНЖЕНЕРА (400/230V TN-S)</h4>
        <ul>
          <li><strong>Тяните</strong> от порта шины/щита (зелёный кружок) к потребителю или щиту QR.</li>
          <li><strong>Клик / колесо по автомату</strong>: смена номинала (10..100A).</li>
          <li><strong>ПКМ или X по кабелю</strong>: демонтаж (возврат бухты через 3 сек).</li>
          <li><strong>Правило 1 (Кабель)</strong>: I_линии ≤ I_max кабеля.</li>
          <li><strong>Правило 2 (Защита)</strong>: I_n автомата ≤ I_max кабеля (иначе пожар!).</li>
          <li><strong>Правило 3 (Селективность)</strong>: I_n(ребёнка) &lt; I_n(родителя).</li>
        </ul>
      </div>

      <div id="modal-title" class="modal-backdrop">
        <div class="modal-card">
          <h1 class="modal-title"><span class="hud-brand-badge">20kV / 400V</span> GRID // TRIP</h1>
          <p class="modal-subtitle">
            Минималистичный симулятор релейной защиты и промышленной электросети TN-S. Подключайте цеха, калибруйте автоматы и удерживайте селективность.
          </p>
          <div class="rules-grid">
            <div class="rule-box">
              <h4>1. ПРОПУСКНАЯ СПОСОБНОСТЬ</h4>
              Ток ветки не должен превышать сечение кабеля (16 / 32 / 63 / 100 A). Перегрев до 100% вызывает пожар.
            </div>
            <div class="rule-box">
              <h4>2. ЗАЩИТА КАБЕЛЯ</h4>
              Номинал автомата I_n ≤ I_max кабеля. Если поставить автомат 32A на кабель 16A — кабель сгорит раньше отключения.
            </div>
            <div class="rule-box">
              <h4>3. СЕЛЕКТИВНОСТЬ КАСКАДА</h4>
              При КЗ срабатывает ближайший автомат. Если верхний автомат ≤ нижнего — выбивает всю ветку вплоть до Q0!
            </div>
          </div>
          <div class="scene-picker-grid">
            <button id="pick-scene-blueprint" class="scene-card selected" type="button">
              <div class="scene-card-head">
                <span>A. ${SCENE_THEMES.blueprint.name}</span>
                <span class="scene-swatch" style="background:linear-gradient(135deg,#112236 50%,#e88d2a 50%);"></span>
              </div>
              <div class="scene-card-desc">${SCENE_THEMES.blueprint.subtitle}</div>
            </button>
            <button id="pick-scene-mimic" class="scene-card" type="button">
              <div class="scene-card-head">
                <span>B. ${SCENE_THEMES.mimic.name}</span>
                <span class="scene-swatch" style="background:linear-gradient(135deg,#0d1117 50%,#f6ad55 50%);"></span>
              </div>
              <div class="scene-card-desc">${SCENE_THEMES.mimic.subtitle}</div>
            </button>
          </div>
          <button id="btn-start" class="primary-btn" type="button">НАЧАТЬ СМЕНУ 01</button>
        </div>
      </div>

      <div id="modal-draft" class="modal-backdrop hidden">
        <div class="modal-card">
          <h2 id="draft-header" class="modal-title">КОНЕЦ СМЕНЫ 01 — ВЫБЕРИТЕ МОДЕРНИЗАЦИЮ</h2>
          <p class="modal-subtitle">+150м кабеля добавлено в бухту. Выберите 1 из 3 инженерных решений (клавиши 1 / 2 / 3):</p>
          <div id="draft-cards" class="draft-grid"></div>
        </div>
      </div>

      <div id="modal-gameover" class="modal-backdrop hidden">
        <div class="modal-card">
          <h2 id="go-title" class="modal-title" style="color:var(--fault-red);">АВАРИЯ СЕТИ</h2>
          <p id="go-desc" class="modal-subtitle"></p>
          <div id="go-stats" class="stats-row"></div>
          <button id="btn-restart" class="primary-btn" type="button">ПЕРЕЗАПУСК СИСТЕМЫ</button>
        </div>
      </div>
    `;

    this.topBar = this.root.querySelector('.hud-topbar')!;
    this.shiftValEl = this.root.querySelector('#hud-shift')!;
    this.shiftTimeEl = this.root.querySelector('#hud-shift-time')!;
    this.shiftFillEl = this.root.querySelector('#hud-shift-fill')!;
    this.spoolEl = this.root.querySelector('#hud-spool')!;
    this.refundEl = this.root.querySelector('#hud-refund')!;

    this.pauseBtn = this.root.querySelector('#btn-pause')!;
    this.speed1Btn = this.root.querySelector('#btn-speed-1')!;
    this.speed2Btn = this.root.querySelector('#btn-speed-2')!;
    this.muteBtn = this.root.querySelector('#btn-mute')!;
    this.gauge16Btn = this.root.querySelector('#btn-gauge-16')!;
    this.gauge32Btn = this.root.querySelector('#btn-gauge-32')!;
    this.sceneBtn = this.root.querySelector('#btn-scene')!;
    this.legendBtn = this.root.querySelector('#btn-legend')!;
    this.legendPopover = this.root.querySelector('#legend-popover')!;
    this.pickBlueprintBtn = this.root.querySelector('#pick-scene-blueprint')!;
    this.pickMimicBtn = this.root.querySelector('#pick-scene-mimic')!;

    this.toolBannerEl = this.root.querySelector('#tool-banner')!;
    this.toolTextEl = this.root.querySelector('#tool-banner-text')!;
    this.invQrBtn = this.root.querySelector('#inv-qr')!;
    this.invFeederBtn = this.root.querySelector('#inv-feeder')!;
    this.invRecloserBtn = this.root.querySelector('#inv-recloser')!;
    this.invSoftBtn = this.root.querySelector('#inv-soft')!;
    this.invCapBtn = this.root.querySelector('#inv-cap')!;

    this.titleModal = this.root.querySelector('#modal-title')!;
    this.draftModal = this.root.querySelector('#modal-draft')!;
    this.draftCardsEl = this.root.querySelector('#draft-cards')!;
    this.draftHeaderEl = this.root.querySelector('#draft-header')!;
    this.gameOverModal = this.root.querySelector('#modal-gameover')!;
    this.gameOverTitleEl = this.root.querySelector('#go-title')!;
    this.gameOverDescEl = this.root.querySelector('#go-desc')!;
    this.gameOverStatsEl = this.root.querySelector('#go-stats')!;

    // Event bindings
    this.root.querySelector('#btn-start')!.addEventListener('click', () => this.cb.onStartGame());
    this.root.querySelector('#btn-restart')!.addEventListener('click', () => this.cb.onRestart());
    this.pauseBtn.addEventListener('click', () => this.cb.onTogglePause());
    this.speed1Btn.addEventListener('click', () => this.cb.onSetSpeed(1));
    this.speed2Btn.addEventListener('click', () => this.cb.onSetSpeed(2));
    this.muteBtn.addEventListener('click', () => this.cb.onToggleMute());
    this.gauge16Btn.addEventListener('click', () => this.cb.onSetCableGauge(16));
    this.gauge32Btn.addEventListener('click', () => this.cb.onSetCableGauge(32));
    this.sceneBtn.addEventListener('click', () => {
      const next: SceneVariant =
        document.documentElement.dataset.scene === 'mimic' ? 'blueprint' : 'mimic';
      this.cb.onSetSceneVariant(next);
    });
    this.pickBlueprintBtn.addEventListener('click', () => this.cb.onSetSceneVariant('blueprint'));
    this.pickMimicBtn.addEventListener('click', () => this.cb.onSetSceneVariant('mimic'));
    this.legendBtn.addEventListener('click', () => {
      this.legendPopover.classList.toggle('hidden');
      this.legendBtn.classList.toggle('active');
    });
    this.root.querySelector('#btn-cancel-tool')!.addEventListener('click', () => this.cb.onSelectTool(null));

    this.invQrBtn.addEventListener('click', () => this.cb.onSelectTool('SUB_PANEL_QR'));
    this.invFeederBtn.addEventListener('click', () => this.cb.onSelectTool('FEEDER_UPGRADE'));
    this.invRecloserBtn.addEventListener('click', () => this.cb.onSelectTool('RECLOSER'));
    this.invSoftBtn.addEventListener('click', () => this.cb.onSelectTool('SOFT_STARTER'));
    this.invCapBtn.addEventListener('click', () => this.cb.onSelectTool('CAPACITOR_BANK'));

    void this.topBar;
  }

  public update(
    state: SimState,
    isPaused: boolean,
    speed: 1 | 2,
    isMuted: boolean,
    cableGauge: CableRating,
    activeTool: ActiveTool,
    sceneVariant: SceneVariant,
  ): void {
    this.shiftValEl.textContent = `СМЕНА ${String(state.shift).padStart(2, '0')}`;
    const remShift = Math.max(0, Math.ceil(SHIFT_DURATION_SEC - state.shiftElapsedSec));
    this.shiftTimeEl.textContent = `${remShift}s`;
    const pct = Math.min(100, (state.shiftElapsedSec / SHIFT_DURATION_SEC) * 100);
    this.shiftFillEl.style.width = `${pct.toFixed(1)}%`;

    const roundedSpool = Math.round(state.cableStockUnits);
    this.spoolEl.textContent = `${roundedSpool}м`;
    if (this.lastSpoolUnits >= 0 && roundedSpool > this.lastSpoolUnits) {
      this.spoolEl.classList.remove('spool-flash');
      void this.spoolEl.offsetWidth;
      this.spoolEl.classList.add('spool-flash');
    }
    this.lastSpoolUnits = roundedSpool;

    this.sceneBtn.textContent = `${SCENE_THEMES[sceneVariant].shortLabel} [V]`;
    this.pickBlueprintBtn.classList.toggle('selected', sceneVariant === 'blueprint');
    this.pickMimicBtn.classList.toggle('selected', sceneVariant === 'mimic');
    if (state.pendingRefunds.length > 0) {
      const totalRef = state.pendingRefunds.reduce((s, r) => s + r.amountUnits, 0);
      const minSec = Math.min(...state.pendingRefunds.map((r) => r.remainingSec));
      this.refundEl.textContent = `+${totalRef}м (${minSec.toFixed(1)}s)`;
      this.refundEl.classList.remove('hidden');
    } else {
      this.refundEl.classList.add('hidden');
    }

    this.pauseBtn.classList.toggle('active', isPaused);
    this.pauseBtn.textContent = isPaused ? '▶ ПАУЗА' : '❚❚ ПРОБЕЛ';
    this.speed1Btn.classList.toggle('active', !isPaused && speed === 1);
    this.speed2Btn.classList.toggle('active', !isPaused && speed === 2);
    this.muteBtn.classList.toggle('active-red', isMuted);
    this.muteBtn.textContent = isMuted ? 'БЕЗ ЗВУКА' : 'ЗВУК';

    this.gauge16Btn.classList.toggle('active', cableGauge === 16);
    this.gauge32Btn.classList.toggle('active', cableGauge === 32);

    // Inventory buttons
    this.updateInvBtn(this.invQrBtn, state.inventory.subPanelQR, activeTool === 'SUB_PANEL_QR');
    this.updateInvBtn(this.invFeederBtn, state.inventory.feederUpgrade, activeTool === 'FEEDER_UPGRADE');
    this.updateInvBtn(this.invRecloserBtn, state.inventory.recloser, activeTool === 'RECLOSER');
    this.updateInvBtn(this.invSoftBtn, state.inventory.softStarter, activeTool === 'SOFT_STARTER');
    this.updateInvBtn(this.invCapBtn, state.inventory.capacitorBank, activeTool === 'CAPACITOR_BANK');

    if (activeTool) {
      this.toolBannerEl.classList.remove('hidden');
      const labels: Record<Exclude<ActiveTool, null>, string> = {
        SUB_PANEL_QR: 'Кликните на сетку чертежа, чтобы разместить щит QR (4 слота)',
        FEEDER_UPGRADE: 'Кликните по кабелю или его автомату для повышения сечения',
        RECLOSER: 'Кликните по автомату для установки модуля АПВ (авто-взвод 0.5с)',
        SOFT_STARTER: 'Кликните по кабелю/автомату ветки для установки плавного пуска',
        CAPACITOR_BANK: 'Кликните по главной шине или щиту QR для компенсации −20%',
      };
      this.toolTextEl.textContent = labels[activeTool];
    } else {
      this.toolBannerEl.classList.add('hidden');
    }

    // Phase modals
    if (state.phase !== this.lastPhase) {
      this.lastPhase = state.phase;
      this.titleModal.classList.toggle('hidden', state.phase !== 'TITLE');
      this.draftModal.classList.toggle('hidden', state.phase !== 'DRAFT');
      this.gameOverModal.classList.toggle('hidden', state.phase !== 'GAME_OVER');

      if (state.phase === 'GAME_OVER' && state.gameOver) {
        this.renderGameOver(state, state.gameOver.reason, state.gameOver.details);
      }
    }

    if (state.phase === 'DRAFT') {
      const sig = `${state.shift}:${state.draftOptions.map((o) => o.type).join(',')}`;
      if (sig !== this.lastDraftSignature) {
        this.lastDraftSignature = sig;
        this.renderDraftCards(state.shift, state.draftOptions);
      }
    }
  }

  private updateInvBtn(btn: HTMLButtonElement, count: number, isActive: boolean): void {
    btn.disabled = count <= 0;
    btn.classList.toggle('active-green', isActive);
    const badge = btn.querySelector('.inv-count');
    if (badge) badge.textContent = String(count);
  }

  private renderDraftCards(shift: number, options: DraftOption[]): void {
    this.draftHeaderEl.textContent = `КОНЕЦ СМЕНЫ ${String(shift).padStart(2, '0')} — ВЫБЕРИТЕ МОДЕРНИЗАЦИЮ`;
    this.draftCardsEl.innerHTML = '';

    options.forEach((opt, index) => {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'draft-card';
      card.innerHTML = `
        <div class="draft-card-header">
          <span class="draft-card-title">${opt.title}</span>
          <span class="draft-hotkey">[${index + 1}]</span>
        </div>
        <div class="draft-card-sub">${opt.subtitle}</div>
        <div class="draft-card-desc">${opt.description}</div>
      `;
      card.addEventListener('click', () => this.cb.onSelectDraft(index));
      this.draftCardsEl.appendChild(card);
    });
  }

  private renderGameOver(state: SimState, reason: GameOverReason, details: string): void {
    const titles: Record<GameOverReason, string> = {
      CABLE_FIRE: 'ТЕРМИЧЕСКИЙ ПРОБОЙ // ПОЖАР КАБЕЛЯ',
      LOAD_DOWNTIME: 'КРИТИЧЕСКИЙ ПРОСТОЙ ПОТРЕБИТЕЛЯ',
      TOTAL_BLACKOUT: 'ТОТАЛЬНЫЙ БЛЭКАУТ ТРАНСФОРМАТОРА Q0',
    };
    this.gameOverTitleEl.textContent = titles[reason];
    this.gameOverDescEl.textContent = details;

    const selPct =
      state.metrics.faultsTotal > 0
        ? Math.round((state.metrics.faultsIsolatedCleanly / state.metrics.faultsTotal) * 100)
        : 100;

    this.gameOverStatsEl.innerHTML = `
      <div class="stat-cell"><div class="stat-label">СМЕНА</div><div class="stat-value">${state.shift}</div></div>
      <div class="stat-cell"><div class="stat-label">ВРЕМЯ</div><div class="stat-value">${Math.round(state.totalElapsedSec)}s</div></div>
      <div class="stat-cell"><div class="stat-label">ПИКОВЫЙ ТОК</div><div class="stat-value">${state.metrics.peakSystemCurrent}A</div></div>
      <div class="stat-cell"><div class="stat-label">СЕЛЕКТИВНОСТЬ</div><div class="stat-value">${selPct}%</div></div>
    `;
  }
}
