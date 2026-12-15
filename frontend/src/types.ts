export type ItemType = 'MAGNIFYING_GLASS' | 'SODA' | 'HANDSAW' | 'HANDCUFFS' | 'MEDKIT';

export type ShellStatus = 'SEALED' | 'PEEKED_PRIVATE' | 'REVEALED_PUBLIC';

export interface EncryptedShell {
  index: number;
  handle: string;
  /** True = Live (Red), False = Blank (Blue). Only read after authorized decryption. */
  _secretIsLive: boolean;
  status: ShellStatus;
  revealedValue: boolean | null;
  proofHash: string | null;
}

export interface AuditEntry {
  timestamp: string;
  txHash: string;
  event: string;
  detail: string;
  kind: 'fhe' | 'action' | 'proof' | 'system';
}

export type GamePhase =
  | 'WAIVER'
  | 'LOADING_SHELLS'
  | 'DEALING_ITEMS'
  | 'PLAYER_TURN'
  | 'PLAYER_AIMING'
  | 'ANIMATING'
  | 'DEALER_TURN'
  | 'ROUND_OVER'
  | 'MATCH_OVER';

export interface RoundConfig {
  round: number;
  maxHP: number;
  itemsPerSide: number;
  suddenDeathThreshold: number;
}

export const ROUND_CONFIGS: RoundConfig[] = [
  { round: 1, maxHP: 2, itemsPerSide: 3, suddenDeathThreshold: 0 },
  { round: 2, maxHP: 4, itemsPerSide: 4, suddenDeathThreshold: 0 },
  { round: 3, maxHP: 5, itemsPerSide: 4, suddenDeathThreshold: 2 },
];

export interface ItemMetadata {
  type: ItemType;
  label: string;
  shortDesc: string;
  fheNote: string;
  contractFn: string;
}

export const ITEM_METADATA: Record<ItemType, ItemMetadata> = {
  MAGNIFYING_GLASS: {
    type: 'MAGNIFYING_GLASS',
    label: 'MAGNIFYING GLASS',
    shortDesc: 'Inspect the current chambered shell privately',
    fheNote: 'Zama EIP-712 User Decryption · FHE.allow(handle, player)',
    contractFn: 'useMagnifyingGlass(gameId, slot)',
  },
  SODA: {
    type: 'SODA',
    label: 'SODA CAN',
    shortDesc: 'Rack the shotgun & eject the current shell',
    fheNote: 'Zama KMS Public Decryption · FHE.makePubliclyDecryptable()',
    contractFn: 'useSoda(gameId, slot)',
  },
  HANDSAW: {
    type: 'HANDSAW',
    label: 'HANDSAW',
    shortDesc: 'Saw off the barrel — next shot deals 2x damage',
    fheNote: 'On-chain multiplier applied upon FHE.checkSignatures()',
    contractFn: 'useHandsaw(gameId, slot)',
  },
  HANDCUFFS: {
    type: 'HANDCUFFS',
    label: 'HANDCUFFS',
    shortDesc: 'Cuff the Dealer — skips Dealer\'s next turn',
    fheNote: 'State lock recorded on Deadlock.sol',
    contractFn: 'useHandcuffs(gameId, slot)',
  },
  MEDKIT: {
    type: 'MEDKIT',
    label: 'CIGARETTES',
    shortDesc: 'Take a drag — restores +1 defibrillator charge',
    fheNote: 'Disabled during Round 3 Sudden Death cut',
    contractFn: 'useMedkit(gameId, slot)',
  },
};
