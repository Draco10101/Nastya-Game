import type {
  CircleCollider,
  DayConfig,
  PaintDefinition,
  PaintId,
  SaveData,
  UpgradeDefinition,
  UpgradeLevels,
} from './types';

export const WORLD_SIZE = 64;
export const HALF_WORLD = WORLD_SIZE / 2;
export const GRID_N = 64;
export const CELL_SIZE = WORLD_SIZE / GRID_N;

// Playable inner fence perimeter (leaves outer road ring wide and cozy)
export const PLAYABLE_LIMIT = 26.8;

// Road network geometry (single source of truth for visuals, colliders & snow grid)
export const RING_CENTER = 22.4;
export const RING_HALF_WIDTH = 4.2; // road spans 18.2..26.6
export const MAIN_HALF_WIDTH = 4.4; // road spans -4.4..+4.4
export const PLAZA_OUTER_RADIUS = 10.6;
export const PLAZA_ISLAND_RADIUS = 4.0;

// Four identical quadrant sidewalk slabs (with 45-deg chamfer facing the central roundabout)
export const BLOCK_INNER = 4.7;
export const BLOCK_OUTER = 17.9;
export const BLOCK_CHAMFER_SUM = 15.6; // |x| + |z| >= 15.6 => closest point dist = 11.03m

export const SQRT2 = Math.SQRT2;
export const INV_SQRT2 = Math.SQRT1_2;

// Truck dimensions & spawn (open west Main Street facing +X straight at Clock Tower)
export const TRUCK_RADIUS = 1.05;
export const TRUCK_SPAWN = {
  x: -15.2,
  z: 0,
  angle: Math.PI / 2,
};

// Shop drive-in apron pad right along Main Street in front of the NE Frostbell Garage
export const SHOP_ZONE = {
  x: 12.8,
  z: -2.4,
  radius: 2.75,
};

// Circular clock-tower island at the heart of the roundabout
export const ISLAND_COLLIDER: CircleCollider = {
  x: 0,
  z: 0,
  radius: PLAZA_ISLAND_RADIUS,
  label: 'clock-tower-island',
};

// Candidate spawn positions for Golden Priority Drifts (all verified on open road)
export const GOLDEN_DRIFT_SPOTS: Array<{ x: number; z: number; label: string }> = [
  { x: 0, z: -7.5, label: 'Clock Square North' },
  { x: 14.5, z: 1.5, label: 'East Main Street' },
  { x: 0, z: 7.5, label: 'Clock Square South' },
  { x: -22.4, z: -13.0, label: 'Bakery Lane' },
  { x: 22.4, z: -13.0, label: 'Garage Corner' },
  { x: -22.4, z: 13.5, label: 'Lodge Bend' },
  { x: 22.4, z: 13.5, label: 'Bookshop Turn' },
  { x: -11.5, z: -22.4, label: 'North Ridge Blvd' },
  { x: 11.5, z: 22.4, label: 'South Pine Blvd' },
  { x: 0, z: 15.8, label: 'Bell Avenue' },
];

export const UPGRADE_DEFS: UpgradeDefinition[] = [
  {
    id: 'blade',
    name: 'Plow Blade',
    effect: 'Widens your clearing scoop and cuts deep drifts cleanly.',
    maxLevel: 5,
    costs: [55, 130, 260, 460],
    statLabel: (lvl) => `${getBladeWidth(lvl).toFixed(1)}m wide`,
  },
  {
    id: 'engine',
    name: 'Alpine Engine',
    effect: 'Raises top speed and acceleration through heavy snow.',
    maxLevel: 5,
    costs: [60, 145, 290, 500],
    statLabel: (lvl) => `${Math.round(getMaxSpeed(lvl) * 3.2)} km/h`,
  },
  {
    id: 'tires',
    name: 'Chain Tires',
    effect: 'Extends drift combo hold time and sharpens corner control.',
    maxLevel: 5,
    costs: [50, 125, 250, 430],
    statLabel: (lvl) => `${getComboDuration(lvl).toFixed(1)}s hold`,
  },
  {
    id: 'salt',
    name: 'Salt & Turbo',
    effect: 'Stronger boost and trails warm salt that melts stray snow.',
    maxLevel: 5,
    costs: [65, 155, 310, 540],
    statLabel: (lvl) => (lvl === 1 ? 'Base turbo' : `Lv ${lvl} melt trail`),
  },
];

export const PAINT_DEFS: PaintDefinition[] = [
  { id: 'vermilion', name: 'Vermilion Red', hex: '#d94126', colorInt: 0xd94126, cost: 0 },
  { id: 'pine', name: 'Alpine Pine', hex: '#236e4d', colorInt: 0x236e4d, cost: 90 },
  { id: 'honey', name: 'Sunburst Honey', hex: '#e09316', colorInt: 0xe09316, cost: 140 },
  { id: 'cobalt', name: 'Glacier Cobalt', hex: '#2b6199', colorInt: 0x2b6199, cost: 180 },
];

