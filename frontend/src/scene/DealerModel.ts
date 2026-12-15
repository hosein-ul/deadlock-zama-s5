import * as THREE from 'three';

function createDealerFaceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 512;
  const ctx = c.getContext('2d')!;

  // Pale, gaunt, eerie Buckshot Roulette mask-like face
  const bg = ctx.createRadialGradient(256, 220, 28, 256, 256, 270);
  bg.addColorStop(0, '#bdb5a8');
  bg.addColorStop(0.55, '#7c756b');
  bg.addColorStop(1, '#22201d');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 512);

  // Deep sunken eye sockets with eerie pinpoint glints
  const drawSocket = (cx: number, cy: number) => {
    const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, 58);
    g.addColorStop(0, '#020203');
    g.addColorStop(0.68, '#100f11');
    g.addColorStop(1, 'rgba(30,28,26,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 56, 44, 0, 0, Math.PI * 2);
    ctx.fill();

    // Unsettling pale-gold pinpoint pupil
    ctx.fillStyle = '#fff2cc';
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 6, 0, Math.PI * 2);
    ctx.fill();
  };
  drawSocket(176, 212);
  drawSocket(336, 212);

  // Gaunt nose hollow
  ctx.fillStyle = 'rgba(15, 13, 12, 0.72)';
  ctx.beginPath();
  ctx.moveTo(256, 240);
  ctx.lineTo(238, 294);
  ctx.lineTo(274, 294);
  ctx.closePath();
  ctx.fill();

  // Wide unsettling jagged grin
  ctx.fillStyle = '#070606';
  ctx.beginPath();
  ctx.moveTo(126, 330);
  ctx.quadraticCurveTo(256, 422, 386, 330);
  ctx.quadraticCurveTo(256, 376, 126, 330);
  ctx.fill();

  // Pale teeth inside grin
  ctx.fillStyle = '#ebe4d5';
  for (let i = 0; i < 9; i++) {
    const t = i / 8;
    const x = 158 + t * 196;
    const curve = Math.sin(t * Math.PI) * 28;
    ctx.fillRect(x - 8, 340 + curve * 0.45, 14, 22);
  }

  // Gaunt cheekbone crease shadows
  ctx.strokeStyle = 'rgba(20, 18, 16, 0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(110, 255);
  ctx.lineTo(144, 316);
  ctx.moveTo(402, 255);
  ctx.lineTo(368, 316);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DealerModel {
  public group: THREE.Group;
  public headGroup: THREE.Group;
  public leftHand: THREE.Group;
  public rightHand: THREE.Group;
  public cuffsGroup: THREE.Group;
  public hitbox: THREE.Mesh;

  private flinchTimer = 0;
  private reachProgress = 0;
  private reachTarget = 0;

  constructor(scene: THREE.Scene) {
    this.group = new THREE.Group();
    // Pulled closer to the far edge of the table so his eerie silhouette dominates the frame!
    this.group.position.set(0, 0.0, -1.32);

    const cloakMat = new THREE.MeshStandardMaterial({
      color: 0x121417,
      roughness: 0.9,
      metalness: 0.1,
    });

    // Hunched shadowy torso & broad collar
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.6, 1.3, 14), cloakMat);
    torso.position.set(0, 0.22, -0.2);
    torso.castShadow = true;
    this.group.add(torso);

    const shoulders = new THREE.Mesh(new THREE.SphereGeometry(0.62, 18, 14), cloakMat);
    shoulders.scale.set(1.08, 0.46, 0.56);
    shoulders.position.set(0, 0.68, -0.2);
    shoulders.castShadow = true;
    this.group.add(shoulders);

    // Sculpted gaunt head
    this.headGroup = new THREE.Group();
    this.headGroup.position.set(0, 1.12, 0.02);

    const faceTex = createDealerFaceTexture();
    const headMat = new THREE.MeshStandardMaterial({
      map: faceTex,
      roughness: 0.78,
      metalness: 0.04,
    });

    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.32, 24, 20), headMat);
    skull.scale.set(0.86, 1.14, 0.92);
    skull.rotation.y = -Math.PI / 2;
    skull.castShadow = true;
    this.headGroup.add(skull);

    // Shadowed hood/cowl framing the pale face
    const cowl = new THREE.Mesh(
      new THREE.SphereGeometry(0.355, 20, 16, 0, Math.PI * 2, 0, Math.PI * 0.56),
      cloakMat
    );
    cowl.scale.set(0.95, 1.15, 1.02);
    cowl.position.set(0, 0.06, -0.14);
    cowl.rotation.x = -0.85;
    this.headGroup.add(cowl);

    this.group.add(this.headGroup);

    // Articulated gaunt gloved hands resting on the far table edge
    const handMat = new THREE.MeshStandardMaterial({ color: 0x26292d, roughness: 0.6, metalness: 0.22 });
    const makeHand = (side: -1 | 1): THREE.Group => {
      const hg = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.058, 0.17), handMat);
      palm.castShadow = true;
      hg.add(palm);
      for (let f = -1.5; f <= 1.5; f += 1) {
        const finger = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.012, 0.14, 6), handMat);
        finger.rotation.x = Math.PI / 2;
        finger.position.set(f * 0.034, -0.008, 0.125);
        hg.add(finger);
      }
      hg.position.set(side * 0.44, 0.04, 0.28);
      return hg;
    };

    this.leftHand = makeHand(-1);
    this.rightHand = makeHand(1);
    this.group.add(this.leftHand, this.rightHand);

    // Physical Steel Handcuffs indicator on Dealer's wrists
    this.cuffsGroup = new THREE.Group();
    const cuffMat = new THREE.MeshStandardMaterial({ color: 0xb2bcc4, roughness: 0.25, metalness: 0.92 });
    const ringL = new THREE.Mesh(new THREE.TorusGeometry(0.072, 0.015, 10, 20), cuffMat);
    ringL.position.set(-0.22, 0.07, 0.28);
    ringL.rotation.x = Math.PI / 2;
    const ringR = ringL.clone();
    ringR.position.x = 0.22;
    const chain = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.36, 8), cuffMat);
    chain.rotation.z = Math.PI / 2;
    chain.position.set(0, 0.07, 0.28);
    this.cuffsGroup.add(ringL, ringR, chain);
    this.cuffsGroup.visible = false;
    this.group.add(this.cuffsGroup);

    // Generous raycast hitbox for clicking the Dealer when aiming
    this.hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(1.25, 1.55, 0.9),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.hitbox.position.set(0, 0.9, 0);
    this.hitbox.userData = { interactType: 'DEALER' };
    this.group.add(this.hitbox);

    scene.add(this.group);
  }

  public setCuffed(cuffed: boolean): void {
    this.cuffsGroup.visible = cuffed;
  }

  public triggerFlinch(): void {
    this.flinchTimer = 0.75;
  }

  public setReaching(reaching: boolean): void {
    this.reachTarget = reaching ? 1 : 0;
  }

  public update(t: number, dt: number, lookX: number): void {
    const breath = Math.sin(t * 1.45) * 0.022;
    this.headGroup.position.y = 1.12 + breath;
    this.headGroup.rotation.y = THREE.MathUtils.lerp(this.headGroup.rotation.y, lookX * 0.22, dt * 4);
    this.headGroup.rotation.z = Math.sin(t * 0.6) * 0.04;

    if (this.flinchTimer > 0) {
      this.flinchTimer = Math.max(0, this.flinchTimer - dt);
      const kick = Math.sin((this.flinchTimer / 0.75) * Math.PI);
      this.headGroup.position.z = 0.02 - kick * 0.32;
      this.headGroup.rotation.x = -kick * 0.45;
    } else {
      this.headGroup.position.z = THREE.MathUtils.lerp(this.headGroup.position.z, 0.02, dt * 5);
      this.headGroup.rotation.x = THREE.MathUtils.lerp(this.headGroup.rotation.x, 0.08, dt * 5);
    }

    this.reachProgress = THREE.MathUtils.lerp(this.reachProgress, this.reachTarget, dt * 6);
    if (this.cuffsGroup.visible) {
      this.leftHand.position.set(-0.22, 0.05, 0.28);
      this.rightHand.position.set(0.22, 0.05, 0.28);
    } else {
      this.leftHand.position.set(-0.44 + this.reachProgress * 0.24, 0.04 + this.reachProgress * 0.14, 0.28 + this.reachProgress * 0.52);
      this.rightHand.position.set(0.44 - this.reachProgress * 0.24, 0.04 + this.reachProgress * 0.14, 0.28 + this.reachProgress * 0.52);
    }
  }
}
