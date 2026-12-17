import * as THREE from 'three';
import {
  BLOCK_CHAMFER_SUM,
  BLOCK_INNER,
  BLOCK_OUTER,
  CELL_SIZE,
  getPositiveBlockVertices,
  GRID_N,
  HALF_WORLD,
  PLAYABLE_LIMIT,
  PLAZA_ISLAND_RADIUS,
  PLAZA_OUTER_RADIUS,
  RING_CENTER,
  SHOP_ZONE,
  WORLD_SIZE,
} from './config';
import {
  CELL_CLEARED,
  CELL_DEEP_SNOW,
  CELL_LIGHT_SNOW,
  cellIndex,
  cellToWorld,
  seededRandom,
} from './simulation';
import type { ProceduralTextures } from './textures';
import type { ClearedCellEvent, GoldenDrift } from './types';

interface Particle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  rotX: number;
  rotY: number;
  gravity: number;
  color: THREE.Color;
}

interface SmokePuff {
  originIdx: number;
  phase: number;
  speed: number;
  driftX: number;
  driftZ: number;
}

interface SnowPuffEntry {
  gridIdx: number;
  x: number;
  z: number;
  rotY: number;
  baseXZ: number;
  baseY: number;
  scale: number;
  targetScale: number;
}

interface GoldenBeaconMesh {
  group: THREE.Group;
  star: THREE.Mesh;
  ring: THREE.Mesh;
}

const PARTICLE_CAP = 260;
const SNOW_MASK_SIZE = 256;
const ROAD_DECAL_SIZE = 512;

// Pre-allocated scratch helpers (zero GC inside update loop)
const _dummy = new THREE.Object3D();
const _color = new THREE.Color();
const _colSnow = new THREE.Color(0xf4f9ff);
const _colIce = new THREE.Color(0xcce2f6);
const _colGold = new THREE.Color(0xffbe2e);
const _colSalt = new THREE.Color(0xf6e6b8);
const _colBoost = new THREE.Color(0xff8c2b);

export interface TownWorld {
  group: THREE.Group;
  snowMaskCanvas: HTMLCanvasElement;
  syncFullSnowGrid: (grid: Uint8Array, goldenDrifts: GoldenDrift[]) => void;
  applyClearedCells: (events: ClearedCellEvent[], bladeWidth: number) => void;
  spawnBurst: (
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    kind: 'snow' | 'deep' | 'gold' | 'salt' | 'boost' | 'drift',
  ) => void;
  updateEffects: (dt: number, elapsed: number, snowfallRate: number, goldenDrifts: GoldenDrift[], inShopZone: boolean) => void;
  dispose: () => void;
}

function makeChamferSlabGeometry(
  sx: number,
  sz: number,
  height: number,
  inset = 0,
): THREE.ExtrudeGeometry {
  const raw = getPositiveBlockVertices();
  const cut = BLOCK_CHAMFER_SUM - BLOCK_INNER;
  const pts: Array<[number, number]> = raw.map(([vx, vz]) => {
    let x = vx;
    let z = vz;
    if (inset > 0) {
      if (x === BLOCK_INNER) x += inset;
      else if (x === BLOCK_OUTER) x -= inset;
      else if (Math.abs(x - cut) < 0.01) x += inset * 0.42;

      if (z === BLOCK_INNER) z += inset;
      else if (z === BLOCK_OUTER) z -= inset;
      else if (Math.abs(z - cut) < 0.01) z += inset * 0.42;
    }
    // Map world (x, z) -> Shape (x, -z) so rotateX(-PI/2) puts it back at (x, +y, z)
    return [x * sx, -z * sz];
  });

  // Ensure CCW winding so outward normals face up
  let area = 0;
  for (let i = 0; i < pts.length; i++) {
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[(i + 1) % pts.length];
    area += x1 * y2 - x2 * y1;
  }
  if (area < 0) pts.reverse();

  const shape = new THREE.Shape();
  shape.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) {
    shape.lineTo(pts[i][0], pts[i][1]);
  }
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: height,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.04,
    bevelSegments: 1,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function createRoadMarkingsTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = ROAD_DECAL_SIZE;
  canvas.height = ROAD_DECAL_SIZE;
  const ctx = canvas.getContext('2d')!;
  const toPx = (w: number) => ((w + HALF_WORLD) / WORLD_SIZE) * ROAD_DECAL_SIZE;
  const scale = ROAD_DECAL_SIZE / WORLD_SIZE;

  ctx.clearRect(0, 0, ROAD_DECAL_SIZE, ROAD_DECAL_SIZE);

  // Subtle decorative stone cobble ring on the central roundabout
  ctx.strokeStyle = 'rgba(204, 214, 224, 0.16)';
  ctx.lineWidth = 1.6 * scale;
  ctx.beginPath();
  ctx.arc(toPx(0), toPx(0), 7.2 * scale, 0, Math.PI * 2);
  ctx.stroke();

  // Warm cream-gold dashed centerlines along Main Street & Bell Avenue
  ctx.strokeStyle = 'rgba(242, 206, 126, 0.56)';
  ctx.lineWidth = 0.24 * scale;
  ctx.setLineDash([1.15 * scale, 1.05 * scale]);

  const drawSeg = (x1: number, z1: number, x2: number, z2: number) => {
    ctx.beginPath();
    ctx.moveTo(toPx(x1), toPx(z1));
    ctx.lineTo(toPx(x2), toPx(z2));
    ctx.stroke();
  };

  drawSeg(-RING_CENTER, 0, -PLAZA_OUTER_RADIUS - 0.8, 0);
  drawSeg(PLAZA_OUTER_RADIUS + 0.8, 0, RING_CENTER, 0);
  drawSeg(0, -RING_CENTER, 0, -PLAZA_OUTER_RADIUS - 0.8);
  drawSeg(0, PLAZA_OUTER_RADIUS + 0.8, 0, RING_CENTER);

  // Outer ring dashed centerlines
  drawSeg(-RING_CENTER, -RING_CENTER, RING_CENTER, -RING_CENTER);
  drawSeg(-RING_CENTER, RING_CENTER, RING_CENTER, RING_CENTER);
  drawSeg(-RING_CENTER, -RING_CENTER, -RING_CENTER, RING_CENTER);
  drawSeg(RING_CENTER, -RING_CENTER, RING_CENTER, RING_CENTER);

  // Crisp crosswalk stripes near Town Square approaches
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(242, 240, 232, 0.62)';
  const drawCrosswalk = (cx: number, cz: number, vertical: boolean) => {
    for (let i = -3; i <= 3; i++) {
      const off = i * 0.95;
      if (vertical) {
        ctx.fillRect(toPx(cx - 0.65), toPx(cz + off - 0.24), 1.3 * scale, 0.48 * scale);
      } else {
        ctx.fillRect(toPx(cx + off - 0.24), toPx(cz - 0.65), 0.48 * scale, 1.3 * scale);
      }
    }
  };
  drawCrosswalk(-11.8, 0, true);
  drawCrosswalk(11.8, 0, true);
  drawCrosswalk(0, -11.8, false);
  drawCrosswalk(0, 11.8, false);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  return tex;
}

