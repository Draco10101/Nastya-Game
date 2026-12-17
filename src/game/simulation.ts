import {
  BLOCK_CHAMFER_SUM,
  BLOCK_INNER,
  BLOCK_OUTER,
  CELL_SIZE,
  createDefaultSave,
  getAcceleration,
  getBladeWidth,
  getBoostPower,
  getComboDuration,
  getDayConfig,
  getDriftTurnBonus,
  getMaxSpeed,
  getPaintDef,
  getPositiveBlockVertices,
  getSaltRadius,
  getUpgradeCost,
  GOLDEN_DRIFT_SPOTS,
  GRID_N,
  HALF_WORLD,
  INV_SQRT2,
  ISLAND_COLLIDER,
  isRoadPoint,
  PAINT_DEFS,
  PLAYABLE_LIMIT,
  SHOP_ZONE,
  TRUCK_RADIUS,
  TRUCK_SPAWN,
  UPGRADE_DEFS,
} from './config';
import type {
  GoldenDrift,
  InputState,
  PaintId,
  SaveData,
  SimState,
  TruckState,
  UpgradeId,
} from './types';

export const CELL_BLOCKED = 0;
export const CELL_CLEARED = 1;
export const CELL_LIGHT_SNOW = 2;
export const CELL_DEEP_SNOW = 3;

const MULTIPLIER_THRESHOLDS = [
  { mult: 1, cells: 0 },
  { mult: 2, cells: 10 },
  { mult: 3, cells: 24 },
  { mult: 4, cells: 42 },
  { mult: 5, cells: 64 },
  { mult: 6, cells: 92 },
  { mult: 8, cells: 130 },
];

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function damp(current: number, target: number, lambda: number, dt: number): number {
  return current + (target - current) * (1 - Math.exp(-lambda * dt));
}

