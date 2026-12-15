import { BrowserProvider, Contract, Interface, JsonRpcSigner, parseUnits } from 'ethers';
import type { Eip1193Provider } from 'ethers';
import { createAppKit } from '@reown/appkit';
import { EthersAdapter } from '@reown/appkit-adapter-ethers';
import { sepolia } from '@reown/appkit/networks';
import {
  CONFIDENTIAL_TOKEN_LIST,
  CONFIDENTIAL_TOKENS,
  ConfidentialTokenSymbol,
  ERC20_MINTABLE_ABI,
  ERC7984_WRAPPER_ABI,
  TokenBalanceEntry,
} from './ConfidentialTokens';
import { DiscoveredWallet, WalletDiscovery } from './WalletDiscovery';

export const SEPOLIA_CHAIN_ID = 11155111;
export const SEPOLIA_CHAIN_HEX = '0xaa36a7';
export const DEFAULT_DEADLOCK_ADDRESS = '0x418BDB683Bfc9107E699339162Ad39e53Ed70127';
const CONTRACT_STORAGE_KEY = 'deadlock_sepolia_contract_v1';
const WC_PROJECT_ID_STORAGE_KEY = 'deadlock_wc_project_id_v1';

// Official Reown / WalletConnect Cloud project ID (override via VITE_WALLETCONNECT_PROJECT_ID)
const DEFAULT_WC_PROJECT_ID = 'b56e18d47c72ab683b10814fe9495694';

export const DEADLOCK_ABI = [
  'function startGame() external returns (uint256 gameId)',
  'function startNextRound(uint256 gameId) external',
  'function createPvPGame() external returns (uint256 gameId)',
  'function joinPvPGame(uint256 gameId) external',
  'function quickMatchPvP() external returns (uint256 gameId, bool joinedExisting)',
  'function cancelPvPLobby(uint256 gameId) external',
  'function getOpenLobbies() external view returns (uint256[])',
  'function useMagnifyingGlass(uint256 gameId, uint8 slot) external returns (bytes32 handle)',
  'function useSoda(uint256 gameId, uint8 slot) external',
  'function useHandsaw(uint256 gameId, uint8 slot) external',
  'function useHandcuffs(uint256 gameId, uint8 slot) external',
  'function useMedkit(uint256 gameId, uint8 slot) external',
  'function shootDealer(uint256 gameId) external',
  'function shootSelf(uint256 gameId) external',
  'function triggerDealerTurn(uint256 gameId) external',
  'function resolveAction(uint256 gameId, bool isLive, bytes abiEncodedCleartexts, bytes decryptionProof) external',
  'function getGameState(uint256 gameId) external view returns (address player, uint8 phase, uint8 pendingAction, uint8 round, uint8 playerHP, uint8 dealerHP, uint8 maxHP, uint8 chamberSize, uint8 cursor, uint8 liveRemaining, uint8 blankRemaining, uint8 damageMultiplier, bool dealerHandcuffed, uint8[4] playerItems, uint8[4] dealerItems, bytes32 pendingHandle, uint8 revealedMask, uint8 revealedLiveMask)',
  'function getChamberHandles(uint256 gameId) external view returns (bytes32[])',
  'event GameStarted(uint256 indexed gameId, address indexed player, uint8 round, uint8 maxHP)',
  'event MagazineLoaded(uint256 indexed gameId, uint8 round, uint8 chamberSize, uint8 liveCount, uint8 blankCount)',
  'event ItemsDealt(uint256 indexed gameId, uint8[4] playerItems, uint8[4] dealerItems)',
  'event PrivatePeekGranted(uint256 indexed gameId, address indexed player, uint8 chamberIndex, bytes32 shellHandle)',
  'event RevealRequested(uint256 indexed gameId, uint8 action, uint8 chamberIndex, bytes32 shellHandle)',
  'event ActionResolved(uint256 indexed gameId, uint8 action, uint8 chamberIndex, bool isLive, uint8 damageDealt, uint8 playerHP, uint8 dealerHP, uint8 nextPhase)',
  'event PvPLobbyCreated(uint256 indexed gameId, address indexed host)',
  'event PvPMatched(uint256 indexed gameId, address indexed player1, address indexed player2)',
];

export interface OnChainGameState {
  player: string;
  phase: number;
  pendingAction: number;
  round: number;
  playerHP: number;
  dealerHP: number;
  maxHP: number;
  chamberSize: number;
  cursor: number;
  liveRemaining: number;
  blankRemaining: number;
  damageMultiplier: number;
  dealerHandcuffed: boolean;
  playerItems: number[];
  dealerItems: number[];
  pendingHandle: string;
  revealedMask: number;
  revealedLiveMask: number;
}