export function createTownWorld(textures: ProceduralTextures, maxAnisotropy: number): TownWorld {
  const group = new THREE.Group();
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const extraTextures: THREE.Texture[] = [];

  const trackG = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackM = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Shared cozy alpine materials (warm cream roofs vs cooler winter-blue ground/road snow)
  const snowGroundMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xe0ebf5,
      bumpMap: textures.snowBump,
      bumpScale: 0.04,
      roughness: 0.88,
      metalness: 0.02,
    }),
  );
  const snowRoofMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xfbf8f1,
      bumpMap: textures.snowBump,
      bumpScale: 0.03,
      roughness: 0.8,
      metalness: 0.02,
    }),
  );
  const curbStoneMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x5c6b79,
      roughness: 0.86,
      metalness: 0.06,
    }),
  );
  const foundationMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x67727d,
      roughness: 0.9,
      metalness: 0.05,
    }),
  );
  const timberMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x4f3524,
      roughness: 0.82,
      metalness: 0.04,
    }),
  );
  const cedarMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x7d5336,
      roughness: 0.8,
      metalness: 0.03,
    }),
  );
  const roofSlateMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x364758,
      roughness: 0.72,
      metalness: 0.14,
    }),
  );
  const ironMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x202a33,
      roughness: 0.45,
      metalness: 0.72,
    }),
  );
  const brassMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xe2a82e,
      roughness: 0.24,
      metalness: 0.82,
    }),
  );
  const warmWindowMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffd778,
      emissive: 0xff9d2e,
      emissiveIntensity: 1.35,
      roughness: 0.2,
      metalness: 0.08,
    }),
  );
  const lanternGlowMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffc84d,
      emissive: 0xff8811,
      emissiveIntensity: 1.65,
      roughness: 0.16,
      metalness: 0.05,
    }),
  );
  const bldgShadowMat = trackM(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.44,
      depthWrite: false,
    }),
  );
  const garageSignMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.garageSign,
      roughness: 0.42,
      metalness: 0.12,
    }),
  );
  const doorMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x6a2e22,
      roughness: 0.68,
      metalness: 0.08,
    }),
  );
  const chimneyMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x7e4c3d,
      roughness: 0.88,
      metalness: 0.04,
    }),
  );
  const awningMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.awningMap,
      roughness: 0.75,
    }),
  );
  const hazardMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.hazardMap,
      roughness: 0.48,
      metalness: 0.18,
    }),
  );
  const creamMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xf1eadc,
      roughness: 0.78,
    }),
  );

  // 1. Expansive snowy alpine valley floor (eliminates floating-box void edges)
  const valley = new THREE.Mesh(trackG(new THREE.PlaneGeometry(260, 260)), snowGroundMat);
  valley.rotation.x = -Math.PI / 2;
  valley.position.y = -0.06;
  valley.receiveShadow = true;
  group.add(valley);

  // 2. Paved damp slate cobblestone road base (revealed underneath the snow blanket)
  const roadMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.roadMap,
      bumpMap: textures.roadBump,
      bumpScale: 0.04,
      roughness: 0.52,
      metalness: 0.12,
    }),
  );
  const roadBase = new THREE.Mesh(trackG(new THREE.PlaneGeometry(54, 54)), roadMat);
  roadBase.rotation.x = -Math.PI / 2;
  roadBase.position.y = 0.0;
  roadBase.receiveShadow = true;
  group.add(roadBase);

  // Painted street markings decal (sits cleanly at y = 0.02)
  const roadMarkingsTex = createRoadMarkingsTexture(maxAnisotropy);
  extraTextures.push(roadMarkingsTex);
  const markingsMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: roadMarkingsTex,
      transparent: true,
      roughness: 0.65,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    }),
  );
  const markingsMesh = new THREE.Mesh(trackG(new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE)), markingsMat);
  markingsMesh.rotation.x = -Math.PI / 2;
  markingsMesh.position.y = 0.02;
  markingsMesh.receiveShadow = true;
  group.add(markingsMesh);

  // 3. Dynamic Snow Blanket CanvasTexture (carved smoothly as player plows!)
  const snowMaskCanvas = document.createElement('canvas');
  snowMaskCanvas.width = SNOW_MASK_SIZE;
  snowMaskCanvas.height = SNOW_MASK_SIZE;
  const snowMaskCtx = snowMaskCanvas.getContext('2d')!;
  const snowMaskTex = new THREE.CanvasTexture(snowMaskCanvas);
  snowMaskTex.colorSpace = THREE.SRGBColorSpace;
  snowMaskTex.minFilter = THREE.LinearFilter;
  snowMaskTex.magFilter = THREE.LinearFilter;
  snowMaskTex.generateMipmaps = false;
  extraTextures.push(snowMaskTex);

  const snowBlanketMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: snowMaskTex,
      bumpMap: textures.snowBump,
      bumpScale: 0.035,
      transparent: true,
      roughness: 0.86,
      metalness: 0.02,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  const snowBlanket = new THREE.Mesh(trackG(new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE)), snowBlanketMat);
  snowBlanket.rotation.x = -Math.PI / 2;
  snowBlanket.position.y = 0.038;
  snowBlanket.receiveShadow = true;
  group.add(snowBlanket);

  // Painted Garage Shop drive-in apron (visible right above snow so player immediately spots the Garage!)
  const shopPadMat = trackM(
    new THREE.MeshBasicMaterial({
      map: textures.shopPadMap,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
    }),
  );
  const shopPad = new THREE.Mesh(trackG(new THREE.PlaneGeometry(5.0, 3.8)), shopPadMat);
  shopPad.rotation.x = -Math.PI / 2;
  shopPad.position.set(SHOP_ZONE.x, 0.08, SHOP_ZONE.z);
  group.add(shopPad);

  // Outer perimeter stone curb framing the road ring
  const outerCurbSpan = 54.4;
  const curbBarGeo = trackG(new THREE.BoxGeometry(outerCurbSpan, 0.34, 0.9));
  for (const sz of [-27.2, 27.2]) {
    const bar = new THREE.Mesh(curbBarGeo, curbStoneMat);
    bar.position.set(0, 0.14, sz);
    bar.receiveShadow = true;
    bar.castShadow = true;
    group.add(bar);
  }
  const curbSideGeo = trackG(new THREE.BoxGeometry(0.9, 0.34, outerCurbSpan));
  for (const sx of [-27.2, 27.2]) {
    const bar = new THREE.Mesh(curbSideGeo, curbStoneMat);
    bar.position.set(sx, 0.14, 0);
    bar.receiveShadow = true;
    bar.castShadow = true;
    group.add(bar);
  }

  // 4. Four chamfered quadrant sidewalk slabs (matching physics colliders exactly!)
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ] as const) {
    const curb = new THREE.Mesh(trackG(makeChamferSlabGeometry(sx, sz, 0.32, 0)), curbStoneMat);
    curb.position.y = 0.0;
    curb.castShadow = true;
    curb.receiveShadow = true;
    group.add(curb);

    const lawn = new THREE.Mesh(trackG(makeChamferSlabGeometry(sx, sz, 0.1, 0.42)), snowGroundMat);
    lawn.position.y = 0.32;
    lawn.receiveShadow = true;
    group.add(lawn);
  }

  // 5. Central Roundabout Island & Tall Frostbell Clock Tower (signature ~14.5m landmark!)
  const towerGroup = new THREE.Group();
  const islandCurb = new THREE.Mesh(
    trackG(new THREE.CylinderGeometry(PLAZA_ISLAND_RADIUS, PLAZA_ISLAND_RADIUS + 0.18, 0.38, 24)),
    curbStoneMat,
  );
  islandCurb.position.y = 0.19;
  islandCurb.castShadow = true;
  islandCurb.receiveShadow = true;
  towerGroup.add(islandCurb);

  const islandSnow = new THREE.Mesh(
    trackG(new THREE.CylinderGeometry(PLAZA_ISLAND_RADIUS - 0.32, PLAZA_ISLAND_RADIUS - 0.2, 0.12, 24)),
    snowGroundMat,
  );
  islandSnow.position.y = 0.42;
  islandSnow.receiveShadow = true;
  towerGroup.add(islandSnow);

  const towerShadow = new THREE.Mesh(trackG(new THREE.PlaneGeometry(5.6, 5.6)), bldgShadowMat);
  towerShadow.rotation.x = -Math.PI / 2;
  towerShadow.position.y = 0.49;
  towerGroup.add(towerShadow);

  // Stone base of the tower
  const tBase = new THREE.Mesh(trackG(new THREE.BoxGeometry(3.2, 4.4, 3.2)), foundationMat);
  tBase.position.y = 2.6;
  tBase.castShadow = true;
  tBase.receiveShadow = true;
  towerGroup.add(tBase);

  const tDoor = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.15, 2.0, 0.16)), doorMat);
  tDoor.position.set(0, 1.45, 1.62);
  towerGroup.add(tDoor);

  const tLedge = new THREE.Mesh(trackG(new THREE.BoxGeometry(3.6, 0.32, 3.6)), curbStoneMat);
  tLedge.position.y = 4.9;
  tLedge.castShadow = true;
  towerGroup.add(tLedge);

  // Warm cream plaster upper shaft
  const tShaft = new THREE.Mesh(trackG(new THREE.BoxGeometry(2.65, 4.0, 2.65)), creamMat);
  tShaft.position.y = 7.05;
  tShaft.castShadow = true;
  tShaft.receiveShadow = true;
  towerGroup.add(tShaft);

  // Cedar corner timber beams
  const beamGeo = trackG(new THREE.BoxGeometry(0.24, 4.05, 0.24));
  for (const bx of [-1.28, 1.28]) {
    for (const bz of [-1.28, 1.28]) {
      const b = new THREE.Mesh(beamGeo, timberMat);
      b.position.set(bx, 7.05, bz);
      towerGroup.add(b);
    }
  }

  // 4 glowing backlit clock faces
  const clockMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.clockFace,
      emissive: 0xffd27a,
      emissiveMap: textures.clockFace,
      emissiveIntensity: 0.75,
      roughness: 0.3,
    }),
  );
  const clockGeo = trackG(new THREE.CircleGeometry(0.86, 20));
  const clockTransforms: Array<[number, number, number, number]> = [
    [0, 7.35, 1.36, 0],
    [0, 7.35, -1.36, Math.PI],
    [1.36, 7.35, 0, Math.PI / 2],
    [-1.36, 7.35, 0, -Math.PI / 2],
  ];
  for (const [cx, cy, cz, ry] of clockTransforms) {
    const cf = new THREE.Mesh(clockGeo, clockMat);
    cf.position.set(cx, cy, cz);
    cf.rotation.y = ry;
    towerGroup.add(cf);
  }

  // Open timber belfry + gently swaying LatheGeometry brass bell
  const belfryFloor = new THREE.Mesh(trackG(new THREE.BoxGeometry(3.0, 0.28, 3.0)), timberMat);
  belfryFloor.position.y = 9.15;
  towerGroup.add(belfryFloor);

  const belfryPillarGeo = trackG(new THREE.BoxGeometry(0.24, 1.9, 0.24));
  for (const bx of [-1.05, 1.05]) {
    for (const bz of [-1.05, 1.05]) {
      const p = new THREE.Mesh(belfryPillarGeo, timberMat);
      p.position.set(bx, 10.2, bz);
      towerGroup.add(p);
    }
  }

  const bellProfile = [
    new THREE.Vector2(0.0, 0.8),
    new THREE.Vector2(0.18, 0.76),
    new THREE.Vector2(0.28, 0.45),
    new THREE.Vector2(0.52, 0.08),
    new THREE.Vector2(0.58, 0.0),
  ];
  const bellPivot = new THREE.Group();
  bellPivot.position.set(0, 10.9, 0);
  const bellMesh = new THREE.Mesh(trackG(new THREE.LatheGeometry(bellProfile, 14)), brassMat);
  bellMesh.position.y = -0.78;
  bellPivot.add(bellMesh);
  towerGroup.add(bellPivot);

  // Steep alpine spire roof + crisp snow cap + golden finial
  const spireGeo = trackG(new THREE.ConeGeometry(2.35, 3.9, 4));
  spireGeo.rotateY(Math.PI / 4);
  const spire = new THREE.Mesh(spireGeo, roofSlateMat);
  spire.position.y = 13.05;
  spire.castShadow = true;
  towerGroup.add(spire);

  const spireSnowGeo = trackG(new THREE.ConeGeometry(2.1, 3.25, 4));
  spireSnowGeo.rotateY(Math.PI / 4);
  const spireSnow = new THREE.Mesh(spireSnowGeo, snowRoofMat);
  spireSnow.position.y = 13.45;
  towerGroup.add(spireSnow);

  const finial = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.24, 10, 10)), brassMat);
  finial.position.y = 15.22;
  towerGroup.add(finial);
  group.add(towerGroup);

  // Chimney tips list for rising smoke puffs
  const chimneyOrigins: Array<{ x: number; y: number; z: number }> = [];

  // Helper to construct a rich composite 9-12 part alpine chalet
  function addChalet(opts: {
    x: number;
    z: number;
    yBase?: number;
    rotY?: number;
    w: number;
    d: number;
    h: number;
    wallColor: number;
    roofColor?: number;
    awning?: boolean;
    balcony?: boolean;
    garage?: boolean;
    chimney?: boolean;
  }) {
    const g = new THREE.Group();
    const yBase = opts.yBase ?? 0.38;
    const wallMat = trackM(
      new THREE.MeshStandardMaterial({
        color: opts.wallColor,
        roughness: 0.78,
        metalness: 0.04,
      }),
    );
    const rMat = opts.roofColor
      ? trackM(new THREE.MeshStandardMaterial({ color: opts.roofColor, roughness: 0.72, metalness: 0.1 }))
      : roofSlateMat;

    // Soft grounding contact shadow right above the lawn/valley surface
    const gShadow = new THREE.Mesh(trackG(new THREE.PlaneGeometry(opts.w + 2.2, opts.d + 2.2)), bldgShadowMat);
    gShadow.rotation.x = -Math.PI / 2;
    gShadow.position.y = yBase < 0 ? 0.0 : 0.1;
    g.add(gShadow);

    // Foundation plinth
    const found = new THREE.Mesh(trackG(new THREE.BoxGeometry(opts.w + 0.25, 0.52, opts.d + 0.25)), foundationMat);
    found.position.y = 0.26;
    found.castShadow = true;
    found.receiveShadow = true;
    g.add(found);

    // Main wall mass
    const body = new THREE.Mesh(trackG(new THREE.BoxGeometry(opts.w, opts.h, opts.d)), wallMat);
    body.position.y = 0.52 + opts.h / 2;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    // Timber corner posts
    const postGeo = trackG(new THREE.BoxGeometry(0.22, opts.h + 0.04, 0.22));
    for (const px of [-opts.w / 2, opts.w / 2]) {
      for (const pz of [-opts.d / 2, opts.d / 2]) {
        const post = new THREE.Mesh(postGeo, timberMat);
        post.position.set(px, 0.52 + opts.h / 2, pz);
        g.add(post);
      }
    }

    // Horizontal timber belt
    const belt = new THREE.Mesh(trackG(new THREE.BoxGeometry(opts.w + 0.14, 0.18, opts.d + 0.14)), timberMat);
    belt.position.y = 0.52 + opts.h * 0.54;
    g.add(belt);

    // Steep gabled roof via ExtrudeGeometry (ridge along X)
    const roofH = Math.max(1.9, opts.d * 0.48);
    const overX = 0.58;
    const overZ = 0.62;
    const rShape = new THREE.Shape();
    rShape.moveTo(-(opts.d / 2 + overZ), 0);
    rShape.lineTo(0, roofH);
    rShape.lineTo(opts.d / 2 + overZ, 0);
    rShape.closePath();

    const roofGeo = trackG(
      new THREE.ExtrudeGeometry(rShape, {
        depth: opts.w + overX * 2,
        bevelEnabled: false,
      }),
    );
    roofGeo.translate(0, 0, -(opts.w / 2 + overX));
    roofGeo.rotateY(Math.PI / 2);
    const roof = new THREE.Mesh(roofGeo, rMat);
    roof.position.y = 0.5 + opts.h;
    roof.castShadow = true;
    roof.receiveShadow = true;
    g.add(roof);

    // Thick cozy snow blanket resting on the two pitched roof slopes
    const slopeLen = Math.hypot(opts.d / 2 + overZ, roofH) + 0.12;
    const slopeAng = Math.atan2(roofH, opts.d / 2 + overZ);
    const slopeGeo = trackG(new THREE.BoxGeometry(opts.w + overX * 2 + 0.1, 0.24, slopeLen));
    for (const side of [-1, 1]) {
      const sMesh = new THREE.Mesh(slopeGeo, snowRoofMat);
      sMesh.position.set(0, 0.5 + opts.h + roofH * 0.5 + 0.1, (side * (opts.d / 2 + overZ)) * 0.5);
      sMesh.rotation.x = side * slopeAng;
      sMesh.castShadow = true;
      sMesh.receiveShadow = true;
      g.add(sMesh);
    }

    // Dark slate fascia eave trim & ridge cap for crisp roof silhouette over snowy ground
    const fasciaGeo = trackG(new THREE.BoxGeometry(opts.w + overX * 2 + 0.14, 0.18, 0.16));
    for (const side of [-1, 1]) {
      const fascia = new THREE.Mesh(fasciaGeo, roofSlateMat);
      fascia.position.set(0, 0.5 + opts.h - 0.02, side * (opts.d / 2 + overZ + 0.02));
      g.add(fascia);
    }

    // Soft rounded snow ridge roll
    const ridge = new THREE.Mesh(
      trackG(new THREE.CylinderGeometry(0.18, 0.18, opts.w + overX * 2 + 0.08, 8)),
      snowRoofMat,
    );
    ridge.rotation.z = Math.PI / 2;
    ridge.position.y = 0.5 + opts.h + roofH + 0.14;
    g.add(ridge);

    // Front (+Z) facade: garage bay OR cozy door & warm windows
    if (opts.garage) {
      const bayFrame = new THREE.Mesh(trackG(new THREE.BoxGeometry(opts.w * 0.62, 2.35, 0.22)), ironMat);
      bayFrame.position.set(0, 1.48, opts.d / 2 + 0.06);
      g.add(bayFrame);

      const bayGlow = new THREE.Mesh(trackG(new THREE.BoxGeometry(opts.w * 0.54, 2.02, 0.26)), warmWindowMat);
      bayGlow.position.set(0, 1.44, opts.d / 2 + 0.06);
      g.add(bayGlow);

      const header = new THREE.Mesh(trackG(new THREE.BoxGeometry(opts.w * 0.72, 0.34, 0.32)), hazardMat);
      header.position.set(0, 2.76, opts.d / 2 + 0.12);
      g.add(header);

      // Rooftop golden beacon sign frame
      const signPostL = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.14, 1.1, 0.14)), ironMat);
      signPostL.position.set(-1.3, 0.5 + opts.h + 1.0, opts.d / 2 - 0.5);
      g.add(signPostL);
      const signPostR = signPostL.clone();
      signPostR.position.x = 1.3;
      g.add(signPostR);
      const signBoard = new THREE.Mesh(trackG(new THREE.BoxGeometry(3.4, 0.86, 0.18)), ironMat);
      signBoard.position.set(0, 0.5 + opts.h + 1.58, opts.d / 2 - 0.45);
      g.add(signBoard);
      const signFace = new THREE.Mesh(trackG(new THREE.PlaneGeometry(3.28, 0.76)), garageSignMat);
      signFace.position.set(0, 0.5 + opts.h + 1.58, opts.d / 2 - 0.35);
      g.add(signFace);
    } else {
      const door = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.02, 1.78, 0.16)), doorMat);
      door.position.set(0, 1.4, opts.d / 2 + 0.06);
      g.add(door);

      const winW = 0.96;
      const winH = 0.94;
      const winGeo = trackG(new THREE.BoxGeometry(winW, winH, 0.14));
      const sillGeo = trackG(new THREE.BoxGeometry(winW + 0.22, 0.12, 0.26));
      for (const wx of [-opts.w * 0.3, opts.w * 0.3]) {
        const win = new THREE.Mesh(winGeo, warmWindowMat);
        win.position.set(wx, 1.65, opts.d / 2 + 0.05);
        g.add(win);
        const sill = new THREE.Mesh(sillGeo, cedarMat);
        sill.position.set(wx, 1.14, opts.d / 2 + 0.09);
        g.add(sill);

        if (opts.h >= 3.4) {
          const uWin = new THREE.Mesh(winGeo, warmWindowMat);
          uWin.position.set(wx, 3.25, opts.d / 2 + 0.05);
          g.add(uWin);
        }
      }
    }

    // Side & back warm windows so every isometric angle looks cozy & inhabited
    const sideWinGeo = trackG(new THREE.BoxGeometry(0.14, 0.9, 1.02));
    for (const side of [-1, 1]) {
      const sw = new THREE.Mesh(sideWinGeo, warmWindowMat);
      sw.position.set(side * (opts.w / 2 + 0.04), 1.85, 0);
      g.add(sw);
      if (opts.h >= 3.4) {
        const usw = new THREE.Mesh(sideWinGeo, warmWindowMat);
        usw.position.set(side * (opts.w / 2 + 0.04), 3.25, 0);
        g.add(usw);
      }
    }

    // Striped bakery awning
    if (opts.awning) {
      const awn = new THREE.Mesh(trackG(new THREE.BoxGeometry(opts.w * 0.86, 0.12, 1.08)), awningMat);
      awn.position.set(0, 2.48, opts.d / 2 + 0.5);
      awn.rotation.x = 0.28;
      awn.castShadow = true;
      g.add(awn);
    }

    // Wooden upper alpine balcony
    if (opts.balcony) {
      const deck = new THREE.Mesh(trackG(new THREE.BoxGeometry(opts.w * 0.78, 0.18, 0.95)), cedarMat);
      deck.position.set(0, 2.66, opts.d / 2 + 0.45);
      deck.castShadow = true;
      g.add(deck);
      const rail = new THREE.Mesh(trackG(new THREE.BoxGeometry(opts.w * 0.78, 0.46, 0.1)), timberMat);
      rail.position.set(0, 2.98, opts.d / 2 + 0.86);
      g.add(rail);
    }

    // Stone chimney + snow cap
    const rotY = opts.rotY ?? 0;
    if (opts.chimney) {
      const cx = opts.w * 0.28;
      const cz = -opts.d * 0.22;
      const chH = roofH + 1.15;
      const ch = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.76, chH, 0.76)), chimneyMat);
      ch.position.set(cx, 0.5 + opts.h + chH / 2 - 0.1, cz);
      ch.castShadow = true;
      g.add(ch);
      const cap = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.92, 0.16, 0.92)), snowRoofMat);
      cap.position.set(cx, 0.5 + opts.h + chH - 0.02, cz);
      g.add(cap);

      const cosR = Math.cos(rotY);
      const sinR = Math.sin(rotY);
      chimneyOrigins.push({
        x: opts.x + cx * cosR + cz * sinR,
        y: yBase + 0.5 + opts.h + chH + 0.22,
        z: opts.z - cx * sinR + cz * cosR,
      });
    }

    g.position.set(opts.x, yBase, opts.z);
    g.rotation.y = rotY;
    group.add(g);
  }

  // Place the 4 cozy inner-block signature buildings (cleanly separated inside chamfered slabs!)
  // NW Block: Bakery & Sage Cottage
  addChalet({ x: -13.8, z: -9.8, w: 5.4, d: 4.0, h: 3.6, wallColor: 0xe2b46a, awning: true, chimney: true, rotY: 0 });
  addChalet({ x: -8.2, z: -15.1, w: 3.8, d: 3.0, h: 2.75, wallColor: 0x6f9478, rotY: 0 });

  // NE Block: Frostbell Garage (facing +Z straight toward Main Street & SHOP_ZONE pad!)
  addChalet({
    x: 13.2,
    z: -9.6,
    w: 6.2,
    d: 4.6,
    h: 3.8,
    wallColor: 0x456982,
    roofColor: 0x263542,
    garage: true,
    chimney: true,
    rotY: 0,
  });
  addChalet({ x: 8.2, z: -15.1, w: 3.8, d: 3.0, h: 2.65, wallColor: 0xd9ccb2, rotY: 0 });

  // SW Block: Cranberry Timber Lodge & Post Cottage
  addChalet({ x: -13.6, z: 10.4, w: 5.6, d: 4.2, h: 3.9, wallColor: 0xa63a31, balcony: true, chimney: true, rotY: Math.PI });
  addChalet({ x: -8.0, z: 15.3, w: 3.6, d: 2.9, h: 2.55, wallColor: 0xe9dfc9, rotY: 0 });

  // SE Block: Teal Mountain Bookshop & cozy Cocoa Gazebo (separated along sightline)
  addChalet({ x: 14.1, z: 12.6, w: 5.0, d: 4.0, h: 3.55, wallColor: 0x3f7380, awning: true, chimney: true, rotY: -Math.PI / 2 });

  // Cozy hexagonal Cocoa Gazebo in SE yard corner
  const gazebo = new THREE.Group();
  gazebo.position.set(8.4, 0.38, 14.2);
  const gShadow = new THREE.Mesh(trackG(new THREE.PlaneGeometry(4.8, 4.8)), bldgShadowMat);
  gShadow.rotation.x = -Math.PI / 2;
  gShadow.position.y = 0.1;
  gazebo.add(gShadow);
  const gDeck = new THREE.Mesh(trackG(new THREE.CylinderGeometry(1.72, 1.86, 0.32, 6)), cedarMat);
  gDeck.position.y = 0.16;
  gDeck.castShadow = true;
  gazebo.add(gDeck);
  const gPostGeo = trackG(new THREE.CylinderGeometry(0.08, 0.09, 2.2, 6));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const gp = new THREE.Mesh(gPostGeo, timberMat);
    gp.position.set(Math.cos(a) * 1.4, 1.38, Math.sin(a) * 1.4);
    gazebo.add(gp);
  }
  const gRoof = new THREE.Mesh(trackG(new THREE.ConeGeometry(2.2, 1.4, 6)), roofSlateMat);
  gRoof.position.y = 3.12;
  gRoof.castShadow = true;
  gazebo.add(gRoof);
  const gSnow = new THREE.Mesh(trackG(new THREE.ConeGeometry(2.0, 1.2, 6)), snowRoofMat);
  gSnow.position.y = 3.32;
  gazebo.add(gSnow);
  const gLantern = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.28, 8, 8)), lanternGlowMat);
  gLantern.position.y = 2.22;
  gazebo.add(gLantern);
  group.add(gazebo);

  // Outer perimeter scenic cottages facing the boulevard (warm lived-in village framing)
  const outerCottages: Array<{ x: number; z: number; rotY: number; color: number; w: number; d: number; h: number }> = [
    { x: -16, z: -33.2, rotY: 0, color: 0xc96b4b, w: 5.4, d: 4.2, h: 3.1 },
    { x: 14, z: -33.5, rotY: 0, color: 0x8ea38c, w: 5.2, d: 4.0, h: 3.0 },
    { x: -33.5, z: -12, rotY: Math.PI / 2, color: 0xeadfc8, w: 5.0, d: 4.0, h: 3.0 },
    { x: -33.4, z: 16, rotY: Math.PI / 2, color: 0x56778c, w: 5.4, d: 4.2, h: 3.2 },
    { x: 33.4, z: -14, rotY: -Math.PI / 2, color: 0xdda95e, w: 5.0, d: 4.0, h: 3.0 },
    { x: 33.6, z: 15, rotY: -Math.PI / 2, color: 0xa44038, w: 5.2, d: 4.2, h: 3.2 },
    { x: -12, z: 33.5, rotY: Math.PI, color: 0xe6d9be, w: 4.8, d: 3.8, h: 2.8 },
    { x: 18, z: 33.4, rotY: Math.PI, color: 0x6f8d7c, w: 5.0, d: 4.0, h: 2.9 },
  ];
  for (const oc of outerCottages) {
    addChalet({ ...oc, yBase: -0.02, wallColor: oc.color, chimney: false });
  }

  // 6. Cheerful Snowmen in quadrant yards (composite 6-part charm!)
  const carrotMat = trackM(new THREE.MeshStandardMaterial({ color: 0xe8641c, roughness: 0.6 }));
  const scarfMat = trackM(new THREE.MeshStandardMaterial({ color: 0xd13826, roughness: 0.85 }));
  const addSnowman = (x: number, z: number, rotY: number) => {
    const sm = new THREE.Group();
    sm.position.set(x, 0.42, z);
    sm.rotation.y = rotY;
    const b1 = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.46, 10, 10)), snowRoofMat);
    b1.position.y = 0.4;
    b1.castShadow = true;
    sm.add(b1);
    const b2 = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.34, 10, 10)), snowRoofMat);
    b2.position.y = 0.98;
    sm.add(b2);
    const b3 = new THREE.Mesh(trackG(new THREE.SphereGeometry(0.24, 10, 10)), snowRoofMat);
    b3.position.y = 1.44;
    sm.add(b3);
    const scarf = new THREE.Mesh(trackG(new THREE.TorusGeometry(0.22, 0.06, 6, 12)), scarfMat);
    scarf.rotation.x = Math.PI / 2;
    scarf.position.y = 1.24;
    sm.add(scarf);
    const nose = new THREE.Mesh(trackG(new THREE.ConeGeometry(0.055, 0.28, 6)), carrotMat);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 1.44, 0.3);
    sm.add(nose);
    const brim = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 10)), ironMat);
    brim.position.y = 1.64;
    sm.add(brim);
    const top = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.18, 0.19, 0.28, 10)), ironMat);
    top.position.y = 1.79;
    sm.add(top);
    group.add(sm);
  };
  addSnowman(-8.6, -8.8, Math.PI * 0.25);
  addSnowman(-8.4, 8.6, Math.PI * 0.75);
  addSnowman(8.4, -8.8, -Math.PI * 0.25);

  // Garage barrels vignette beside the shop
  const barrelMat = trackM(new THREE.MeshStandardMaterial({ color: 0xc94228, roughness: 0.45, metalness: 0.35 }));
  const barrelGeo = trackG(new THREE.CylinderGeometry(0.32, 0.32, 0.88, 10));
  for (const [bx, bz] of [
    [16.9, -8.2],
    [16.9, -9.0],
    [16.2, -6.5],
  ]) {
    const br = new THREE.Mesh(barrelGeo, barrelMat);
    br.position.set(bx, 0.84, bz);
    br.castShadow = true;
    group.add(br);
  }

  // 7. Wrought-Iron Alpine Streetlamps & Warm Overhead String Lights
  const lampBaseGeo = trackG(new THREE.CylinderGeometry(0.16, 0.24, 0.55, 8));
  const lampPoleGeo = trackG(new THREE.CylinderGeometry(0.06, 0.08, 3.6, 8));
  const lampHeadGeo = trackG(new THREE.OctahedronGeometry(0.32, 0));
  const lampCapGeo = trackG(new THREE.ConeGeometry(0.4, 0.24, 6));

  const lampCoords: Array<[number, number, number]> = [
    [-6.0, 0.38, -10.8],
    [-10.8, 0.38, -6.0],
    [6.0, 0.38, -10.8],
    [10.8, 0.38, -6.0],
    [-6.0, 0.38, 10.8],
    [-10.8, 0.38, 6.0],
    [6.0, 0.38, 10.8],
    [10.8, 0.38, 6.0],
    [-16.8, 0.38, -5.8],
    [16.8, 0.38, -5.8],
    [-16.8, 0.38, 5.8],
    [16.8, 0.38, 5.8],
  ];
  for (const [lx, ly, lz] of lampCoords) {
    const lm = new THREE.Group();
    lm.position.set(lx, ly, lz);
    const base = new THREE.Mesh(lampBaseGeo, ironMat);
    base.position.y = 0.27;
    lm.add(base);
    const pole = new THREE.Mesh(lampPoleGeo, ironMat);
    pole.position.y = 2.15;
    pole.castShadow = true;
    lm.add(pole);
    const bulb = new THREE.Mesh(lampHeadGeo, lanternGlowMat);
    bulb.position.y = 4.12;
    lm.add(bulb);
    const cap = new THREE.Mesh(lampCapGeo, ironMat);
    cap.position.y = 4.48;
    lm.add(cap);
    group.add(lm);
  }

  // Festive warm catenary string lights anchored cleanly between opposing streetlamp poles
  const bulbGeo = trackG(new THREE.SphereGeometry(0.14, 6, 6));
  const strandPairs: Array<[[number, number], [number, number]]> = [
    [
      [-10.8, -6.0],
      [-10.8, 6.0],
    ],
    [
      [10.8, -6.0],
      [10.8, 6.0],
    ],
    [
      [-6.0, -10.8],
      [6.0, -10.8],
    ],
    [
      [-6.0, 10.8],
      [6.0, 10.8],
    ],
  ];
  for (const [[ax, az], [bx, bz]] of strandPairs) {
    const start = new THREE.Vector3(ax, 4.3, az);
    const end = new THREE.Vector3(bx, 4.3, bz);
    const mid = start.clone().lerp(end, 0.5);
    mid.y -= 0.78;
    const curve = new THREE.QuadraticBezierCurve3(start, mid, end);
    const wire = new THREE.Mesh(trackG(new THREE.TubeGeometry(curve, 12, 0.025, 4, false)), ironMat);
    group.add(wire);
    for (let i = 1; i <= 5; i++) {
      const pt = curve.getPoint(i / 6);
      const b = new THREE.Mesh(bulbGeo, lanternGlowMat);
      b.position.copy(pt);
      b.position.y -= 0.1;
      group.add(b);
    }
  }

  // 8. Instanced Split-Rail Wooden Perimeter Fence at PLAYABLE_LIMIT
  const fenceSpan = PLAYABLE_LIMIT + 0.65;
  const postPositions: Array<[number, number, boolean]> = [];
  for (let d = -fenceSpan; d <= fenceSpan + 0.01; d += 3.2) {
    postPositions.push([d, -fenceSpan, true]);
    postPositions.push([d, fenceSpan, true]);
    if (Math.abs(d) < fenceSpan - 0.5) {
      postPositions.push([-fenceSpan, d, false]);
      postPositions.push([fenceSpan, d, false]);
    }
  }
  const fPostGeo = trackG(new THREE.BoxGeometry(0.18, 1.05, 0.18));
  const fPosts = new THREE.InstancedMesh(fPostGeo, timberMat, postPositions.length);
  postPositions.forEach(([x, z], i) => {
    _dummy.position.set(x, 0.52, z);
    _dummy.rotation.set(0, 0, 0);
    _dummy.scale.set(1, 1, 1);
    _dummy.updateMatrix();
    fPosts.setMatrixAt(i, _dummy.matrix);
  });
  fPosts.instanceMatrix.needsUpdate = true;
  fPosts.computeBoundingSphere();
  group.add(fPosts);

  const railLongGeo = trackG(new THREE.BoxGeometry(fenceSpan * 2, 0.1, 0.09));
  for (const ry of [0.42, 0.8]) {
    for (const sz of [-fenceSpan, fenceSpan]) {
      const r = new THREE.Mesh(railLongGeo, cedarMat);
      r.position.set(0, ry, sz);
      group.add(r);
    }
    for (const sx of [-fenceSpan, fenceSpan]) {
      const r = new THREE.Mesh(railLongGeo, cedarMat);
      r.rotation.y = Math.PI / 2;
      r.position.set(sx, ry, 0);
      group.add(r);
    }
  }

  // 9. Instanced 4-Layer Snow-Draped Alpine Pine Forest
  const rand = seededRandom(2026);
  const treeSpots: Array<{ x: number; z: number; scale: number; rot: number; tint: number }> = [
    // Cozy inner-block accent pines
    { x: -16.0, z: -15.6, scale: 0.78, rot: 0.4, tint: 0 },
    { x: 16.0, z: -15.6, scale: 0.78, rot: 1.2, tint: 1 },
    { x: -15.9, z: 15.8, scale: 0.76, rot: 2.1, tint: 2 },
    { x: 14.2, z: 7.2, scale: 0.68, rot: 1.7, tint: 1 },
    { x: -16.4, z: -6.4, scale: 0.58, rot: 2.6, tint: 2 },
  ];

  let attempts = 0;
  while (treeSpots.length < 118 && attempts < 900) {
    attempts++;
    const x = (rand() * 2 - 1) * 74;
    const z = (rand() * 2 - 1) * 74;
    const ax = Math.abs(x);
    const az = Math.abs(z);
    if (ax < 29.8 && az < 29.8) continue;
    // Keep clear of outer perimeter cottages
    let overlaps = false;
    for (const oc of outerCottages) {
      if (Math.hypot(x - oc.x, z - oc.z) < 5.6) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    for (const ts of treeSpots) {
      if (Math.hypot(x - ts.x, z - ts.z) < 3.4) {
        overlaps = true;
        break;
      }
    }
    if (overlaps) continue;
    treeSpots.push({
      x,
      z,
      scale: 0.8 + rand() * 0.52,
      rot: rand() * Math.PI * 2,
      tint: Math.floor(rand() * 3),
    });
  }

  const pineFoliageMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.84,
      metalness: 0.02,
    }),
  );
  const pinePalette = [new THREE.Color(0x224c3b), new THREE.Color(0x2b5c47), new THREE.Color(0x1d3f34)];
  const nTrees = treeSpots.length;

  const trunkInst = new THREE.InstancedMesh(trackG(new THREE.CylinderGeometry(0.18, 0.28, 1.4, 7)), timberMat, nTrees);
  const tier1Inst = new THREE.InstancedMesh(trackG(new THREE.ConeGeometry(1.75, 2.35, 7)), pineFoliageMat, nTrees);
  const tier2Inst = new THREE.InstancedMesh(trackG(new THREE.ConeGeometry(1.32, 2.05, 7)), pineFoliageMat, nTrees);
  const capInst = new THREE.InstancedMesh(trackG(new THREE.ConeGeometry(0.88, 1.45, 7)), snowRoofMat, nTrees);

  tier1Inst.castShadow = true;
  tier2Inst.castShadow = true;
  capInst.castShadow = true;

  treeSpots.forEach((t, i) => {
    const s = t.scale;
    const baseY = Math.abs(t.x) < 18 && Math.abs(t.z) < 18 ? 0.4 : -0.04;
    const col = pinePalette[t.tint];

    _dummy.position.set(t.x, baseY + 0.7 * s, t.z);
    _dummy.rotation.set(0, t.rot, 0);
    _dummy.scale.setScalar(s);
    _dummy.updateMatrix();
    trunkInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(t.x, baseY + 2.15 * s, t.z);
    _dummy.updateMatrix();
    tier1Inst.setMatrixAt(i, _dummy.matrix);
    tier1Inst.setColorAt(i, col);

    _dummy.position.set(t.x, baseY + 3.45 * s, t.z);
    _dummy.rotation.y = t.rot + 0.45;
    _dummy.updateMatrix();
    tier2Inst.setMatrixAt(i, _dummy.matrix);
    tier2Inst.setColorAt(i, col);

    _dummy.position.set(t.x, baseY + 4.55 * s, t.z);
    _dummy.rotation.y = t.rot + 0.9;
    _dummy.updateMatrix();
    capInst.setMatrixAt(i, _dummy.matrix);
  });
  for (const im of [trunkInst, tier1Inst, tier2Inst, capInst]) {
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    group.add(im);
  }

  // 10. Distant Snow-Capped Alpine Mountain Ring (fades naturally into horizon fog)
  const mtnRockMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x627a92,
      roughness: 0.92,
      metalness: 0.04,
      flatShading: true,
    }),
  );
  const mtnSnowMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xf0f6fc,
      roughness: 0.85,
      flatShading: true,
    }),
  );
  const mtnCount = 18;
  const mtnBaseInst = new THREE.InstancedMesh(trackG(new THREE.ConeGeometry(22, 34, 6)), mtnRockMat, mtnCount);
  const mtnCapInst = new THREE.InstancedMesh(trackG(new THREE.ConeGeometry(10.6, 16.5, 6)), mtnSnowMat, mtnCount);
  for (let i = 0; i < mtnCount; i++) {
    const ang = (i / mtnCount) * Math.PI * 2 + (rand() - 0.5) * 0.16;
    const dist = 84 + rand() * 26;
    const sx = 0.85 + rand() * 0.65;
    const sy = 0.72 + rand() * 0.85;
    const x = Math.cos(ang) * dist;
    const z = Math.sin(ang) * dist;
    const rot = rand() * Math.PI;

    _dummy.position.set(x, 16 * sy - 1, z);
    _dummy.rotation.set(0, rot, 0);
    _dummy.scale.set(sx, sy, sx);
    _dummy.updateMatrix();
    mtnBaseInst.setMatrixAt(i, _dummy.matrix);

    _dummy.position.set(x, 24.8 * sy - 1, z);
    _dummy.updateMatrix();
    mtnCapInst.setMatrixAt(i, _dummy.matrix);
  }
  mtnBaseInst.instanceMatrix.needsUpdate = true;
  mtnCapInst.instanceMatrix.needsUpdate = true;
  mtnBaseInst.computeBoundingSphere();
  mtnCapInst.computeBoundingSphere();
  group.add(mtnBaseInst, mtnCapInst);

  // 11. Instanced 3D Road Snow Puffs (gives chunky sculpted 3D relief to unplowed streets!)
  const puffEntries: SnowPuffEntry[] = [];
  const puffIndexByGrid = new Int16Array(GRID_N * GRID_N);
  puffIndexByGrid.fill(-1);
  const puffRand = seededRandom(5511);

  for (let cz = 0; cz < GRID_N; cz += 2) {
    for (let cx = 0; cx < GRID_N; cx += 2) {
      // Checkered slight offset inside each 2x2m patch for organic blanket coverage
      const gIdx = cellIndex(cx, cz);
      const { x, z } = cellToWorld(cx, cz);
      if (Math.abs(x) > 27.5 || Math.abs(z) > 27.5) continue;
      if (Math.hypot(x - SHOP_ZONE.x, z - SHOP_ZONE.z) < 2.9) continue;
      puffIndexByGrid[gIdx] = puffEntries.length;
      puffEntries.push({
        gridIdx: gIdx,
        x: x + (puffRand() - 0.5) * 0.5,
        z: z + (puffRand() - 0.5) * 0.5,
        rotY: puffRand() * Math.PI * 2,
        baseXZ: 1.05 + puffRand() * 0.45,
        baseY: 0.24,
        scale: 0,
        targetScale: 0,
      });
    }
  }
  const puffMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.86,
      metalness: 0.02,
      flatShading: true,
    }),
  );
  const puffInst = new THREE.InstancedMesh(
    trackG(new THREE.DodecahedronGeometry(0.68, 0)),
    puffMat,
    Math.max(1, puffEntries.length),
  );
  puffInst.frustumCulled = false;
  puffInst.receiveShadow = true;
  group.add(puffInst);

  // 12. Golden Priority Drift Beacons (pool of up to 8)
  const goldenBeacons: GoldenBeaconMesh[] = [];
  const goldMoundMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffd25a,
      emissive: 0xe68a00,
      emissiveIntensity: 0.45,
      roughness: 0.48,
      flatShading: true,
    }),
  );
  const goldStarMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffcf40,
      emissive: 0xff9200,
      emissiveIntensity: 1.25,
      roughness: 0.16,
      metalness: 0.72,
    }),
  );
  const goldRingMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xf59e0b,
      transparent: true,
      opacity: 0.92,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const goldBeamMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xffc940,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  const goldMoundGeo = trackG(new THREE.DodecahedronGeometry(1.18, 0));
  const goldStarGeo = trackG(new THREE.OctahedronGeometry(0.66, 0));
  const goldRingGeo = trackG(new THREE.RingGeometry(1.48, 1.96, 24));
  goldRingGeo.rotateX(-Math.PI / 2);
  const goldBeamGeo = trackG(new THREE.CylinderGeometry(0.42, 1.08, 4.8, 12, 1, true));
  const goldShadowGeo = trackG(new THREE.PlaneGeometry(3.4, 3.4));
  goldShadowGeo.rotateX(-Math.PI / 2);

  for (let i = 0; i < 8; i++) {
    const bg = new THREE.Group();
    const gShad = new THREE.Mesh(goldShadowGeo, bldgShadowMat);
    gShad.position.y = 0.055;
    bg.add(gShad);

    const mound = new THREE.Mesh(goldMoundGeo, goldMoundMat);
    mound.scale.set(1.25, 0.56, 1.25);
    mound.position.y = 0.26;
    mound.castShadow = true;
    bg.add(mound);

    const star = new THREE.Mesh(goldStarGeo, goldStarMat);
    star.position.y = 2.25;
    star.scale.set(0.85, 1.25, 0.85);
    bg.add(star);

    const ring = new THREE.Mesh(goldRingGeo, goldRingMat);
    ring.position.y = 0.09;
    bg.add(ring);

    const beam = new THREE.Mesh(goldBeamGeo, goldBeamMat);
    beam.position.y = 2.45;
    bg.add(beam);

    bg.visible = false;
    group.add(bg);
    goldenBeacons.push({ group: bg, star, ring });
  }

  // 13. Zero-GC Pooled 3D Particle System (snow chunks, deep drift bursts, salt, gold, boost)
  const particles: Particle[] = Array.from({ length: PARTICLE_CAP }, () => ({
    active: false,
    x: 0,
    y: -100,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    maxLife: 1,
    size: 0.2,
    rotX: 0,
    rotY: 0,
    gravity: 15,
    color: new THREE.Color(0xffffff),
  }));
  let particleCursor = 0;
  const particleMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.55,
      metalness: 0.1,
      flatShading: true,
    }),
  );
  const particleInst = new THREE.InstancedMesh(
    trackG(new THREE.OctahedronGeometry(0.26, 0)),
    particleMat,
    PARTICLE_CAP,
  );
  particleInst.frustumCulled = false;
  for (let i = 0; i < PARTICLE_CAP; i++) {
    _dummy.position.set(0, -100, 0);
    _dummy.scale.setScalar(0.0001);
    _dummy.updateMatrix();
    particleInst.setMatrixAt(i, _dummy.matrix);
    particleInst.setColorAt(i, _colSnow);
  }
  particleInst.instanceMatrix.needsUpdate = true;
  if (particleInst.instanceColor) particleInst.instanceColor.needsUpdate = true;
  group.add(particleInst);

  // 14. Rising Chimney Smoke Pool
  const smokeCount = Math.max(1, chimneyOrigins.length * 7);
  const smokePuffs: SmokePuff[] = [];
  for (let c = 0; c < chimneyOrigins.length; c++) {
    for (let k = 0; k < 7; k++) {
      smokePuffs.push({
        originIdx: c,
        phase: k / 7,
        speed: 0.22 + (k % 3) * 0.03,
        driftX: 0.35 + ((c + k) % 3) * 0.12,
        driftZ: -0.25 + (k % 2) * 0.18,
      });
    }
  }
  const smokeMat = trackM(
    new THREE.MeshBasicMaterial({
      color: 0xf3f5f8,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    }),
  );
  const smokeInst = new THREE.InstancedMesh(
    trackG(new THREE.DodecahedronGeometry(0.36, 0)),
    smokeMat,
    smokeCount,
  );
  smokeInst.frustumCulled = false;
  group.add(smokeInst);

  // 15. Ambient Falling Snow Points
  const snowCount = 340;
  const snowPos = new Float32Array(snowCount * 3);
  const snowVel = new Float32Array(snowCount * 2); // speedY, phase
  for (let i = 0; i < snowCount; i++) {
    snowPos[i * 3] = (rand() * 2 - 1) * 48;
    snowPos[i * 3 + 1] = rand() * 24;
    snowPos[i * 3 + 2] = (rand() * 2 - 1) * 48;
    snowVel[i * 2] = 1.8 + rand() * 2.1;
    snowVel[i * 2 + 1] = rand() * Math.PI * 2;
  }
  const snowGeo = trackG(new THREE.BufferGeometry());
  snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
  const snowPointsMat = trackM(
    new THREE.PointsMaterial({
      color: 0xffffff,
      map: textures.snowflakeSprite,
      size: 0.62,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  // Orthographic camera: sizeAttenuation false uses CSS pixels
  snowPointsMat.size = 5.5;
  const snowPoints = new THREE.Points(snowGeo, snowPointsMat);
  snowPoints.frustumCulled = false;
  group.add(snowPoints);

  let maskDirty = false;
  let puffsDirty = false;

  const worldToMask = (v: number) => ((v + HALF_WORLD) / WORLD_SIZE) * SNOW_MASK_SIZE;
  const maskScale = SNOW_MASK_SIZE / WORLD_SIZE;

  function stampCleared(x: number, z: number, radius: number): void {
    const mx = worldToMask(x);
    const mz = worldToMask(z);
    const mr = radius * maskScale;

    // 1. Subtle cool-blue sculpted shadow rim on remaining snowbank edge
    snowMaskCtx.save();
    snowMaskCtx.globalCompositeOperation = 'source-atop';
    const rimGrad = snowMaskCtx.createRadialGradient(mx, mz, mr * 0.62, mx, mz, mr * 1.48);
    rimGrad.addColorStop(0, 'rgba(138, 174, 208, 0.58)');
    rimGrad.addColorStop(0.7, 'rgba(168, 198, 224, 0.25)');
    rimGrad.addColorStop(1, 'rgba(200, 222, 240, 0)');
    snowMaskCtx.fillStyle = rimGrad;
    snowMaskCtx.beginPath();
    snowMaskCtx.arc(mx, mz, mr * 1.48, 0, Math.PI * 2);
    snowMaskCtx.fill();

    // 2. Feathered transparent cutout exposing the wet dark cobblestone street
    snowMaskCtx.globalCompositeOperation = 'destination-out';
    const cutGrad = snowMaskCtx.createRadialGradient(mx, mz, mr * 0.35, mx, mz, mr * 1.05);
    cutGrad.addColorStop(0, 'rgba(0,0,0,1)');
    cutGrad.addColorStop(0.75, 'rgba(0,0,0,0.92)');
    cutGrad.addColorStop(1, 'rgba(0,0,0,0)');
    snowMaskCtx.fillStyle = cutGrad;
    snowMaskCtx.beginPath();
    snowMaskCtx.arc(mx, mz, mr * 1.05, 0, Math.PI * 2);
    snowMaskCtx.fill();
    snowMaskCtx.restore();
    maskDirty = true;
  }

  function spawnBurst(
    x: number,
    y: number,
    z: number,
    dirX: number,
    dirZ: number,
    count: number,
    kind: 'snow' | 'deep' | 'gold' | 'salt' | 'boost' | 'drift',
  ): void {
    for (let i = 0; i < count; i++) {
      const p = particles[particleCursor];
      particleCursor = (particleCursor + 1) % PARTICLE_CAP;
      p.active = true;
      p.x = x + (Math.random() - 0.5) * 0.55;
      p.y = y + Math.random() * 0.28;
      p.z = z + (Math.random() - 0.5) * 0.55;
      p.rotX = Math.random() * Math.PI;
      p.rotY = Math.random() * Math.PI;

      const spread = kind === 'gold' ? 6.5 : kind === 'deep' ? 4.8 : 2.8;
      const baseSpd = kind === 'deep' ? 5.6 : kind === 'gold' ? 4.2 : kind === 'boost' ? 6.5 : 3.8;
      p.vx = dirX * baseSpd + (Math.random() - 0.5) * spread;
      p.vz = dirZ * baseSpd + (Math.random() - 0.5) * spread;
      p.vy =
        kind === 'gold'
          ? 5.5 + Math.random() * 4.5
          : kind === 'deep'
            ? 4.2 + Math.random() * 3.2
            : 2.2 + Math.random() * 2.4;
      p.gravity = kind === 'gold' ? 12 : kind === 'boost' ? 6 : 16;
      p.maxLife = kind === 'gold' ? 0.65 + Math.random() * 0.35 : 0.34 + Math.random() * 0.28;
      p.life = p.maxLife;
      p.size =
        kind === 'deep'
          ? 0.9 + Math.random() * 0.65
          : kind === 'gold'
            ? 0.75 + Math.random() * 0.5
            : kind === 'salt'
              ? 0.45 + Math.random() * 0.3
              : 0.65 + Math.random() * 0.45;

      if (kind === 'gold') p.color.copy(i % 2 === 0 ? _colGold : _colSnow);
      else if (kind === 'salt') p.color.copy(_colSalt);
      else if (kind === 'boost') p.color.copy(i % 2 === 0 ? _colBoost : _colGold);
      else if (kind === 'deep') p.color.copy(i % 3 === 0 ? _colIce : _colSnow);
      else p.color.copy(_colSnow);
    }
  }

  function syncFullSnowGrid(grid: Uint8Array, goldenDrifts: GoldenDrift[]): void {
    // Repaint fresh winter snow blanket (cool ice-blue tint so warm cream roofs & golden drifts pop)
    snowMaskCtx.globalCompositeOperation = 'source-over';
    snowMaskCtx.fillStyle = '#d3e3f2';
    snowMaskCtx.fillRect(0, 0, SNOW_MASK_SIZE, SNOW_MASK_SIZE);

    const cellPx = CELL_SIZE * maskScale;
    for (let cz = 0; cz < GRID_N; cz++) {
      for (let cx = 0; cx < GRID_N; cx++) {
        const val = grid[cellIndex(cx, cz)];
        if (val === CELL_DEEP_SNOW) {
          snowMaskCtx.fillStyle = '#b7cee4';
          snowMaskCtx.fillRect(cx * cellPx, cz * cellPx, cellPx + 0.6, cellPx + 0.6);
        } else if (val === CELL_CLEARED) {
          snowMaskCtx.clearRect(cx * cellPx, cz * cellPx, cellPx, cellPx);
        }
      }
    }
    maskDirty = true;

    // Sync 3D road snow puffs to match grid
    for (let i = 0; i < puffEntries.length; i++) {
      const pe = puffEntries[i];
      const val = grid[pe.gridIdx];
      if (val === CELL_LIGHT_SNOW || val === CELL_DEEP_SNOW) {
        const deep = val === CELL_DEEP_SNOW;
        pe.baseY = deep ? 0.56 : 0.22;
        pe.scale = 1;
        pe.targetScale = 1;
        _dummy.position.set(pe.x, pe.baseY * 0.24, pe.z);
        _dummy.rotation.set(0, pe.rotY, 0);
        _dummy.scale.set(pe.baseXZ * (deep ? 1.18 : 1), pe.baseY, pe.baseXZ * (deep ? 1.18 : 1));
        _dummy.updateMatrix();
        puffInst.setMatrixAt(i, _dummy.matrix);
        _color.setHex(deep ? 0xecf4fc : 0xdce9f5);
        puffInst.setColorAt(i, _color);
      } else {
        pe.scale = 0;
        pe.targetScale = 0;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        puffInst.setMatrixAt(i, _dummy.matrix);
      }
    }
    puffInst.instanceMatrix.needsUpdate = true;
    if (puffInst.instanceColor) puffInst.instanceColor.needsUpdate = true;
    puffsDirty = false;

    // Sync Golden Priority Drifts
    for (let i = 0; i < goldenBeacons.length; i++) {
      const gd = goldenDrifts[i];
      const b = goldenBeacons[i];
      if (gd && !gd.cleared) {
        b.group.visible = true;
        b.group.position.set(gd.x, 0, gd.z);
      } else {
        b.group.visible = false;
      }
    }
  }

  function applyClearedCells(events: ClearedCellEvent[], bladeWidth: number): void {
    if (events.length === 0) return;
    const stampR = Math.max(0.82, Math.min(1.35, bladeWidth * 0.34));
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      stampCleared(ev.x, ev.z, ev.bySalt ? 0.72 : stampR);

      // Hide nearby 3D snow puff
      const px = ev.cx & ~1;
      const pz = ev.cz & ~1;
      const pIdx = puffIndexByGrid[cellIndex(px, pz)];
      if (pIdx >= 0 && puffEntries[pIdx].targetScale > 0) {
        puffEntries[pIdx].targetScale = 0;
        puffsDirty = true;
      }

      if (ev.bySalt) {
        if (i % 2 === 0) spawnBurst(ev.x, 0.25, ev.z, ev.dirX, ev.dirZ, 1, 'salt');
      } else if (ev.wasDeep) {
        spawnBurst(ev.x, 0.35, ev.z, ev.dirX, ev.dirZ, 3, 'deep');
      } else if (i % 2 === 0) {
        spawnBurst(ev.x, 0.25, ev.z, ev.dirX, ev.dirZ, 1, 'snow');
      }
    }
  }

  function updateEffects(
    dt: number,
    elapsed: number,
    snowfallRate: number,
    goldenDrifts: GoldenDrift[],
    inShopZone: boolean,
  ): void {
    if (maskDirty) {
      snowMaskTex.needsUpdate = true;
      maskDirty = false;
    }

    // Sway the brass bell gently inside the Clock Tower
    bellPivot.rotation.z = Math.sin(elapsed * 1.15) * 0.14;

    // Gentle highlight on Shop pad when parked inside
    shopPadMat.opacity = inShopZone ? 1.0 : 0.72 + Math.sin(elapsed * 2.5) * 0.1;

    // Smoothly shrink cleared 3D snow puffs
    if (puffsDirty) {
      let anyMoving = false;
      const k = 1 - Math.exp(-18 * dt);
      for (let i = 0; i < puffEntries.length; i++) {
        const pe = puffEntries[i];
        if (pe.scale !== pe.targetScale) {
          pe.scale += (pe.targetScale - pe.scale) * k;
          if (pe.scale < 0.03) {
            pe.scale = 0;
            _dummy.position.set(0, -100, 0);
            _dummy.scale.setScalar(0.0001);
          } else {
            anyMoving = true;
            _dummy.position.set(pe.x, pe.baseY * 0.24 * pe.scale, pe.z);
            _dummy.rotation.set(0, pe.rotY, 0);
            _dummy.scale.set(pe.baseXZ * pe.scale, pe.baseY * pe.scale, pe.baseXZ * pe.scale);
          }
          _dummy.updateMatrix();
          puffInst.setMatrixAt(i, _dummy.matrix);
        }
      }
      puffInst.instanceMatrix.needsUpdate = true;
      puffsDirty = anyMoving;
    }

    // Animate active Golden Priority Drift beacons
    for (let i = 0; i < goldenBeacons.length; i++) {
      const gd = goldenDrifts[i];
      const b = goldenBeacons[i];
      if (!gd || gd.cleared) {
        b.group.visible = false;
        continue;
      }
      b.group.visible = true;
      b.star.rotation.y = elapsed * 2.4 + i;
      b.star.position.y = 2.0 + Math.sin(elapsed * 3.6 + i) * 0.34;
      const rScale = 0.94 + Math.sin(elapsed * 3.2 + i) * 0.12;
      b.ring.scale.set(rScale, 1, rScale);
    }

    // Update pooled 3D particles
    let anyParticle = false;
    for (let i = 0; i < PARTICLE_CAP; i++) {
      const p = particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        _dummy.position.set(0, -100, 0);
        _dummy.scale.setScalar(0.0001);
        _dummy.updateMatrix();
        particleInst.setMatrixAt(i, _dummy.matrix);
        anyParticle = true;
        continue;
      }
      anyParticle = true;
      p.vy -= p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      if (p.y < 0.08) {
        p.y = 0.08;
        p.vy *= -0.25;
        p.vx *= 0.72;
        p.vz *= 0.72;
      }
      const t = p.life / p.maxLife;
      const s = p.size * (0.25 + t * 0.75);
      _dummy.position.set(p.x, p.y, p.z);
      _dummy.rotation.set(p.rotX + elapsed * 4, p.rotY + elapsed * 3, 0);
      _dummy.scale.setScalar(s);
      _dummy.updateMatrix();
      particleInst.setMatrixAt(i, _dummy.matrix);
      particleInst.setColorAt(i, p.color);
    }
    if (anyParticle) {
      particleInst.instanceMatrix.needsUpdate = true;
      if (particleInst.instanceColor) particleInst.instanceColor.needsUpdate = true;
    }

    // Rising chimney smoke
    for (let i = 0; i < smokePuffs.length; i++) {
      const sp = smokePuffs[i];
      const orig = chimneyOrigins[sp.originIdx];
      if (!orig) continue;
      const t = (sp.phase + elapsed * sp.speed) % 1;
      const s = (0.35 + t * 1.15) * Math.sin(t * Math.PI);
      _dummy.position.set(
        orig.x + sp.driftX * t * 3.8 + Math.sin(elapsed * 1.5 + i) * 0.18,
        orig.y + t * 4.6,
        orig.z + sp.driftZ * t * 3.8,
      );
      _dummy.rotation.set(elapsed * 0.4, i, 0);
      _dummy.scale.setScalar(Math.max(0.001, s));
      _dummy.updateMatrix();
      smokeInst.setMatrixAt(i, _dummy.matrix);
    }
    smokeInst.instanceMatrix.needsUpdate = true;

    // Ambient falling snow
    const posAttr = snowGeo.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const rate = Math.max(0.5, snowfallRate);
    for (let i = 0; i < snowCount; i++) {
      const idx = i * 3;
      const vy = snowVel[i * 2] * rate;
      const ph = snowVel[i * 2 + 1];
      arr[idx + 1] -= vy * dt;
      arr[idx] += Math.sin(elapsed * 1.1 + ph) * 0.85 * dt;
      arr[idx + 2] += Math.cos(elapsed * 0.9 + ph) * 0.65 * dt;
      if (arr[idx + 1] < 0) {
        arr[idx + 1] = 24;
        arr[idx] = ((i * 73) % 96) - 48 + Math.sin(elapsed + ph) * 2;
        arr[idx + 2] = ((i * 41) % 96) - 48 + Math.cos(elapsed + ph) * 2;
      }
    }
    posAttr.needsUpdate = true;
  }

  return {
    group,
    snowMaskCanvas,
    syncFullSnowGrid,
    applyClearedCells,
    spawnBurst,
    updateEffects,
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      extraTextures.forEach((t) => t.dispose());
    },
  };
}
