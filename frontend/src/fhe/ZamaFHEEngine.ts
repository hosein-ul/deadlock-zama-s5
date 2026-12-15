import { AuditEntry, EncryptedShell } from '../types';
import { SepoliaFHEClient } from './SepoliaFHEClient';

function randomHex(bytes: number): string {
  const arr = new Uint8Array(bytes);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(arr);
  } else {
    for (let i = 0; i < bytes; i++) arr[i] = Math.floor(Math.random() * 256);
  }
  return '0x' + Array.from(arr, (b) => b.toString(16).padStart(2, '0')).join('');
}

function nowStamp(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

/**
 * ZamaFHEEngine mirrors Deadlock.sol's exact 4-layer Disjoint Butterfly Oblivious Swap Network,
 * EIP-712 user decryption (Magnifying Glass), and KMS public decryption + checkSignatures (Shot/Soda),
 * and delegates to SepoliaFHEClient when live Sepolia + MetaMask + Contract Address are active.
 */
export class ZamaFHEEngine {
  public mode: 'SIM' | 'SEPOLIA' = 'SIM';
  public sepolia = new SepoliaFHEClient();
  public gameId = 1;
  public contractAddress = '0xDEAD...FHE5 (Local FHEVM Sim)';
  public chamber: EncryptedShell[] = [];
  public chamberIndex = 0;
  public auditLog: AuditEntry[] = [];

  public log(event: string, detail: string, kind: AuditEntry['kind'] = 'fhe', txHash?: string): void {
    this.auditLog.unshift({
      timestamp: nowStamp(),
      txHash: txHash ? txHash.slice(0, 18) : randomHex(8),
      event,
      detail,
      kind,
    });
    if (this.auditLog.length > 40) this.auditLog.pop();
  }

  public setMode(mode: 'SIM' | 'SEPOLIA'): void {
    this.mode = mode;
    if (mode === 'SEPOLIA') {
      const addr = this.sepolia.contractAddress;
      this.contractAddress = addr ? `${addr.slice(0, 10)}...${addr.slice(-6)} (Sepolia)` : 'Sepolia FHEVM (Set Contract Address)';
      this.log(
        'NetworkSelected',
        addr
          ? `Switched to Ethereum Sepolia ZamaEthereumConfig at ${addr}`
          : 'Switched to Sepolia mode — connect MetaMask & set deployed Deadlock.sol address in HOW IT WORKS',
        'system'
      );
    } else {
      this.contractAddress = '0xDEAD...FHE5 (Local FHEVM Sim)';
      this.log('NetworkSelected', 'Local FHEVM cryptographic simulator active', 'system');
    }
  }

  public get isLiveSepoliaActive(): boolean {
    return this.mode === 'SEPOLIA' && this.sepolia.isReady;
  }

  /**
   * Mirrors Deadlock.sol::_loadAndShuffleMagazine()
   * Constructs exact [liveCount] trues and [blankCount] falses, then runs a 4-layer
   * Disjoint Butterfly Oblivious Swap Network (16 oblivious FHE.select pairs, ~320k seq HCU).
   */
  public loadAndObliviousShuffle(round: number): { liveCount: number; blankCount: number; total: number } {
    const total = round === 1 ? 4 + Math.floor(Math.random() * 2) : 5 + Math.floor(Math.random() * 4);
    const liveCount = Math.max(1, Math.min(total - 1, Math.floor(total / 2) + (Math.random() < 0.45 ? 1 : 0)));
    const blankCount = total - liveCount;

    const arr: boolean[] = [];
    for (let i = 0; i < total; i++) {
      arr.push(i < liveCount);
    }

    const swapIf = (i: number, j: number) => {
      if (i < total && j < total && Math.random() < 0.5) {
        const tmp = arr[i];
        arr[i] = arr[j];
        arr[j] = tmp;
      }
    };

    for (let i = 0; i < 8; i += 2) swapIf(i, i + 1);
    swapIf(0, 2); swapIf(1, 3); swapIf(4, 6); swapIf(5, 7);
    for (let i = 0; i < 4; i++) swapIf(i, i + 4);
    swapIf(1, 2); swapIf(3, 4); swapIf(5, 6); swapIf(0, 7);

    this.chamber = arr.map((isLive, index) => ({
      index,
      handle: randomHex(32),
      _secretIsLive: isLive,
      status: 'SEALED',
      revealedValue: null,
      proofHash: null,
    }));
    this.chamberIndex = 0;

    this.log(
      'MagazineLoaded',
      `Round ${round}: ${liveCount} LIVE / ${blankCount} BLANK encrypted into ebool[${total}] via 4-layer oblivious butterfly (~320k seq HCU)`,
      'fhe'
    );

    return { liveCount, blankCount, total };
  }

  public get remainingCount(): number {
    return Math.max(0, this.chamber.length - this.chamberIndex);
  }

  public get currentShell(): EncryptedShell | null {
    return this.chamber[this.chamberIndex] ?? null;
  }

  public privatePeekCurrent(): { isLive: boolean; handle: string } | null {
    const shell = this.currentShell;
    if (!shell) return null;
    shell.status = 'PEEKED_PRIVATE';
    shell.revealedValue = shell._secretIsLive;
    this.log(
      'PrivatePeekGranted',
      `FHE.allow(${shell.handle.slice(0, 14)}..., player) -> EIP-712 userDecrypt = ${shell._secretIsLive ? 'LIVE' : 'BLANK'} (private to player)`,
      'proof'
    );
    return { isLive: shell._secretIsLive, handle: shell.handle };
  }

  public publicDecryptAndConsume(actionLabel: string): { isLive: boolean; handle: string; proofHash: string } | null {
    const shell = this.currentShell;
    if (!shell) return null;
    const proofHash = randomHex(16);
    shell.status = 'REVEALED_PUBLIC';
    shell.revealedValue = shell._secretIsLive;
    shell.proofHash = proofHash;
    this.chamberIndex++;

    this.log(
      'ActionResolved',
      `${actionLabel}: FHE.makePubliclyDecryptable + KMS checkSignatures(${proofHash.slice(0, 12)}...) => ${shell._secretIsLive ? 'LIVE (RED)' : 'BLANK (BLUE)'}`,
      'action'
    );
    return { isLive: shell._secretIsLive, handle: shell.handle, proofHash };
  }

  public activeWager: import('./ConfidentialTokens').ActiveWagerState = {
    token: 'cUSDT',
    stakeAmount: 25,
    potHandle: null,
    isLocked: false,
  };

  public syncFromOnChainHandles(
    handles: string[],
    cursor: number,
    revealedMask: number,
    revealedLiveMask: number
  ): void {
    this.chamber = handles.map((handle, index) => {
      const isRevealed = (revealedMask & (1 << index)) !== 0;
      const isLive = (revealedLiveMask & (1 << index)) !== 0;
      return {
        index,
        handle,
        _secretIsLive: isLive,
        status: isRevealed ? 'REVEALED_PUBLIC' : 'SEALED',
        revealedValue: isRevealed ? isLive : null,
        proofHash: isRevealed ? 'on-chain-verified' : null,
      };
    });
    this.chamberIndex = cursor;
  }

  public getPublicRemainingEstimate(): { liveLeft: number; blankLeft: number } {
    let liveLeft = 0;
    let blankLeft = 0;
    for (let i = this.chamberIndex; i < this.chamber.length; i++) {
      if (this.chamber[i]._secretIsLive) liveLeft++;
      else blankLeft++;
    }
    return { liveLeft, blankLeft };
  }
}
