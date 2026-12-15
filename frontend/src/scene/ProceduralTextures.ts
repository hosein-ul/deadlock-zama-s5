import * as THREE from 'three';

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createConcreteTexture(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#232629';
  ctx.fillRect(0, 0, 512, 512);

  // Grime patches
  for (let i = 0; i < 160; i++) {
    const x = Math.random() * 512;
    const y = Math.random() * 512;
    const r = 18 + Math.random() * 65;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    const v = Math.floor(20 + Math.random() * 26);
    g.addColorStop(0, `rgba(${v},${v + 2},${v + 1},0.22)`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  // Fine speckle noise
  const img = ctx.getImageData(0, 0, 512, 512);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 18;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  // Subtle vertical water streaks
  ctx.strokeStyle = 'rgba(10, 12, 11, 0.25)';
  for (let i = 0; i < 24; i++) {
    ctx.lineWidth = 1 + Math.random() * 3;
    const x = Math.random() * 512;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x + (Math.random() - 0.5) * 10, 220 + Math.random() * 290);
    ctx.stroke();
  }

  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 2);
  map.colorSpace = THREE.SRGBColorSpace;

  const bump = new THREE.CanvasTexture(c);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(3, 2);
  return { map, bump };
}

/**
 * Gritty dark-green/slate industrial steel tabletop with Buckshot Roulette's iconic
 * worn painted yellow/amber item grid squares and center shotgun zone.
 */