export interface WalletConnectionSummary {
  address: string;
  chainId: number;
  walletName: string;
  isSepolia: boolean;
  relayerReady: boolean;
}

interface RawEip1193WithEvents extends Eip1193Provider {
  on?: (event: string, listener: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, listener: (...args: unknown[]) => void) => void;
  disconnect?: () => Promise<void>;
}

interface ZamaRelayerInstance {
  publicDecrypt?: (handles: string[]) => Promise<{
    clearValues?: Record<string, boolean | number | bigint | string>;
    abiEncodedClearValues?: string;
    decryptionProof?: string;
  }>;
  generateKeypair?: () => { publicKey: string; privateKey: string };
  createEIP712?: (
    publicKey: string,
    contractAddresses: string[],
    startTimestamp: string,
    durationDays: string
  ) => { domain: Record<string, unknown>; types: Record<string, unknown>; message: Record<string, unknown> };
  userDecrypt?: (
    handles: { handle: string; contractAddress: string }[],
    privateKey: string,
    publicKey: string,
    signature: string,
    contractAddresses: string[],
    userAddress: string,
    startTimestamp: string,
    durationDays: string
  ) => Promise<Record<string, boolean | number | bigint | string>>;
}

declare global {
  interface Window {
    relayerSDK?: {
      initSDK?: () => Promise<void>;
      createInstance?: (config: unknown) => Promise<ZamaRelayerInstance>;
      SepoliaConfig?: unknown;
    };
  }
}

const ZERO_BYTES32 = '0x0000000000000000000000000000000000000000000000000000000000000000';

/**
 * Official Reown AppKit (WalletConnect v2 + EIP-6963) + Ethereum Sepolia + Official Zama ERC-7984 Client.
 */
export class SepoliaFHEClient {
  public readonly discovery = new WalletDiscovery();
  public appKit: ReturnType<typeof createAppKit> | null = null;

  public rawProvider: RawEip1193WithEvents | null = null;
  public provider: BrowserProvider | null = null;
  public signer: JsonRpcSigner | null = null;
  public walletAddress: string | null = null;
  public activeWalletName: string = 'Not Connected';
  public chainId: number | null = null;

  public contractAddress: string = '';
  public contract: Contract | null = null;
  public relayer: ZamaRelayerInstance | null = null;
  public iface = new Interface(DEADLOCK_ABI);

  public tokenBalances: Record<ConfidentialTokenSymbol, TokenBalanceEntry>;
  private onAccountOrChainChanged?: () => void;

  constructor() {
    this.contractAddress = this.resolveInitialAddress('contract', 'VITE_DEADLOCK_ADDRESS', CONTRACT_STORAGE_KEY, DEFAULT_DEADLOCK_ADDRESS);

    // Zero fake handles — real on-chain ERC-7984 handles are loaded from official Zama Sepolia wrappers on connect
    this.tokenBalances = {
      cUSDT: { symbol: 'cUSDT', handle: '', decryptedBalance: null, isDecrypted: false },
      cUSDC: { symbol: 'cUSDC', handle: '', decryptedBalance: null, isDecrypted: false },
      cETH:  { symbol: 'cETH',  handle: '', decryptedBalance: null, isDecrypted: false },
      cZAMA: { symbol: 'cZAMA', handle: '', decryptedBalance: null, isDecrypted: false },
    };

    this.discovery.start();
    this.initAppKit();
  }

  private initAppKit(): void {
    if (typeof window === 'undefined' || this.appKit) return;
    try {
      const projectId = this.getWalletConnectProjectId();
      this.appKit = createAppKit({
        adapters: [new EthersAdapter()],
        networks: [sepolia],
        defaultNetwork: sepolia,
        projectId,
        metadata: {
          name: 'DEADLOCK',
          description: 'Confidential Buckshot Roulette on Zama FHEVM (Ethereum Sepolia)',
          url: window.location.origin,
          icons: [],
        },
        features: {
          analytics: false,
          email: false,
          socials: false,
        },
        themeMode: 'dark',
        themeVariables: {
          '--w3m-accent': '#e2a246',
          '--w3m-color-mix': '#14120e',
          '--w3m-color-mix-strength': 20,
          '--w3m-border-radius-master': '2px',
        },
      });

      this.appKit.subscribeProviders((state) => {
        const eip155 = state?.eip155 as RawEip1193WithEvents | undefined;
        if (eip155 && eip155 !== this.rawProvider) {
          void this.syncFromAppKitProvider(eip155);
        } else if (!eip155 && this.walletAddress) {
          void this.clearLocalSession();
        }
      });

      this.appKit.subscribeAccount((account) => {
        if (!account.isConnected && this.walletAddress) {
          void this.clearLocalSession();
        } else if (account.isConnected && account.address) {
          const prov = this.appKit?.getWalletProvider() as RawEip1193WithEvents | undefined;
          if (prov) {
            void this.syncFromAppKitProvider(prov);
          }
        }
      });
    } catch {
      // Fallback gracefully if AppKit cannot initialize in a restricted environment
    }
  }

