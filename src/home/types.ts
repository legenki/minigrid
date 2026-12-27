export type RailType = 'ALWAYS_ON' | 'MASTER_OFF' | 'VACATION_OFF';

export type ModuleType = 'MCB_10' | 'MCB_16' | 'MCB_25' | 'RCBO_16';

export interface ModuleSpec {
  type: ModuleType;
  label: string;
  shortLabel: string;
  amps: number;
  slots: number;
  hasRcd: boolean;
  color: string;
}

export const MODULE_SPECS: Record<ModuleType, ModuleSpec> = {
  MCB_10: {
    type: 'MCB_10',
    label: 'Авт. 10A',
    shortLabel: 'C10',
    amps: 10,
    slots: 1,
    hasRcd: false,
    color: '#60a5fa',
  },
  MCB_16: {
    type: 'MCB_16',
    label: 'Авт. 16A',
    shortLabel: 'C16',
    amps: 16,
    slots: 1,
    hasRcd: false,
    color: '#38bdf8',
  },
  MCB_25: {
    type: 'MCB_25',
    label: 'Авт. 25A',
    shortLabel: 'C25',
    amps: 25,
    slots: 1,
    hasRcd: false,
    color: '#f59e0b',
  },
  RCBO_16: {
    type: 'RCBO_16',
    label: 'УЗО 16A',
    shortLabel: 'УЗО16',
    amps: 16,
    slots: 2,
    hasRcd: true,
    color: '#34d399',
  },
};

export const CIRCUIT_COLORS = [
  '#38bdf8',
  '#34d399',
  '#f59e0b',
  '#a78bfa',
  '#fb7185',
  '#2dd4bf',
  '#facc15',
  '#60a5fa',
] as const;

export interface Point {
  x: number;
  y: number;
}

export interface RoomDef {
  id: string;
  name: string;
  floor: 1 | 2;
  x: number;
  y: number;
  w: number;
  h: number;
  doorX?: number;
  doorY?: number;
  doorDir?: 'N' | 'S' | 'E' | 'W';
}

export interface ApplianceDef {
  id: string;
  name: string;
  shortName: string;
  icon: string;
  roomId: string;
  floor: 1 | 2;
  x: number;
  y: number;
  amps: number;
  behavior: RailType;
  requiresRcd?: boolean;
  isHeavy?: boolean;
  leakFaultSource?: boolean;
  mustSurviveLeak?: boolean;
}

export interface CircuitDef {
  id: string;
  index: number;
  rail: RailType;
  moduleType: ModuleType;
  color: string;
  applianceIds: string[];
}

export type TestScenarioKind =
  | 'PEAK_LOAD'
  | 'MASTER_OFF'
  | 'VACATION_OFF'
  | 'LEAKAGE_FAULT';

export interface TestScenarioDef {
  id: string;
  title: string;
  description: string;
  kind: TestScenarioKind;
}

export interface LevelDef {
  id: number;
  title: string;
  subtitle: string;
  brief: string;
  hint: string;
  floors: 1 | 2;
  maxDinSlots: number;
  mainBreakerAmps: number;
  maxRiserLines: number | null;
  availableRails: RailType[];
  availableModules: ModuleType[];
  panelPos: Point;
  riser1Pos?: Point;
  riser2Pos?: Point;
  corridorY1: number;
  corridorY2?: number;
  rooms: RoomDef[];
  appliances: ApplianceDef[];
  scenarios: TestScenarioDef[];
}

export interface ScenarioResult {
  scenarioId: string;
  title: string;
  passed: boolean;
  messages: string[];
  trippedCircuitIds: string[];
  poweredApplianceIds: string[];
  failedApplianceIds: string[];
  circuitAmps: Record<string, number>;
  km1On: boolean;
  km2On: boolean;
}

export interface EvaluationResult {
  allPassed: boolean;
  usedSlots: number;
  usedRiserLines: number;
  totalCableMeters: number;
  staticErrors: string[];
  scenarioResults: ScenarioResult[];
}
