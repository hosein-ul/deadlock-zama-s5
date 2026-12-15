import * as THREE from 'three';
import { createWoodTexture } from './ProceduralTextures';

interface EjectedShell {
  mesh: THREE.Group;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  grow: number;
}

export class ShotgunModel {
  public group: THREE.Group;
  public barrelTip: THREE.Group;
  public pumpForend: THREE.Mesh;
  public muzzleLight: THREE.PointLight;
  public hitbox: THREE.Mesh;

  private scene: THREE.Scene;
  private targetPos = new THREE.Vector3(0, 0.085, 0.02);
  private targetRot = new THREE.Euler(0, Math.PI / 2, 0);
  private recoil = 0;
  private pumpOffset = 0;
  private muzzleFlashTimer = 0;
  private ejectedShells: EjectedShell[] = [];
  private particles: Particle[] = [];

  public isSawed = false;

  constructor(scene: THREE.Scene) {
    this.scene = scene;
    this.group = new THREE.Group();

    const gunmetal = new THREE.MeshStandardMaterial({
      color: 0x262a2e,
      roughness: 0.36,
      metalness: 0.86,
    });
    const darkSteel = new THREE.MeshStandardMaterial({
      color: 0x16191c,
      roughness: 0.46,
      metalness: 0.82,
    });
    const woodMat = new THREE.MeshStandardMaterial({
      map: createWoodTexture(),
      roughness: 0.58,
      metalness: 0.08,
    });

    // Built along +Z = muzzle direction, -Z = buttstock direction
    // Receiver
    const receiver = new THREE.Mesh(new THREE.BoxGeometry(0.085, 0.11, 0.34), gunmetal);
    receiver.castShadow = true;
    this.group.add(receiver);

    // Ejection port recess
    const port = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.042, 0.11),
      new THREE.MeshStandardMaterial({ color: 0x090a0b, roughness: 0.9 })
    );
    port.position.set(0.04, 0.018, 0.03);
    this.group.add(port);

    // Trigger guard
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.008, 6, 14, Math.PI), darkSteel);
    guard.rotation.y = Math.PI / 2;
    guard.rotation.z = Math.PI;
    guard.position.set(0, -0.055, -0.08);
    this.group.add(guard);

    // Walnut buttstock
    const stock = new THREE.Mesh(new THREE.BoxGeometry(0.072, 0.125, 0.44), woodMat);
    stock.position.set(0, -0.045, -0.37);
    stock.rotation.x = 0.13;
    stock.castShadow = true;
    this.group.add(stock);

    // Rubber recoil pad
    const pad = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.132, 0.03), darkSteel);
    pad.position.set(0, -0.074, -0.595);
    pad.rotation.x = 0.13;
    this.group.add(pad);

    // Base Barrel (always present)
    const baseBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.027, 0.48, 14), gunmetal);
    baseBarrel.rotation.x = Math.PI / 2;
    baseBarrel.position.set(0, 0.028, 0.4);
    baseBarrel.castShadow = true;
    this.group.add(baseBarrel);

    // Under-barrel magazine tube
    const magTube = new THREE.Mesh(new THREE.CylinderGeometry(0.021, 0.021, 0.45, 12), darkSteel);
    magTube.rotation.x = Math.PI / 2;
    magTube.position.set(0, -0.022, 0.39);
    this.group.add(magTube);

    // Ribbed walnut pump forend (animates on rack!)
    this.pumpForend = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.25, 12), woodMat);
    this.pumpForend.rotation.x = Math.PI / 2;
    this.pumpForend.position.set(0, -0.022, 0.42);
    this.pumpForend.castShadow = true;
    this.group.add(this.pumpForend);

    // Detachable Front Barrel Tip (removed when Handsaw is used!)
    this.barrelTip = new THREE.Group();
    const frontBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.024, 0.025, 0.36, 14), gunmetal);
    frontBarrel.rotation.x = Math.PI / 2;
    frontBarrel.position.set(0, 0.028, 0.82);
    frontBarrel.castShadow = true;
    this.barrelTip.add(frontBarrel);

    const frontSight = new THREE.Mesh(
      new THREE.SphereGeometry(0.008, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xe2a246, roughness: 0.3, metalness: 0.8 })
    );
    frontSight.position.set(0, 0.056, 0.98);
    this.barrelTip.add(frontSight);
    this.group.add(this.barrelTip);

    // Muzzle flash light
    this.muzzleLight = new THREE.PointLight(0xffaa44, 0, 7.5, 1.5);
    this.muzzleLight.position.set(0, 0.04, 1.05);
    this.group.add(this.muzzleLight);

    // Clickable hitbox
    this.hitbox = new THREE.Mesh(
      new THREE.BoxGeometry(0.28, 0.24, 1.65),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    this.hitbox.position.set(0, 0, 0.15);
    this.hitbox.userData = { interactType: 'SHOTGUN' };
    this.group.add(this.hitbox);

    this.setRestOnTable();
    this.group.position.copy(this.targetPos);
    this.group.rotation.copy(this.targetRot);
    scene.add(this.group);
  }

  public setRestOnTable(lifted = false): void {
    this.targetPos.set(0, lifted ? 0.145 : 0.085, 0.02);
    this.targetRot.set(0, Math.PI / 2, lifted ? 0.04 : 0);
  }

  public setAimAtDealer(): void {
    this.targetPos.set(0.18, 0.62, 1.15);
    this.targetRot.set(0.05, Math.PI, 0);
  }

  public setAimAtSelf(): void {
    this.targetPos.set(0.0, 0.92, 0.85);
    this.targetRot.set(-0.34, 0.0, 0);
  }

  public setDealerAimAtPlayer(): void {
    this.targetPos.set(0.0, 0.72, -0.62);
    this.targetRot.set(-0.04, 0.0, 0);
  }

  public setDealerAimAtSelf(): void {
    this.targetPos.set(0.0, 0.78, -0.78);
    this.targetRot.set(0.15, Math.PI, 0);
  }

  public setSawed(sawed: boolean): void {
    this.isSawed = sawed;
    this.barrelTip.visible = !sawed;
    if (sawed) {
      this.spawnSparks();
    }
  }

  public triggerRack(ejectLive?: boolean): void {
    this.pumpOffset = 0.14;
    if (ejectLive !== undefined) {
      this.ejectShell(ejectLive);
    }
  }

  public triggerFire(isLive: boolean): void {
    if (isLive) {
      this.recoil = 0.26;
      this.muzzleFlashTimer = 0.14;
      this.spawnSmoke();
    } else {
      this.recoil = 0.04;
    }
    this.ejectShell(isLive);
  }

  private ejectShell(isLive: boolean): void {
    const shellGroup = new THREE.Group();
    const hull = new THREE.Mesh(
      new THREE.CylinderGeometry(0.016, 0.016, 0.072, 10),
      new THREE.MeshStandardMaterial({
        color: isLive ? 0xc82b24 : 0x2c6e9e,
        roughness: 0.45,
        metalness: 0.15,
      })
    );
    const brass = new THREE.Mesh(
      new THREE.CylinderGeometry(0.017, 0.017, 0.022, 10),
      new THREE.MeshStandardMaterial({ color: 0xd4a448, roughness: 0.28, metalness: 0.88 })
    );
    brass.position.y = -0.042;
    shellGroup.add(hull, brass);

    const worldPos = new THREE.Vector3();
    this.group.getWorldPosition(worldPos);
    shellGroup.position.copy(worldPos).add(new THREE.Vector3(0.1, 0.12, 0));
    shellGroup.castShadow = true;
    this.scene.add(shellGroup);

    this.ejectedShells.push({
      mesh: shellGroup,
      vel: new THREE.Vector3(0.8 + Math.random() * 0.7, 1.35 + Math.random() * 0.4, (Math.random() - 0.5) * 0.8),
      rotVel: new THREE.Vector3(8 + Math.random() * 8, 5, 9 + Math.random() * 6),
      life: 16,
    });

    if (this.ejectedShells.length > 10) {
      const old = this.ejectedShells.shift()!;
      this.scene.remove(old.mesh);
    }
  }

  private spawnSmoke(): void {
    const muzzleWorld = new THREE.Vector3(0, 0.04, this.isSawed ? 0.65 : 1.0);
    this.group.localToWorld(muzzleWorld);
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(0.05 + Math.random() * 0.05, 8, 8),
        new THREE.MeshBasicMaterial({
          color: 0xd4cec4,
          transparent: true,
          opacity: 0.48,
          depthWrite: false,
        })
      );
      m.position.copy(muzzleWorld);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 0.8, 0.45 + Math.random() * 0.55, (Math.random() - 0.5) * 0.8),
        life: 0.9 + Math.random() * 0.5,
        maxLife: 1.4,
        grow: 1.8,
      });
    }
  }

  private spawnSparks(): void {
    const cutWorld = new THREE.Vector3(0, 0.03, 0.64);
    this.group.localToWorld(cutWorld);
    for (let i = 0; i < 18; i++) {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(0.012, 0.012, 0.035),
        new THREE.MeshBasicMaterial({ color: 0xffc652, transparent: true, opacity: 1 })
      );
      m.position.copy(cutWorld);
      this.scene.add(m);
      this.particles.push({
        mesh: m,
        vel: new THREE.Vector3((Math.random() - 0.5) * 2.2, 0.6 + Math.random() * 1.4, (Math.random() - 0.5) * 2.2),
        life: 0.45 + Math.random() * 0.25,
        maxLife: 0.7,
        grow: 0,
      });
    }
  }

  public update(dt: number): void {
    // Smooth interpolation to target pose
    this.group.position.lerp(this.targetPos, Math.min(1, dt * 8));
    this.group.rotation.x = THREE.MathUtils.lerp(this.group.rotation.x, this.targetRot.x, Math.min(1, dt * 8));
    this.group.rotation.y = THREE.MathUtils.lerp(this.group.rotation.y, this.targetRot.y, Math.min(1, dt * 8));
    this.group.rotation.z = THREE.MathUtils.lerp(this.group.rotation.z, this.targetRot.z, Math.min(1, dt * 8));

    // Recoil kickback
    if (this.recoil > 0.001) {
      this.group.position.y += this.recoil * 0.12;
      this.recoil = THREE.MathUtils.lerp(this.recoil, 0, dt * 11);
    }

    // Pump forend slide
    if (this.pumpOffset > 0.001) {
      this.pumpForend.position.z = 0.42 - this.pumpOffset;
      this.pumpOffset = THREE.MathUtils.lerp(this.pumpOffset, 0, dt * 9);
    } else {
      this.pumpForend.position.z = 0.42;
    }

    // Muzzle flash
    if (this.muzzleFlashTimer > 0) {
      this.muzzleFlashTimer = Math.max(0, this.muzzleFlashTimer - dt);
      this.muzzleLight.intensity = (this.muzzleFlashTimer / 0.14) * 32;
    } else {
      this.muzzleLight.intensity = 0;
    }

    // Update bouncing ejected shells on table
    for (let i = this.ejectedShells.length - 1; i >= 0; i--) {
      const s = this.ejectedShells[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.scene.remove(s.mesh);
        this.ejectedShells.splice(i, 1);
        continue;
      }
      if (s.mesh.position.y > 0.02 || s.vel.y > 0) {
        s.vel.y -= 7.2 * dt;
        s.mesh.position.addScaledVector(s.vel, dt);
        s.mesh.rotation.x += s.rotVel.x * dt;
        s.mesh.rotation.y += s.rotVel.y * dt;
        s.mesh.rotation.z += s.rotVel.z * dt;
        if (s.mesh.position.y <= 0.02) {
          s.mesh.position.y = 0.02;
          s.vel.y = -s.vel.y * 0.34;
          s.vel.x *= 0.62;
          s.vel.z *= 0.62;
          s.rotVel.multiplyScalar(0.5);
          if (Math.abs(s.vel.y) < 0.12) {
            s.vel.set(0, 0, 0);
            s.rotVel.set(0, 0, 0);
            s.mesh.rotation.x = Math.PI / 2;
          }
        }
      }
    }

    // Update smoke & spark particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        this.particles.splice(i, 1);
        continue;
      }
      p.mesh.position.addScaledVector(p.vel, dt);
      if (p.grow > 0) {
        p.mesh.scale.addScalar(p.grow * dt);
      } else {
        p.vel.y -= 5.2 * dt;
      }
      const mat = p.mesh.material as THREE.MeshBasicMaterial;
      mat.opacity = Math.max(0, (p.life / p.maxLife) * (p.grow > 0 ? 0.45 : 1));
    }
  }
}
