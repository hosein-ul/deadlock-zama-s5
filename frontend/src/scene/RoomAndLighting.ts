import * as THREE from 'three';
import {
  CRTMonitorCanvas,
  createConcreteTexture,
  createTabletopTexture,
  createWaiverPaperTexture,
} from './ProceduralTextures';

export interface RoomHandles {
  lampGroup: THREE.Group;
  spotLight: THREE.SpotLight;
  crtScreenMesh: THREE.Mesh;
  crtCanvas: CRTMonitorCanvas;
  crtLight: THREE.PointLight;
  crateLid: THREE.Mesh;
  dustPoints: THREE.Points;
  waiverMesh: THREE.Mesh;
  updateWaiverName: (name: string) => void;
  update: (t: number) => void;
}

export function buildRoomAndLighting(scene: THREE.Scene): RoomHandles {
  scene.background = new THREE.Color(0x090b0d);
  scene.fog = new THREE.FogExp2(0x090b0d, 0.042);

  const concrete = createConcreteTexture();
  const wallMat = new THREE.MeshStandardMaterial({
    map: concrete.map,
    bumpMap: concrete.bump,
    bumpScale: 0.045,
    roughness: 0.9,
    metalness: 0.06,
  });

  // Back wall, side walls, floor
  const backWall = new THREE.Mesh(new THREE.PlaneGeometry(14, 7), wallMat);
  backWall.position.set(0, 2.2, -3.6);
  backWall.receiveShadow = true;
  scene.add(backWall);

  const leftWall = new THREE.Mesh(new THREE.PlaneGeometry(12, 7), wallMat);
  leftWall.rotation.y = Math.PI / 2;
  leftWall.position.set(-4.6, 2.2, 0.4);
  leftWall.receiveShadow = true;
  scene.add(leftWall);

  const rightWall = new THREE.Mesh(new THREE.PlaneGeometry(12, 7), wallMat);
  rightWall.rotation.y = -Math.PI / 2;
  rightWall.position.set(4.6, 2.2, 0.4);
  rightWall.receiveShadow = true;
  scene.add(rightWall);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), wallMat);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -1.2;
  floor.receiveShadow = true;
  scene.add(floor);

  // Industrial pipes & steel grating on back wall
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x3a4045, roughness: 0.48, metalness: 0.8 });
  [-2.0, -1.78, 2.15, 2.38].forEach((px) => {
    const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 6.2, 10), pipeMat);
    pipe.position.set(px, 2.1, -3.45);
    scene.add(pipe);
  });
  const horizPipe = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 10.0, 10), pipeMat);
  horizPipe.rotation.z = Math.PI / 2;
  horizPipe.position.set(0, 2.65, -3.42);
  scene.add(horizPipe);

  // Recessed steel service door on back-left wall with moody red EXIT glow
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x252a2e, roughness: 0.65, metalness: 0.6 });
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.6, 0.12), doorMat);
  door.position.set(-2.75, 0.65, -3.52);
  scene.add(door);

  const exitSign = new THREE.Mesh(
    new THREE.BoxGeometry(0.52, 0.16, 0.06),
    new THREE.MeshBasicMaterial({ color: 0xdf3b2f })
  );
  exitSign.position.set(-2.75, 2.15, -3.44);
  scene.add(exitSign);

  const exitLight = new THREE.PointLight(0xd93528, 6.0, 5.5, 1.5);
  exitLight.position.set(-2.75, 2.15, -3.1);
  scene.add(exitLight);

  // === HEAVY INDUSTRIAL TABLE ===
  const tableTex = createTabletopTexture();
  const tableTopMat = new THREE.MeshStandardMaterial({
    map: tableTex.map,
    bumpMap: tableTex.bump,
    bumpScale: 0.015,
    roughness: 0.62,
    metalness: 0.22,
  });
  const tableEdgeMat = new THREE.MeshStandardMaterial({
    color: 0x22272a,
    roughness: 0.58,
    metalness: 0.72,
  });

  const tableTop = new THREE.Mesh(
    new THREE.BoxGeometry(3.6, 0.14, 2.35),
    [tableEdgeMat, tableEdgeMat, tableTopMat, tableEdgeMat, tableEdgeMat, tableEdgeMat]
  );
  tableTop.position.set(0, -0.07, 0);
  tableTop.receiveShadow = true;
  tableTop.castShadow = true;
  scene.add(tableTop);

  // Corner bolts & legs
  const boltGeo = new THREE.CylinderGeometry(0.028, 0.028, 0.02, 8);
  const boltMat = new THREE.MeshStandardMaterial({ color: 0x737b80, roughness: 0.35, metalness: 0.85 });
  [
    [-1.72, -1.1], [1.72, -1.1], [-1.72, 1.1], [1.72, 1.1],
  ].forEach(([bx, bz]) => {
    const bolt = new THREE.Mesh(boltGeo, boltMat);
    bolt.position.set(bx, 0.008, bz);
    scene.add(bolt);

    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.2, 0.14), tableEdgeMat);
    leg.position.set(bx * 0.92, -0.68, bz * 0.88);
    scene.add(leg);
  });

  // === OPEN METAL ITEM CRATE (LEFT SIDE OF TABLE) ===
  const crateGroup = new THREE.Group();
  crateGroup.position.set(-1.46, 0, -0.06);
  crateGroup.rotation.y = 0.16;
  const crateMat = new THREE.MeshStandardMaterial({ color: 0x353e38, roughness: 0.58, metalness: 0.62 });
  const crateBase = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.18, 0.74), crateMat);
  crateBase.position.y = 0.09;
  crateBase.castShadow = true;
  crateBase.receiveShadow = true;
  crateGroup.add(crateBase);

  const crateInner = new THREE.Mesh(
    new THREE.BoxGeometry(0.4, 0.04, 0.66),
    new THREE.MeshStandardMaterial({ color: 0x111413, roughness: 0.9 })
  );
  crateInner.position.y = 0.175;
  crateGroup.add(crateInner);

  const crateLid = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.035, 0.74), crateMat);
  crateLid.position.set(-0.24, 0.32, 0);
  crateLid.rotation.z = 1.22;
  crateLid.castShadow = true;
  crateGroup.add(crateLid);
  scene.add(crateGroup);

  // === SIGNED WAIVER PAPER + PEN ON TABLE (NEAR-LEFT) ===
  const waiverTex = createWaiverPaperTexture('AGENT_01');
  const waiverMat = new THREE.MeshStandardMaterial({
    map: waiverTex,
    roughness: 0.92,
    metalness: 0.02,
  });
  const waiverMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.36, 0.46), waiverMat);
  waiverMesh.rotation.x = -Math.PI / 2;
  waiverMesh.rotation.z = 0.18;
  waiverMesh.position.set(-1.38, 0.005, 0.72);
  waiverMesh.receiveShadow = true;
  scene.add(waiverMesh);

  const pen = new THREE.Mesh(
    new THREE.CylinderGeometry(0.008, 0.008, 0.24, 8),
    new THREE.MeshStandardMaterial({ color: 0x1d2024, roughness: 0.35, metalness: 0.65 })
  );
  pen.rotation.z = Math.PI / 2;
  pen.rotation.y = -0.35;
  pen.position.set(-1.16, 0.011, 0.8);
  scene.add(pen);

  // === BOLTED 3D CRT CHARGE MONITOR (RIGHT EDGE OF TABLE, CLICKABLE FOR AUDIT) ===
  const crtGroup = new THREE.Group();
  crtGroup.position.set(1.46, 0, -0.28);
  crtGroup.rotation.y = -0.56;

  const casingMat = new THREE.MeshStandardMaterial({ color: 0x2c3235, roughness: 0.62, metalness: 0.48 });
  const crtStand = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.38), casingMat);
  crtStand.position.y = 0.04;
  crtStand.castShadow = true;
  crtGroup.add(crtStand);

  const crtBody = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.56, 0.52), casingMat);
  crtBody.position.set(0, 0.36, 0);
  crtBody.castShadow = true;
  crtBody.receiveShadow = true;
  crtGroup.add(crtBody);

  const bezel = new THREE.Mesh(
    new THREE.BoxGeometry(0.68, 0.48, 0.04),
    new THREE.MeshStandardMaterial({ color: 0x131617, roughness: 0.85 })
  );
  bezel.position.set(0, 0.36, 0.25);
  crtGroup.add(bezel);

  const crtCanvas = new CRTMonitorCanvas();
  // Matte phosphor screen with crisp self-illumination (zero harsh specular glare!)
  const crtScreenMat = new THREE.MeshBasicMaterial({
    map: crtCanvas.texture,
  });
  const crtScreenMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.43), crtScreenMat);
  crtScreenMesh.position.set(0, 0.36, 0.273);
  crtScreenMesh.userData = { interactType: 'CRT_AUDIT' };
  crtGroup.add(crtScreenMesh);

  const led = new THREE.Mesh(
    new THREE.SphereGeometry(0.012, 8, 8),
    new THREE.MeshBasicMaterial({ color: 0x6df09e })
  );
  led.position.set(0.28, 0.12, 0.265);
  crtGroup.add(led);

  // Subtle green phosphor bounce onto the tabletop (positioned below screen so zero glare)
  const crtLight = new THREE.PointLight(0x4fd983, 0.75, 2.4, 2.0);
  crtLight.position.set(-0.1, 0.18, 0.55);
  crtGroup.add(crtLight);

  scene.add(crtGroup);

  // === SWAYING HANGING INDUSTRIAL TUNGSTEN LAMP ===
  const lampGroup = new THREE.Group();
  lampGroup.position.set(0, 3.15, -0.05);

  const cord = new THREE.Mesh(
    new THREE.CylinderGeometry(0.014, 0.014, 1.12, 8),
    new THREE.MeshStandardMaterial({ color: 0x181818, roughness: 0.85 })
  );
  cord.position.y = -0.56;
  lampGroup.add(cord);

  const shadeMat = new THREE.MeshStandardMaterial({
    color: 0x2a2f2d,
    roughness: 0.48,
    metalness: 0.75,
    side: THREE.DoubleSide,
  });
  const shade = new THREE.Mesh(new THREE.ConeGeometry(0.36, 0.22, 18, 1, true), shadeMat);
  shade.position.y = -1.16;
  lampGroup.add(shade);

  const bulb = new THREE.Mesh(
    new THREE.SphereGeometry(0.068, 14, 14),
    new THREE.MeshBasicMaterial({ color: 0xffe8bd })
  );
  bulb.position.y = -1.23;
  lampGroup.add(bulb);

  // Strong overhead tungsten spotlight casting crisp dramatic shadows on table, shotgun & items
  const spotLight = new THREE.SpotLight(0xffd291, 34, 12, Math.PI / 2.4, 0.62, 1.2);
  spotLight.position.set(0, -1.22, 0.08);
  spotLight.target.position.set(0, -3.15, 0.12);
  spotLight.castShadow = true;
  spotLight.shadow.mapSize.set(1024, 1024);
  spotLight.shadow.bias = -0.0005;
  lampGroup.add(spotLight);
  lampGroup.add(spotLight.target);

  scene.add(lampGroup);

  // === CINEMATIC STUDIO LIGHTING (Atmospheric yet crystal-clear readability) ===
  scene.add(new THREE.HemisphereLight(0x5a6e7a, 0x261f18, 1.15));

  // Warm foreground fill lighting player's items & walnut shotgun stock
  const frontFill = new THREE.PointLight(0xf2c699, 2.8, 6.5, 1.4);
  frontFill.position.set(0, 1.35, 2.05);
  scene.add(frontFill);

  // Dedicated dramatic key light on the Dealer's gaunt pale face & hands so he looks terrifyingly clear
  const dealerKey = new THREE.SpotLight(0xd9ccb6, 4.4, 6.5, Math.PI / 4.2, 0.75, 1.3);
  dealerKey.position.set(0, 2.15, 0.35);
  dealerKey.target.position.set(0, 1.05, -1.28);
  scene.add(dealerKey);
  scene.add(dealerKey.target);

  // Subtle cold steel rim light behind the Dealer to separate his silhouette from the concrete wall
  const dealerRim = new THREE.PointLight(0x608296, 6.2, 7.5, 1.4);
  const backWash = new THREE.PointLight(0x3a4a54, 4.8, 9.0, 1.3);
  backWash.position.set(1.2, 2.4, -2.5);
  scene.add(backWash);
  dealerRim.position.set(0.4, 1.85, -2.35);
  scene.add(dealerRim);

  // === SUBTLE FLOATING DUST MOTES ===
  const dustCount = 95;
  const dustPositions = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    dustPositions[i * 3] = (Math.random() - 0.5) * 3.8;
    dustPositions[i * 3 + 1] = 0.2 + Math.random() * 2.1;
    dustPositions[i * 3 + 2] = (Math.random() - 0.5) * 3.2;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xffe4b8,
    size: 0.014,
    transparent: true,
    opacity: 0.35,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  scene.add(dustPoints);

  return {
    lampGroup,
    spotLight,
    crtScreenMesh,
    crtCanvas,
    crtLight,
    crateLid,
    dustPoints,
    waiverMesh,
    updateWaiverName: (name: string) => {
      waiverMat.map = createWaiverPaperTexture(name);
      waiverMat.needsUpdate = true;
    },
    update: (t: number) => {
      lampGroup.rotation.z = Math.sin(t * 0.72) * 0.028;
      lampGroup.rotation.x = Math.cos(t * 0.53) * 0.014;
      spotLight.intensity = 34 + Math.sin(t * 17.0) * 0.35 + Math.sin(t * 43.0) * 0.16;
      crtLight.intensity = 0.75 + Math.sin(t * 9.0) * 0.05;
      dustPoints.rotation.y = t * 0.016;
      dustPoints.position.y = Math.sin(t * 0.4) * 0.03;
    },
  };
}
