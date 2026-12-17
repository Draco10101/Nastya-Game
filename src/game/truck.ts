import * as THREE from 'three';
import { getBladeWidth, getPaintDef } from './config';
import type { ProceduralTextures } from './textures';
import type { PaintId, TruckState, UpgradeLevels } from './types';

export interface PlowTruckRig {
  root: THREE.Group;
  syncVisuals: (truck: TruckState, dt: number) => void;
  applyUpgrades: (upgrades: UpgradeLevels, paint: PaintId) => void;
  dispose: () => void;
}

/**
 * Composite 14+ part vintage alpine snowplow truck pivoted at bottom-center (y = 0),
 * facing +Z in local space. Upgrades visibly evolve the blade, pipes, chains, and spreader.
 */
export function createPlowTruck(textures: ProceduralTextures): PlowTruckRig {
  const root = new THREE.Group();
  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const trackG = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackM = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // Materials (varied roughness & metalness across adjacent parts for crisp PBR reads)
  const paintMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xd94126,
      roughness: 0.28,
      metalness: 0.18,
    }),
  );
  const creamRoofMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xf4efe4,
      roughness: 0.55,
      metalness: 0.05,
    }),
  );
  const chassisMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x263038,
      roughness: 0.78,
      metalness: 0.45,
    }),
  );
  const chromeMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xdbe4ec,
      roughness: 0.18,
      metalness: 0.88,
    }),
  );
  const glassMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x1e3345,
      roughness: 0.08,
      metalness: 0.42,
      emissive: 0x3b2c18,
      emissiveIntensity: 0.35,
    }),
  );
  const tireMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x1d2226,
      roughness: 0.92,
      metalness: 0.04,
    }),
  );
  const woodBedMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x7c4e2d,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );
  const saltMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xefe6d1,
      roughness: 0.9,
      metalness: 0.0,
    }),
  );
  const bladeMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xf0a500,
      roughness: 0.34,
      metalness: 0.28,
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
  const steelEdgeMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0x62707c,
      roughness: 0.42,
      metalness: 0.78,
    }),
  );
  const headlightMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xfff6d6,
      emissive: 0xffe49e,
      emissiveIntensity: 1.5,
      roughness: 0.15,
    }),
  );
  const taillightMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xb81d13,
      emissive: 0xff2e20,
      emissiveIntensity: 0.45,
      roughness: 0.2,
    }),
  );
  const beaconMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xffb703,
      emissive: 0xff9f00,
      emissiveIntensity: 1.6,
      roughness: 0.16,
      metalness: 0.1,
    }),
  );
  const wandMat = trackM(
    new THREE.MeshStandardMaterial({
      color: 0xff5a1f,
      emissive: 0xff4500,
      emissiveIntensity: 0.4,
      roughness: 0.4,
    }),
  );

  // Soft radial contact shadow grounded flush beneath the truck
  const shadowMat = trackM(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadow,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    }),
  );
  const shadowDisc = new THREE.Mesh(trackG(new THREE.PlaneGeometry(3.4, 4.7)), shadowMat);
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.set(0, 0.045, 0.15);
  root.add(shadowDisc);

  // 1. Dark steel chassis frame & front/rear bumpers
  const chassis = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.52, 0.26, 3.18)), chassisMat);
  chassis.position.set(0, 0.44, -0.04);
  chassis.castShadow = true;
  chassis.receiveShadow = true;
  bodyPivot.add(chassis);

  const rearBumper = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.76, 0.22, 0.22)), chromeMat);
  rearBumper.position.set(0, 0.48, -1.68);
  rearBumper.castShadow = true;
  bodyPivot.add(rearBumper);

  // 2. Sculpted beveled lower hood & grille
  const hood = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.62, 0.54, 1.05)), paintMat);
  hood.position.set(0, 0.84, 0.96);
  hood.castShadow = true;
  hood.receiveShadow = true;
  bodyPivot.add(hood);

  const grille = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.06, 0.34, 0.08)), chromeMat);
  grille.position.set(0, 0.8, 1.5);
  bodyPivot.add(grille);

  const grilleSlats = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.92, 0.22, 0.1)), chassisMat);
  grilleSlats.position.set(0, 0.8, 1.51);
  bodyPivot.add(grilleSlats);

  // Chunky side fenders
  const fenderGeo = trackG(new THREE.BoxGeometry(0.2, 0.3, 0.86));
  for (const sx of [-0.82, 0.82]) {
    for (const sz of [0.88, -0.92]) {
      const fender = new THREE.Mesh(fenderGeo, paintMat);
      fender.position.set(sx, 0.68, sz);
      fender.castShadow = true;
      bodyPivot.add(fender);
    }
  }

  // 3. Upper cabin body + cozy cream two-tone roof cap
  const cabLower = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.68, 0.58, 1.18)), paintMat);
  cabLower.position.set(0, 0.86, 0.05);
  cabLower.castShadow = true;
  cabLower.receiveShadow = true;
  bodyPivot.add(cabLower);

  const cabUpper = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.54, 0.62, 1.02)), paintMat);
  cabUpper.position.set(0, 1.44, -0.02);
  cabUpper.castShadow = true;
  bodyPivot.add(cabUpper);

  const roofCap = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.64, 0.16, 1.12)), creamRoofMat);
  roofCap.position.set(0, 1.79, -0.02);
  roofCap.castShadow = true;
  bodyPivot.add(roofCap);

  // Glossy wrap-around windows (front, rear, sides)
  const frontGlass = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.36, 0.42, 0.08)), glassMat);
  frontGlass.position.set(0, 1.45, 0.48);
  frontGlass.rotation.x = -0.14;
  bodyPivot.add(frontGlass);

  const rearGlass = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.22, 0.36, 0.08)), glassMat);
  rearGlass.position.set(0, 1.45, -0.52);
  bodyPivot.add(rearGlass);

  const sideGlass = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.58, 0.38, 0.72)), glassMat);
  sideGlass.position.set(0, 1.45, -0.02);
  bodyPivot.add(sideGlass);

  // Side chrome mirrors
  const mirrorGeo = trackG(new THREE.BoxGeometry(0.18, 0.14, 0.08));
  for (const sx of [-0.94, 0.94]) {
    const mirror = new THREE.Mesh(mirrorGeo, chromeMat);
    mirror.position.set(sx, 1.32, 0.34);
    bodyPivot.add(mirror);
  }

  // 4. Rear pickup bed with wooden stake rails & mound of rock salt
  const bedWalls = new THREE.Mesh(trackG(new THREE.BoxGeometry(1.66, 0.48, 1.16)), paintMat);
  bedWalls.position.set(0, 0.82, -1.06);
  bedWalls.castShadow = true;
  bodyPivot.add(bedWalls);

  const railGeo = trackG(new THREE.BoxGeometry(0.08, 0.24, 1.1));
  for (const sx of [-0.79, 0.79]) {
    const rail = new THREE.Mesh(railGeo, woodBedMat);
    rail.position.set(sx, 1.14, -1.06);
    rail.castShadow = true;
    bodyPivot.add(rail);
  }

  const saltMound = new THREE.Mesh(trackG(new THREE.DodecahedronGeometry(0.62, 0)), saltMat);
  saltMound.scale.set(1.12, 0.56, 0.84);
  saltMound.position.set(0, 1.08, -1.06);
  bodyPivot.add(saltMound);

  // 5. Rotating amber roof beacon + crossbar
  const beaconBar = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.84, 0.08, 0.22)), chassisMat);
  beaconBar.position.set(0, 1.9, 0.06);
  bodyPivot.add(beaconBar);

  const beaconDome = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.13, 0.16, 0.2, 12)), beaconMat);
  beaconDome.position.set(0, 2.04, 0.06);
  bodyPivot.add(beaconDome);

  const beaconPivot = new THREE.Group();
  beaconPivot.position.set(0, 2.04, 0.06);
  const beaconReflector = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.22, 0.14, 0.05)), creamRoofMat);
  beaconPivot.add(beaconReflector);
  bodyPivot.add(beaconPivot);

  // 6. Headlights & Taillights
  const hlGeo = trackG(new THREE.CylinderGeometry(0.13, 0.13, 0.08, 12));
  hlGeo.rotateX(Math.PI / 2);
  for (const sx of [-0.58, 0.58]) {
    const hl = new THREE.Mesh(hlGeo, headlightMat);
    hl.position.set(sx, 0.84, 1.49);
    bodyPivot.add(hl);

    const tl = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.22, 0.16, 0.08)), taillightMat);
    tl.position.set(sx, 0.78, -1.65);
    bodyPivot.add(tl);
  }

  // 7. Chrome vertical exhaust stack(s) — second stack & thicker tips unlock on Engine upgrade
  const pipeGeo = trackG(new THREE.CylinderGeometry(0.065, 0.075, 1.05, 8));
  const leftPipe = new THREE.Mesh(pipeGeo, chromeMat);
  leftPipe.position.set(-0.82, 1.46, -0.58);
  leftPipe.castShadow = true;
  bodyPivot.add(leftPipe);

  const rightPipe = new THREE.Mesh(pipeGeo, chromeMat);
  rightPipe.position.set(0.82, 1.46, -0.58);
  rightPipe.castShadow = true;
  rightPipe.visible = false;
  bodyPivot.add(rightPipe);

  // 8. Rear spinning brass salt-spreader hopper (visible at Salt Lv 2+)
  const spreaderGroup = new THREE.Group();
  spreaderGroup.position.set(0, 0.62, -1.82);
  const hopper = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.32, 0.14, 0.42, 8)), bladeMat);
  hopper.position.y = 0.24;
  hopper.castShadow = true;
  spreaderGroup.add(hopper);
  const spinnerDisc = new THREE.Mesh(trackG(new THREE.CylinderGeometry(0.28, 0.28, 0.05, 10)), chromeMat);
  spinnerDisc.position.y = -0.02;
  const spinnerFin = new THREE.Mesh(trackG(new THREE.BoxGeometry(0.5, 0.08, 0.06)), chassisMat);
  spinnerDisc.add(spinnerFin);
  spreaderGroup.add(spinnerDisc);
  spreaderGroup.visible = false;
  bodyPivot.add(spreaderGroup);

  // 9. Four chunky lugged wheels (front pair steers, all spin, snow chains unlock at Tires Lv 2+)
  const frontWheelPivots: THREE.Group[] = [];
  const wheelSpinMeshes: THREE.Group[] = [];
  const chainMeshes: THREE.Mesh[] = [];

  const tireGeo = trackG(new THREE.CylinderGeometry(0.46, 0.46, 0.38, 16));
  tireGeo.rotateZ(Math.PI / 2);
  const hubGeo = trackG(new THREE.CylinderGeometry(0.24, 0.24, 0.41, 10));
  hubGeo.rotateZ(Math.PI / 2);
  const lugGeo = trackG(new THREE.BoxGeometry(0.4, 0.12, 0.88));
  const chainGeo = trackG(new THREE.TorusGeometry(0.465, 0.032, 6, 14));
  chainGeo.rotateY(Math.PI / 2);

  const wheelCoords: Array<{ x: number; z: number; front: boolean }> = [
    { x: -0.82, z: 0.9, front: true },
    { x: 0.82, z: 0.9, front: true },
    { x: -0.82, z: -0.94, front: false },
    { x: 0.82, z: -0.94, front: false },
  ];

  for (const wc of wheelCoords) {
    const steerPivot = new THREE.Group();
    steerPivot.position.set(wc.x, 0.46, wc.z);
    const spinGroup = new THREE.Group();

    const tire = new THREE.Mesh(tireGeo, tireMat);
    tire.castShadow = true;
    spinGroup.add(tire);

    const hub = new THREE.Mesh(hubGeo, chromeMat);
    spinGroup.add(hub);

    // Subtle wheel lug cross so spin is visibly readable
    const lug = new THREE.Mesh(lugGeo, tireMat);
    spinGroup.add(lug);

    const chainA = new THREE.Mesh(chainGeo, chromeMat);
    chainA.position.x = -0.09;
    chainA.visible = false;
    spinGroup.add(chainA);
    chainMeshes.push(chainA);

    const chainB = new THREE.Mesh(chainGeo, chromeMat);
    chainB.position.x = 0.09;
    chainB.visible = false;
    spinGroup.add(chainB);
    chainMeshes.push(chainB);

    steerPivot.add(spinGroup);
    root.add(steerPivot);
    wheelSpinMeshes.push(spinGroup);
    if (wc.front) frontWheelPivots.push(steerPivot);
  }

  // 10. Curved articulated marigold snow plow blade (ExtrudeGeometry C-scoop)
  const bladePivot = new THREE.Group();
  bladePivot.position.set(0, 0.14, 1.88);

  // Twin hydraulic push struts
  const strutGeo = trackG(new THREE.BoxGeometry(0.12, 0.12, 0.65));
  for (const sx of [-0.42, 0.42]) {
    const strut = new THREE.Mesh(strutGeo, chassisMat);
    strut.position.set(sx, 0.24, -0.32);
    bladePivot.add(strut);
  }

  const scoopShape = new THREE.Shape();
  scoopShape.moveTo(0, 0);
  scoopShape.lineTo(0.28, 0.04);
  scoopShape.quadraticCurveTo(0.02, 0.42, 0.24, 0.88);
  scoopShape.lineTo(0.06, 0.92);
  scoopShape.quadraticCurveTo(-0.2, 0.42, 0, 0);

  const bladeScalable = new THREE.Group();
  const baseWidth = getBladeWidth(1);
  const scoopGeo = trackG(
    new THREE.ExtrudeGeometry(scoopShape, {
      depth: baseWidth,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.02,
      bevelSegments: 2,
      curveSegments: 8,
    }),
  );
  scoopGeo.translate(0, 0, -baseWidth / 2);
  scoopGeo.rotateY(-Math.PI / 2);
  const scoopMesh = new THREE.Mesh(scoopGeo, bladeMat);
  scoopMesh.castShadow = true;
  scoopMesh.receiveShadow = true;
  bladeScalable.add(scoopMesh);

  // Worn steel bottom scraper edge
  const scraper = new THREE.Mesh(trackG(new THREE.BoxGeometry(baseWidth + 0.04, 0.11, 0.12)), steelEdgeMat);
  scraper.position.set(0, 0.04, 0.22);
  bladeScalable.add(scraper);

  // Rear structural reinforcement rib
  const rib = new THREE.Mesh(trackG(new THREE.BoxGeometry(baseWidth - 0.12, 0.14, 0.12)), chassisMat);
  rib.position.set(0, 0.42, -0.14);
  bladeScalable.add(rib);

  bladePivot.add(bladeScalable);

  // Hazard cheek end-plates & orange marker wands (repositioned on width upgrade so they never stretch!)
  const cheekGeo = trackG(new THREE.BoxGeometry(0.09, 0.9, 0.46));
  const leftCheek = new THREE.Mesh(cheekGeo, hazardMat);
  leftCheek.position.set(-baseWidth / 2 - 0.04, 0.46, 0.08);
  leftCheek.castShadow = true;
  bladePivot.add(leftCheek);

  const rightCheek = new THREE.Mesh(cheekGeo, hazardMat);
  rightCheek.position.set(baseWidth / 2 + 0.04, 0.46, 0.08);
  rightCheek.castShadow = true;
  bladePivot.add(rightCheek);

  const wandGeo = trackG(new THREE.CylinderGeometry(0.025, 0.03, 0.56, 6));
  const leftWand = new THREE.Mesh(wandGeo, wandMat);
  leftWand.position.set(-baseWidth / 2 - 0.04, 1.16, 0.2);
  bladePivot.add(leftWand);

  const rightWand = new THREE.Mesh(wandGeo, wandMat);
  rightWand.position.set(baseWidth / 2 + 0.04, 1.16, 0.2);
  bladePivot.add(rightWand);

  // Slight classic snowplow diagonal cast angle
  bladePivot.rotation.y = 0.1;
  bodyPivot.add(bladePivot);

  return {
    root,
    applyUpgrades(upgrades: UpgradeLevels, paint: PaintId) {
      paintMat.color.setHex(getPaintDef(paint).colorInt);

      const targetW = getBladeWidth(upgrades.blade);
      const scaleX = targetW / baseWidth;
      bladeScalable.scale.set(scaleX, 1 + (upgrades.blade - 1) * 0.04, 1);
      leftCheek.position.x = -targetW / 2 - 0.04;
      rightCheek.position.x = targetW / 2 + 0.04;
      leftWand.position.x = -targetW / 2 - 0.04;
      rightWand.position.x = targetW / 2 + 0.04;

      rightPipe.visible = upgrades.engine >= 2;
      const pipeScale = 1 + (upgrades.engine - 1) * 0.08;
      leftPipe.scale.set(pipeScale, pipeScale, pipeScale);
      rightPipe.scale.set(pipeScale, pipeScale, pipeScale);

      const showChains = upgrades.tires >= 2;
      for (const ch of chainMeshes) {
        ch.visible = showChains;
      }

      spreaderGroup.visible = upgrades.salt >= 2;
    },
    syncVisuals(truck: TruckState, dt: number) {
      root.position.set(truck.x, 0, truck.z);
      root.rotation.y = truck.angle;

      bodyPivot.rotation.z = truck.bodyRoll;
      bodyPivot.rotation.x = truck.bodyPitch;
      const invXZ = 1 / Math.sqrt(Math.max(0.75, truck.squashY));
      bodyPivot.scale.set(invXZ, truck.squashY, invXZ);

      for (const fp of frontWheelPivots) {
        fp.rotation.y = truck.steerVisual;
      }
      for (const ws of wheelSpinMeshes) {
        ws.rotation.x = truck.wheelSpin;
      }

      // Gently yaw blade into turns for lively kinetic feel
      bladePivot.rotation.y = 0.08 + truck.steerVisual * 0.28;
      bladePivot.position.y = 0.12 + (truck.isBoosting ? 0.04 : 0);

      beaconPivot.rotation.y = truck.beaconAngle;
      beaconMat.emissiveIntensity = 1.2 + Math.sin(truck.beaconAngle * 2) * 0.65;
      taillightMat.emissiveIntensity = truck.isBraking ? 2.1 : 0.45;
      headlightMat.emissiveIntensity = truck.isBoosting ? 2.4 : 1.45;

      if (spreaderGroup.visible) {
        spinnerDisc.rotation.y += dt * (4 + Math.abs(truck.forwardSpeed) * 1.4);
      }
    },
    dispose() {
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
