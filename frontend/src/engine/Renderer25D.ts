import { GamePhase, ItemType } from '../types';
import { AssetLoader, getAdaptiveSceneLayout, ITEM_ASSET_MAP, SCENE_LAYOUT, SceneLayoutConfig } from './SceneConfig';

export type HitType = 'SHOTGUN' | 'DEALER' | 'CRT_AUDIT' | 'PLAYER_ITEM';

export interface HitResult {
  type: HitType;
  slotIndex?: number;
  itemType?: ItemType;
}

export type DealerPose = 'IDLE' | 'LOAD' | 'AIM' | 'HIT';
export type ShotgunPose =
  | 'REST'
  | 'AIM_DEALER'
  | 'AIM_SELF'
  | 'DEALER_AIM_PLAYER'
  | 'DEALER_AIM_SELF';

export interface CRTState {
  playerName: string;
  playerHP: number;
  dealerHP: number;
  maxHP: number;
  round: number;
  remainingShells: number;
  sawed: boolean;
  cuffed: boolean;
  turnText: string;
  txStatus?: string;
  wagerBadge?: string;
}

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  alpha: number;
  phase: number;
}

interface SmokePlume {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  growth: number;
  alpha: number;
  life: number;
  maxLife: number;
  rot: number;
  vRot: number;
}

interface WeldingSpark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  size: number;
  hue: number;
}

interface EjectedShell {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vRot: number;
  isLive: boolean;
  floorY: number;
  bounces: number;
  life: number;
  maxLife: number;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, Math.max(0, t));
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

export class Renderer25D {
  public readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private loader: AssetLoader;

  private width = 1280;
  private height = 720;
  private dpr = 1;
  private layout: SceneLayoutConfig = SCENE_LAYOUT;
  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;

  // Parallax & camera shake
  private targetMouseX = 0;
  private targetMouseY = 0;
  private mouseX = 0;
  private mouseY = 0;
  private camShake = 0;

  // Game visual state
  private phase: GamePhase = 'WAIVER';
  private hovered: HitResult | null = null;
  private playerSlots: (ItemType | null)[] = [null, null, null, null];
  private dealerSlots: (ItemType | null)[] = [null, null, null, null];
  private playerSlotHover = [0, 0, 0, 0];
  private shotgunHover = 0;
  private crtHover = 0;
  private dealerHover = 0;

  // Shell reveal lineup
  private shellLineup: { isLive: boolean }[] = [];
  private shellLineupTimer = 0;

  // Dealer animation state
  private dealerCuffed = false;
  private dealerReaching = false;
  private dealerReachAmt = 0;
  private dealerFlinch = 0;
  private dealerPose: DealerPose = 'IDLE';
  private dealerKnockback = 0;
  private defibTimer = 0;
  private suspenseZoom = 1;
  private suspenseTarget = 1;

  // Shotgun state
  private shotgunPose: ShotgunPose = 'REST';
  private prevShotgunPose: ShotgunPose = 'REST';
  private poseBlend = 1;
  private sawed = false;
  private shotgunRecoil = 0;
  private shotgunRack = 0;
  private emberTimer = 0;

  // CRT live state
  private crt: CRTState = {
    playerName: 'AGENT_01',
    playerHP: 2,
    dealerHP: 2,
    maxHP: 2,
    round: 1,
    remainingShells: 0,
    sawed: false,
    cuffed: false,
    turnText: 'STANDBY',
  };

  // Real-time VFX
  private muzzleFlash = 0;
  private muzzleOrigin = { x: 0.5, y: 0.5 };
  private bloodPulse = 0;
  private impactStamp: { text: string; sub: string; color: string; timer: number; maxTimer: number } | null = null;
  private dustMotes: DustMote[] = [];
  private smokePlumes: SmokePlume[] = [];
  private sparks: WeldingSpark[] = [];
  private ejectedShells: EjectedShell[] = [];

  // Cached offscreen film grain tile + dealer flash tint buffer
  private grainCanvas: HTMLCanvasElement;
  private tintCanvas: HTMLCanvasElement;
  private tintCtx: CanvasRenderingContext2D;

  // Cached interactive hitboxes (updated every frame for pixel-accurate hitTest)
  private cachedShotgunRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private cachedDealerRect: Rect = { x: 0, y: 0, w: 0, h: 0 };
  private cachedPlayerSlotRects: Rect[] = [
    { x: 0, y: 0, w: 0, h: 0 },
    { x: 0, y: 0, w: 0, h: 0 },
    { x: 0, y: 0, w: 0, h: 0 },
    { x: 0, y: 0, w: 0, h: 0 },
  ];
  private cachedCrtTransform = { cx: 0, cy: 0, w: 0, h: 0, skewY: 0, rot: 0 };

  constructor(mount: HTMLElement) {
    this.canvas = document.createElement('canvas');
    mount.appendChild(this.canvas);
    const ctx = this.canvas.getContext('2d', { alpha: false });
    if (!ctx) {
      throw new Error('Failed to initialize 2D canvas context');
    }
    this.ctx = ctx;

    this.grainCanvas = this.createFilmGrainTile(160);
    this.tintCanvas = document.createElement('canvas');
    this.tintCtx = this.tintCanvas.getContext('2d')!;

    this.loader = new AssetLoader();
    void this.loader.loadAll();

    this.initDustMotes();
    this.resize();
    this.start();
  }

  public get isSawed(): boolean {
    return this.sawed;
  }

  public getPlayerSlots(): ReadonlyArray<ItemType | null> {
    return this.playerSlots;
  }

  public getDealerSlots(): ReadonlyArray<ItemType | null> {
    return this.dealerSlots;
  }

  public resize(): void {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.floor(this.width * this.dpr);
    this.canvas.height = Math.floor(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.layout = getAdaptiveSceneLayout(this.width, this.height);
  }

  public start(): void {
    if (this.rafId !== null) return;
    this.lastTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const dt = Math.min((now - this.lastTime) / 1000, 0.05);
      this.lastTime = now;
      this.elapsed += dt;
      this.update(dt);
      this.render();
    };
    this.rafId = requestAnimationFrame(tick);
  }

  public stop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public setMouseNormalized(nx: number, ny: number): void {
    this.targetMouseX = clamp(nx, -1, 1);
    this.targetMouseY = clamp(ny, -1, 1);
  }

  public setPhase(phase: GamePhase): void {
    this.phase = phase;
  }

  public setHovered(hit: HitResult | null): void {
    this.hovered = hit;
  }

  public setCRTState(state: CRTState): void {
    this.crt = { ...state };
  }

  public setDealerCuffed(cuffed: boolean): void {
    this.dealerCuffed = cuffed;
  }

  public setDealerReaching(reaching: boolean): void {
    this.dealerReaching = reaching;
  }

  public setDealerPose(pose: DealerPose): void {
    this.dealerPose = pose;
  }

  public setSuspenseZoom(zoom: number): void {
    this.suspenseTarget = zoom;
  }

  public triggerDealerFlinch(): void {
    this.dealerFlinch = 1.0;
    this.dealerKnockback = 1.0;
    this.dealerPose = 'HIT';
  }

  public triggerDefibBlackout(): void {
    this.defibTimer = 1.45;
  }

  public popOneTrayShell(): boolean {
    if (this.shellLineup && this.shellLineup.length > 0) {
      this.shellLineup.shift();
      return true;
    }
    return false;
  }

  public setSlotItem(side: 'PLAYER' | 'DEALER', slotIndex: number, itemType: ItemType | null): void {
    if (slotIndex < 0 || slotIndex >= 4) return;
    if (side === 'PLAYER') {
      this.playerSlots[slotIndex] = itemType;
    } else {
      this.dealerSlots[slotIndex] = itemType;
    }
  }

  public clearAllItems(): void {
    this.playerSlots = [null, null, null, null];
    this.dealerSlots = [null, null, null, null];
  }