  public async openWalletKitModal(): Promise<void> {
    if (this.appKit) {
      await this.appKit.open();
      return;
    }
    throw new Error('WalletConnect AppKit unavailable.');
  }

  private async syncFromAppKitProvider(raw: RawEip1193WithEvents): Promise<void> {
    try {
      this.rawProvider = raw;
      this.provider = new BrowserProvider(raw);
      const accounts = (await this.provider.send('eth_accounts', [])) as string[];
      if (!accounts || accounts.length === 0) return;

      this.signer = await this.provider.getSigner();
      this.walletAddress = await this.signer.getAddress();
      const net = await this.provider.getNetwork();
      this.chainId = Number(net.chainId);

      const walletInfo = this.appKit?.getWalletInfo();
      this.activeWalletName = walletInfo?.name || 'EVM Wallet';

      if (/^0x[a-fA-F0-9]{40}$/.test(this.contractAddress)) {
        this.contract = new Contract(this.contractAddress, DEADLOCK_ABI, this.signer);
      }
      this.attachProviderListeners(raw);
      await this.initRelayerSDK();
      await this.refreshConfidentialBalanceHandles();
      this.onAccountOrChainChanged?.();
    } catch {
      // ignore transient provider sync error
    }
  }

  private clearLocalSession(): void {
    this.rawProvider = null;
    this.provider = null;
    this.signer = null;
    this.walletAddress = null;
    this.chainId = null;
    this.contract = null;
    this.activeWalletName = 'Not Connected';
    for (const cfg of CONFIDENTIAL_TOKEN_LIST) {
      this.tokenBalances[cfg.symbol].handle = '';
      this.tokenBalances[cfg.symbol].isDecrypted = false;
      this.tokenBalances[cfg.symbol].decryptedBalance = null;
    }
    this.onAccountOrChainChanged?.();
  }

  public setOnAccountOrChainChanged(cb: () => void): void {
    this.onAccountOrChainChanged = cb;
  }

