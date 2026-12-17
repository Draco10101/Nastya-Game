export type GamePhase = 'title' | 'playing' | 'paused' | 'gameover';

export type PauseReason = 'menu' | 'shop';

export type ShiftOutcome = 'victory' | 'defeat' | null;

export type UpgradeId = 'blade' | 'engine' | 'tires' | 'salt';

export type PaintId = 'vermilion' | 'pine' | 'honey' | 'cobalt';

export interface UpgradeLevels {
  blade: number;
  engine: number;
  tires: number;
  salt: number;
}

export interface UpgradeDefinition {
  id: UpgradeId;
  name: string;
  effect: string;
  maxLevel: number;
  costs: number[];
  statLabel: (level: number) => string;
}

export interface PaintDefinition {
  id: PaintId;
  name: string;
  hex: string;
  colorInt: number;
  cost: number;
}

export interface SaveData {
  day: number;
  cash: number;
  bestCombo: number;
  totalCleared: number;
  upgrades: UpgradeLevels;
  ownedPaints: PaintId[];
  activePaint: PaintId;
}

export interface TruckState {
  x: number;
  z: number;
  angle: number; // radians, 0 faces +Z, PI/2 faces +X
  vx: number;
  vz: number;
  forwardSpeed: number;
  lateralSpeed: number;
  angularVel: number;
  steerVisual: number;
  wheelSpin: number;
  bodyRoll: number;
  bodyPitch: number;
  squashY: number;
  isDrifting: boolean;
  isBoosting: boolean;
  isBraking: boolean;
  driftTime: number;
  driftCharge: number; // 0..1 charges mini-turbo on release
  miniTurboTimer: number;
  boostFuel: number; // 0..100
  inShopZone: boolean;
  beaconAngle: number;
  saltCooldown: number;
  hornTimer: number;
  bumpCooldown: number;
}

export interface GoldenDrift {
  id: number;
  x: number;
  z: number;
  radius: number;
  label: string;
  cleared: boolean;
}

export interface ClearedCellEvent {
  cx: number;
  cz: number;
  x: number;
  z: number;
  wasDeep: boolean;
  bySalt: boolean;
  dirX: number;
  dirZ: number;
}

export type SimEvent =
  | { type: 'combo_up'; multiplier: number }
  | { type: 'combo_bank'; payout: number; multiplier: number; cells: number }
  | { type: 'golden_drift'; x: number; z: number; payout: number; bonusSec: number; label: string }
  | { type: 'deep_drift'; x: number; z: number; dirX: number; dirZ: number }
  | { type: 'bump'; intensity: number; x: number; z: number }
  | { type: 'boost_start' }
  | { type: 'mini_turbo' }
  | { type: 'shift_victory'; bonus: number }
  | { type: 'shift_defeat' };

export interface InputState {
  throttle: number; // -1..1
  steer: number; // -1 (left) .. 1 (right)
  drift: boolean;
  boost: boolean;
  hornJustPressed: boolean;
}

export interface DayConfig {
  day: number;
  targetPct: number; // 0..100
  durationSec: number;
  clearBonus: number;
  deepDriftChance: number;
  goldenCount: number;
  baseCellValue: number;
  snowfallRate: number;
}

export interface BoxCollider {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  label: string;
}

export interface CircleCollider {
  x: number;
  z: number;
  radius: number;
  label: string;
}

export interface SimState {
  day: number;
  dayConfig: DayConfig;
  cash: number;
  shiftCashEarned: number;
  totalClearedCareer: number;
  timeRemaining: number;
  elapsed: number;
  hitstop: number;
  clearedCells: number;
  totalRoadCells: number;
  clearedPct: number;
  comboCells: number;
  comboPending: number;
  comboMultiplier: number;
  comboTimer: number;
  comboDuration: number;
  bestComboShift: number;
  bestComboCareer: number;
  lastShiftBonus: number;
  outcome: ShiftOutcome;
  upgrades: UpgradeLevels;
  ownedPaints: PaintId[];
  activePaint: PaintId;
  truck: TruckState;
  // 0 = blocked/non-road, 1 = plowed road, 2 = light snow, 3 = deep snow
  grid: Uint8Array;
  goldenDrifts: GoldenDrift[];
  pendingCleared: ClearedCellEvent[];
  events: SimEvent[];
}

export interface HudSnapshot {
  phase: GamePhase;
  pauseReason: PauseReason;
  outcome: ShiftOutcome;
  day: number;
  cash: number;
  shiftCashEarned: number;
  lastShiftBonus: number;
  clearedPct: number;
  targetPct: number;
  timeRemaining: number;
  comboMultiplier: number;
  comboPending: number;
  comboActive: boolean;
  isDrifting: boolean;
  bestComboShift: number;
  bestComboCareer: number;
  inShopZone: boolean;
  goldenRemaining: number;
  goldenTotal: number;
  upgrades: UpgradeLevels;
  ownedPaints: PaintId[];
  activePaint: PaintId;
  canAffordUpgrade: boolean;
  hasSavedProgress: boolean;
  muted: boolean;
  toast: { id: number; text: string; tone: 'gold' | 'info' | 'warm' } | null;
}
