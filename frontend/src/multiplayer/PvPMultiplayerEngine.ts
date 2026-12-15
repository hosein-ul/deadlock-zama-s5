import { EncryptedShell, ItemType } from '../types';

export interface OpenTableEntry {
  roomCode: string;
  hostId: string;
  hostCallsign: string;
  createdAt: number;
  lastHeartbeat: number;
  network: 'SIM' | 'SEPOLIA';
  tokenSymbol?: 'cUSDT' | 'cUSDC' | 'cETH' | 'cZAMA';
  stakeAmount?: number;
  onChainGameId?: number;
}

export interface PvPMatchStartPayload {
  roomCode: string;
  hostId: string;
  hostCallsign: string;
  guestId: string;
  guestCallsign: string;
  round: number;
  maxHP: number;
  chamber: EncryptedShell[];
  hostItems: (ItemType | null)[];
  guestItems: (ItemType | null)[];
}

export interface PvPActionPayload {
  roomCode: string;
  senderId: string;
  senderSeat: 1 | 2;
  kind:
    | 'ITEM_PEEK'
    | 'ITEM_SODA'
    | 'ITEM_SAW'
    | 'ITEM_CUFFS'
    | 'ITEM_MEDKIT'
    | 'SHOOT_OPPONENT'
    | 'SHOOT_SELF'
    | 'MAGAZINE_RELOAD'
    | 'NEXT_ROUND'
    | 'LEAVE';
  slotIndex?: number;
  isLive?: boolean;
  proofHash?: string;
  handle?: string;
  chamber?: EncryptedShell[];
  hostItems?: (ItemType | null)[];
  guestItems?: (ItemType | null)[];
  round?: number;
  maxHP?: number;
}

type PvPWireMessage =
  | { type: 'LOBBY_PING'; table: OpenTableEntry }
  | { type: 'LOBBY_CANCEL'; roomCode: string }
  | { type: 'JOIN_REQUEST'; roomCode: string; guestId: string; guestCallsign: string }
  | { type: 'MATCH_START'; payload: PvPMatchStartPayload }
  | { type: 'GAME_ACTION'; payload: PvPActionPayload };

const STORAGE_KEY = 'deadlock_open_tables_v1';
const CHANNEL_NAME = 'deadlock_pvp_v1';

function genId(prefix: string, len = 4): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < len; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return `${prefix}${out}`;
}

/**
 * Zero-Server Dual-Transport 2-Player Multiplayer Engine for DEADLOCK.
 * - In LOCAL FHEVM SIM mode: uses BroadcastChannel + localStorage presence for instant
 *   cross-tab 1v1 matchmaking & real-time FHE duel sync on the same site.
 * - In SEPOLIA mode: mirrors Deadlock.sol::quickMatchPvP / createPvPGame / joinPvPGame / getOpenLobbies.
 */
export class PvPMultiplayerEngine {
  public readonly peerId: string = genId('P-', 6);
  public activeRoomCode: string | null = null;
  public mySeat: 1 | 2 | null = null;
  public opponentCallsign = 'RIVAL';
  public myCallsign = 'AGENT_01';

  private channel: BroadcastChannel | null = null;
  private heartbeatTimer: number | null = null;
  private onTablesChanged?: (tables: OpenTableEntry[]) => void;
  private onGuestJoinRequest?: (roomCode: string, guestId: string, guestCallsign: string) => void;
  private onMatchStarted?: (payload: PvPMatchStartPayload) => void;
  private onRemoteAction?: (payload: PvPActionPayload) => void;

