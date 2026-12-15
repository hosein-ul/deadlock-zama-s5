import * as THREE from 'three';
import { ItemType } from '../types';

export interface TableItemSlot {
  side: 'PLAYER' | 'DEALER';
  slotIndex: number;
  position: THREE.Vector3;
  itemType: ItemType | null;
  mesh: THREE.Group | null;
}

// World X positions aligned to painted tabletop grid slots [180, 346, 530, 696] / 1024 on width 3.6
const SLOT_XS = [-0.90, -0.32, 0.32, 0.90];
const PLAYER_Z = 0.58;
const DEALER_Z = -0.58;

export function createItemMesh(type: ItemType, slotIndex: number, interactive: boolean): THREE.Group {
  const g = new THREE.Group();

  const brassMat = new THREE.MeshStandardMaterial({ color: 0xcfa049, roughness: 0.32, metalness: 0.85 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x8f99a1, roughness: 0.35, metalness: 0.88 });
  const darkMat = new THREE.MeshStandardMaterial({ color: 0x1e2022, roughness: 0.72, metalness: 0.25 });

  if (type === 'MAGNIFYING_GLASS') {
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.085, 0.015, 10, 24), brassMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.set(0, 0.032, -0.04);
    rim.castShadow = true;

    const lens = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078, 0.078, 0.01, 20),
      new THREE.MeshStandardMaterial({
        color: 0xaadfff,
        roughness: 0.08,
        metalness: 0.1,
        transparent: true,
        opacity: 0.55,
      })
    );
    lens.position.set(0, 0.032, -0.04);

    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.018, 0.16, 10), darkMat);
    handle.rotation.x = Math.PI / 2;
    handle.position.set(0, 0.025, 0.11);
    handle.castShadow = true;

    g.add(rim, lens, handle);
  } else if (type === 'SODA') {
    const can = new THREE.Mesh(
      new THREE.CylinderGeometry(0.052, 0.052, 0.175, 16),
      new THREE.MeshStandardMaterial({ color: 0x26658c, roughness: 0.32, metalness: 0.72 })
    );
    can.position.y = 0.09;
    can.castShadow = true;

    const stripe = new THREE.Mesh(
      new THREE.CylinderGeometry(0.0535, 0.0535, 0.052, 16),
      new THREE.MeshStandardMaterial({ color: 0xe6d4a8, roughness: 0.45, metalness: 0.3 })
    );
    stripe.position.y = 0.095;

    const topLid = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.05, 0.008, 16), steelMat);
    topLid.position.y = 0.18;
    g.add(can, stripe, topLid);
  } else if (type === 'HANDSAW') {
    const blade = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.008, 0.068), steelMat);
    blade.position.set(0.03, 0.024, 0);
    blade.castShadow = true;

    const handle = new THREE.Mesh(
      new THREE.BoxGeometry(0.095, 0.032, 0.085),
      new THREE.MeshStandardMaterial({ color: 0x9e3424, roughness: 0.58, metalness: 0.12 })
    );
    handle.position.set(-0.12, 0.032, 0.01);
    handle.castShadow = true;
    g.add(blade, handle);
  } else if (type === 'HANDCUFFS') {
    const ring1 = new THREE.Mesh(new THREE.TorusGeometry(0.058, 0.013, 10, 20), steelMat);
    ring1.rotation.x = Math.PI / 2;
    ring1.position.set(-0.075, 0.022, 0);
    ring1.castShadow = true;

    const ring2 = ring1.clone();
    ring2.position.set(0.075, 0.022, 0.02);

    const link = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.012, 0.016), steelMat);
    link.position.set(0, 0.022, 0.01);
    g.add(ring1, ring2, link);
  } else if (type === 'MEDKIT') {
    // Classic crumpled Cigarette Pack (maps to Deadlock.sol::useMedkit)
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(0.11, 0.042, 0.155),
      new THREE.MeshStandardMaterial({ color: 0xbf2c24, roughness: 0.65, metalness: 0.05 })
    );
    box.position.y = 0.024;
    box.castShadow = true;

    const topWhite = new THREE.Mesh(
      new THREE.BoxGeometry(0.112, 0.044, 0.055),
      new THREE.MeshStandardMaterial({ color: 0xdfd8c8, roughness: 0.72 })
    );
    topWhite.position.set(0, 0.024, -0.052);

    // Protruding cigarette sticks
    for (let i = -1; i <= 1; i++) {
      const cig = new THREE.Mesh(
        new THREE.CylinderGeometry(0.007, 0.007, 0.06, 8),
        new THREE.MeshStandardMaterial({ color: 0xf4efe4, roughness: 0.85 })
      );
      cig.rotation.x = Math.PI / 2;
      cig.position.set(i * 0.022, 0.032, -0.095);
      g.add(cig);
    }
    g.add(box, topWhite);
  }

  // Generous invisible click collider for effortless direct 3D selection
  if (interactive) {
    const collider = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.24, 0.34),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    collider.position.y = 0.09;
    collider.userData = { interactType: 'PLAYER_ITEM', slotIndex, itemType: type };
    g.add(collider);
  }

  return g;
}

