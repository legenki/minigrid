import { countUsedRiserLines, isRailPowered } from './evaluator';
import { routeCircuitWires } from './router';
import { ApplianceDef, CircuitDef, LevelDef, RoomDef, ScenarioResult } from './types';

export interface FloorPlanRenderState {
  level: LevelDef;
  circuits: CircuitDef[];
  selectedCircuitId: string | null;
  hoveredCircuitId: string | null;
  km1On: boolean;
  km2On: boolean;
  activeScenario: ScenarioResult | null;
  leakageActive: boolean;
}

export class FloorPlanView {
  private readonly container: HTMLElement;
  private readonly onApplianceClick: (applianceId: string) => void;
  private readonly onApplianceHover: (circuitId: string | null) => void;

  constructor(
    container: HTMLElement,
    onApplianceClick: (applianceId: string) => void,
    onApplianceHover: (circuitId: string | null) => void,
  ) {
    this.container = container;
    this.onApplianceClick = onApplianceClick;
    this.onApplianceHover = onApplianceHover;
  }

  public render(st: FloorPlanRenderState): void {
    const {
      level,
      circuits,
      selectedCircuitId,
      hoveredCircuitId,
      km1On,
      km2On,
      activeScenario,
      leakageActive,
    } = st;

    const circuitByAppId = new Map<string, CircuitDef>();
    for (const c of circuits) {
      for (const aid of c.applianceIds) circuitByAppId.set(aid, c);
    }

    const trippedSet = new Set<string>(activeScenario?.trippedCircuitIds ?? []);
    const failedAppSet = new Set<string>(activeScenario?.failedApplianceIds ?? []);

    const isAppPowered = (app: ApplianceDef): boolean => {
      if (activeScenario) {
        return activeScenario.poweredApplianceIds.includes(app.id);
      }
      const c = circuitByAppId.get(app.id);
      if (!c) return false;
      return isRailPowered(c.rail, km1On, km2On) && !trippedSet.has(c.id);
    };

    const isCircuitPowered = (c: CircuitDef): boolean => {
      const effKm1 = activeScenario ? activeScenario.km1On : km1On;
      const effKm2 = activeScenario ? activeScenario.km2On : km2On;
      return isRailPowered(c.rail, effKm1, effKm2) && !trippedSet.has(c.id);
    };

    // Determine room illumination
    const roomLit = new Set<string>();
    for (const app of level.appliances) {
      if (isAppPowered(app)) roomLit.add(app.roomId);
    }

    const focusCircuitId = hoveredCircuitId ?? selectedCircuitId;

    // Build SVG markup
    const parts: string[] = [];
    parts.push(`<svg class="floorplan-svg" viewBox="0 0 1120 500" preserveAspectRatio="xMidYMid meet">`);

    // Defs: grid pattern + glow filters
    parts.push(`
      <defs>
        <pattern id="bp-grid-small" width="24" height="24" patternUnits="userSpaceOnUse">
          <path d="M 24 0 L 0 0 0 24" fill="none" stroke="#182e48" stroke-width="0.7" />
        </pattern>
        <pattern id="bp-grid-large" width="120" height="120" patternUnits="userSpaceOnUse">
          <rect width="120" height="120" fill="url(#bp-grid-small)" />
          <path d="M 120 0 L 0 0 0 120" fill="none" stroke="#223e5e" stroke-width="1.1" />
        </pattern>
      </defs>
      <rect width="1120" height="500" fill="#0f1e30" />
      <rect width="1120" height="500" fill="url(#bp-grid-large)" />
      <rect x="16" y="16" width="1088" height="468" fill="none" stroke="#28486b" stroke-width="1.4" />
    `);

    // Floor titles & divider for 2-floor layouts
    if (level.floors === 2) {
      parts.push(`
        <text x="285" y="46" text-anchor="middle" class="fp-floor-title">1 ЭТАЖ · ОСНОВНОЙ</text>
        <text x="835" y="46" text-anchor="middle" class="fp-floor-title">2 ЭТАЖ · ЖИЛЫЕ КОМНАТЫ</text>
        <line x1="560" y1="34" x2="560" y2="464" stroke="#2c4e73" stroke-width="1.5" stroke-dasharray="6 6" />
      `);
    } else {
      parts.push(`
        <text x="560" y="44" text-anchor="middle" class="fp-floor-title">ПЛАН КВАРТИРЫ · ОДНОЛИНЕЙНАЯ РАЗВОДКА</text>
      `);
    }

    // Rooms
    for (const r of level.rooms) {
      const lit = roomLit.has(r.id);
      parts.push(this.renderRoomSvg(r, lit));
    }

    // Inter-floor Riser Shaft Portal Bridge
    if (level.floors === 2 && level.riser1Pos && level.riser2Pos) {
      const usedRiser = countUsedRiserLines(level, circuits);
      const maxRiser = level.maxRiserLines ?? 99;
      const over = usedRiser > maxRiser;
      const rCol = over ? '#ef4444' : usedRiser > 0 ? '#38bdf8' : '#64748b';
      parts.push(`
        <g class="fp-riser-bridge">
          <line x1="${level.riser1Pos.x + 18}" y1="${level.riser1Pos.y}" x2="${level.riser2Pos.x - 18}" y2="${level.riser2Pos.y}"
            stroke="${rCol}" stroke-width="2.2" stroke-dasharray="5 4" />
          <rect x="524" y="${level.riser1Pos.y - 26}" width="72" height="20" rx="4" fill="#0c1827" stroke="${rCol}" stroke-width="1.2" />
          <text x="560" y="${level.riser1Pos.y - 12}" text-anchor="middle" font-size="10" font-weight="700" fill="${rCol}">
            ШАХТА ${usedRiser}/${maxRiser}
          </text>
          <circle cx="${level.riser1Pos.x}" cy="${level.riser1Pos.y}" r="14" fill="#102238" stroke="${rCol}" stroke-width="2" />
          <text x="${level.riser1Pos.x}" y="${level.riser1Pos.y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${rCol}">▲</text>
          <circle cx="${level.riser2Pos.x}" cy="${level.riser2Pos.y}" r="14" fill="#102238" stroke="${rCol}" stroke-width="2" />
          <text x="${level.riser2Pos.x}" y="${level.riser2Pos.y + 4}" text-anchor="middle" font-size="11" font-weight="700" fill="${rCol}">▼</text>
        </g>
      `);
    }

    // Routed Wires
    circuits.forEach((circuit, idx) => {
      if (circuit.applianceIds.length === 0) return;
      const routed = routeCircuitWires(level, circuit, idx);
      const powered = isCircuitPowered(circuit);
      const tripped = trippedSet.has(circuit.id);
      const isFocused = focusCircuitId === circuit.id;
      const dimmed = focusCircuitId !== null && !isFocused;

      const strokeColor = tripped
        ? '#ef4444'
        : powered
          ? circuit.color
          : '#4a607a';
      const strokeW = isFocused ? 4.2 : 2.8;
      const opacity = dimmed ? 0.25 : powered || tripped ? 0.95 : 0.6;

      for (const seg of routed.segments) {
        if (seg.length < 2) continue;
        const d = seg
          .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
          .join(' ');
        parts.push(
          `<path d="${d}" fill="none" stroke="${strokeColor}" stroke-width="${strokeW}" stroke-linecap="round" stroke-linejoin="round" opacity="${opacity}" />`,
        );
        if (powered && !tripped && !dimmed) {
          parts.push(
            `<path d="${d}" fill="none" stroke="#ffffff" stroke-width="1.6" stroke-dasharray="4 14" stroke-linecap="round" class="fp-wire-flow" opacity="0.72" />`,
          );
        }
      }
    });

    // Electrical Panel anchor badge (Щ)
    parts.push(`
      <g class="fp-panel-node">
        <rect x="${level.panelPos.x - 18}" y="${level.panelPos.y - 18}" width="36" height="36" rx="5"
          fill="#162d47" stroke="#f59e0b" stroke-width="2.2" />
        <text x="${level.panelPos.x}" y="${level.panelPos.y + 5}" text-anchor="middle" font-size="15" font-weight="800" fill="#f59e0b">Щ</text>
        <text x="${level.panelPos.x}" y="${level.panelPos.y + 30}" text-anchor="middle" font-size="9" font-weight="700" fill="#94b0ce">ЩИТОК</text>
      </g>
    `);

    // Appliance interactive nodes
    for (const app of level.appliances) {
      const circuit = circuitByAppId.get(app.id) ?? null;
      const powered = isAppPowered(app);
      const failed = failedAppSet.has(app.id);
      const isSelectedCircuit = circuit !== null && circuit.id === selectedCircuitId;
      const isHighlighted = circuit !== null && circuit.id === focusCircuitId;
      const isLeakSourceNow = leakageActive && Boolean(app.leakFaultSource);

      parts.push(
        this.renderApplianceSvg(
          app,
          circuit,
          powered,
          failed,
          isSelectedCircuit,
          isHighlighted,
          isLeakSourceNow,
        ),
      );
    }

    parts.push(`</svg>`);
    this.container.innerHTML = parts.join('');

    // Attach event listeners on appliance nodes
    const nodes = this.container.querySelectorAll<SVGGElement>('.fp-app-node');
    nodes.forEach((el) => {
      const aid = el.dataset.appId!;
      const cid = el.dataset.circuitId || null;
      el.addEventListener('click', () => this.onApplianceClick(aid));
      el.addEventListener('mouseenter', () => this.onApplianceHover(cid));
      el.addEventListener('mouseleave', () => this.onApplianceHover(null));
    });
  }