  public showShellLineup(liveCount: number, blankCount: number): void {
    const shells: { isLive: boolean }[] = [];
    for (let i = 0; i < liveCount; i++) shells.push({ isLive: true });
    for (let i = 0; i < blankCount; i++) shells.push({ isLive: false });
    this.shellLineup = shells;
    this.shellLineupTimer = 0;
  }

  public hideShellLineup(): void {
    this.shellLineup = [];
  }

  public setShotgunPose(pose: ShotgunPose): void {
    if (pose === this.shotgunPose) return;
    this.prevShotgunPose = this.shotgunPose;
    this.shotgunPose = pose;
    this.poseBlend = 0;
  }

  public setSawed(sawed: boolean): void {
    const turningOn = sawed && !this.sawed;
    this.sawed = sawed;
    if (turningOn) {
      this.spawnWeldingSparks(this.width * 0.54, this.height * 0.66, 36);
      this.camShake = Math.max(this.camShake, 7);
    }
  }

  public triggerRack(ejectIsLive?: boolean): void {
    this.shotgunRack = 1.0;
    if (ejectIsLive !== undefined) {
      const originX = this.width * 0.51;
      const originY = this.height * 0.64;
      this.spawnEjectedShell(originX, originY, ejectIsLive);
    }
  }

  public triggerFire(isLive: boolean, target: 'DEALER' | 'SELF' | 'PLAYER'): void {
    this.shotgunRecoil = isLive ? 1.0 : 0.28;

    // Eject spent shell from breech
    const breechX = this.width * 0.52;
    const breechY = this.shotgunPose === 'REST' ? this.height * 0.65 : this.height * 0.68;
    this.spawnEjectedShell(breechX, breechY, isLive);

    if (!isLive) {
      this.camShake = Math.max(this.camShake, 3.5);
      this.impactStamp = {
        text: '* CLICK *',
        sub: target === 'SELF' ? 'BLANK SHELL · EXTRA TURN' : 'BLANK SHELL · NO DAMAGE',
        color: '#8da7b5',
        timer: 1.15,
        maxTimer: 1.15,
      };
      return;
    }

    // Live blast VFX
    this.muzzleFlash = 1.0;
    const isHitPlayer = target === 'SELF' || target === 'PLAYER';
    const dmg = this.sawed ? 2 : 1;
    this.camShake = Math.max(this.camShake, isHitPlayer ? 34 : 22);
    this.impactStamp = {
      text: this.sawed ? `LIVE BLAST · -${dmg} CHARGES` : `LIVE HIT · -${dmg} CHARGE`,
      sub: isHitPlayer ? 'DEFIBRILLATOR ENGAGED' : 'DEALER HIT · VERIFIED VIA ZAMA KMS',
      color: '#d9483b',
      timer: 1.35,
      maxTimer: 1.35,
    };
    if (isHitPlayer) {
      this.bloodPulse = 1.0;
      this.muzzleOrigin = { x: 0.5, y: 0.72 };
    } else {
      this.muzzleOrigin = { x: 0.5, y: 0.44 };
    }

    const smokeX = this.width * this.muzzleOrigin.x;
    const smokeY = this.height * this.muzzleOrigin.y;
    this.spawnGunsmoke(smokeX, smokeY, isHitPlayer ? 24 : 20);
    this.spawnWeldingSparks(smokeX, smokeY, 24);
  }

  /**
   * Pixel-accurate hit-testing against currently rendered interactive elements.
   */
  public hitTest(clientX: number, clientY: number, phaseOverride?: GamePhase): HitResult | null {
    const activePhase = phaseOverride ?? this.phase;
    if (activePhase !== 'PLAYER_TURN' && activePhase !== 'PLAYER_AIMING') {
      return null;
    }

    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    // 1. Player items (front-most interactive layer during PLAYER_TURN)
    if (activePhase === 'PLAYER_TURN') {
      for (let i = 0; i < 4; i++) {
        const itemType = this.playerSlots[i];
        if (!itemType) continue;
        const r = this.cachedPlayerSlotRects[i];
        if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) {
          return { type: 'PLAYER_ITEM', slotIndex: i, itemType };
        }
      }

      // 2. Hero shotgun resting on table
      const sg = this.cachedShotgunRect;
      if (x >= sg.x && x <= sg.x + sg.w && y >= sg.y && y <= sg.y + sg.h) {
        return { type: 'SHOTGUN' };
      }
    }

    // 3. Bolted CRT monitor (always clickable during turn/aiming to open Zama FHE Audit)
    if (this.hitTestCRT(x, y)) {
      return { type: 'CRT_AUDIT' };
    }

    // 4. Dealer target during PLAYER_AIMING
    if (activePhase === 'PLAYER_AIMING') {
      const d = this.cachedDealerRect;
      if (x >= d.x && x <= d.x + d.w && y >= d.y && y <= d.y + d.h) {
        return { type: 'DEALER' };
      }
    }

