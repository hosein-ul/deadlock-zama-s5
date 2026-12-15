import roomSceneUrl from '../assets/room_scene.jpg';
import dealerUrl from '../assets/dealer.png';
import dealerAimUrl from '../assets/dealer_aim.png';
import dealerLoadUrl from '../assets/dealer_load.png';
import dealerHitUrl from '../assets/dealer_hit.png';
import shotgunUrl from '../assets/shotgun.png';
import shotgunAimDealerUrl from '../assets/shotgun_aim_dealer.png';
import shotgunAimSelfUrl from '../assets/shotgun_aim_self.png';
import magnifyingGlassUrl from '../assets/magnifying_glass.png';
import sodaUrl from '../assets/soda.png';
import handsawUrl from '../assets/handsaw.png';
import handcuffsUrl from '../assets/handcuffs.png';
import medkitUrl from '../assets/medkit.png';
import shellLiveUrl from '../assets/shell_live.png';
import shellBlankUrl from '../assets/shell_blank.png';

import { ItemType } from '../types';

export type SlotTuple = readonly [x: number, y: number, scale: number];

export interface SceneLayoutConfig {
  dealer: { x: number; y: number; heightRatio: number };
  shotgunRest: { x: number; y: number; widthRatio: number };
  shotgunAimDealer: { x: number; y: number; widthRatio: number };
  shotgunAimSelf: { x: number; y: number; widthRatio: number };
  crtRect: { x: number; y: number; w: number; h: number; skewY: number; rot: number };
  playerSlots: readonly [SlotTuple, SlotTuple, SlotTuple, SlotTuple];
  dealerSlots: readonly [SlotTuple, SlotTuple, SlotTuple, SlotTuple];
  shellTray: { x: number; y: number; spacing: number };
  lamp: { x: number; y: number };
}

/**
 * Normalized (0..1) viewport layout coordinates for the 2.5D layered room scene.
 * Tuned for a seated first-person perspective across a dark industrial steel table.
 */
export const SCENE_LAYOUT: SceneLayoutConfig = {
  dealer: {
    x: 0.50,
    y: 0.478,
    heightRatio: 0.375,
  },
  shotgunRest: {
    x: 0.50,
    y: 0.718,
    widthRatio: 0.34,
  },
  shotgunAimDealer: {
    x: 0.51,
    y: 0.72,
    widthRatio: 0.46,
  },
  shotgunAimSelf: {
    x: 0.50,
    y: 0.74,
    widthRatio: 0.46,
  },
  crtRect: {
    x: 0.824,
    y: 0.558,
    w: 0.124,
    h: 0.184,
    skewY: 0.145,
    rot: 0.012,
  },
  playerSlots: [
    [0.2524, 0.858, 0.092],
    [0.4169, 0.858, 0.092],
    [0.5831, 0.858, 0.092],
    [0.7476, 0.858, 0.092],
  ] as const,
  dealerSlots: [
    [0.3339, 0.678, 0.068],
    [0.4443, 0.678, 0.068],
    [0.5557, 0.678, 0.068],
    [0.6661, 0.678, 0.068],
  ] as const,
  shellTray: {
    x: 0.50,
    y: 0.725,
    spacing: 0.048,
  },
  lamp: {
    x: 0.50,
    y: 0.21,
  },
};

/**
 * Returns viewport-adapted normalized coordinates so desktop 16:9 stays pixel-identical
 * while mobile portrait (360x780, 390x844) and short mobile landscape (844x390)
 * maintain zero clipping, clear CRT legibility, and comfortable thumb hitboxes.
 */