  constructor() {
    if (typeof BroadcastChannel !== 'undefined') {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
      this.channel.onmessage = (ev: MessageEvent<PvPWireMessage>) => {
        this.handleWireMessage(ev.data);
      };
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (ev) => {
        if (ev.key === STORAGE_KEY) {
          this.onTablesChanged?.(this.listOpenTables());
        }
      });
      window.addEventListener('beforeunload', () => {
        if (this.activeRoomCode && this.mySeat === 1) {
          this.cancelHosting();
        }
      });
    }
  }

  public bindCallbacks(cbs: {
    onTablesChanged: (tables: OpenTableEntry[]) => void;
    onGuestJoinRequest: (roomCode: string, guestId: string, guestCallsign: string) => void;
    onMatchStarted: (payload: PvPMatchStartPayload) => void;
    onRemoteAction: (payload: PvPActionPayload) => void;
  }): void {
    this.onTablesChanged = cbs.onTablesChanged;
    this.onGuestJoinRequest = cbs.onGuestJoinRequest;
    this.onMatchStarted = cbs.onMatchStarted;
    this.onRemoteAction = cbs.onRemoteAction;
  }

  public listOpenTables(): OpenTableEntry[] {
    const now = Date.now();
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw) as OpenTableEntry[];
      const fresh = parsed.filter((t) => now - t.lastHeartbeat < 8000);
      if (fresh.length !== parsed.length) {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(fresh));
      }
      return fresh.sort((a, b) => b.createdAt - a.createdAt);
    } catch {
      return [];
    }
  }

  private saveOpenTables(tables: OpenTableEntry[]): void {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(tables));
    } catch {
      // ignore storage quota errors
    }
    this.onTablesChanged?.(tables);
  }

  /**
   * 1-Click Quick Match: joins the first open table hosted by another player,
   * or creates a new open table and waits for an opponent.
   */
  public quickMatch(
    callsign: string,
    network: 'SIM' | 'SEPOLIA',
    tokenSymbol?: 'cUSDT' | 'cUSDC' | 'cETH' | 'cZAMA',
    stakeAmount?: number
  ): { action: 'JOINED' | 'HOSTING'; roomCode: string } {
    this.myCallsign = callsign;
    const open = this.listOpenTables().filter((t) => t.hostId !== this.peerId);
    if (open.length > 0) {
      const target = open[0];
      this.joinTable(target.roomCode, callsign);
      return { action: 'JOINED', roomCode: target.roomCode };
    }
    const code = this.createTable(callsign, network, tokenSymbol, stakeAmount);
    return { action: 'HOSTING', roomCode: code };
  }

  public createTable(
    callsign: string,
    network: 'SIM' | 'SEPOLIA',
    tokenSymbol: 'cUSDT' | 'cUSDC' | 'cETH' | 'cZAMA' = 'cUSDT',
    stakeAmount = 25
  ): string {
    this.cancelHosting();
    this.myCallsign = callsign;
    const roomCode = genId('DL-', 4);
    this.activeRoomCode = roomCode;
    this.mySeat = 1;

    const entry: OpenTableEntry = {
      roomCode,
      hostId: this.peerId,
      hostCallsign: callsign,
      createdAt: Date.now(),
      lastHeartbeat: Date.now(),
      network,
      tokenSymbol,
      stakeAmount,
    };

    const existing = this.listOpenTables().filter((t) => t.hostId !== this.peerId);
    existing.push(entry);
    this.saveOpenTables(existing);
    this.post({ type: 'LOBBY_PING', table: entry });

    this.heartbeatTimer = window.setInterval(() => {
      if (this.activeRoomCode !== roomCode) return;
      const list = this.listOpenTables();
      const idx = list.findIndex((t) => t.roomCode === roomCode);
      if (idx >= 0) {
        list[idx].lastHeartbeat = Date.now();
        this.saveOpenTables(list);
        this.post({ type: 'LOBBY_PING', table: list[idx] });
      }
    }, 1800);

    return roomCode;
  }

  public joinTable(roomCode: string, callsign: string): void {
    const clean = roomCode.trim().toUpperCase();
    this.myCallsign = callsign;
    this.activeRoomCode = clean;
    this.mySeat = 2;
    this.post({
      type: 'JOIN_REQUEST',
      roomCode: clean,
      guestId: this.peerId,
      guestCallsign: callsign,
    });
  }

  public confirmMatchStart(payload: PvPMatchStartPayload): void {
    this.stopHeartbeat();
    const list = this.listOpenTables().filter((t) => t.roomCode !== payload.roomCode);
    this.saveOpenTables(list);
    this.opponentCallsign = payload.guestCallsign;
    this.post({ type: 'MATCH_START', payload });
  }

  public broadcastAction(action: Omit<PvPActionPayload, 'roomCode' | 'senderId' | 'senderSeat'>): void {
    if (!this.activeRoomCode || !this.mySeat) return;
    this.post({
      type: 'GAME_ACTION',
      payload: {
        ...action,
        roomCode: this.activeRoomCode,
        senderId: this.peerId,
        senderSeat: this.mySeat,
      },
    });
  }

  public cancelHosting(): void {
    this.stopHeartbeat();
    if (this.activeRoomCode) {
      const code = this.activeRoomCode;
      const list = this.listOpenTables().filter((t) => t.roomCode !== code);
      this.saveOpenTables(list);
      this.post({ type: 'LOBBY_CANCEL', roomCode: code });
    }
    this.activeRoomCode = null;
    this.mySeat = null;
  }

  public leaveMatch(): void {
    if (this.activeRoomCode && this.mySeat) {
      this.broadcastAction({ kind: 'LEAVE' });
    }
    this.cancelHosting();
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer !== null) {
      window.clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private post(msg: PvPWireMessage): void {
    try {
      this.channel?.postMessage(msg);
    } catch {
      // ignore closed channel
    }
  }

  private handleWireMessage(msg: PvPWireMessage): void {
    if (!msg) return;
    if (msg.type === 'LOBBY_PING' || msg.type === 'LOBBY_CANCEL') {
      this.onTablesChanged?.(this.listOpenTables());
      return;
    }
    if (msg.type === 'JOIN_REQUEST') {
      if (this.activeRoomCode === msg.roomCode && this.mySeat === 1 && msg.guestId !== this.peerId) {
        this.onGuestJoinRequest?.(msg.roomCode, msg.guestId, msg.guestCallsign);
      }
      return;
    }
    if (msg.type === 'MATCH_START') {
      if (msg.payload.guestId === this.peerId && this.activeRoomCode === msg.payload.roomCode) {
        this.mySeat = 2;
        this.opponentCallsign = msg.payload.hostCallsign;
        this.onMatchStarted?.(msg.payload);
      }
      return;
    }
    if (msg.type === 'GAME_ACTION') {
      if (msg.payload.roomCode === this.activeRoomCode && msg.payload.senderId !== this.peerId) {
        this.onRemoteAction?.(msg.payload);
      }
    }
  }
}