export function createTabletopTexture(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const [c, ctx] = makeCanvas(1024, 768);

  // Base weathered dark olive-slate steel
  const baseGrad = ctx.createRadialGradient(512, 384, 60, 512, 384, 580);
  baseGrad.addColorStop(0, '#2a332e');
  baseGrad.addColorStop(0.65, '#1d2420');
  baseGrad.addColorStop(1, '#121614');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, 1024, 768);

  // Scratches & wear
  for (let i = 0; i < 280; i++) {
    ctx.strokeStyle = `rgba(${130 + Math.random() * 50}, ${140 + Math.random() * 40}, 125, ${0.03 + Math.random() * 0.06})`;
    ctx.lineWidth = 0.7 + Math.random() * 1.4;
    const x = Math.random() * 1024;
    const y = Math.random() * 768;
    const len = 14 + Math.random() * 70;
    const ang = Math.random() * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Outer painted frame
  ctx.strokeStyle = 'rgba(218, 174, 92, 0.34)';
  ctx.lineWidth = 4;
  ctx.strokeRect(36, 32, 952, 704);

  // Center divider line (dashed)
  ctx.save();
  ctx.setLineDash([14, 10]);
  ctx.strokeStyle = 'rgba(218, 174, 92, 0.25)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(56, 384);
  ctx.lineTo(968, 384);
  ctx.stroke();
  ctx.restore();

  // Center Shotgun Resting Zone
  ctx.strokeStyle = 'rgba(226, 162, 70, 0.32)';
  ctx.lineWidth = 2;
  ctx.strokeRect(272, 314, 480, 140);
  ctx.fillStyle = 'rgba(226, 162, 70, 0.22)';
  ctx.font = 'bold 16px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('12-GAUGE CHAMBER // ZAMA FHEVM', 512, 444);

  // Painted 4-slot item grids (Dealer top, Player bottom)
  const drawSlot = (x: number, y: number, w: number, h: number, label: string, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.strokeRect(x, y, w, h);
    // Corner brackets
    ctx.fillStyle = color;
    ctx.font = 'bold 13px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(label, x + 8, y + h - 8);
  };

  // Player 4 slots along bottom edge (aligned with 3D world positions)
  const slotW = 148;
  const slotH = 128;
  const xs = [180, 346, 530, 696];
  xs.forEach((x, i) => {
    drawSlot(x, 540, slotW, slotH, `P-0${i + 1}`, 'rgba(226, 168, 76, 0.42)');
    drawSlot(x, 100, slotW, slotH, `D-0${i + 1}`, 'rgba(196, 84, 72, 0.36)');
  });

  // Subtle grime & oil stains over paint so it looks genuinely lived-in
  for (let i = 0; i < 45; i++) {
    const x = Math.random() * 1024;
    const y = Math.random() * 768;
    const r = 15 + Math.random() * 50;
    const g = ctx.createRadialGradient(x, y, 2, x, y, r);
    g.addColorStop(0, 'rgba(12, 10, 8, 0.25)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;

  const bump = new THREE.CanvasTexture(c);
  return { map, bump };
}

export function createWoodTexture(): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.fillStyle = '#4e2c18';
  ctx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const shade = Math.sin(y * 0.14) * 16 + (Math.random() - 0.5) * 14;
    ctx.fillStyle = `rgb(${Math.floor(78 + shade)}, ${Math.floor(44 + shade * 0.6)}, ${Math.floor(24 + shade * 0.4)})`;
    ctx.fillRect(0, y, 256, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWaiverPaperTexture(playerName: string): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 340);
  ctx.fillStyle = '#9c9382';
  ctx.fillRect(0, 0, 256, 340);
  ctx.fillStyle = '#23201b';
  ctx.font = 'bold 14px monospace';
  ctx.fillText('RELEASE OF LIABILITY', 34, 34);
  ctx.fillRect(24, 44, 208, 2);
  ctx.font = '10px monospace';
  for (let i = 0; i < 11; i++) {
    ctx.fillStyle = 'rgba(35,32,27,0.65)';
    ctx.fillRect(26, 62 + i * 16, 150 + ((i * 37) % 52), 4);
  }
  ctx.fillStyle = '#1b1814';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(playerName || 'AGENT_01', 34, 290);
  ctx.fillRect(26, 298, 204, 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Dynamic diegetic CRT Charge Monitor (mounted on right edge of the table)
 * Shows Player HP, Dealer HP, Round, Remaining Shells, and clickable [AUDIT] indicator.
 */
export class CRTMonitorCanvas {
  public canvas: HTMLCanvasElement;
  public ctx: CanvasRenderingContext2D;
  public texture: THREE.CanvasTexture;

  constructor() {
    const [c, ctx] = makeCanvas(512, 384);
    this.canvas = c;
    this.ctx = ctx;
    this.texture = new THREE.CanvasTexture(c);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.update({
      playerName: 'AGENT_01',
      playerHP: 2,
      dealerHP: 2,
      maxHP: 2,
      round: 1,
      remainingShells: 4,
      sawed: false,
      cuffed: false,
      turnText: 'YOUR TURN',
    });
  }

  public update(state: {
    playerName: string;
    playerHP: number;
    dealerHP: number;
    maxHP: number;
    round: number;
    remainingShells: number;
    sawed: boolean;
    cuffed: boolean;
    turnText: string;
  }): void {
    const ctx = this.ctx;
    ctx.fillStyle = '#07140b';
    ctx.fillRect(0, 0, 512, 384);

    // Subtle phosphor vignette
    const vg = ctx.createRadialGradient(256, 192, 40, 256, 192, 290);
    vg.addColorStop(0, 'rgba(65, 220, 120, 0.14)');
    vg.addColorStop(1, 'rgba(0, 0, 0, 0.62)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, 512, 384);

    // Header
    ctx.fillStyle = '#6df09e';
    ctx.font = 'bold 22px monospace';
    ctx.fillText(`CRT-04 // ROUND ${state.round}/3`, 26, 42);
    ctx.fillStyle = '#e5a74b';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(state.turnText, 315, 42);

    ctx.strokeStyle = 'rgba(109, 240, 158, 0.45)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(24, 58);
    ctx.lineTo(488, 58);
    ctx.stroke();

    // Draw Charge Bars
    const drawCharges = (label: string, hp: number, max: number, y: number, color: string) => {
      ctx.fillStyle = '#b4e8c4';
      ctx.font = 'bold 20px monospace';
      ctx.fillText(label, 28, y);

      for (let i = 0; i < max; i++) {
        const bx = 28 + i * 74;
        const by = y + 14;
        ctx.strokeStyle = color;
        ctx.lineWidth = 3;
        ctx.strokeRect(bx, by, 58, 34);
        if (i < hp) {
          ctx.fillStyle = color;
          ctx.fillRect(bx + 5, by + 5, 48, 24);
        }
      }
    };

    drawCharges(`DEALER`, state.dealerHP, state.maxHP, 96, '#ef5f53');
    drawCharges(state.playerName.slice(0, 12), state.playerHP, state.maxHP, 196, '#6df09e');

    // Bottom status bar
    ctx.strokeStyle = 'rgba(109, 240, 158, 0.35)';
    ctx.beginPath();
    ctx.moveTo(24, 276);
    ctx.lineTo(488, 276);
    ctx.stroke();

    ctx.fillStyle = '#e5a74b';
    ctx.font = 'bold 18px monospace';
    ctx.fillText(`CHAMBER: ${state.remainingShells} SEALED (ebool)`, 28, 310);

    const flags: string[] = [];
    if (state.sawed) flags.push('2X SAWED');
    if (state.cuffed) flags.push('DEALER CUFFED');
    if (flags.length === 0) flags.push('CLICK SCREEN FOR FHE AUDIT');
    ctx.fillStyle = '#6df09e';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(flags.join(' · '), 28, 346);

    // Scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    for (let y = 0; y < 384; y += 4) {
      ctx.fillRect(0, y, 512, 2);
    }

    this.texture.needsUpdate = true;
  }
}