    return null;
  }

  private hitTestCRT(x: number, y: number): boolean {
    const { cx, cy, w, h, skewY, rot } = this.cachedCrtTransform;
    if (w <= 0 || h <= 0) return false;
    // Invert translate -> rotate -> skewY
    const dx = x - cx;
    const dy = y - cy;
    const cos = Math.cos(-rot);
    const sin = Math.sin(-rot);
    const rx = dx * cos - dy * sin;
    const ry = dx * sin + dy * cos;
    const localX = rx;
    const localY = ry - skewY * rx;
    return Math.abs(localX) <= w * 0.54 && Math.abs(localY) <= h * 0.54;
  }

  private createFilmGrainTile(size: number): HTMLCanvasElement {
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const g = c.getContext('2d')!;
    const img = g.createImageData(size, size);
    const data = img.data;
    for (let i = 0; i < data.length; i += 4) {
      const v = Math.floor(Math.random() * 255);
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 28;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  private initDustMotes(): void {
    this.dustMotes = [];
    for (let i = 0; i < 42; i++) {
      this.dustMotes.push({
        x: Math.random(),
        y: Math.random() * 0.85,
        vx: (Math.random() - 0.5) * 0.008,
        vy: 0.004 + Math.random() * 0.008,
        r: 0.9 + Math.random() * 1.9,
        alpha: 0.14 + Math.random() * 0.34,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private spawnGunsmoke(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 1.7;
      const speed = 28 + Math.random() * 85;
      this.smokePlumes.push({
        x: x + (Math.random() - 0.5) * 44,
        y: y + (Math.random() - 0.5) * 24,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 22,
        radius: 18 + Math.random() * 26,
        growth: 42 + Math.random() * 48,
        alpha: 0.24 + Math.random() * 0.24,
        life: 0,
        maxLife: 1.5 + Math.random() * 1.4,
        rot: Math.random() * Math.PI * 2,
        vRot: (Math.random() - 0.5) * 1.1,
      });
    }
  }

  private spawnWeldingSparks(x: number, y: number, count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 110 + Math.random() * 340;
      this.sparks.push({
        x: x + (Math.random() - 0.5) * 18,
        y: y + (Math.random() - 0.5) * 12,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        life: 0,
        maxLife: 0.32 + Math.random() * 0.45,
        size: 1.5 + Math.random() * 2.4,
        hue: 26 + Math.random() * 26,
      });
    }
  }

  private spawnEjectedShell(x: number, y: number, isLive: boolean): void {
    const dir = Math.random() > 0.2 ? 1 : -1;
    this.ejectedShells.push({
      x,
      y,
      vx: dir * (165 + Math.random() * 140),
      vy: -(220 + Math.random() * 130),
      rot: Math.random() * Math.PI * 2,
      vRot: dir * (10 + Math.random() * 11),
      isLive,
      floorY: this.height * (0.71 + Math.random() * 0.11),
      bounces: 0,
      life: 0,
      maxLife: 2.1,
    });
  }

  private update(dt: number): void {
    // Smooth 2.5D mouse parallax
    this.mouseX = lerp(this.mouseX, this.targetMouseX, dt * 6);
    this.mouseY = lerp(this.mouseY, this.targetMouseY, dt * 6);

    // Camera shake decay
    this.camShake = lerp(this.camShake, 0, dt * 8.5);
    if (this.camShake < 0.15) this.camShake = 0;

    // Hover smoothing
    for (let i = 0; i < 4; i++) {
      const isHov = this.hovered?.type === 'PLAYER_ITEM' && this.hovered.slotIndex === i;
      this.playerSlotHover[i] = lerp(this.playerSlotHover[i], isHov ? 1 : 0, dt * 14);
    }
    this.shotgunHover = lerp(
      this.shotgunHover,
      this.hovered?.type === 'SHOTGUN' ? 1 : 0,
      dt * 12
    );
    this.crtHover = lerp(
      this.crtHover,
      this.hovered?.type === 'CRT_AUDIT' ? 1 : 0,
      dt * 12
    );
    this.dealerHover = lerp(
      this.dealerHover,
      this.hovered?.type === 'DEALER' ? 1 : 0,
      dt * 12
    );

    // Dealer animations
    this.dealerReachAmt = lerp(this.dealerReachAmt, this.dealerReaching ? 1 : 0, dt * 4.5);
    this.dealerFlinch = Math.max(0, this.dealerFlinch - dt * 2.4);

    // Shotgun animations
    this.poseBlend = Math.min(1, this.poseBlend + dt * 5.2);
    this.shotgunRecoil = Math.max(0, this.shotgunRecoil - dt * 4.2);
    this.shotgunRack = Math.max(0, this.shotgunRack - dt * 5.5);

    // Subtle hot cut-edge sparks when sawed off
    if (this.sawed) {
      this.emberTimer += dt;
      if (this.emberTimer > 0.18) {
        this.emberTimer = 0;
        const px = this.cachedShotgunRect.x + this.cachedShotgunRect.w * 0.72;
        const py = this.cachedShotgunRect.y + this.cachedShotgunRect.h * 0.48;
        if (this.cachedShotgunRect.w > 0) {
          this.spawnWeldingSparks(px, py, 2);
        }
      }
    }

    // Shell lineup entrance timer
    if (this.shellLineup.length > 0) {
      this.shellLineupTimer += dt;
    }

    // Muzzle flash, blood pulse, and shot impact stamp decay
    this.muzzleFlash = Math.max(0, this.muzzleFlash - dt * 5.2);
    this.bloodPulse = Math.max(0, this.bloodPulse - dt * 1.1);
    if (this.impactStamp) {
      this.impactStamp.timer -= dt;
      if (this.impactStamp.timer <= 0) this.impactStamp = null;
    }

    // Update dust motes
    for (const m of this.dustMotes) {
      m.x += (m.vx + Math.sin(this.elapsed * 0.7 + m.phase) * 0.003) * dt;
      m.y += m.vy * dt;
      if (m.y > 0.9) {
        m.y = 0.02;
        m.x = 0.15 + Math.random() * 0.7;
      }
      if (m.x < 0) m.x = 1;
      if (m.x > 1) m.x = 0;
    }

    // Update gunsmoke plumes
    for (let i = this.smokePlumes.length - 1; i >= 0; i--) {
      const s = this.smokePlumes[i];
      s.life += dt;
      if (s.life >= s.maxLife) {
        this.smokePlumes.splice(i, 1);
        continue;
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.vx *= 0.97;
      s.vy = lerp(s.vy, -36, dt * 1.8);
      s.radius += s.growth * dt;
      s.rot += s.vRot * dt;
    }

    // Update welding sparks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vy += 680 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vx *= 0.985;
    }

    // Update spinning bouncing ejected shells
    for (let i = this.ejectedShells.length - 1; i >= 0; i--) {
      const sh = this.ejectedShells[i];
      sh.life += dt;
      if (sh.life >= sh.maxLife) {
        this.ejectedShells.splice(i, 1);
        continue;
      }
      sh.vy += 980 * dt;
      sh.x += sh.vx * dt;
      sh.y += sh.vy * dt;
      sh.rot += sh.vRot * dt;
      if (sh.y > sh.floorY) {
        sh.y = sh.floorY;
        sh.vy = -Math.abs(sh.vy) * 0.44;
        sh.vx *= 0.72;
        sh.vRot *= 0.65;
        sh.bounces++;
        if (Math.abs(sh.vy) < 35) {
          sh.vy = 0;
          sh.vRot *= 0.2;
        }
      }
    }
  }

  private render(): void {
    const ctx = this.ctx;
    const W = this.width;
    const H = this.height;

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // Global camera shake offset
    const shakeX = this.camShake > 0 ? (Math.random() - 0.5) * 2 * this.camShake : 0;
    const shakeY = this.camShake > 0 ? (Math.random() - 0.5) * 2 * this.camShake : 0;
    ctx.translate(shakeX, shakeY);

    // Subtle organic overhead lamp flicker factor (0.91 .. 1.04)
    const lampFlicker =
      0.97 +
      Math.sin(this.elapsed * 3.1) * 0.025 +
      Math.sin(this.elapsed * 11.7) * 0.015 +
      (Math.sin(this.elapsed * 29.3) > 0.92 ? -0.055 : 0);

    // LAYER 1: Backroom & Steel Table
    this.drawLayer1Backroom(ctx, W, H, lampFlicker);

    // LAYER 2: Bolted CRT Live Screen
    this.drawLayer2CRT(ctx, W, H);

    // LAYER 3: Animated Dealer
    this.drawLayer3Dealer(ctx, W, H);

    // LAYER 4: Painted Tabletop Slots & Physical Props (Dealer items, Player items, Shell Reveal Tray)
    this.drawLayer4TabletopProps(ctx, W, H);

    // LAYER 5: Hero 12-Gauge Shotgun
    this.drawLayer5Shotgun(ctx, W, H);

    // LAYER 6: Real-Time VFX & Atmosphere
    this.drawLayer6VFX(ctx, W, H, lampFlicker);

    ctx.restore();
  }

  private drawLayer1Backroom(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    lampFlicker: number
  ): void {
    const bg = this.loader.get('room_scene');
    const px = -this.mouseX * 10;
    const py = -this.mouseY * 6;
    const overscan = 34;

    if (bg) {
      const targetW = W + overscan * 2;
      const targetH = H + overscan * 2;
      const imgAspect = bg.naturalWidth / bg.naturalHeight;
      const viewAspect = targetW / targetH;
      let drawW = targetW;
      let drawH = targetH;
      if (imgAspect > viewAspect) {
        drawW = targetH * imgAspect;
      } else {
        drawH = targetW / imgAspect;
      }
      const dx = (W - drawW) * 0.5 + px;
      const dy = (H - drawH) * 0.5 + py;
      ctx.drawImage(bg, dx, dy, drawW, drawH);
    } else {
      // Atmospheric dark backroom fallback while room_scene.jpg loads
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, '#07080a');
      grad.addColorStop(0.48, '#121417');
      grad.addColorStop(0.52, '#1c1f23');
      grad.addColorStop(1, '#0c0e10');
      ctx.fillStyle = grad;
      ctx.fillRect(-overscan, -overscan, W + overscan * 2, H + overscan * 2);

      // Subtle steel table surface plane
      ctx.fillStyle = '#181b1f';
      ctx.beginPath();
      ctx.moveTo(W * 0.14 + px, H * 0.51 + py);
      ctx.lineTo(W * 0.86 + px, H * 0.51 + py);
      ctx.lineTo(W * 1.06 + px, H * 1.04 + py);
      ctx.lineTo(-W * 0.06 + px, H * 1.04 + py);
      ctx.closePath();
      ctx.fill();
    }

    // Swaying overhead tungsten lamp volumetric light cone
    const lampSwayX = Math.sin(this.elapsed * 0.85) * 14;
    const lampX = W * this.layout.lamp.x + px * 0.6 + lampSwayX;
    const lampY = H * this.layout.lamp.y + py * 0.4;

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const cone = ctx.createRadialGradient(
      lampX,
      lampY,
      W * 0.015,
      lampX,
      H * 0.58,
      Math.max(W, H) * 0.66
    );
    const baseAlpha = 0.22 * lampFlicker;
    cone.addColorStop(0, `rgba(255, 214, 146, ${baseAlpha * 1.35})`);
    cone.addColorStop(0.28, `rgba(226, 162, 70, ${baseAlpha * 0.68})`);
    cone.addColorStop(0.68, `rgba(140, 88, 32, ${baseAlpha * 0.18})`);
    cone.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = cone;
    ctx.fillRect(-overscan, -overscan, W + overscan * 2, H + overscan * 2);
    ctx.restore();
  }

  private drawLayer2CRT(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const cfg = this.layout.crtRect;
    const px = -this.mouseX * 6;
    const py = -this.mouseY * 4;
    const cx = W * cfg.x + px;
    const cy = H * cfg.y + py;
    const w = W * cfg.w;
    const h = H * cfg.h;

    this.cachedCrtTransform = { cx, cy, w, h, skewY: cfg.skewY, rot: cfg.rot };

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(cfg.rot);
    ctx.transform(1, cfg.skewY, 0, 1, 0, 0);

    const hw = w * 0.5;
    const hh = h * 0.5;

    // Outer bolted steel CRT housing shadow
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;
    ctx.fillStyle = '#141719';
    this.roundRectPath(ctx, -hw - 8, -hh - 8, w + 16, h + 16, 8);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Metallic bevel border
    ctx.strokeStyle = this.crtHover > 0.05 ? `rgba(224, 162, 66, ${0.45 + this.crtHover * 0.45})` : 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = this.crtHover > 0.05 ? 2 : 1.2;
    this.roundRectPath(ctx, -hw - 6, -hh - 6, w + 12, h + 12, 7);
    ctx.stroke();

    // Recessed phosphor glass screen
    const screenGrad = ctx.createRadialGradient(0, -hh * 0.15, w * 0.08, 0, 0, Math.max(w, h) * 0.72);
    screenGrad.addColorStop(0, '#0f2418');
    screenGrad.addColorStop(0.75, '#07140d');
    screenGrad.addColorStop(1, '#030805');
    ctx.fillStyle = screenGrad;
    this.roundRectPath(ctx, -hw, -hh, w, h, 5);
    ctx.fill();

    // Clip to screen interior
    ctx.save();
    this.roundRectPath(ctx, -hw, -hh, w, h, 5);
    ctx.clip();

    const padX = Math.max(8, w * 0.075);
    const left = -hw + padX;
    const innerW = w - padX * 2;
    const fontScale = clamp(Math.min(w / 185, h / 135), 0.62, 1.25);

    // Header: CRT-04 // R1 [cUSDT]
    ctx.font = `bold ${Math.round(11 * fontScale)}px "Courier New", monospace`;
    ctx.fillStyle = '#e0a242';
    ctx.textBaseline = 'top';
    ctx.textAlign = 'left';
    const headerSuffix = this.crt.wagerBadge ? ` · ${this.crt.wagerBadge}` : '';
    ctx.fillText(`CRT-04 // R${this.crt.round}${headerSuffix}`, left, -hh + h * 0.07);

    // Live pulsing status dot
    const pulse = 0.55 + Math.sin(this.elapsed * 4.2) * 0.45;
    ctx.fillStyle = this.crt.txStatus ? `rgba(239, 145, 58, ${pulse})` : `rgba(224, 162, 66, ${pulse})`;
    ctx.beginPath();
    ctx.arc(hw - padX - 4, -hh + h * 0.07 + 5 * fontScale, 3 * fontScale, 0, Math.PI * 2);
    ctx.fill();

    // Divider line
    ctx.strokeStyle = 'rgba(224, 162, 66, 0.25)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(left, -hh + h * 0.19);
    ctx.lineTo(hw - padX, -hh + h * 0.19);
    ctx.stroke();

    // Dealer red charge bars
    const dealerY = -hh + h * 0.21;
    ctx.font = `bold ${Math.round(9.5 * fontScale)}px "Courier New", monospace`;
    ctx.fillStyle = '#ef5349';
    ctx.fillText('DEALER', left, dealerY);
    this.drawChargeBars(
      ctx,
      left,
      dealerY + 11 * fontScale,
      innerW,
      Math.max(5, h * 0.06),
      this.crt.dealerHP,
      this.crt.maxHP,
      '#ef5349',
      'rgba(239, 83, 73, 0.18)'
    );

    // Player amber charge bars
    const playerY = -hh + h * 0.43;
    ctx.fillStyle = '#e0a242';
    ctx.fillText(this.crt.playerName.slice(0, 11), left, playerY);
    this.drawChargeBars(
      ctx,
      left,
      playerY + 11 * fontScale,
      innerW,
      Math.max(5, h * 0.06),
      this.crt.playerHP,
      this.crt.maxHP,
      '#e0a242',
      'rgba(224, 162, 66, 0.16)'
    );

    // Sealed ebool count
    const chamberY = -hh + h * 0.65;
    ctx.font = `bold ${Math.round(9.5 * fontScale)}px "Courier New", monospace`;
    ctx.fillStyle = '#e2a246';
    ctx.fillText(`CHAMBER: ${this.crt.remainingShells} SEALED`, left, chamberY);

    // Active status flags: live Sepolia txStatus takes top priority, then 2X SAWED / CUFFED
    const flagsY = -hh + h * 0.76;
    let flagX = left;
    ctx.font = `bold ${Math.round(8.2 * fontScale)}px "Courier New", monospace`;
    if (this.crt.txStatus) {
      ctx.fillStyle = `rgba(242, 186, 86, ${0.68 + Math.sin(this.elapsed * 7) * 0.32})`;
      ctx.fillText(this.crt.txStatus.slice(0, 22), left, flagsY);
    } else {
      if (this.crt.sawed) {
        ctx.fillStyle = '#e2a246';
        ctx.fillText('2X SAWED', flagX, flagsY);
        flagX += 62 * fontScale;
      }
      if (this.crt.cuffed) {
        ctx.fillStyle = '#ef5349';
        ctx.fillText('CUFFED', flagX, flagsY);
      }
      if (!this.crt.sawed && !this.crt.cuffed) {
        ctx.fillStyle = 'rgba(224, 162, 66, 0.55)';
        ctx.fillText(this.crt.turnText, left, flagsY);
      }
    }

    // Clickable audit footer
    const footerY = hh - h * 0.13;
    ctx.fillStyle =
      this.crtHover > 0.05
        ? 'rgba(224, 162, 66, 0.28)'
        : 'rgba(224, 162, 66, 0.09)';
    ctx.fillRect(-hw, footerY - 3, w, h * 0.14 + 4);

    ctx.font = `bold ${Math.round(8.2 * fontScale)}px "Courier New", monospace`;
    ctx.fillStyle = this.crtHover > 0.05 ? '#f5e8cc' : '#e0a242';
    ctx.textAlign = 'center';
    ctx.fillText('[FHE AUDIT]', 0, footerY + 1);
    ctx.textAlign = 'left';

    // Subtle CRT scanlines
    ctx.fillStyle = 'rgba(0, 0, 0, 0.24)';
    for (let sy = -hh; sy < hh; sy += 3) {
      ctx.fillRect(-hw, sy, w, 1);
    }

    // Inner glass bevel & subtle glare
    const glare = ctx.createLinearGradient(-hw, -hh, hw * 0.6, hh * 0.4);
    glare.addColorStop(0, 'rgba(255, 255, 255, 0.09)');
    glare.addColorStop(0.35, 'rgba(255, 255, 255, 0.01)');
    glare.addColorStop(1, 'rgba(0, 0, 0, 0.35)');
    ctx.fillStyle = glare;
    ctx.fillRect(-hw, -hh, w, h);

    ctx.restore();
    ctx.restore();
  }

  private drawChargeBars(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    totalW: number,
    barH: number,
    current: number,
    max: number,
    activeColor: string,
    emptyColor: string
  ): void {
    const count = Math.max(1, max);
    const gap = 4;
    const segW = (totalW - gap * (count - 1)) / count;
    for (let i = 0; i < count; i++) {
      const active = i < current;
      ctx.fillStyle = active ? activeColor : emptyColor;
      if (active) {
        ctx.shadowColor = activeColor;
        ctx.shadowBlur = 6;
      } else {
        ctx.shadowColor = 'transparent';
        ctx.shadowBlur = 0;
      }
      ctx.fillRect(x + i * (segW + gap), y, segW, barH);
    }
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
  }

  private drawLayer3Dealer(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const poseKey =
      this.dealerPose === 'AIM'
        ? 'dealer_aim'
        : this.dealerPose === 'LOAD'
          ? 'dealer_load'
          : this.dealerPose === 'HIT'
            ? 'dealer_hit'
            : 'dealer';
    const dealerImg = this.loader.get(poseKey) || this.loader.get('dealer');
    const cfg = this.layout.dealer;

    // Depth parallax (-4px)
    const px = -this.mouseX * 4;
    const py = -this.mouseY * 2.5;

    // Breathing + eerie head sway + reaching forward + hit flinch
    const breathScaleY = 1 + Math.sin(this.elapsed * 1.85) * 0.015;
    const swayX = Math.sin(this.elapsed * 0.72) * 5;
    const swayRot = Math.sin(this.elapsed * 0.62) * 0.014;
    const reachScale = 1 + this.dealerReachAmt * 0.085;
    const reachY = this.dealerReachAmt * 16;
    const kb = this.dealerKnockback;
    const flinchScale = 1 - kb * 0.18;
    const flinchRot = this.dealerFlinch * 0.06 * Math.sin(this.elapsed * 32) - kb * 0.09;
    const flinchY = kb * 24;

    const targetH = H * cfg.heightRatio * reachScale * flinchScale;
    const aspect = dealerImg ? dealerImg.naturalWidth / dealerImg.naturalHeight : 0.78;
    const targetW = targetH * aspect;

    const cx = W * cfg.x + px + swayX;
    const cy = H * cfg.y + py + reachY + flinchY;

    // Cache hitbox for PLAYER_AIMING
    this.cachedDealerRect = {
      x: cx - targetW * 0.42,
      y: cy - targetH * 0.46,
      w: targetW * 0.84,
      h: targetH * 0.90,
    };

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(swayRot + flinchRot);
    if (kb > 0.05) {
      ctx.globalAlpha = Math.max(0.28, 1 - kb * 0.62);
    }
    ctx.scale(1, breathScaleY);

    // Subtle aim target aura when player hovers Dealer while aiming
    if (this.dealerHover > 0.05) {
      const aura = ctx.createRadialGradient(0, -targetH * 0.05, targetW * 0.08, 0, 0, targetW * 0.62);
      aura.addColorStop(0, `rgba(239, 83, 73, ${0.28 * this.dealerHover})`);
      aura.addColorStop(1, 'rgba(239, 83, 73, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(0, 0, targetW * 0.62, 0, Math.PI * 2);
      ctx.fill();
    }

    if (dealerImg) {
      ctx.drawImage(dealerImg, -targetW * 0.5, -targetH * 0.5, targetW, targetH);

      // Red hit-flash overlay clipped to dealer silhouette
      if (this.dealerFlinch > 0.08) {
        this.drawTintedSprite(
          ctx,
          dealerImg,
          -targetW * 0.5,
          -targetH * 0.5,
          targetW,
          targetH,
          `rgba(220, 35, 30, ${this.dealerFlinch * 0.65})`
        );
      }

      // Momentary warm muzzle-flash illumination across Dealer
      if (this.muzzleFlash > 0.05) {
        ctx.save();
        ctx.globalCompositeOperation = 'lighter';
        ctx.globalAlpha = this.muzzleFlash * 0.42;
        ctx.drawImage(dealerImg, -targetW * 0.5, -targetH * 0.5, targetW, targetH);
        ctx.restore();
      }
    } else {
      // Minimal dark silhouette fallback before dealer.png arrives
      ctx.fillStyle = '#0c0d0f';
      ctx.beginPath();
      ctx.ellipse(0, -targetH * 0.16, targetW * 0.22, targetH * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(0, targetH * 0.24, targetW * 0.42, targetH * 0.3, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }

    // Steel handcuffs sprite overlaid across Dealer's lower wrists when cuffed!
    if (this.dealerCuffed) {
      const cuffsImg = this.loader.get('handcuffs');
      const cuffW = targetW * 0.46;
      const cuffH = cuffsImg ? cuffW * (cuffsImg.naturalHeight / cuffsImg.naturalWidth) : cuffW * 0.5;
      const cuffY = targetH * 0.24;
      ctx.save();
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 6;
      if (cuffsImg) {
        ctx.drawImage(cuffsImg, -cuffW * 0.5, cuffY - cuffH * 0.5, cuffW, cuffH);
      } else {
        ctx.strokeStyle = '#9aa3ad';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(-cuffW * 0.22, cuffY, 16, 0, Math.PI * 2);
        ctx.arc(cuffW * 0.22, cuffY, 16, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private drawTintedSprite(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement,
    x: number,
    y: number,
    w: number,
    h: number,
    color: string
  ): void {
    const bw = Math.max(1, Math.min(512, Math.round(w)));
    const bh = Math.max(1, Math.min(512, Math.round(h)));
    if (this.tintCanvas.width !== bw || this.tintCanvas.height !== bh) {
      this.tintCanvas.width = bw;
      this.tintCanvas.height = bh;
    }
    const tctx = this.tintCtx;
    tctx.clearRect(0, 0, bw, bh);
    tctx.globalCompositeOperation = 'source-over';
    tctx.drawImage(img, 0, 0, bw, bh);
    tctx.globalCompositeOperation = 'source-atop';
    tctx.fillStyle = color;
    tctx.fillRect(0, 0, bw, bh);
    tctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(this.tintCanvas, x, y, w, h);
  }

  private drawLayer4TabletopProps(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    // Far Dealer slots (smaller, -5px parallax)
    const dPx = -this.mouseX * 5;
    const dPy = -this.mouseY * 3;
    for (let i = 0; i < 4; i++) {
      const [nx, ny, scale] = this.layout.dealerSlots[i];
      const cx = W * nx + dPx;
      const cy = H * ny + dPy;
      const slotW = W * scale;
      const slotH = slotW * 0.56;
      this.drawPaintedSlot(ctx, cx, cy, slotW, slotH, 0.16, false);

      const itemType = this.dealerSlots[i];
      if (itemType) {
        this.drawTableItemSprite(ctx, itemType, cx, cy, slotW, 0, false);
      }
    }

    // Near Player slots (larger, +4px foreground parallax, hover lift & glow)
    const pPx = this.mouseX * 4;
    const pPy = this.mouseY * 2.5;
    const isTouchViewport = W < 768;
    for (let i = 0; i < 4; i++) {
      const [nx, ny, scale] = this.layout.playerSlots[i];
      const cx = W * nx + pPx;
      const cy = H * ny + pPy;
      const slotW = W * scale;
      const slotH = slotW * 0.58;
      const hover = this.playerSlotHover[i];
      const itemType = this.playerSlots[i];
      const baseAlpha = isTouchViewport && itemType ? 0.42 : 0.24;

      this.drawPaintedSlot(ctx, cx, cy, slotW, slotH, baseAlpha + hover * 0.45, hover > 0.05 || (isTouchViewport && Boolean(itemType)));

      if (itemType) {
        this.drawTableItemSprite(ctx, itemType, cx, cy, slotW, hover, true);
      }

      // Cache clickable/tappable hitbox (generous padding for thumb accuracy on mobile)
      const hitPad = isTouchViewport ? 16 : 10;
      this.cachedPlayerSlotRects[i] = {
        x: cx - slotW * 0.56 - hitPad,
        y: cy - slotH * 0.95 - hitPad,
        w: slotW * 1.12 + hitPad * 2,
        h: slotH * 1.55 + hitPad * 2,
      };
    }

    // Shell Reveal Tray during LOADING_SHELLS
    if (this.shellLineup.length > 0) {
      this.drawShellRevealTray(ctx, W, H);
    }
  }

  private drawPaintedSlot(
    ctx: CanvasRenderingContext2D,
    cx: number,
    cy: number,
    w: number,
    h: number,
    alpha: number,
    highlighted: boolean
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    const hw = w * 0.52;
    const hh = h * 0.44;
    const corner = Math.min(12, w * 0.14);

    // Subtle dark recessed mat
    ctx.fillStyle = highlighted ? 'rgba(226, 162, 70, 0.08)' : 'rgba(0, 0, 0, 0.18)';
    ctx.beginPath();
    ctx.ellipse(0, 2, hw * 0.92, hh * 0.85, 0, 0, Math.PI * 2);
    ctx.fill();

    // Industrial painted stencil corner brackets
    ctx.strokeStyle = highlighted
      ? `rgba(242, 192, 108, ${alpha})`
      : `rgba(205, 195, 175, ${alpha})`;
    ctx.lineWidth = highlighted ? 1.8 : 1.1;

    const corners: [number, number, number, number][] = [
      [-hw, -hh, 1, 1],
      [hw, -hh, -1, 1],
      [-hw, hh, 1, -1],
      [hw, hh, -1, -1],
    ];
    for (const [x, y, sx, sy] of corners) {
      ctx.beginPath();
      ctx.moveTo(x, y + sy * corner);
      ctx.lineTo(x, y);
      ctx.lineTo(x + sx * corner, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawTableItemSprite(
    ctx: CanvasRenderingContext2D,
    itemType: ItemType,
    cx: number,
    cy: number,
    slotW: number,
    hover: number,
    isPlayer: boolean
  ): void {
    const assetKey = ITEM_ASSET_MAP[itemType];
    const img = this.loader.get(assetKey);

    const liftY = isPlayer ? -14 * hover : 0;
    const scaleBoost = 1 + hover * 0.08;
    const drawW = slotW * 0.96 * scaleBoost;
    const aspect = img ? img.naturalHeight / img.naturalWidth : 0.72;
    const drawH = drawW * aspect;

    ctx.save();

    // Soft contact drop-shadow on steel table (widens & softens as item lifts!)
    const shadowW = drawW * (0.44 + hover * 0.12);
    const shadowH = drawW * (0.15 + hover * 0.05);
    const shadowAlpha = 0.62 - hover * 0.22;
    ctx.fillStyle = `rgba(0, 0, 0, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(cx, cy + drawH * 0.22, shadowW, shadowH, 0, 0, Math.PI * 2);
    ctx.fill();

    // Warm tungsten highlight glow on hover
    if (hover > 0.04) {
      const glow = ctx.createRadialGradient(
        cx,
        cy + liftY,
        drawW * 0.08,
        cx,
        cy + liftY,
        drawW * 0.68
      );
      glow.addColorStop(0, `rgba(255, 206, 128, ${0.34 * hover})`);
      glow.addColorStop(1, 'rgba(255, 206, 128, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy + liftY, drawW * 0.68, 0, Math.PI * 2);
      ctx.fill();
    }

    if (img) {
      ctx.drawImage(img, cx - drawW * 0.5, cy - drawH * 0.55 + liftY, drawW, drawH);
    } else {
      // Clean industrial fallback badge if sprite not yet loaded
      ctx.fillStyle = '#252a30';
      ctx.strokeStyle = hover > 0.05 ? '#e2a246' : 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.5;
      this.roundRectPath(ctx, cx - drawW * 0.4, cy - 18 + liftY, drawW * 0.8, 36, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#e6e1d6';
      ctx.font = 'bold 10px "Courier New", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(itemType.replace('_', ' '), cx, cy + liftY);
    }

    ctx.restore();
  }

  private drawShellRevealTray(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    const count = this.shellLineup.length;
    const cfg = this.layout.shellTray;
    const spacing = W * cfg.spacing;
    const trayW = Math.max(W * 0.22, count * spacing + 56);
    const trayH = Math.max(66, H * 0.115);
    const cx = W * cfg.x + this.mouseX * 2;
    const cy = H * cfg.y + this.mouseY * 1.5;

    ctx.save();
    // Dark steel tray shadow & body
    ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
    ctx.shadowBlur = 22;
    ctx.shadowOffsetY = 10;
    ctx.fillStyle = '#121518';
    this.roundRectPath(ctx, cx - trayW * 0.5, cy - trayH * 0.5, trayW, trayH, 7);
    ctx.fill();
    ctx.shadowColor = 'transparent';

    // Steel rim & rivets
    ctx.strokeStyle = 'rgba(226, 162, 70, 0.42)';
    ctx.lineWidth = 1.4;
    this.roundRectPath(ctx, cx - trayW * 0.5, cy - trayH * 0.5, trayW, trayH, 7);
    ctx.stroke();

    // Inner recessed felt/gunmetal bed
    ctx.fillStyle = '#0a0c0e';
    this.roundRectPath(ctx, cx - trayW * 0.5 + 6, cy - trayH * 0.5 + 6, trayW - 12, trayH - 12, 4);
    ctx.fill();

    const startX = cx - ((count - 1) * spacing) * 0.5;
    const shellLive = this.loader.get('shell_live');
    const shellBlank = this.loader.get('shell_blank');

    for (let i = 0; i < count; i++) {
      const sh = this.shellLineup[i];
      const stagger = clamp((this.shellLineupTimer - i * 0.09) * 5.5, 0, 1);
      if (stagger <= 0) continue;

      const sx = startX + i * spacing;
      const dropOffset = (1 - stagger) * -28;
      const sy = cy + dropOffset;
      const shellH = trayH * 0.72;
      const img = sh.isLive ? shellLive : shellBlank;

      ctx.save();
      ctx.globalAlpha = stagger;

      // Contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      ctx.beginPath();
      ctx.ellipse(sx, cy + shellH * 0.36, spacing * 0.34, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      if (img) {
        const aspect = img.naturalWidth / img.naturalHeight;
        const shellW = shellH * aspect;
        ctx.drawImage(img, sx - shellW * 0.5, sy - shellH * 0.5, shellW, shellH);
      } else {
        // Fallback crisp 12-gauge shell capsule
        const sw = Math.max(14, spacing * 0.42);
        ctx.fillStyle = sh.isLive ? '#c9332b' : '#3b7ea8';
        this.roundRectPath(ctx, sx - sw * 0.5, sy - shellH * 0.45, sw, shellH * 0.68, 3);
        ctx.fill();
        ctx.fillStyle = '#d4a64a';
        ctx.fillRect(sx - sw * 0.5, sy + shellH * 0.18, sw, shellH * 0.25);
      }
      ctx.restore();
    }

    ctx.restore();
  }

  private drawLayer5Shotgun(ctx: CanvasRenderingContext2D, W: number, H: number): void {
    // Hide resting/duplicate shotgun while shell tray is shown OR Dealer is already holding & aiming his shotgun sprite
    if (
      (this.shellLineup.length > 0 && this.shotgunPose === 'REST') ||
      (this.dealerPose === 'AIM' && (this.shotgunPose === 'REST' || this.shotgunPose === 'DEALER_AIM_PLAYER'))
    ) {
      this.cachedShotgunRect = { x: 0, y: 0, w: 0, h: 0 };
      return;
    }

    const pose = this.shotgunPose;
    const ease = 1 - Math.pow(1 - this.poseBlend, 3);

    // Recoil & rack kinematics
    const recoilKick = Math.sin(this.shotgunRecoil * Math.PI);
    const rackJolt = Math.sin(this.shotgunRack * Math.PI) * 14;

    if (pose === 'REST') {
      const img = this.loader.get('shotgun');
      const cfg = this.layout.shotgunRest;
      const hoverLift = -10 * this.shotgunHover;
      const cx = W * cfg.x + this.mouseX * 3 + rackJolt;
      const cy = H * cfg.y + this.mouseY * 2 + hoverLift;
      const drawW = W * cfg.widthRatio * (1 + this.shotgunHover * 0.045);
      const aspect = img ? img.naturalHeight / img.naturalWidth : 0.28;
      const drawH = drawW * aspect;
      const touchPad = W < 768 ? 16 : 0;

      this.cachedShotgunRect = {
        x: cx - drawW * 0.5 - touchPad,
        y: cy - drawH * 0.55 - touchPad,
        w: drawW + touchPad * 2,
        h: drawH * 1.1 + touchPad * 2,
      };

      ctx.save();
      // Contact shadow on table
      ctx.fillStyle = `rgba(0, 0, 0, ${0.65 - this.shotgunHover * 0.2})`;
      ctx.beginPath();
      ctx.ellipse(cx, cy + drawH * 0.11 - hoverLift * 0.6, drawW * 0.44, drawH * 0.24, 0, 0, Math.PI * 2);
      ctx.fill();

      // Warm tungsten hover highlight
      if (this.shotgunHover > 0.04) {
        const glow = ctx.createRadialGradient(cx, cy, drawW * 0.05, cx, cy, drawW * 0.54);
        glow.addColorStop(0, `rgba(255, 206, 128, ${0.26 * this.shotgunHover})`);
        glow.addColorStop(1, 'rgba(255, 206, 128, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.ellipse(cx, cy, drawW * 0.54, drawH * 0.9, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      this.drawShotgunSpriteWithSawedClip(
        ctx,
        img,
        cx - drawW * 0.5,
        cy - drawH * 0.5,
        drawW,
        drawH,
        'RIGHT'
      );
      ctx.restore();
      return;
    }

    // Non-resting poses are not table-clickable
    this.cachedShotgunRect = { x: 0, y: 0, w: 0, h: 0 };

    if (pose === 'AIM_DEALER' || pose === 'AIM_SELF') {
      const isSelf = pose === 'AIM_SELF';
      const img = this.loader.get(isSelf ? 'shotgun_aim_self' : 'shotgun_aim_dealer') ?? this.loader.get('shotgun');
      const cfg = isSelf ? this.layout.shotgunAimSelf : this.layout.shotgunAimDealer;

      // Handheld breathing sway + smooth tween entrance + violent kickback recoil
      const swayX = Math.sin(this.elapsed * 1.9) * 6 + this.mouseX * 14;
      const swayY = Math.cos(this.elapsed * 2.4) * 4 + this.mouseY * 8;
      const enterY = (1 - ease) * 90;
      const kickY = recoilKick * 56;
      const kickScale = 1 + recoilKick * 0.08;
      const kickRot = recoilKick * (isSelf ? -0.09 : 0.07);

      const drawW = W * cfg.widthRatio * kickScale;
      const aspect = img ? img.naturalHeight / img.naturalWidth : 0.55;
      const drawH = drawW * aspect;
      const cx = W * cfg.x + swayX;
      const cy = H * cfg.y + swayY + enterY + kickY;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(kickRot);
      this.drawShotgunSpriteWithSawedClip(
        ctx,
        img,
        -drawW * 0.5,
        -drawH * 0.5,
        drawW,
        drawH,
        isSelf ? 'TOP' : 'TOP'
      );
      ctx.restore();
      return;
    }

    // Dealer aiming poses (DEALER_AIM_PLAYER / DEALER_AIM_SELF)
    const img = this.loader.get('shotgun');
    const aimingPlayer = pose === 'DEALER_AIM_PLAYER';
    const enterLerp = ease;
    const cx = W * (aimingPlayer ? 0.50 : 0.52) + Math.sin(this.elapsed * 2.3) * 4;
    const cy = H * lerp(0.65, aimingPlayer ? 0.52 : 0.44, enterLerp) - recoilKick * 28;
    const drawW = W * lerp(0.35, aimingPlayer ? 0.44 : 0.34, enterLerp);
    const aspect = img ? img.naturalHeight / img.naturalWidth : 0.28;
    const drawH = drawW * aspect;
    const targetRot = aimingPlayer ? -0.18 : 0.36;
    const rot = lerp(0, targetRot, enterLerp) + recoilKick * -0.12;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.78)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 14;
    this.drawShotgunSpriteWithSawedClip(
      ctx,
      img,
      -drawW * 0.5,
      -drawH * 0.5,
      drawW,
      drawH,
      'RIGHT'
    );
    ctx.restore();
  }

  /**
   * Draws the shotgun sprite; when Handsaw is active, clips the front 28% of the barrel
   * and renders a glowing hot cut-edge ember sheen along the sawed edge.
   */
  private drawShotgunSpriteWithSawedClip(
    ctx: CanvasRenderingContext2D,
    img: HTMLImageElement | null,
    x: number,
    y: number,
    w: number,
    h: number,
    barrelDirection: 'RIGHT' | 'TOP'
  ): void {
    ctx.save();

    if (this.sawed) {
      ctx.beginPath();
      if (barrelDirection === 'RIGHT') {
        // Crop front 28% on the right side (muzzle end)
        ctx.rect(x, y - 10, w * 0.72, h + 20);
      } else {
        // Crop front 28% at the top (muzzle end in aiming view)
        ctx.rect(x - 10, y + h * 0.28, w + 20, h * 0.72 + 10);
      }
      ctx.clip();
    }

    if (img) {
      ctx.drawImage(img, x, y, w, h);
    } else {
      // Minimal dark gunmetal shotgun fallback
      ctx.fillStyle = '#1e2226';
      this.roundRectPath(ctx, x + w * 0.08, y + h * 0.35, w * 0.84, h * 0.26, 4);
      ctx.fill();
      ctx.fillStyle = '#4e311d';
      this.roundRectPath(ctx, x + w * 0.04, y + h * 0.32, w * 0.24, h * 0.34, 4);
      ctx.fill();
    }

    ctx.restore();

    // Glowing hot cut-edge along the sawed barrel boundary
    if (this.sawed) {
      ctx.save();
      const pulse = 0.72 + Math.sin(this.elapsed * 9.5) * 0.28;
      if (barrelDirection === 'RIGHT') {
        const edgeX = x + w * 0.72;
        const edgeY = y + h * 0.45;
        const glow = ctx.createRadialGradient(edgeX, edgeY, 2, edgeX, edgeY, Math.max(18, h * 0.38));
        glow.addColorStop(0, `rgba(255, 224, 150, ${0.9 * pulse})`);
        glow.addColorStop(0.4, `rgba(255, 118, 32, ${0.65 * pulse})`);
        glow.addColorStop(1, 'rgba(255, 80, 10, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(edgeX, edgeY, Math.max(18, h * 0.38), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const edgeX = x + w * 0.5;
        const edgeY = y + h * 0.28;
        const glow = ctx.createRadialGradient(edgeX, edgeY, 2, edgeX, edgeY, Math.max(22, w * 0.16));
        glow.addColorStop(0, `rgba(255, 224, 150, ${0.88 * pulse})`);
        glow.addColorStop(0.45, `rgba(255, 118, 32, ${0.58 * pulse})`);
        glow.addColorStop(1, 'rgba(255, 80, 10, 0)');
        ctx.fillStyle = glow;
        ctx.beginPath();
        ctx.arc(edgeX, edgeY, Math.max(22, w * 0.16), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawLayer6VFX(
    ctx: CanvasRenderingContext2D,
    W: number,
    H: number,
    lampFlicker: number
  ): void {
    // 1. Floating dust motes drifting under the overhead lamp
    ctx.save();
    for (const m of this.dustMotes) {
      const mx = m.x * W + this.mouseX * 8;
      const my = m.y * H + this.mouseY * 5;
      const distCenter = Math.abs(m.x - SCENE_LAYOUT.lamp.x);
      const coneFalloff = clamp(1 - distCenter * 2.1, 0.1, 1);
      const a = m.alpha * coneFalloff * lampFlicker;
      ctx.fillStyle = `rgba(245, 222, 178, ${a})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // 2. Spinning, bouncing ejected shells
    const shellLive = this.loader.get('shell_live');
    const shellBlank = this.loader.get('shell_blank');
    for (const sh of this.ejectedShells) {
      const fade = clamp(1 - (sh.life / sh.maxLife - 0.65) / 0.35, 0, 1);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(sh.x, sh.y);
      ctx.rotate(sh.rot);
      const img = sh.isLive ? shellLive : shellBlank;
      if (img) {
        const shH = 38;
        const shW = shH * (img.naturalWidth / img.naturalHeight);
        ctx.drawImage(img, -shW * 0.5, -shH * 0.5, shW, shH);
      } else {
        ctx.fillStyle = sh.isLive ? '#c9332b' : '#3b7ea8';
        ctx.fillRect(-7, -15, 14, 22);
        ctx.fillStyle = '#d4a64a';
        ctx.fillRect(-7, 7, 14, 8);
      }
      ctx.restore();
    }

    // 3. Expanding gunsmoke plumes
    for (const s of this.smokePlumes) {
      const t = s.life / s.maxLife;
      const a = s.alpha * (1 - t) * (1 - t * 0.5);
      const grad = ctx.createRadialGradient(s.x, s.y, s.radius * 0.1, s.x, s.y, s.radius);
      grad.addColorStop(0, `rgba(198, 192, 180, ${a})`);
      grad.addColorStop(0.55, `rgba(130, 126, 120, ${a * 0.5})`);
      grad.addColorStop(1, 'rgba(60, 58, 56, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Bright welding sparks
    if (this.sparks.length > 0) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      for (const sp of this.sparks) {
        const a = 1 - sp.life / sp.maxLife;
        ctx.strokeStyle = `hsla(${sp.hue}, 100%, 72%, ${a})`;
        ctx.lineWidth = sp.size;
        ctx.beginPath();
        ctx.moveTo(sp.x, sp.y);
        ctx.lineTo(sp.x - sp.vx * 0.028, sp.y - sp.vy * 0.028);
        ctx.stroke();
      }
      ctx.restore();
    }

    // 5. Full-screen dynamic muzzle flash radial burst
    if (this.muzzleFlash > 0.01) {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      const fx = W * this.muzzleOrigin.x;
      const fy = H * this.muzzleOrigin.y;
      const flashGrad = ctx.createRadialGradient(
        fx,
        fy,
        10,
        fx,
        fy,
        Math.max(W, H) * 0.85
      );
      flashGrad.addColorStop(0, `rgba(255, 250, 232, ${this.muzzleFlash * 0.96})`);
      flashGrad.addColorStop(0.22, `rgba(255, 196, 98, ${this.muzzleFlash * 0.74})`);
      flashGrad.addColorStop(0.55, `rgba(220, 108, 36, ${this.muzzleFlash * 0.34})`);
      flashGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = flashGrad;
      ctx.fillRect(-40, -40, W + 80, H + 80);
      ctx.restore();
    }

    // 6. Dark atmospheric vignette
    const vig = ctx.createRadialGradient(
      W * 0.5,
      H * 0.48,
      Math.min(W, H) * 0.28,
      W * 0.5,
      H * 0.5,
      Math.max(W, H) * 0.78
    );
    vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
    vig.addColorStop(0.7, 'rgba(4, 5, 6, 0.32)');
    vig.addColorStop(1, 'rgba(2, 3, 4, 0.76)');
    ctx.fillStyle = vig;
    ctx.fillRect(-40, -40, W + 80, H + 80);

    // 7. Blood-red edge pulse when player takes damage
    if (this.bloodPulse > 0.01) {
      const blood = ctx.createRadialGradient(
        W * 0.5,
        H * 0.5,
        Math.min(W, H) * 0.22,
        W * 0.5,
        H * 0.5,
        Math.max(W, H) * 0.72
      );
      blood.addColorStop(0, 'rgba(180, 18, 18, 0)');
      blood.addColorStop(0.65, `rgba(175, 22, 18, ${this.bloodPulse * 0.28})`);
      blood.addColorStop(1, `rgba(145, 10, 10, ${this.bloodPulse * 0.72})`);
      ctx.fillStyle = blood;
      ctx.fillRect(-40, -40, W + 80, H + 80);
    }

    // 8. Subtle animated film grain overlay
    ctx.save();
    ctx.globalAlpha = 0.22;
    const pat = ctx.createPattern(this.grainCanvas, 'repeat');
    if (pat) {
      const jx = Math.floor(Math.random() * 64);
      const jy = Math.floor(Math.random() * 64);
      ctx.translate(-jx, -jy);
      ctx.fillStyle = pat;
      ctx.fillRect(0, 0, W + 128, H + 128);
    }
    ctx.restore();

    // Diegetic shot impact stamp (LIVE HIT / BLANK CLICK)
    if (this.impactStamp && this.defibTimer <= 0.45) {
      const s = this.impactStamp;
      const progress = 1 - s.timer / s.maxTimer;
      const alpha = progress < 0.12 ? progress / 0.12 : Math.min(1, s.timer / 0.35);
      const lift = progress * 22;
      const cx = W * 0.5;
      const cy = H * 0.36 - lift;
      const fontSize = Math.max(18, Math.min(34, Math.round(W * 0.026)));
      ctx.save();
      ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 ${fontSize}px "IBM Plex Mono", "Courier New", monospace`;
      const textW = ctx.measureText(s.text).width;
      const boxW = Math.max(240, textW + 44);
      const boxH = fontSize + 36;
      ctx.fillStyle = 'rgba(8, 7, 6, 0.86)';
      ctx.fillRect(cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH);
      ctx.strokeStyle = s.color;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(cx - boxW * 0.5, cy - boxH * 0.5, boxW, boxH);
      ctx.fillStyle = s.color;
      ctx.fillText(s.text, cx, cy - 8);
      ctx.font = `600 ${Math.max(10, Math.round(fontSize * 0.38))}px "IBM Plex Mono", "Courier New", monospace`;
      ctx.fillStyle = '#d9d1bf';
      ctx.fillText(s.sub, cx, cy + fontSize * 0.46);
      ctx.restore();
    }

    // Iconic Buckshot Roulette Defibrillator Blackout & Shock Revival
    if (this.defibTimer > 0) {
      const tLeft = this.defibTimer; // 1.45 -> 0
      if (tLeft > 0.62) {
        // Total pitch-black blackout
        ctx.fillStyle = 'rgba(4, 3, 2, 0.98)';
        ctx.fillRect(0, 0, W, H);
        // Subtle amber flatline / shock warning
        if (tLeft < 0.92) {
          ctx.fillStyle = 'rgba(224, 162, 66, 0.85)';
          ctx.font = 'bold 20px "Courier New", monospace';
          ctx.textAlign = 'center';
          ctx.fillText('DEFIBRILLATOR CHARGING — CLEAR', W * 0.5, H * 0.5);
        }
      } else if (tLeft > 0.44) {
        // Harsh amber-white electric shock flash!
        const flash = (tLeft - 0.44) / 0.18;
        ctx.fillStyle = `rgba(255, 232, 185, ${Math.min(0.95, flash * 1.15)})`;
        ctx.fillRect(0, 0, W, H);
      } else {
        // Vision fading back in from darkness
        const fade = tLeft / 0.44;
        ctx.fillStyle = `rgba(5, 4, 3, ${fade * 0.92})`;
        ctx.fillRect(0, 0, W, H);
      }
    }
  }

  private roundRectPath(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    const rad = Math.min(r, w * 0.5, h * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + rad, y);
    ctx.arcTo(x + w, y, x + w, y + h, rad);
    ctx.arcTo(x + w, y + h, x, y + h, rad);
    ctx.arcTo(x, y + h, x, y, rad);
    ctx.arcTo(x, y, x + w, y, rad);
    ctx.closePath();
  }
}
