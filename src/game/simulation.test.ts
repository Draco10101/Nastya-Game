import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createDefaultSave,
  getDayConfig,
  GOLDEN_DRIFT_SPOTS,
  isInsideQuadrantBlock,
  isRoadPoint,
  PLAYABLE_LIMIT,
  PLAZA_ISLAND_RADIUS,
  SHOP_ZONE,
  TRUCK_RADIUS,
  TRUCK_SPAWN,
} from './config';
import {
  bankCombo,
  CELL_CLEARED,
  cellIndex,
  createSimState,
  extractSaveData,
  purchaseUpgrade,
  resetShift,
  resolveTruckCollisions,
  sanitizeSaveData,
  selectOrBuyPaint,
  stepSimulation,
  worldToCell,
} from './simulation';
import type { InputState } from './types';

const IDLE_INPUT: InputState = {
  throttle: 0,
  steer: 0,
  drift: false,
  boost: false,
  hornJustPressed: false,
};

test('spawn, shop apron, and all golden drift spots sit on unobstructed road', () => {
  assert.equal(isRoadPoint(TRUCK_SPAWN.x, TRUCK_SPAWN.z), true);
  assert.equal(isInsideQuadrantBlock(TRUCK_SPAWN.x, TRUCK_SPAWN.z, TRUCK_RADIUS), false);
  assert.ok(Math.hypot(TRUCK_SPAWN.x, TRUCK_SPAWN.z) > PLAZA_ISLAND_RADIUS + TRUCK_RADIUS + 4);

  assert.equal(isRoadPoint(SHOP_ZONE.x, SHOP_ZONE.z), true);
  assert.equal(isInsideQuadrantBlock(SHOP_ZONE.x, SHOP_ZONE.z, 0.5), false);

  for (const spot of GOLDEN_DRIFT_SPOTS) {
    assert.equal(isRoadPoint(spot.x, spot.z), true, `spot ${spot.label} must be on road`);
    assert.equal(
      isInsideQuadrantBlock(spot.x, spot.z, TRUCK_RADIUS * 0.9),
      false,
      `spot ${spot.label} must not overlap block`,
    );
  }
});

test('snow grid populates road cells deterministically and starts at 0% cleared', () => {
  const s1 = createSimState();
  const s2 = createSimState();
  assert.ok(s1.totalRoadCells > 1500, 'town should have substantial drivable road cells');
  assert.equal(s1.clearedCells, 0);
  assert.equal(s1.clearedPct, 0);
  assert.deepEqual(Array.from(s1.grid), Array.from(s2.grid));
});

test('game survives first few seconds without input with no crash or defeat', () => {
  const state = createSimState();
  const startTime = state.timeRemaining;
  for (let i = 0; i < 180; i++) {
    stepSimulation(state, IDLE_INPUT, 1 / 60);
  }
  assert.equal(state.outcome, null);
  assert.ok(state.timeRemaining < startTime);
  assert.ok(state.timeRemaining > startTime - 4);
  assert.ok(Math.abs(state.truck.x - TRUCK_SPAWN.x) < 0.01);
  assert.equal(state.clearedCells, 0, 'idle truck should not prematurely clear snow at spawn');
  assert.equal(state.comboPending, 0, 'idle truck should not start a combo');
});

test('driving forward moves truck toward +X, clears snow cells, and starts a combo', () => {
  const state = createSimState();
  const drive: InputState = { ...IDLE_INPUT, throttle: 1 };
  for (let i = 0; i < 45; i++) {
    stepSimulation(state, drive, 1 / 60);
  }
  assert.ok(state.truck.x > TRUCK_SPAWN.x + 2.5, 'truck should advance east along Main Street');
  assert.ok(state.clearedCells > 10, 'plow blade should clear snow cells');
  assert.ok(state.clearedPct > 0);
  assert.ok(state.comboPending > 0);

  const cell = worldToCell(state.truck.x + 1.5, state.truck.z);
  assert.equal(state.grid[cellIndex(cell.cx, cell.cz)], CELL_CLEARED);
});