  private renderRoomSvg(r: RoomDef, lit: boolean): string {
    const fill = lit ? 'rgba(251, 191, 36, 0.09)' : 'rgba(13, 27, 44, 0.72)';
    const stroke = lit ? '#4f7aa8' : '#2c4a6e';
    let doorMarkup = '';
    if (r.doorX !== undefined && r.doorY !== undefined && r.doorDir) {
      const len = 24;
      if (r.doorDir === 'S' || r.doorDir === 'N') {
        doorMarkup = `<line x1="${r.doorX - len / 2}" y1="${r.doorY}" x2="${r.doorX + len / 2}" y2="${r.doorY}" stroke="#0f1e30" stroke-width="5" />
          <path d="M ${r.doorX - len / 2} ${r.doorY} A ${len} ${len} 0 0 ${r.doorDir === 'S' ? 1 : 0} ${r.doorX + len / 2} ${r.doorY + (r.doorDir === 'S' ? len * 0.6 : -len * 0.6)}" fill="none" stroke="#3b618a" stroke-width="1" stroke-dasharray="3 2" />`;
      } else {
        doorMarkup = `<line x1="${r.doorX}" y1="${r.doorY - len / 2}" x2="${r.doorX}" y2="${r.doorY + len / 2}" stroke="#0f1e30" stroke-width="5" />`;
      }
    }

    return `
      <g class="fp-room">
        <rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${fill}" stroke="${stroke}" stroke-width="2.4" />
        ${doorMarkup}
        <text x="${r.x + 10}" y="${r.y + 18}" class="fp-room-label" fill="${lit ? '#cbdcf0' : '#6483a6'}">${r.name}</text>
      </g>
    `;
  }

