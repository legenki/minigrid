export type CableRating = 16 | 32 | 63 | 100;
export type BreakerRating = 10 | 16 | 25 | 32 | 50 | 63 | 100;
export type BreakerState = 'ON' | 'TRIPPED';
export type LoadType = 'BASIC' | 'MOTOR_MCC' | 'CRITICAL_UPS' | 'SOLAR_FV';
export type UpgradeType =
  | 'SUB_PANEL_QR'
  | 'FEEDER_UPGRADE'
  | 'NEW_TRANSFORMER'
  | 'RECLOSER'
  | 'SOFT_STARTER'
  | 'CAPACITOR_BANK';
export type GameOverReason = 'CABLE_FIRE' | 'LOAD_DOWNTIME' | 'TOTAL_BLACKOUT';
export type SimPhase = 'TITLE' | 'PLAYING' | 'DRAFT' | 'GAME_OVER';

export const CABLE_RATINGS: readonly CableRating[] = [16, 32, 63, 100] as const;
export const BREAKER_RATINGS: readonly BreakerRating[] = [10, 16, 25, 32, 50, 63, 100] as const;

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const GRID_SIZE = 24;
export const PE_BUS_Y = 684;

export const FIXED_DT = 1 / 30;
export const SHIFT_DURATION_SEC = 75;
export const CABLE_SPOOL_UNITS = 150;
export const PX_PER_CABLE_UNIT = 4;
export const CABLE_REFUND_DELAY_SEC = 3.0;
export const FAULT_REPAIR_SEC = 4.0;
export const BLACKOUT_WINDOW_SEC = 6.0;
export const RECLOSER_DELAY_SEC = 0.5;
export const MAX_LOAD_NODES = 32;

export interface Point {
  x: number;
  y: number;
}

export interface GridNode {
  id: string;
  kind: 'TRANSFORMER' | 'BUSBAR' | 'SUB_PANEL_QR' | 'LOAD';
  label: string;
  x: number;
  y: number;
  parentEdgeId: string | null;
  childEdgeIds: string[];

  // Transformer fields
  maxCurrent?: number;
  currentLoad?: number;
  blackoutRemaining?: number;

  // Busbar / QR fields
  maxSlots?: number;
  hasCapacitorBank?: boolean;

  // Load fields
  loadType?: LoadType;
  baseCurrent?: number;
  currentDraw?: number;
  isPowered?: boolean;
  downtimeRemaining?: number;
  maxDowntime?: number;
  faultRemaining?: number;
  motorCycleTimer?: number;
  motorInrushRemaining?: number;
  faultCooldown?: number;
}

export interface BreakerStateModel {
  rating: BreakerRating;
  state: BreakerState;
  thermalBuffer: number; // 0..100 (%)
  hasRecloser: boolean;
  recloserTimer: number; // counts up to RECLOSER_DELAY_SEC when fault cleared
  trippedByFault: boolean;
}

export interface GridEdge {
  id: string;
  fromNodeId: string;
  toNodeId: string;
  fromSlotIndex: number;
  isMainFeeder?: boolean;
  cableRating: CableRating;
  lengthPx: number;
  cableCostUnits: number;
  temperature: number; // 0..100 (%)
  currentFlow: number; // >= 0 (A)
  hasSoftStarter?: boolean;
  routePoints: Point[];
  breakerPos: Point;
  breaker: BreakerStateModel;
}

export interface PendingCableRefund {
  amountUnits: number;
  remainingSec: number;
}

export interface DraftOption {
  type: UpgradeType;
  title: string;
  subtitle: string;
  description: string;
}

export interface Inventory {
  subPanelQR: number;
  feederUpgrade: number;
  recloser: number;
  softStarter: number;
  capacitorBank: number;
}

export interface SimState {
  phase: SimPhase;
  shift: number;
  shiftElapsedSec: number;
  totalElapsedSec: number;
  cableStockUnits: number;
  pendingRefunds: PendingCableRefund[];
  inventory: Inventory;
  nodes: Map<string, GridNode>;
  edges: Map<string, GridEdge>;
  draftOptions: DraftOption[];
  gameOver: {
    reason: GameOverReason;
    sourceId: string;
    details: string;
  } | null;
  metrics: {
    faultsTotal: number;
    faultsIsolatedCleanly: number;
    peakSystemCurrent: number;
  };
}

export type SimEvent =
  | {
      type: 'SHORT_CIRCUIT_TRIP';
      faultNodeId: string;
      trippedEdgeIds: string[];
      extinguishedAtEdgeId: string | null;
      cascadeCount: number;
      q0Tripped: boolean;
    }
  | { type: 'THERMAL_TRIP'; edgeId: string; q0Tripped: boolean }
  | { type: 'BREAKER_RESET'; edgeId: string; auto: boolean }
  | {
      type: 'BREAKER_RETRIP';
      edgeId: string;
      faultNodeId: string;
      trippedEdgeIds: string[];
    }
  | { type: 'BREAKER_RATING_CHANGED'; edgeId: string; rating: BreakerRating }
  | { type: 'CABLE_CONNECTED'; edgeId: string }
  | { type: 'CABLE_REMOVED'; edgeId: string; refundUnits: number }
  | { type: 'LOAD_SPAWNED'; nodeId: string; loadType: LoadType }
  | { type: 'SHIFT_ENDED'; shift: number; options: DraftOption[] }
  | { type: 'GAME_OVER'; reason: GameOverReason; sourceId: string; details: string };