test('drifting with handbrake activates drift state and raises combo multiplier', () => {
  const state = createSimState();
  // Accelerate up to speed first
  for (let i = 0; i < 35; i++) {
    stepSimulation(state, { ...IDLE_INPUT, throttle: 1 }, 1 / 60);
  }
  // Kick into a handbrake drift turning right
  let sawDrift = false;
  for (let i = 0; i < 55; i++) {
    stepSimulation(state, { ...IDLE_INPUT, throttle: 1, steer: 1, drift: true }, 1 / 60);
    if (state.truck.isDrifting) sawDrift = true;
  }
  assert.equal(sawDrift, true, 'truck should enter drifting state during hard handbrake turn');
  assert.ok(state.comboMultiplier >= 2, 'sustained drift plowing should increase multiplier');

  const cashBefore = state.cash;
  const payout = bankCombo(state);
  assert.ok(payout > 0);
  assert.equal(state.cash, cashBefore + payout);
  assert.equal(state.comboPending, 0);
  assert.equal(state.comboMultiplier, 1);
});

test('collisions push truck smoothly out of central island, quadrant blocks, and fence', () => {
  const state = createSimState();

  // Push into central island
  state.truck.x = 2.0;
  state.truck.z = 0;
  state.truck.vx = -5;
  resolveTruckCollisions(state.truck);
  assert.ok(Math.hypot(state.truck.x, state.truck.z) >= PLAZA_ISLAND_RADIUS + TRUCK_RADIUS - 0.01);

  // Push into outer perimeter fence
  state.truck.x = PLAYABLE_LIMIT + 3;
  state.truck.z = 0;
  resolveTruckCollisions(state.truck);
  assert.ok(state.truck.x <= PLAYABLE_LIMIT - TRUCK_RADIUS + 0.01);

  // Push into NE chamfered block inner face
  state.truck.x = 10.0;
  state.truck.z = -10.0;
  resolveTruckCollisions(state.truck);
  assert.equal(isInsideQuadrantBlock(state.truck.x, state.truck.z, 0), false);
});

test('golden drift awards instant cash, bonus time, and hitstop', () => {
  const state = createSimState();
  const gd = state.goldenDrifts[0];
  state.truck.x = gd.x - 1.5;
  state.truck.z = gd.z;
  state.truck.angle = Math.PI / 2;
  const timeBefore = state.timeRemaining;
  const cashBefore = state.cash;

  stepSimulation(state, IDLE_INPUT, 1 / 60);
  assert.equal(gd.cleared, true);
  assert.ok(state.cash > cashBefore);
  assert.ok(state.timeRemaining > timeBefore);
  assert.ok(state.hitstop > 0);
});

test('shop upgrades and paint purchases validate funds and persist cleanly', () => {
  const state = createSimState();
  assert.equal(purchaseUpgrade(state, 'blade'), false, 'cannot buy without cash');

  state.cash = 300;
  assert.equal(purchaseUpgrade(state, 'blade'), true);
  assert.equal(state.upgrades.blade, 2);
  assert.ok(state.cash < 300);

  assert.equal(selectOrBuyPaint(state, 'pine'), true);
  assert.equal(state.activePaint, 'pine');
  assert.equal(state.ownedPaints.includes('pine'), true);

  const saved = extractSaveData(state);
  const restored = sanitizeSaveData(JSON.parse(JSON.stringify(saved)));
  assert.equal(restored.upgrades.blade, 2);
  assert.equal(restored.activePaint, 'pine');
  assert.deepEqual(sanitizeSaveData('corrupt'), createDefaultSave());
});

test('victory triggers at target %, defeat triggers when timer expires, and difficulty ramps', () => {
  const state = createSimState();
  state.clearedCells = Math.ceil((state.dayConfig.targetPct / 100) * state.totalRoadCells);
  state.clearedPct = 100;
  state.comboPending = 20;
  state.comboMultiplier = 2;

  stepSimulation(state, IDLE_INPUT, 1 / 60);
  assert.equal(state.outcome, 'victory');
  assert.ok(state.lastShiftBonus >= state.dayConfig.clearBonus);
  assert.ok(state.cash >= state.lastShiftBonus + 40);

  resetShift(state, 2);
  assert.equal(state.day, 2);
  assert.equal(state.outcome, null);
  assert.equal(state.clearedCells, 0);
  assert.ok(getDayConfig(3).targetPct > getDayConfig(1).targetPct);
  assert.ok(getDayConfig(3).deepDriftChance > getDayConfig(1).deepDriftChance);

  state.timeRemaining = 0.01;
  stepSimulation(state, IDLE_INPUT, 0.05);
  assert.equal(state.outcome, 'defeat');
});