export function getAdaptiveSceneLayout(width: number, height: number): SceneLayoutConfig {
  const aspect = width / Math.max(1, height);

  // Mobile Portrait (phones in vertical orientation)
  if (aspect < 0.92) {
    return {
      dealer: {
        x: 0.36,
        y: 0.34,
        heightRatio: 0.27,
      },
      shotgunRest: {
        x: 0.50,
        y: 0.625,
        widthRatio: 0.72,
      },
      shotgunAimDealer: {
        x: 0.50,
        y: 0.62,
        widthRatio: 0.84,
      },
      shotgunAimSelf: {
        x: 0.50,
        y: 0.66,
        widthRatio: 0.84,
      },
      crtRect: {
        x: 0.75,
        y: 0.245,
        w: 0.43,
        h: 0.165,
        skewY: 0.04,
        rot: 0.005,
      },
      playerSlots: [
        [0.145, 0.79, 0.21],
        [0.382, 0.79, 0.21],
        [0.618, 0.79, 0.21],
        [0.855, 0.79, 0.21],
      ] as const,
      dealerSlots: [
        [0.18, 0.515, 0.145],
        [0.39, 0.515, 0.145],
        [0.61, 0.515, 0.145],
        [0.82, 0.515, 0.145],
      ] as const,
      shellTray: {
        x: 0.50,
        y: 0.63,
        spacing: 0.095,
      },
      lamp: {
        x: 0.50,
        y: 0.13,
      },
    };
  }

  // Short Mobile Landscape (e.g., 844x390)
  if (height <= 500 && aspect >= 1.45) {
    return {
      ...SCENE_LAYOUT,
      dealer: {
        x: 0.50,
        y: 0.43,
        heightRatio: 0.36,
      },
      crtRect: {
        x: 0.845,
        y: 0.50,
        w: 0.18,
        h: 0.30,
        skewY: 0.08,
        rot: 0.008,
      },
      shotgunRest: {
        x: 0.50,
        y: 0.68,
        widthRatio: 0.32,
      },
      playerSlots: [
        [0.24, 0.83, 0.105],
        [0.41, 0.83, 0.105],
        [0.59, 0.83, 0.105],
        [0.76, 0.83, 0.105],
      ] as const,
      dealerSlots: [
        [0.33, 0.64, 0.072],
        [0.44, 0.64, 0.072],
        [0.56, 0.64, 0.072],
        [0.67, 0.64, 0.072],
      ] as const,
    };
  }

  // Tablet / Square-ish viewports
  if (aspect < 1.25) {
    return {
      ...SCENE_LAYOUT,
      crtRect: {
        x: 0.81,
        y: 0.48,
        w: 0.22,
        h: 0.20,
        skewY: 0.08,
        rot: 0.01,
      },
      playerSlots: [
        [0.20, 0.84, 0.13],
        [0.40, 0.84, 0.13],
        [0.60, 0.84, 0.13],
        [0.80, 0.84, 0.13],
      ] as const,
    };
  }

  return SCENE_LAYOUT;
}

export type AssetKey =
  | 'room_scene'
  | 'dealer'
  | 'dealer_aim'
  | 'dealer_load'
  | 'dealer_hit'
  | 'shotgun'
  | 'shotgun_aim_dealer'
  | 'shotgun_aim_self'
  | 'magnifying_glass'
  | 'soda'
  | 'handsaw'
  | 'handcuffs'
  | 'medkit'
  | 'shell_live'
  | 'shell_blank';

export const ASSET_URLS: Record<AssetKey, string> = {
  room_scene: roomSceneUrl,
  dealer: dealerUrl,
  dealer_aim: dealerAimUrl,
  dealer_load: dealerLoadUrl,
  dealer_hit: dealerHitUrl,
  shotgun: shotgunUrl,
  shotgun_aim_dealer: shotgunAimDealerUrl,
  shotgun_aim_self: shotgunAimSelfUrl,
  magnifying_glass: magnifyingGlassUrl,
  soda: sodaUrl,
  handsaw: handsawUrl,
  handcuffs: handcuffsUrl,
  medkit: medkitUrl,
  shell_live: shellLiveUrl,
  shell_blank: shellBlankUrl,
};

export const ITEM_ASSET_MAP: Record<ItemType, AssetKey> = {
  MAGNIFYING_GLASS: 'magnifying_glass',
  SODA: 'soda',
  HANDSAW: 'handsaw',
  HANDCUFFS: 'handcuffs',
  MEDKIT: 'medkit',
};

export type LoadedAssets = Partial<Record<AssetKey, HTMLImageElement>>;

/**
 * Preloads all studio-grade Nano Banana 3 image assets via static Vite ES imports.
 * Gracefully tolerates individual missing assets during development without crashing the loop.
 */
export class AssetLoader {
  private images: LoadedAssets = {};
  private ready = false;
  private loadingPromise: Promise<LoadedAssets> | null = null;

  public get isReady(): boolean {
    return this.ready;
  }

  public get(key: AssetKey): HTMLImageElement | null {
    const img = this.images[key];
    if (!img || !img.complete || img.naturalWidth === 0) return null;
    return img;
  }

  public loadAll(): Promise<LoadedAssets> {
    if (this.loadingPromise) return this.loadingPromise;

    const entries = Object.entries(ASSET_URLS) as [AssetKey, string][];
    const tasks = entries.map(
      ([key, url]) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.decoding = 'async';
          img.onload = () => {
            this.images[key] = img;
            resolve();
          };
          img.onerror = () => {
            // Keep running cleanly even if an asset is not yet generated
            resolve();
          };
          img.src = url;
        })
    );

    this.loadingPromise = Promise.all(tasks).then(() => {
      this.ready = true;
      return this.images;
    });

    return this.loadingPromise;
  }
}