export class TableItemsManager {
  public playerSlots: TableItemSlot[] = [];
  public dealerSlots: TableItemSlot[] = [];
  public hoverRing: THREE.Mesh;
  public shellTrayGroup: THREE.Group;

  private scene: THREE.Scene;

  constructor(scene: THREE.Scene) {
    this.scene = scene;

    SLOT_XS.forEach((x, i) => {
      this.playerSlots.push({
        side: 'PLAYER',
        slotIndex: i,
        position: new THREE.Vector3(x, 0.004, PLAYER_Z),
        itemType: null,
        mesh: null,
      });
      this.dealerSlots.push({
        side: 'DEALER',
        slotIndex: i,
        position: new THREE.Vector3(x, 0.004, DEALER_Z),
        itemType: null,
        mesh: null,
      });
    });

    // Subtle diegetic amber hover ring on the tabletop
    this.hoverRing = new THREE.Mesh(
      new THREE.RingGeometry(0.14, 0.165, 28),
      new THREE.MeshBasicMaterial({
        color: 0xe2a246,
        transparent: true,
        opacity: 0.78,
        side: THREE.DoubleSide,
      })
    );
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.position.y = 0.008;
    this.hoverRing.visible = false;
    scene.add(this.hoverRing);

    // Animated Shell Load Tray (slides out during LOADING_SHELLS to display exact Live/Blank count)
    this.shellTrayGroup = new THREE.Group();
    this.shellTrayGroup.position.set(0, 0.08, -0.18);
    this.shellTrayGroup.scale.setScalar(1.25);
    this.shellTrayGroup.visible = false;
    scene.add(this.shellTrayGroup);
  }

  public clearAll(): void {
    [...this.playerSlots, ...this.dealerSlots].forEach((s) => {
      if (s.mesh) {
        this.scene.remove(s.mesh);
        s.mesh = null;
      }
      s.itemType = null;
    });
  }

  public setSlotItem(side: 'PLAYER' | 'DEALER', slotIndex: number, type: ItemType | null): void {
    const list = side === 'PLAYER' ? this.playerSlots : this.dealerSlots;
    const slot = list[slotIndex];
    if (!slot) return;
    if (slot.mesh) {
      this.scene.remove(slot.mesh);
      slot.mesh = null;
    }
    slot.itemType = type;
    if (type) {
      const mesh = createItemMesh(type, slotIndex, side === 'PLAYER');
      mesh.position.copy(slot.position);
      mesh.scale.setScalar(1.22);
      mesh.rotation.y = (Math.random() - 0.5) * 0.25;
      this.scene.add(mesh);
      slot.mesh = mesh;
    }
  }

  public getInteractiveMeshes(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    this.playerSlots.forEach((s) => {
      if (s.mesh) out.push(s.mesh);
    });
    return out;
  }

  public showShellLineup(liveCount: number, blankCount: number): void {
    while (this.shellTrayGroup.children.length > 0) {
      this.shellTrayGroup.remove(this.shellTrayGroup.children[0]);
    }

    const total = liveCount + blankCount;
    const tray = new THREE.Mesh(
      new THREE.BoxGeometry(Math.max(0.7, total * 0.14 + 0.22), 0.025, 0.26),
      new THREE.MeshStandardMaterial({ color: 0x1e2326, roughness: 0.6, metalness: 0.7 })
    );
    tray.castShadow = true;
    tray.receiveShadow = true;
    this.shellTrayGroup.add(tray);

    for (let i = 0; i < total; i++) {
      const isLive = i < liveCount;
      const sg = new THREE.Group();
      const hull = new THREE.Mesh(
        new THREE.CylinderGeometry(0.024, 0.024, 0.11, 12),
        new THREE.MeshStandardMaterial({
          color: isLive ? 0xd93026 : 0x2f7eb5,
          roughness: 0.35,
          metalness: 0.2,
          emissive: isLive ? 0x450b08 : 0x092438,
          emissiveIntensity: 0.45,
        })
      );
      hull.position.y = 0.075;
      const brass = new THREE.Mesh(
        new THREE.CylinderGeometry(0.0255, 0.0255, 0.032, 12),
        new THREE.MeshStandardMaterial({ color: 0xdca94a, roughness: 0.28, metalness: 0.88 })
      );
      brass.position.y = 0.022;
      sg.add(hull, brass);
      sg.position.x = (i - (total - 1) / 2) * 0.125;
      this.shellTrayGroup.add(sg);
    }

    this.shellTrayGroup.visible = true;
  }

  public hideShellLineup(): void {
    this.shellTrayGroup.visible = false;
  }

  public highlightSlot(slotIndex: number | null, dt: number): void {
    this.playerSlots.forEach((s) => {
      if (!s.mesh) return;
      const targetY = slotIndex === s.slotIndex ? 0.075 : 0.004;
      s.mesh.position.y = THREE.MathUtils.lerp(s.mesh.position.y, targetY, Math.min(1, dt * 12));
    });

    if (slotIndex !== null && this.playerSlots[slotIndex]?.itemType) {
      const p = this.playerSlots[slotIndex].position;
      this.hoverRing.position.set(p.x, 0.008, p.z);
      this.hoverRing.visible = true;
    } else {
      this.hoverRing.visible = false;
    }
  }
}