export function seededRandom(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function worldToCell(x: number, z: number): { cx: number; cz: number } {
  return {
    cx: Math.floor((x + HALF_WORLD) / CELL_SIZE),
    cz: Math.floor((z + HALF_WORLD) / CELL_SIZE),
  };
}

export function cellToWorld(cx: number, cz: number): { x: number; z: number } {
  return {
    x: -HALF_WORLD + (cx + 0.5) * CELL_SIZE,
    z: -HALF_WORLD + (cz + 0.5) * CELL_SIZE,
  };
}

export function cellIndex(cx: number, cz: number): number {
  return cz * GRID_N + cx;
}

export function createInitialTruck(): TruckState {
  return {
    x: TRUCK_SPAWN.x,
    z: TRUCK_SPAWN.z,
    angle: TRUCK_SPAWN.angle,
    vx: 0,
    vz: 0,
    forwardSpeed: 0,
    lateralSpeed: 0,
    angularVel: 0,
    steerVisual: 0,
    wheelSpin: 0,
    bodyRoll: 0,
    bodyPitch: 0,
    squashY: 1,
    isDrifting: false,
    isBoosting: false,
    isBraking: false,
    driftTime: 0,
    driftCharge: 0,
    miniTurboTimer: 0,
    boostFuel: 100,
    inShopZone: false,
    beaconAngle: 0,
    saltCooldown: 0,
    hornTimer: 0,
    bumpCooldown: 0,
  };
}

export function generateSnowGrid(day: number, deepDriftChance: number): {
  grid: Uint8Array;
  totalRoadCells: number;
} {
  const grid = new Uint8Array(GRID_N * GRID_N);
  const rand = seededRandom(1337 + day * 7919);
  let totalRoadCells = 0;

  for (let cz = 0; cz < GRID_N; cz++) {
    for (let cx = 0; cx < GRID_N; cx++) {
      const { x, z } = cellToWorld(cx, cz);
      if (!isRoadPoint(x, z)) {
        grid[cellIndex(cx, cz)] = CELL_BLOCKED;
        continue;
      }

      // Soft clustered snowdrift patches using layered trig waves + jitter
      const wave =
        Math.sin(x * 0.24 + day * 0.7) * Math.cos(z * 0.22 - day * 0.5) * 0.5 +
        Math.sin((x + z) * 0.16 + day) * 0.5;
      const isDeep = wave + (rand() - 0.5) * 0.65 > 0.72 - deepDriftChance * 1.35;
      // Keep the immediate spawn lane lightly dusted so takeoff feels effortless
      const nearSpawn = Math.hypot(x - TRUCK_SPAWN.x, z - TRUCK_SPAWN.z) < 5.5;
      grid[cellIndex(cx, cz)] = isDeep && !nearSpawn ? CELL_DEEP_SNOW : CELL_LIGHT_SNOW;
      totalRoadCells++;
    }
  }

  return { grid, totalRoadCells };
}

export function generateGoldenDrifts(day: number, count: number): GoldenDrift[] {
  const rand = seededRandom(4201 + day * 3571);
  const pool = [...GOLDEN_DRIFT_SPOTS];
  // Always keep Clock Square North on Day 1 for an immediate visible landmark goal
  const chosen: Array<{ x: number; z: number; label: string }> = [];
  if (day === 1 && pool.length > 0) {
    chosen.push(pool.shift()!);
  }
  while (chosen.length < count && pool.length > 0) {
    const idx = Math.floor(rand() * pool.length);
    chosen.push(pool.splice(idx, 1)[0]);
  }
  return chosen.map((spot, i) => ({
    id: i + 1,
    x: spot.x,
    z: spot.z,
    radius: 2.15,
    label: spot.label,
    cleared: false,
  }));
}

export function createSimState(save: SaveData = createDefaultSave()): SimState {
  const dayConfig = getDayConfig(save.day);
  const { grid, totalRoadCells } = generateSnowGrid(dayConfig.day, dayConfig.deepDriftChance);
  const goldenDrifts = generateGoldenDrifts(dayConfig.day, dayConfig.goldenCount);

  return {
    day: dayConfig.day,
    dayConfig,
    cash: save.cash,
    shiftCashEarned: 0,
    totalClearedCareer: save.totalCleared,
    timeRemaining: dayConfig.durationSec,
    elapsed: 0,
    hitstop: 0,
    clearedCells: 0,
    totalRoadCells,
    clearedPct: 0,
    comboCells: 0,
    comboPending: 0,
    comboMultiplier: 1,
    comboTimer: 0,
    comboDuration: getComboDuration(save.upgrades.tires),
    bestComboShift: 0,
    bestComboCareer: save.bestCombo,
    lastShiftBonus: 0,
    outcome: null,
    upgrades: { ...save.upgrades },
    ownedPaints: [...save.ownedPaints],
    activePaint: save.activePaint,
    truck: createInitialTruck(),
    grid,
    goldenDrifts,
    pendingCleared: [],
    events: [],
  };
}

export function extractSaveData(state: SimState): SaveData {
  return {
    day: state.day,
    cash: state.cash,
    bestCombo: state.bestComboCareer,
    totalCleared: state.totalClearedCareer,
    upgrades: { ...state.upgrades },
    ownedPaints: [...state.ownedPaints],
    activePaint: state.activePaint,
  };
}

export function sanitizeSaveData(raw: unknown): SaveData {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Record<string, unknown>;
  const day = typeof r.day === 'number' && Number.isFinite(r.day) ? Math.max(1, Math.floor(r.day)) : 1;
  const cash = typeof r.cash === 'number' && Number.isFinite(r.cash) ? Math.max(0, Math.floor(r.cash)) : 0;
  const bestCombo =
    typeof r.bestCombo === 'number' && Number.isFinite(r.bestCombo) ? Math.max(0, Math.floor(r.bestCombo)) : 0;
  const totalCleared =
    typeof r.totalCleared === 'number' && Number.isFinite(r.totalCleared)
      ? Math.max(0, Math.floor(r.totalCleared))
      : 0;

  const upRaw = (r.upgrades && typeof r.upgrades === 'object' ? r.upgrades : {}) as Record<string, unknown>;
  const clampLvl = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(Math.floor(v), 1, 5) : 1;
  const upgrades = {
    blade: clampLvl(upRaw.blade),
    engine: clampLvl(upRaw.engine),
    tires: clampLvl(upRaw.tires),
    salt: clampLvl(upRaw.salt),
  };

  const validPaints = new Set(PAINT_DEFS.map((p) => p.id));
  const ownedPaints: PaintId[] = ['vermilion'];
  if (Array.isArray(r.ownedPaints)) {
    for (const item of r.ownedPaints) {
      if (typeof item === 'string' && validPaints.has(item as PaintId) && !ownedPaints.includes(item as PaintId)) {
        ownedPaints.push(item as PaintId);
      }
    }
  }

  const activePaint: PaintId =
    typeof r.activePaint === 'string' && ownedPaints.includes(r.activePaint as PaintId)
      ? (r.activePaint as PaintId)
      : 'vermilion';

  return { day, cash, bestCombo, totalCleared, upgrades, ownedPaints, activePaint };
}

export function resetShift(state: SimState, targetDay?: number): void {
  const nextDay = targetDay ?? state.day;
  const dayConfig = getDayConfig(nextDay);
  const { grid, totalRoadCells } = generateSnowGrid(dayConfig.day, dayConfig.deepDriftChance);
  state.day = dayConfig.day;
  state.dayConfig = dayConfig;
  state.shiftCashEarned = 0;
  state.timeRemaining = dayConfig.durationSec;
  state.hitstop = 0;
  state.clearedCells = 0;
  state.totalRoadCells = totalRoadCells;
  state.clearedPct = 0;
  state.comboCells = 0;
  state.comboPending = 0;
  state.comboMultiplier = 1;
  state.comboTimer = 0;
  state.comboDuration = getComboDuration(state.upgrades.tires);
  state.bestComboShift = 0;
  state.lastShiftBonus = 0;
  state.outcome = null;
  state.truck = createInitialTruck();
  state.grid = grid;
  state.goldenDrifts = generateGoldenDrifts(dayConfig.day, dayConfig.goldenCount);
  state.pendingCleared.length = 0;
  state.events.length = 0;
}

export function computeMultiplier(comboCells: number, driftBonusCells: number): number {
  const effective = comboCells + driftBonusCells;
  let mult = 1;
  for (const t of MULTIPLIER_THRESHOLDS) {
    if (effective >= t.cells) mult = t.mult;
  }
  return mult;
}

export function bankCombo(state: SimState): number {
  if (state.comboPending <= 0) {
    state.comboCells = 0;
    state.comboMultiplier = 1;
    state.comboTimer = 0;
    return 0;
  }
  const payout = Math.round(state.comboPending * state.comboMultiplier);
  state.cash += payout;
  state.shiftCashEarned += payout;
  if (payout > state.bestComboShift) state.bestComboShift = payout;
  if (payout > state.bestComboCareer) state.bestComboCareer = payout;
  if (state.comboMultiplier >= 2 || payout >= 15) {
    state.events.push({
      type: 'combo_bank',
      payout,
      multiplier: state.comboMultiplier,
      cells: state.comboCells,
    });
  }
  state.comboCells = 0;
  state.comboPending = 0;
  state.comboMultiplier = 1;
  state.comboTimer = 0;
  return payout;
}

export function canAffordAnyUpgrade(state: SimState): boolean {
  for (const def of UPGRADE_DEFS) {
    const cost = getUpgradeCost(def.id, state.upgrades[def.id]);
    if (cost !== null && state.cash >= cost) return true;
  }
  return false;
}

export function purchaseUpgrade(state: SimState, id: UpgradeId): boolean {
  const current = state.upgrades[id];
  const cost = getUpgradeCost(id, current);
  if (cost === null || state.cash < cost) return false;
  state.cash -= cost;
  state.upgrades[id] = current + 1;
  state.comboDuration = getComboDuration(state.upgrades.tires);
  return true;
}

export function selectOrBuyPaint(state: SimState, id: PaintId): boolean {
  if (state.ownedPaints.includes(id)) {
    state.activePaint = id;
    return true;
  }
  const def = getPaintDef(id);
  if (state.cash < def.cost) return false;
  state.cash -= def.cost;
  state.ownedPaints.push(id);
  state.activePaint = id;
  return true;
}

const POS_BLOCK_VERTS = getPositiveBlockVertices();

/**
 * Exact minimum push-out of circle (px, pz, r) from a single convex CCW polygon.
 * Returns null if not overlapping, or { nx, nz, pen } push vector.
 */
function circleVsPositiveChamferBlock(
  ax: number,
  az: number,
  r: number,
): { nx: number; nz: number; pen: number } | null {
  // Fast AABB reject
  if (
    ax < BLOCK_INNER - r ||
    ax > BLOCK_OUTER + r ||
    az < BLOCK_INNER - r ||
    az > BLOCK_OUTER + r
  ) {
    return null;
  }

  // Check if center is strictly inside the convex 5-gon
  const dLeft = ax - BLOCK_INNER;
  const dRight = BLOCK_OUTER - ax;
  const dBottom = az - BLOCK_INNER;
  const dTop = BLOCK_OUTER - az;
  const dChamfer = (ax + az - BLOCK_CHAMFER_SUM) * INV_SQRT2;

  if (dLeft >= 0 && dRight >= 0 && dBottom >= 0 && dTop >= 0 && dChamfer >= 0) {
    // Push out along the shallowest face
    let minD = dLeft;
    let nx = -1;
    let nz = 0;
    if (dRight < minD) {
      minD = dRight;
      nx = 1;
      nz = 0;
    }
    if (dBottom < minD) {
      minD = dBottom;
      nx = 0;
      nz = -1;
    }
    if (dTop < minD) {
      minD = dTop;
      nx = 0;
      nz = 1;
    }
    if (dChamfer < minD) {
      minD = dChamfer;
      nx = -INV_SQRT2;
      nz = -INV_SQRT2;
    }
    return { nx, nz, pen: minD + r };
  }

  // Outside: find closest point on the 5 polygon edges
  let bestDistSq = r * r;
  let bestCx = 0;
  let bestCz = 0;
  let hit = false;

  for (let i = 0; i < POS_BLOCK_VERTS.length; i++) {
    const [x1, z1] = POS_BLOCK_VERTS[i];
    const [x2, z2] = POS_BLOCK_VERTS[(i + 1) % POS_BLOCK_VERTS.length];
    const ex = x2 - x1;
    const ez = z2 - z1;
    const lenSq = ex * ex + ez * ez;
    const t = lenSq > 0 ? clamp(((ax - x1) * ex + (az - z1) * ez) / lenSq, 0, 1) : 0;
    const cx = x1 + ex * t;
    const cz = z1 + ez * t;
    const dx = ax - cx;
    const dz = az - cz;
    const dSq = dx * dx + dz * dz;
    if (dSq < bestDistSq) {
      bestDistSq = dSq;
      bestCx = cx;
      bestCz = cz;
      hit = true;
    }
  }

  if (!hit) return null;
  const dist = Math.sqrt(bestDistSq);
  if (dist < 1e-5) {
    return { nx: -INV_SQRT2, nz: -INV_SQRT2, pen: r };
  }
  return {
    nx: (ax - bestCx) / dist,
    nz: (az - bestCz) / dist,
    pen: r - dist,
  };
}

export function resolveTruckCollisions(truck: TruckState): number {
  let maxImpact = 0;
  const r = TRUCK_RADIUS;

  const applyBounce = (nx: number, nz: number, pen: number) => {
    truck.x += nx * pen;
    truck.z += nz * pen;
    const vn = truck.vx * nx + truck.vz * nz;
    if (vn < 0) {
      const impact = -vn;
      if (impact > maxImpact) maxImpact = impact;
      // Cozy forgiving restitution: slide cleanly along curbs without sticking
      const restitution = 0.28;
      truck.vx -= (1 + restitution) * vn * nx;
      truck.vz -= (1 + restitution) * vn * nz;
      // Mild tangential scrape damping
      truck.vx *= 0.94;
      truck.vz *= 0.94;
    }
  };

  // 1. Outer split-rail fence perimeter
  const limit = PLAYABLE_LIMIT - r;
  if (truck.x < -limit) applyBounce(1, 0, -limit - truck.x);
  if (truck.x > limit) applyBounce(-1, 0, truck.x - limit);
  if (truck.z < -limit) applyBounce(0, 1, -limit - truck.z);
  if (truck.z > limit) applyBounce(0, -1, truck.z - limit);

  // 2. Central Clock Tower circular island
  const dx = truck.x - ISLAND_COLLIDER.x;
  const dz = truck.z - ISLAND_COLLIDER.z;
  const dist = Math.hypot(dx, dz);
  const minDist = ISLAND_COLLIDER.radius + r;
  if (dist < minDist) {
    if (dist > 1e-5) {
      applyBounce(dx / dist, dz / dist, minDist - dist);
    } else {
      applyBounce(-1, 0, minDist);
    }
  }

  // 3. Nearest chamfered quadrant block (use symmetry into positive quadrant)
  const sx = truck.x >= 0 ? 1 : -1;
  const sz = truck.z >= 0 ? 1 : -1;
  const blockHit = circleVsPositiveChamferBlock(Math.abs(truck.x), Math.abs(truck.z), r);
  if (blockHit) {
    applyBounce(blockHit.nx * sx, blockHit.nz * sz, blockHit.pen);
  }

  return maxImpact;
}

function clearCellsAlongDisc(
  state: SimState,
  centerX: number,
  centerZ: number,
  radius: number,
  bySalt: boolean,
  sprayDirX: number,
  sprayDirZ: number,
): { count: number; deepCount: number } {
  const minC = worldToCell(centerX - radius, centerZ - radius);
  const maxC = worldToCell(centerX + radius, centerZ + radius);
  const rSq = radius * radius;
  let count = 0;
  let deepCount = 0;
  const baseVal = state.dayConfig.baseCellValue;

  const cz0 = Math.max(0, minC.cz);
  const cz1 = Math.min(GRID_N - 1, maxC.cz);
  const cx0 = Math.max(0, minC.cx);
  const cx1 = Math.min(GRID_N - 1, maxC.cx);

  for (let cz = cz0; cz <= cz1; cz++) {
    for (let cx = cx0; cx <= cx1; cx++) {
      const idx = cellIndex(cx, cz);
      const val = state.grid[idx];
      if (val !== CELL_LIGHT_SNOW && val !== CELL_DEEP_SNOW) continue;
      const { x, z } = cellToWorld(cx, cz);
      const dx = x - centerX;
      const dz = z - centerZ;
      if (dx * dx + dz * dz > rSq) continue;

      const wasDeep = val === CELL_DEEP_SNOW;
      state.grid[idx] = CELL_CLEARED;
      state.clearedCells++;
      state.totalClearedCareer++;
      count++;
      if (wasDeep) deepCount++;

      const cellPay = wasDeep ? baseVal * 2.2 : baseVal;
      state.comboPending += cellPay;
      state.comboCells += wasDeep ? 2 : 1;

      state.pendingCleared.push({
        cx,
        cz,
        x,
        z,
        wasDeep,
        bySalt,
        dirX: sprayDirX,
        dirZ: sprayDirZ,
      });
    }
  }

  return { count, deepCount };
}

export function stepSimulation(state: SimState, input: InputState, rawDt: number): void {
  const dt = Math.min(Math.max(rawDt, 0), 0.05);
  state.pendingCleared.length = 0;
  state.events.length = 0;

  // Always rotate roof beacon smoothly
  state.truck.beaconAngle = (state.truck.beaconAngle + dt * 6.5) % (Math.PI * 2);

  if (state.outcome !== null) return;

  // Real-time brief hitstop freeze for punchy golden drift / heavy impacts
  if (state.hitstop > 0) {
    state.hitstop = Math.max(0, state.hitstop - dt);
    return;
  }

  state.elapsed += dt;
  const truck = state.truck;

  if (truck.bumpCooldown > 0) truck.bumpCooldown = Math.max(0, truck.bumpCooldown - dt);
  if (truck.hornTimer > 0) truck.hornTimer = Math.max(0, truck.hornTimer - dt);
  if (input.hornJustPressed && truck.hornTimer <= 0) {
    truck.hornTimer = 0.42;
    truck.squashY = 1.14;
  }

  // Forward (+Z local) and Right (+X local) unit vectors
  const fx = Math.sin(truck.angle);
  const fz = Math.cos(truck.angle);
  const rx = -fz;
  const rz = fx;

  let forwardSpeed = truck.vx * fx + truck.vz * fz;
  let lateralSpeed = truck.vx * rx + truck.vz * rz;

  const baseMaxSpeed = getMaxSpeed(state.upgrades.engine);
  const baseAccel = getAcceleration(state.upgrades.engine);
  const driftTurnBonus = getDriftTurnBonus(state.upgrades.tires);
  const boostPower = getBoostPower(state.upgrades.salt);

  // Boost & mini-turbo handling
  const wasBoosting = truck.isBoosting;
  if (truck.miniTurboTimer > 0) {
    truck.miniTurboTimer = Math.max(0, truck.miniTurboTimer - dt);
  }
  const wantsBoost = input.boost && truck.boostFuel > 4 && input.throttle >= 0;
  truck.isBoosting = wantsBoost || truck.miniTurboTimer > 0;
  if (wantsBoost) {
    const drain = 34 - (state.upgrades.salt - 1) * 2.5;
    truck.boostFuel = Math.max(0, truck.boostFuel - drain * dt);
    if (!wasBoosting) state.events.push({ type: 'boost_start' });
  } else {
    const passiveRegen = 6 + (state.upgrades.salt - 1) * 2.2;
    truck.boostFuel = Math.min(100, truck.boostFuel + passiveRegen * dt);
  }

  const speedCap = truck.isBoosting ? baseMaxSpeed * boostPower : baseMaxSpeed;
  const accel = truck.isBoosting ? baseAccel * 1.48 : baseAccel;
  const throttle = truck.isBoosting && input.throttle <= 0 ? 1 : clamp(input.throttle, -1, 1);

  truck.isBraking =
    (throttle < -0.1 && forwardSpeed > 1.2) ||
    (throttle > 0.1 && forwardSpeed < -1.2) ||
    (input.drift && Math.abs(forwardSpeed) > 3.5);

  if (throttle > 0.05) {
    const mult = forwardSpeed < 0 ? 1.85 : 1.0;
    forwardSpeed += accel * throttle * mult * dt;
  } else if (throttle < -0.05) {
    const mult = forwardSpeed > 0 ? 1.95 : 0.72;
    forwardSpeed += accel * throttle * mult * dt;
  } else {
    // Cozy natural rolling drag
    forwardSpeed = damp(forwardSpeed, 0, 2.8, dt);
  }

  // Clamp forward/reverse speed
  const maxReverse = baseMaxSpeed * 0.46;
  forwardSpeed = clamp(forwardSpeed, -maxReverse, speedCap);

  // Steering (arcade-snappy, responsive at low speed, reverses naturally in reverse)
  const steerInput = clamp(input.steer, -1, 1);
  const speedRatio = clamp(Math.abs(forwardSpeed) / 4.2, 0, 1);
  const reverseSign = forwardSpeed >= -0.3 ? 1 : -1;
  const handbrakeDrift = input.drift && Math.abs(forwardSpeed) > 4.2;
  const baseTurnRate = handbrakeDrift ? 3.25 * driftTurnBonus : 2.35 * (0.94 + driftTurnBonus * 0.08);
  const targetAngVel = -steerInput * baseTurnRate * speedRatio * reverseSign;
  truck.angularVel = damp(truck.angularVel, targetAngVel, handbrakeDrift ? 8.5 : 10.5, dt);
  truck.angle += truck.angularVel * dt;

  // Recompute heading basis after turn (preserves juicy sideways momentum!)
  const nfx = Math.sin(truck.angle);
  const nfz = Math.cos(truck.angle);
  const nrx = -nfz;
  const nrz = nfx;

  // Transform prior velocity into new local frame to get natural slip angle
  const worldVx = fx * forwardSpeed + rx * lateralSpeed;
  const worldVz = fz * forwardSpeed + rz * lateralSpeed;
  forwardSpeed = worldVx * nfx + worldVz * nfz;
  lateralSpeed = worldVx * nrx + worldVz * nrz;

  // Kick rear slightly on handbrake initiation for tactile arcade drift feel
  if (handbrakeDrift && Math.abs(steerInput) > 0.1) {
    lateralSpeed += steerInput * 3.8 * dt * Math.min(1.5, Math.abs(forwardSpeed) / 8);
    // Slight speed bleed only when really sliding hard
    forwardSpeed *= 1 - 0.18 * dt;
  }

  // Lateral grip: loose while drifting, planted when straightening out
  const lateralGrip = handbrakeDrift ? 2.1 : 7.8;
  lateralSpeed = damp(lateralSpeed, 0, lateralGrip, dt);
  lateralSpeed = clamp(lateralSpeed, -baseMaxSpeed * 0.85, baseMaxSpeed * 0.85);

  const wasDrifting = truck.isDrifting;
  const absLat = Math.abs(lateralSpeed);
  truck.isDrifting =
    Math.abs(forwardSpeed) > 4.0 &&
    ((handbrakeDrift && (absLat > 1.35 || Math.abs(steerInput) > 0.15)) || absLat > 2.85);

  if (truck.isDrifting) {
    truck.driftTime += dt;
    truck.driftCharge = Math.min(1, truck.driftCharge + dt * 0.65);
    truck.boostFuel = Math.min(100, truck.boostFuel + 12 * dt);
  } else {
    // Releasing a juicy sustained drift awards a crisp mini-turbo pop!
    if (wasDrifting && truck.driftCharge >= 0.72 && forwardSpeed > 5.0) {
      truck.miniTurboTimer = 0.52;
      truck.squashY = 0.9;
      state.events.push({ type: 'mini_turbo' });
    }
    truck.driftTime = 0;
    truck.driftCharge = Math.max(0, truck.driftCharge - dt * 2.5);
  }

  truck.vx = nfx * forwardSpeed + nrx * lateralSpeed;
  truck.vz = nfz * forwardSpeed + nrz * lateralSpeed;
  truck.forwardSpeed = forwardSpeed;
  truck.lateralSpeed = lateralSpeed;

  // Integrate position & resolve cozy collisions
  truck.x += truck.vx * dt;
  truck.z += truck.vz * dt;

  const impact = resolveTruckCollisions(truck);
  if (impact > 3.2 && truck.bumpCooldown <= 0) {
    truck.bumpCooldown = 0.24;
    truck.squashY = 0.88;
    state.events.push({
      type: 'bump',
      intensity: clamp(impact / 14, 0.2, 1),
      x: truck.x + nfx * 1.1,
      z: truck.z + nfz * 1.1,
    });
  }

  // Secondary suspension visuals (roll outward in turns, pitch on gas/brake)
  truck.steerVisual = damp(truck.steerVisual, -steerInput * 0.48, 12, dt);
  truck.wheelSpin += (forwardSpeed * dt) / 0.46;
  const targetRoll = clamp(lateralSpeed * 0.028 + truck.angularVel * 0.045, -0.22, 0.22);
  const targetPitch = clamp((truck.isBoosting ? -0.09 : 0) + (truck.isBraking ? 0.08 : -throttle * 0.04), -0.14, 0.14);
  truck.bodyRoll = damp(truck.bodyRoll, targetRoll, 9, dt);
  truck.bodyPitch = damp(truck.bodyPitch, targetPitch, 9, dt);
  truck.squashY = damp(truck.squashY, 1, 12, dt);

  // Check if inside Garage Shop drive-in apron
  truck.inShopZone = Math.hypot(truck.x - SHOP_ZONE.x, truck.z - SHOP_ZONE.z) <= SHOP_ZONE.radius;

  // Plow blade sweep across 3 overlapping discs along the front blade edge
  const bladeWidth = getBladeWidth(state.upgrades.blade);
  const bladeOffset = 1.92;
  const bladeCenterX = truck.x + nfx * bladeOffset;
  const bladeCenterZ = truck.z + nfz * bladeOffset;
  const halfBlade = bladeWidth * 0.5;
  const discR = Math.max(0.72, bladeWidth * 0.28);
  const samples = Math.max(3, Math.ceil(bladeWidth / 0.85));

  // Snow sprays outward toward the blade's angled curl side (and drift outside)
  const spraySign = truck.isDrifting ? (lateralSpeed >= 0 ? -1 : 1) : 1;
  const sprayDirX = nrx * spraySign * 0.85 + nfx * 0.5;
  const sprayDirZ = nrz * spraySign * 0.85 + nfz * 0.5;

  let clearedThisStep = 0;
  let deepThisStep = 0;

  // Only plow when the truck is actually moving or pivoting so idle spawn stays clean at 0%
  if (Math.hypot(truck.vx, truck.vz) > 0.35 || Math.abs(truck.angularVel) > 0.15) {
    for (let i = 0; i < samples; i++) {
      const t = samples === 1 ? 0 : (i / (samples - 1)) * 2 - 1;
      const sx = bladeCenterX + nrx * (t * (halfBlade - discR * 0.35));
      const sz = bladeCenterZ + nrz * (t * (halfBlade - discR * 0.35));
      const res = clearCellsAlongDisc(state, sx, sz, discR, false, sprayDirX, sprayDirZ);
      clearedThisStep += res.count;
      deepThisStep += res.deepCount;
    }
  }

  // Slight tactile resistance when smashing through deep drifts (mitigated by blade upgrades)
  if (deepThisStep > 0 && !truck.isBoosting) {
    const bladeFactor = Math.max(0.18, 1 - (state.upgrades.blade - 1) * 0.2);
    const drag = Math.min(0.12, deepThisStep * 0.018 * bladeFactor);
    truck.vx *= 1 - drag;
    truck.vz *= 1 - drag;
    if (deepThisStep >= 2) {
      state.events.push({
        type: 'deep_drift',
        x: bladeCenterX,
        z: bladeCenterZ,
        dirX: sprayDirX,
        dirZ: sprayDirZ,
      });
    }
  }

  // Salt spreader trailing melt (Lv 2+)
  const saltR = getSaltRadius(state.upgrades.salt);
  if (saltR > 0 && Math.abs(forwardSpeed) > 1.8) {
    truck.saltCooldown -= dt;
    if (truck.saltCooldown <= 0) {
      truck.saltCooldown = 0.06;
      const rearX = truck.x - nfx * 1.85;
      const rearZ = truck.z - nfz * 1.85;
      const saltRes = clearCellsAlongDisc(state, rearX, rearZ, saltR, true, -nfx * 0.4, -nfz * 0.4);
      clearedThisStep += saltRes.count;
    }
  }

  // Golden Priority Drift pickup check
  for (const gd of state.goldenDrifts) {
    if (gd.cleared) continue;
    const distBlade = Math.hypot(bladeCenterX - gd.x, bladeCenterZ - gd.z);
    const distBody = Math.hypot(truck.x - gd.x, truck.z - gd.z);
    if (distBlade <= gd.radius + halfBlade * 0.55 || distBody <= gd.radius + TRUCK_RADIUS) {
      gd.cleared = true;
      const bonusSec = 6;
      const basePayout = 35 + (state.day - 1) * 15;
      const payout = Math.round(basePayout * Math.max(1, state.comboMultiplier));
      state.cash += payout;
      state.shiftCashEarned += payout;
      state.timeRemaining += bonusSec;
      truck.boostFuel = Math.min(100, truck.boostFuel + 35);
      state.comboCells += 12;
      state.comboPending += basePayout * 0.5;
      state.comboTimer = state.comboDuration;
      state.hitstop = 0.045;
      truck.squashY = 1.12;
      // Also burst-clear snow right around the golden drift
      const burst = clearCellsAlongDisc(state, gd.x, gd.z, 2.3, false, sprayDirX, sprayDirZ);
      clearedThisStep += burst.count;
      state.events.push({
        type: 'golden_drift',
        x: gd.x,
        z: gd.z,
        payout,
        bonusSec,
        label: gd.label,
      });
    }
  }

  // Update combo & drift multiplier
  if (clearedThisStep > 0) {
    state.comboTimer = state.comboDuration;
    truck.boostFuel = Math.min(100, truck.boostFuel + clearedThisStep * 0.45);
    const prevMult = state.comboMultiplier;
    const driftBoost = truck.isDrifting ? Math.floor(truck.driftTime * 14) + 6 : 0;
    const nextMult = computeMultiplier(state.comboCells, driftBoost);
    if (nextMult > prevMult) {
      state.comboMultiplier = nextMult;
      state.events.push({ type: 'combo_up', multiplier: nextMult });
    }
    state.clearedPct =
      state.totalRoadCells > 0 ? Math.min(100, (state.clearedCells / state.totalRoadCells) * 100) : 100;
  } else if (state.comboTimer > 0) {
    // Drifting slows combo timer decay so linking wide curves feels generous
    const decayRate = truck.isDrifting ? 0.52 : 1.0;
    state.comboTimer -= dt * decayRate;
    if (state.comboTimer <= 0) {
      bankCombo(state);
    }
  }

  // Shift victory / timer checks
  if (state.clearedPct >= state.dayConfig.targetPct) {
    bankCombo(state);
    const timeBonus = Math.round(state.timeRemaining * 1.5);
    const totalBonus = state.dayConfig.clearBonus + timeBonus;
    state.cash += totalBonus;
    state.shiftCashEarned += totalBonus;
    state.lastShiftBonus = totalBonus;
    state.outcome = 'victory';
    state.events.push({ type: 'shift_victory', bonus: totalBonus });
    return;
  }

  state.timeRemaining = Math.max(0, state.timeRemaining - dt);
  if (state.timeRemaining <= 0) {
    bankCombo(state);
    state.outcome = 'defeat';
    state.events.push({ type: 'shift_defeat' });
  }
}