  private resolveInitialAddress(urlKey: string, envKey: string, storageKey: string, fallback: string): string {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get(urlKey);
      if (fromUrl && /^0x[a-fA-F0-9]{40}$/.test(fromUrl)) {
        localStorage.setItem(storageKey, fromUrl);
        return fromUrl;
      }
      const fromEnv = (import.meta as unknown as { env?: Record<string, string> }).env?.[envKey];
      if (fromEnv && /^0x[a-fA-F0-9]{40}$/.test(fromEnv)) return fromEnv;
      const fromStorage = localStorage.getItem(storageKey);
      if (fromStorage && /^0x[a-fA-F0-9]{40}$/.test(fromStorage)) return fromStorage;
    } catch {
      // ignore storage errors
    }
    return fallback;
  }

  public getWalletConnectProjectId(): string {
    try {
      const fromEnv = (import.meta as unknown as { env?: Record<string, string> }).env?.VITE_WALLETCONNECT_PROJECT_ID;
      if (fromEnv && fromEnv.trim().length >= 16) return fromEnv.trim();
      const fromStorage = localStorage.getItem(WC_PROJECT_ID_STORAGE_KEY);
      if (fromStorage && fromStorage.trim().length >= 16) return fromStorage.trim();
    } catch {
      // ignore
    }
    return DEFAULT_WC_PROJECT_ID;
  }

  public setContractAddress(addr: string): boolean {
    const clean = addr.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(clean)) return false;
    this.contractAddress = clean;
    try {
      localStorage.setItem(CONTRACT_STORAGE_KEY, clean);
    } catch {
      // ignore
    }
    if (this.signer) {
      this.contract = new Contract(this.contractAddress, DEADLOCK_ABI, this.signer);
    }
    return true;
  }

  public get isConnected(): boolean {
    return Boolean(this.signer && this.walletAddress);
  }

  public get isSepolia(): boolean {
    return this.chainId === SEPOLIA_CHAIN_ID;
  }

  public get isReady(): boolean {
    return Boolean(
      this.signer &&
        this.contract &&
        this.isSepolia &&
        /^0x[a-fA-F0-9]{40}$/.test(this.contractAddress)
    );
  }

  public getShortAddress(): string {
    if (!this.walletAddress) return 'CONNECT WALLET';
    return `${this.walletAddress.slice(0, 6)}...${this.walletAddress.slice(-4)}`;
  }

  public getNetworkLabel(): string {
    if (!this.isConnected) return 'DISCONNECTED';
    if (this.chainId === SEPOLIA_CHAIN_ID) return 'Ethereum Sepolia';
    if (this.chainId === 1) return 'Ethereum Mainnet';
    return `Chain ${this.chainId ?? '?'}`;
  }

  public async connectInjectedWallet(wallet: DiscoveredWallet): Promise<WalletConnectionSummary> {
    return this.connectWithRawProvider(wallet.provider as RawEip1193WithEvents, wallet.name);
  }

  public async connectWallet(): Promise<WalletConnectionSummary> {
    const discovered = this.discovery.refresh();
    if (discovered.length > 0) {
      return this.connectInjectedWallet(discovered[0]);
    }
    if (window.ethereum) {
      return this.connectWithRawProvider(window.ethereum as unknown as RawEip1193WithEvents, 'Browser EVM Wallet');
    }
    throw new Error('No injected browser wallet found. Use Reown AppKit / WalletConnect.');
  }

  private async connectWithRawProvider(
    raw: RawEip1193WithEvents,
    walletName: string
  ): Promise<WalletConnectionSummary> {
    this.rawProvider = raw;
    this.activeWalletName = walletName;

    this.provider = new BrowserProvider(raw);
    await this.provider.send('eth_requestAccounts', []);

    const net = await this.provider.getNetwork();
    this.chainId = Number(net.chainId);

    if (this.chainId !== SEPOLIA_CHAIN_ID) {
      try {
        await this.switchToSepolia();
      } catch {
        // User can switch via UI
      }
    }

    this.provider = new BrowserProvider(raw);
    this.signer = await this.provider.getSigner();
    this.walletAddress = await this.signer.getAddress();
    const updatedNet = await this.provider.getNetwork();
    this.chainId = Number(updatedNet.chainId);

    if (/^0x[a-fA-F0-9]{40}$/.test(this.contractAddress)) {
      this.contract = new Contract(this.contractAddress, DEADLOCK_ABI, this.signer);
    }
    this.attachProviderListeners(raw);

    const relayerReady = await this.initRelayerSDK();
    await this.refreshConfidentialBalanceHandles();
    this.onAccountOrChainChanged?.();

    return {
      address: this.walletAddress,
      chainId: this.chainId,
      walletName: this.activeWalletName,
      isSepolia: this.isSepolia,
      relayerReady,
    };
  }

  private attachProviderListeners(raw: RawEip1193WithEvents): void {
    if (!raw.on) return;
    raw.on('accountsChanged', async (accounts: unknown) => {
      const list = Array.isArray(accounts) ? accounts : [];
      if (list.length === 0) {
        this.clearLocalSession();
      } else if (this.rawProvider) {
        this.provider = new BrowserProvider(this.rawProvider);
        this.signer = await this.provider.getSigner();
        this.walletAddress = await this.signer.getAddress();
        if (/^0x[a-fA-F0-9]{40}$/.test(this.contractAddress)) {
          this.contract = new Contract(this.contractAddress, DEADLOCK_ABI, this.signer);
        }
        await this.refreshConfidentialBalanceHandles();
        this.onAccountOrChainChanged?.();
      }
    });
    raw.on('chainChanged', async (chainHex: unknown) => {
      if (typeof chainHex === 'string') {
        this.chainId = parseInt(chainHex, 16);
      } else if (typeof chainHex === 'number') {
        this.chainId = chainHex;
      }
      if (this.rawProvider && this.walletAddress) {
        this.provider = new BrowserProvider(this.rawProvider);
        this.signer = await this.provider.getSigner();
        if (/^0x[a-fA-F0-9]{40}$/.test(this.contractAddress)) {
          this.contract = new Contract(this.contractAddress, DEADLOCK_ABI, this.signer);
        }
        await this.refreshConfidentialBalanceHandles();
      }
      this.onAccountOrChainChanged?.();
    });
  }

  public async switchToSepolia(): Promise<boolean> {
    if (!this.rawProvider) throw new Error('Connect a wallet first.');
    try {
      await this.rawProvider.request({
        method: 'wallet_switchEthereumChain',
        params: [{ chainId: SEPOLIA_CHAIN_HEX }],
      });
    } catch (err: unknown) {
      const code = (err as { code?: number })?.code;
      if (code === 4902) {
        await this.rawProvider.request({
          method: 'wallet_addEthereumChain',
          params: [
            {
              chainId: SEPOLIA_CHAIN_HEX,
              chainName: 'Ethereum Sepolia',
              nativeCurrency: { name: 'Sepolia Ether', symbol: 'ETH', decimals: 18 },
              rpcUrls: ['https://ethereum-sepolia-rpc.publicnode.com'],
              blockExplorerUrls: ['https://sepolia.etherscan.io'],
            },
          ],
        });
      } else {
        throw new Error('Switch your wallet network to Ethereum Sepolia (Chain ID 11155111).');
      }
    }
    this.provider = new BrowserProvider(this.rawProvider);
    const net = await this.provider.getNetwork();
    this.chainId = Number(net.chainId);
    if (this.walletAddress) {
      this.signer = await this.provider.getSigner();
      if (/^0x[a-fA-F0-9]{40}$/.test(this.contractAddress)) {
        this.contract = new Contract(this.contractAddress, DEADLOCK_ABI, this.signer);
      }
      await this.refreshConfidentialBalanceHandles();
    }
    this.onAccountOrChainChanged?.();
    return this.isSepolia;
  }

  public async disconnect(): Promise<void> {
    try {
      await this.appKit?.disconnect();
    } catch {
      // ignore
    }
    this.clearLocalSession();
  }

  public async initRelayerSDK(): Promise<boolean> {
    if (this.relayer) return true;
    try {
      if (window.relayerSDK?.initSDK && window.relayerSDK?.createInstance) {
        await window.relayerSDK.initSDK();
        this.relayer = await window.relayerSDK.createInstance(window.relayerSDK.SepoliaConfig);
        return true;
      }
    } catch {
      // Relayer SDK unavailable offline
    }
    return false;
  }

  /**
   * Reads real on-chain ERC-7984 euint64 balance handles from Zama's official Sepolia wrapper contracts.
   */
  public async refreshConfidentialBalanceHandles(): Promise<void> {
    if (!this.provider || !this.walletAddress || !this.isSepolia) return;
    await Promise.all(
      CONFIDENTIAL_TOKEN_LIST.map(async (cfg) => {
        try {
          const wrapper = new Contract(cfg.wrapperAddress, ERC7984_WRAPPER_ABI, this.provider);
          const h = String(await wrapper.confidentialBalanceOf(this.walletAddress));
          this.tokenBalances[cfg.symbol].handle = h && h !== ZERO_BYTES32 ? h : '';
        } catch {
          this.tokenBalances[cfg.symbol].handle = '';
        }
      })
    );
  }

  /**
   * Real EIP-712 holder-only balance decryption across Zama's official Sepolia ERC-7984 wrappers.
   */
  public async decryptConfidentialBalances(): Promise<Record<ConfidentialTokenSymbol, TokenBalanceEntry>> {
    if (!this.signer || !this.walletAddress || !this.isSepolia) {
      throw new Error('Connect your wallet on Ethereum Sepolia (11155111) first.');
    }
    await this.refreshConfidentialBalanceHandles();

    const activeItems = CONFIDENTIAL_TOKEN_LIST
      .filter((cfg) => Boolean(this.tokenBalances[cfg.symbol].handle))
      .map((cfg) => ({
        cfg,
        handle: this.tokenBalances[cfg.symbol].handle,
        contractAddress: cfg.wrapperAddress,
      }));

    if (activeItems.length === 0) {
      for (const cfg of CONFIDENTIAL_TOKEN_LIST) {
        this.tokenBalances[cfg.symbol].decryptedBalance = 0;
        this.tokenBalances[cfg.symbol].isDecrypted = true;
      }
      return this.tokenBalances;
    }

    if (!this.relayer?.generateKeypair || !this.relayer?.createEIP712 || !this.relayer?.userDecrypt) {
      throw new Error('Zama Relayer SDK not loaded for EIP-712 userDecrypt.');
    }

    const contractAddrs = Array.from(new Set(activeItems.map((i) => i.contractAddress)));
    const kp = this.relayer.generateKeypair();
    const startTs = Math.floor(Date.now() / 1000).toString();
    const durationDays = '1';
    const eip712 = this.relayer.createEIP712(kp.publicKey, contractAddrs, startTs, durationDays);
    const typesWithoutDomain = { ...eip712.types };
    delete (typesWithoutDomain as Record<string, unknown>).EIP712Domain;
    const sig = await this.signer.signTypedData(
      eip712.domain as import('ethers').TypedDataDomain,
      typesWithoutDomain as Record<string, import('ethers').TypedDataField[]>,
      eip712.message
    );
    const decrypted = await this.relayer.userDecrypt(
      activeItems.map((i) => ({ handle: i.handle, contractAddress: i.contractAddress })),
      kp.privateKey,
      kp.publicKey,
      sig.replace(/^0x/, ''),
      contractAddrs,
      this.walletAddress,
      startTs,
      durationDays
    );

    for (const cfg of CONFIDENTIAL_TOKEN_LIST) {
      const entry = this.tokenBalances[cfg.symbol];
      if (!entry.handle) {
        entry.decryptedBalance = 0;
        entry.isDecrypted = true;
      } else {
        const raw = decrypted[entry.handle];
        entry.decryptedBalance = raw !== undefined ? Number(BigInt(raw)) / 10 ** cfg.decimals : 0;
        entry.isDecrypted = true;
      }
    }
    return this.tokenBalances;
  }

  /**
   * Real on-chain Zama Sepolia Testnet Faucet:
   * 1. Calls official Zama public testnet mint(wallet, amount) on underlying ERC-20
   * 2. Approves official Zama ERC-7984 Confidential Wrapper
   * 3. Calls wrapper.wrap(wallet, amount) to shield into real encrypted euint64 balance!
   */
  public async claimConfidentialFaucet(
    symbol: ConfidentialTokenSymbol,
    onStep?: (step: string) => void
  ): Promise<{ handle: string; txHash: string }> {
    const cfg = CONFIDENTIAL_TOKENS[symbol];
    if (!this.signer || !this.walletAddress || !this.isSepolia) {
      throw new Error('Connect your wallet on Ethereum Sepolia (11155111) first.');
    }

    const underlying = new Contract(cfg.underlyingAddress, ERC20_MINTABLE_ABI, this.signer);
    const wrapper = new Contract(cfg.wrapperAddress, ERC7984_WRAPPER_ABI, this.signer);
    const amountRaw = parseUnits(String(cfg.faucetAmount), cfg.underlyingDecimals);

    onStep?.('1/3 Minting...');
    const mintTx = await underlying.mint(this.walletAddress, amountRaw);
    await mintTx.wait();

    onStep?.('2/3 Approving...');
    const currentAllowance: bigint = await underlying.allowance(this.walletAddress, cfg.wrapperAddress);
    if (currentAllowance < amountRaw) {
      const appTx = await underlying.approve(cfg.wrapperAddress, amountRaw);
      await appTx.wait();
    }

    onStep?.('3/3 Shielding...');
    const wrapTx = await wrapper.wrap(this.walletAddress, amountRaw);
    const wrapReceipt = await wrapTx.wait();

    await this.refreshConfidentialBalanceHandles();
    return { handle: this.tokenBalances[symbol].handle, txHash: wrapReceipt.hash };
  }

  // ==================== DEADLOCK.SOL LIVE ON-CHAIN METHODS ====================

  public async getGameStateOnChain(gameId: number): Promise<OnChainGameState> {
    if (!this.contract) throw new Error('Connect wallet to Ethereum Sepolia first.');
    const s = await this.contract.getGameState(gameId);
    return {
      player: String(s[0]),
      phase: Number(s[1]),
      pendingAction: Number(s[2]),
      round: Number(s[3]),
      playerHP: Number(s[4]),
      dealerHP: Number(s[5]),
      maxHP: Number(s[6]),
      chamberSize: Number(s[7]),
      cursor: Number(s[8]),
      liveRemaining: Number(s[9]),
      blankRemaining: Number(s[10]),
      damageMultiplier: Number(s[11]),
      dealerHandcuffed: Boolean(s[12]),
      playerItems: Array.from(s[13]).map(Number),
      dealerItems: Array.from(s[14]).map(Number),
      pendingHandle: String(s[15]),
      revealedMask: Number(s[16]),
      revealedLiveMask: Number(s[17]),
    };
  }

  public async getChamberHandlesOnChain(gameId: number): Promise<string[]> {
    if (!this.contract) throw new Error('Contract not connected.');
    return Array.from(await this.contract.getChamberHandles(gameId)).map(String);
  }

  public async startGameOnChain(onStatus?: (msg: string) => void): Promise<{
    gameId: number;
    txHash: string;
    handles: string[];
    liveCount: number;
    blankCount: number;
    state: OnChainGameState;
  }> {
    if (!this.contract) throw new Error('Connect wallet to Ethereum Sepolia first.');
    onStatus?.('SIGN startGame() IN WALLET');
    const tx = await this.contract.startGame();
    onStatus?.('SEPOLIA: BUTTERFLY SHUFFLE...');
    const receipt = await tx.wait();
    let gameId = 1;
    let liveCount = 2;
    let blankCount = 2;

    for (const log of receipt.logs ?? []) {
      try {
        const parsed = this.iface.parseLog({ topics: [...log.topics], data: log.data });
        if (parsed?.name === 'GameStarted') gameId = Number(parsed.args.gameId);
        if (parsed?.name === 'MagazineLoaded') {
          liveCount = Number(parsed.args.liveCount);
          blankCount = Number(parsed.args.blankCount);
        }
      } catch {
        // ignore unrelated logs
      }
    }
    const handles = await this.getChamberHandlesOnChain(gameId);
    const state = await this.getGameStateOnChain(gameId);
    return { gameId, txHash: receipt.hash, handles, liveCount, blankCount, state };
  }

  public async startNextRoundOnChain(gameId: number, onStatus?: (msg: string) => void): Promise<{
    txHash: string;
    handles: string[];
    state: OnChainGameState;
  }> {
    if (!this.contract) throw new Error('Contract not connected.');
    onStatus?.('SIGN startNextRound()...');
    const tx = await this.contract.startNextRound(gameId);
    onStatus?.('SEPOLIA: NEXT ROUND SHUFFLE...');
    const receipt = await tx.wait();
    const handles = await this.getChamberHandlesOnChain(gameId);
    const state = await this.getGameStateOnChain(gameId);
    return { txHash: receipt.hash, handles, state };
  }

  public async quickMatchPvPOnChain(onStatus?: (msg: string) => void): Promise<{
    gameId: number;
    joinedExisting: boolean;
    txHash: string;
  }> {
    if (!this.contract) throw new Error('Contract not connected.');
    onStatus?.('SIGN quickMatchPvP()...');
    const tx = await this.contract.quickMatchPvP();
    onStatus?.('SEPOLIA: MATCHING TABLE...');
    const receipt = await tx.wait();
    let gameId = 0;
    let joinedExisting = false;
    for (const log of receipt.logs ?? []) {
      try {
        const parsed = this.iface.parseLog({ topics: [...log.topics], data: log.data });
        if (parsed?.name === 'PvPMatched') {
          gameId = Number(parsed.args.gameId);
          joinedExisting = true;
        } else if (parsed?.name === 'PvPLobbyCreated' && !joinedExisting) {
          gameId = Number(parsed.args.gameId);
        }
      } catch {
        // ignore
      }
    }
    return { gameId, joinedExisting, txHash: receipt.hash };
  }

  public async createPvPGameOnChain(onStatus?: (msg: string) => void): Promise<{ gameId: number; txHash: string }> {
    if (!this.contract) throw new Error('Contract not connected.');
    onStatus?.('SIGN createPvPGame()...');
    const tx = await this.contract.createPvPGame();
    onStatus?.('SEPOLIA: OPENING TABLE...');
    const receipt = await tx.wait();
    let gameId = 0;
    for (const log of receipt.logs ?? []) {
      try {
        const parsed = this.iface.parseLog({ topics: [...log.topics], data: log.data });
        if (parsed?.name === 'PvPLobbyCreated') gameId = Number(parsed.args.gameId);
      } catch {
        // ignore
      }
    }
    return { gameId, txHash: receipt.hash };
  }

  public async joinPvPGameOnChain(gameId: number, onStatus?: (msg: string) => void): Promise<{ txHash: string; handles: string[]; state: OnChainGameState }> {
    if (!this.contract) throw new Error('Contract not connected.');
    onStatus?.('SIGN joinPvPGame()...');
    const tx = await this.contract.joinPvPGame(gameId);
    onStatus?.('SEPOLIA: JOINING TABLE...');
    const receipt = await tx.wait();
    const handles = await this.getChamberHandlesOnChain(gameId);
    const state = await this.getGameStateOnChain(gameId);
    return { txHash: receipt.hash, handles, state };
  }

  public async cancelPvPLobbyOnChain(gameId: number): Promise<string> {
    if (!this.contract) throw new Error('Contract not connected.');
    const tx = await this.contract.cancelPvPLobby(gameId);
    const receipt = await tx.wait();
    return receipt.hash;
  }

  public async getOpenLobbiesOnChain(): Promise<number[]> {
    if (!this.contract) return [];
    try {
      const ids: bigint[] = await this.contract.getOpenLobbies();
      return ids.map(Number);
    } catch {
      return [];
    }
  }

  public async useSimpleItemOnChain(
    gameId: number,
    method: 'useHandsaw' | 'useHandcuffs' | 'useMedkit',
    slot: number,
    onStatus?: (msg: string) => void
  ): Promise<{ txHash: string; state: OnChainGameState }> {
    if (!this.contract) throw new Error('Contract not connected.');
    onStatus?.(`SIGN ${method}()...`);
    const tx = await this.contract[method](gameId, slot);
    onStatus?.(`SEPOLIA: CONFIRMING ${method}...`);
    const receipt = await tx.wait();
    const state = await this.getGameStateOnChain(gameId);
    return { txHash: receipt.hash, state };
  }

  public async privatePeekOnChain(
    gameId: number,
    slot: number,
    onStatus?: (msg: string) => void
  ): Promise<{ handle: string; isLive: boolean; txHash: string }> {
    if (!this.contract || !this.signer || !this.walletAddress) {
      throw new Error('Wallet or contract not connected.');
    }
    onStatus?.('SIGN useMagnifyingGlass()...');
    const tx = await this.contract.useMagnifyingGlass(gameId, slot);
    onStatus?.('SEPOLIA: GRANTING FHE.allow...');
    const receipt = await tx.wait();
    let handle = '';
    for (const log of receipt.logs ?? []) {
      try {
        const parsed = this.iface.parseLog({ topics: [...log.topics], data: log.data });
        if (parsed?.name === 'PrivatePeekGranted') handle = String(parsed.args.shellHandle);
      } catch {
        // ignore
      }
    }
    if (!handle) throw new Error('PrivatePeekGranted event not found in receipt.');

    if (this.relayer?.generateKeypair && this.relayer?.createEIP712 && this.relayer?.userDecrypt) {
      onStatus?.('SIGN EIP-712 PRIVATE PEEK...');
      const kp = this.relayer.generateKeypair();
      const startTs = Math.floor(Date.now() / 1000).toString();
      const durationDays = '1';
      const eip712 = this.relayer.createEIP712(kp.publicKey, [this.contractAddress], startTs, durationDays);
      const typesWithoutDomain = { ...eip712.types };
      delete (typesWithoutDomain as Record<string, unknown>).EIP712Domain;
      const sig = await this.signer.signTypedData(
        eip712.domain as import('ethers').TypedDataDomain,
        typesWithoutDomain as Record<string, import('ethers').TypedDataField[]>,
        eip712.message
      );
      onStatus?.('ZAMA KMS: USER DECRYPTING...');
      const decrypted = await this.relayer.userDecrypt(
        [{ handle, contractAddress: this.contractAddress }],
        kp.privateKey,
        kp.publicKey,
        sig.replace(/^0x/, ''),
        [this.contractAddress],
        this.walletAddress,
        startTs,
        durationDays
      );
      const raw = decrypted[handle];
      return { handle, isLive: Boolean(raw && raw !== '0' && raw !== 0n), txHash: receipt.hash };
    }
    throw new Error('Zama Relayer SDK not loaded for EIP-712 userDecrypt.');
  }

  public async requestRevealAndResolve(
    gameId: number,
    methodName: 'shootDealer' | 'shootSelf' | 'useSoda' | 'triggerDealerTurn',
    slot?: number,
    onStatus?: (msg: string) => void
  ): Promise<{
    isLive: boolean;
    handle: string;
    proofHash: string;
    requestTxHash: string;
    resolveTxHash: string;
    state: OnChainGameState;
    handles: string[];
  }> {
    if (!this.contract) throw new Error('Contract not connected.');
    onStatus?.(`SIGN ${methodName}()...`);
    const tx = slot !== undefined ? await this.contract[methodName](gameId, slot) : await this.contract[methodName](gameId);
    onStatus?.('SEPOLIA: REQUESTING REVEAL...');
    const receipt = await tx.wait();

    let handle = '';
    for (const log of receipt.logs ?? []) {
      try {
        const parsed = this.iface.parseLog({ topics: [...log.topics], data: log.data });
        if (parsed?.name === 'RevealRequested') handle = String(parsed.args.shellHandle);
      } catch {
        // ignore
      }
    }
    if (!handle) {
      const st = await this.getGameStateOnChain(gameId);
      handle = st.pendingHandle;
    }
    if (!handle) throw new Error('RevealRequested event not found.');
    if (!this.relayer?.publicDecrypt) throw new Error('Zama Relayer SDK publicDecrypt unavailable.');

    onStatus?.('ZAMA KMS: PUBLIC DECRYPT...');
    const dec = await this.relayer.publicDecrypt([handle]);
    const val = dec.clearValues?.[handle];
    const isLive = Boolean(val && val !== '0' && val !== 0n);
    const abiEncodedCleartexts = dec.abiEncodedClearValues ?? '0x';
    const decryptionProof = dec.decryptionProof ?? '0x';

    onStatus?.('SIGN resolveAction() PROOF...');
    const resolveTx = await this.contract.resolveAction(gameId, isLive, abiEncodedCleartexts, decryptionProof);
    onStatus?.('SEPOLIA: FHE.checkSignatures...');
    const resolveReceipt = await resolveTx.wait();

    const state = await this.getGameStateOnChain(gameId);
    const handles = await this.getChamberHandlesOnChain(gameId);

    return {
      isLive,
      handle,
      proofHash: decryptionProof.slice(0, 34),
      requestTxHash: receipt.hash,
      resolveTxHash: resolveReceipt.hash,
      state,
      handles,
    };
  }
}