  private renderApplianceSvg(
    app: ApplianceDef,
    circuit: CircuitDef | null,
    powered: boolean,
    failed: boolean,
    isSelectedCircuit: boolean,
    isHighlighted: boolean,
    isLeakSourceNow: boolean,
  ): string {
    const w = 96;
    const h = 58;
    const x = app.x - w / 2;
    const y = app.y - h / 2;

    const borderCol = failed
      ? '#ef4444'
      : circuit
        ? powered
          ? circuit.color
          : '#516984'
        : '#3d5878';
    const bgFill = failed
      ? '#2d1420'
      : powered
        ? '#142b44'
        : '#0e1d30';
    const dash = circuit ? '' : 'stroke-dasharray="4 3"';

    const badges: string[] = [];
    if (app.behavior === 'ALWAYS_ON') badges.push('🔒');
    if (app.behavior === 'VACATION_OFF') badges.push('✈');
    if (app.requiresRcd) badges.push('💧');
    if (app.isHeavy) badges.push('⚡');

    const circuitBadge = circuit
      ? `<rect x="${x + w - 26}" y="${y - 9}" width="24" height="16" rx="3" fill="${circuit.color}" />
         <text x="${x + w - 14}" y="${y + 2}" text-anchor="middle" font-size="10" font-weight="800" fill="#09131f">#${circuit.index}</text>`
      : '';

    const statusDotColor = failed ? '#ef4444' : powered ? '#34d399' : '#475569';

    const leakOverlay = isLeakSourceNow
      ? `<circle cx="${app.x}" cy="${app.y}" r="36" fill="none" stroke="#ef4444" stroke-width="2.5" class="fp-pulse-ring" />
         <text x="${app.x}" y="${y - 12}" text-anchor="middle" font-size="10" font-weight="800" fill="#ef4444">⚡ УТЕЧКА 30mA!</text>`
      : '';

    return `
      <g class="fp-app-node ${isHighlighted ? 'is-highlighted' : ''} ${failed ? 'is-failed' : ''}"
         data-app-id="${app.id}"
         data-circuit-id="${circuit?.id ?? ''}"
         style="cursor:pointer;">
        ${isSelectedCircuit ? `<rect x="${x - 4}" y="${y - 4}" width="${w + 8}" height="${h + 8}" rx="8" fill="none" stroke="${borderCol}" stroke-width="1.6" opacity="0.65" />` : ''}
        <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6"
          fill="${bgFill}" stroke="${borderCol}" stroke-width="${isHighlighted || failed ? 2.4 : 1.7}" ${dash} />
        <circle cx="${x + 10}" cy="${y + 11}" r="3.5" fill="${statusDotColor}" />
        <text x="${x + 20}" y="${y + 15}" font-size="11" font-weight="700" fill="${powered ? '#f4f6f8' : '#8aa2bd'}">${app.icon} ${app.shortName}</text>
        <text x="${x + 10}" y="${y + 36}" font-size="11" font-weight="800" fill="${powered ? '#fbbf24' : '#64748b'}">${app.amps}A</text>
        <text x="${x + w - 8}" y="${y + 36}" text-anchor="end" font-size="11">${badges.join('')}</text>
        <text x="${x + 10}" y="${y + 51}" font-size="8.5" fill="${circuit ? '#94b0ce' : '#f59e0b'}">
          ${circuit ? (powered ? 'ВКЛЮЧЕН' : 'ОБЕСТОЧЕН') : 'НЕ ПОДКЛ.'}
        </text>
        ${circuitBadge}
        ${leakOverlay}
      </g>
    `;
  }
}