export const SAVE_STORAGE_KEY = 'frostbell_plow_save_v1';

export function createDefaultSave(): SaveData {
  return {
    day: 1,
    cash: 0,
    bestCombo: 0,
    totalCleared: 0,
    upgrades: { blade: 1, engine: 1, tires: 1, salt: 1 },
    ownedPaints: ['vermilion'],
    activePaint: 'vermilion',
  };
}

export function getBladeWidth(level: number): number {
  const widths = [2.8, 3.45, 4.15, 4.85, 5.6];
  return widths[Math.min(widths.length - 1, Math.max(0, level - 1))];
}

export function getMaxSpeed(level: number): number {
  const speeds = [14.0, 16.4, 18.8, 21.2, 23.8];
  return speeds[Math.min(speeds.length - 1, Math.max(0, level - 1))];
}

export function getAcceleration(level: number): number {
  const acc = [26, 30.5, 35.5, 41, 47];
  return acc[Math.min(acc.length - 1, Math.max(0, level - 1))];
}

export function getComboDuration(level: number): number {
  const dur = [3.0, 3.6, 4.2, 4.9, 5.6];
  return dur[Math.min(dur.length - 1, Math.max(0, level - 1))];
}

export function getDriftTurnBonus(level: number): number {
  const bonus = [1.0, 1.12, 1.24, 1.36, 1.48];
  return bonus[Math.min(bonus.length - 1, Math.max(0, level - 1))];
}

export function getBoostPower(level: number): number {
  const power = [1.34, 1.42, 1.5, 1.58, 1.68];
  return power[Math.min(power.length - 1, Math.max(0, level - 1))];
}

export function getSaltRadius(level: number): number {
  if (level <= 1) return 0;
  return 0.85 + (level - 2) * 0.42;
}

export function getUpgradeCost(id: keyof UpgradeLevels, currentLevel: number): number | null {
  const def = UPGRADE_DEFS.find((u) => u.id === id);
  if (!def || currentLevel >= def.maxLevel) return null;
  return def.costs[currentLevel - 1] ?? null;
}

export function getPaintDef(id: PaintId): PaintDefinition {
  return PAINT_DEFS.find((p) => p.id === id) ?? PAINT_DEFS[0];
}

export function getDayConfig(day: number): DayConfig {
  const d = Math.max(1, Math.floor(day));
  return {
    day: d,
    targetPct: Math.min(92, 68 + (d - 1) * 4),
    durationSec: Math.max(90, 120 - Math.min(5, d - 1) * 4),
    clearBonus: 120 + (d - 1) * 65,
    deepDriftChance: Math.min(0.42, 0.14 + (d - 1) * 0.055),
    goldenCount: Math.min(7, 4 + Math.floor((d - 1) / 2)),
    baseCellValue: 1 + (d - 1) * 0.25,
    snowfallRate: Math.min(1.8, 0.85 + (d - 1) * 0.18),
  };
}

/**
 * Returns true if (x, z) is inside one of the 4 chamfered quadrant building blocks.
 */
export function isInsideQuadrantBlock(x: number, z: number, margin = 0): boolean {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const inner = BLOCK_INNER - margin;
  const outer = BLOCK_OUTER + margin;
  const chamfer = BLOCK_CHAMFER_SUM - margin * SQRT2;
  return ax >= inner && ax <= outer && az >= inner && az <= outer && ax + az >= chamfer;
}

/**
 * Returns true if world position (x, z) lies on a drivable paved street or roundabout plaza.
 */
export function isRoadPoint(x: number, z: number): boolean {
  const ax = Math.abs(x);
  const az = Math.abs(z);
  const outerMax = RING_CENTER + RING_HALF_WIDTH;
  if (ax > outerMax || az > outerMax) return false;

  if (Math.hypot(x, z) <= PLAZA_ISLAND_RADIUS + 0.1) return false;
  if (isInsideQuadrantBlock(x, z, 0.05)) return false;

  return true;
}

/**
 * Returns the 5 CCW 2D vertices of the positive-quadrant (+x, +z) chamfered block slab.
 * Mirror signs for the other 3 quadrants.
 */
export function getPositiveBlockVertices(): Array<[number, number]> {
  const cut = BLOCK_CHAMFER_SUM - BLOCK_INNER; // 10.9
  return [
    [BLOCK_INNER, cut],
    [cut, BLOCK_INNER],
    [BLOCK_OUTER, BLOCK_INNER],
    [BLOCK_OUTER, BLOCK_OUTER],
    [BLOCK_INNER, BLOCK_OUTER],
  ];
}
