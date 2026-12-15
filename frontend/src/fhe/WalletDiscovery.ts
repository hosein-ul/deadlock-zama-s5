import type { Eip1193Provider } from 'ethers';

export interface DiscoveredWallet {
  id: string;
  name: string;
  rdns: string;
  icon?: string;
  provider: Eip1193Provider;
  source: 'EIP6963' | 'INJECTED' | 'WALLETCONNECT';
}

interface EIP6963ProviderInfo {
  uuid: string;
  name: string;
  icon: string;
  rdns: string;
}

interface EIP6963ProviderDetail {
  info: EIP6963ProviderInfo;
  provider: Eip1193Provider;
}

interface EIP6963AnnounceEvent extends Event {
  detail: EIP6963ProviderDetail;
}

export interface MobileWalletDeepLink {
  name: string;
  shortTag: string;
  buildUrl: (wcUri: string) => string;
}

export const MOBILE_WALLET_DEEPLINKS: MobileWalletDeepLink[] = [
  {
    name: 'MetaMask',
    shortTag: 'MM',
    buildUrl: (uri) => `https://metamask.app.link/wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    name: 'Rabby',
    shortTag: 'RB',
    buildUrl: (uri) => `rabby://wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    name: 'Coinbase',
    shortTag: 'CB',
    buildUrl: (uri) => `https://go.cb-w.com/wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    name: 'Trust',
    shortTag: 'TW',
    buildUrl: (uri) => `https://link.trustwallet.com/wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    name: 'Phantom',
    shortTag: 'PH',
    buildUrl: (uri) => `https://phantom.app/ul/wc?uri=${encodeURIComponent(uri)}`,
  },
  {
    name: 'OKX',
    shortTag: 'OKX',
    buildUrl: (uri) => `okx://wallet/dapp/details?dappUrl=${encodeURIComponent(uri)}`,
  },
];

/**
 * Universal EVM wallet discovery combining EIP-6963 multi-injected provider discovery
 * with legacy window.ethereum fallback and WalletConnect v2 session support.
 */
export class WalletDiscovery {
  private wallets = new Map<string, DiscoveredWallet>();
  private listeners = new Set<(wallets: DiscoveredWallet[]) => void>();
  private initialized = false;

  public start(): void {
    if (this.initialized || typeof window === 'undefined') return;
    this.initialized = true;

    window.addEventListener('eip6963:announceProvider', (event: Event) => {
      const ev = event as EIP6963AnnounceEvent;
      if (!ev.detail?.provider || !ev.detail?.info) return;
      const key = ev.detail.info.rdns || ev.detail.info.uuid || ev.detail.info.name;
      this.wallets.set(key, {
        id: key,
        name: ev.detail.info.name,
        rdns: ev.detail.info.rdns || key,
        icon: ev.detail.info.icon,
        provider: ev.detail.provider,
        source: 'EIP6963',
      });
      this.emit();
    });

    window.dispatchEvent(new Event('eip6963:requestProvider'));

    // Also inspect legacy window.ethereum after a brief tick if not already announced via EIP-6963
    window.setTimeout(() => {
      this.scanLegacyInjected();
    }, 120);
  }

  public refresh(): DiscoveredWallet[] {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('eip6963:requestProvider'));
      this.scanLegacyInjected();
    }
    return this.getWallets();
  }

  private scanLegacyInjected(): void {
    const win = window as unknown as {
      ethereum?: Eip1193Provider & {
        isMetaMask?: boolean;
        isRabby?: boolean;
        isCoinbaseWallet?: boolean;
        isTrust?: boolean;
        isPhantom?: boolean;
        isBraveWallet?: boolean;
        isOkxWallet?: boolean;
        providers?: (Eip1193Provider & Record<string, unknown>)[];
      };
    };

    if (!win.ethereum) return;

    const candidates = Array.isArray(win.ethereum.providers) && win.ethereum.providers.length > 0
      ? win.ethereum.providers
      : [win.ethereum];

    for (const p of candidates) {
      const flags = p as unknown as Record<string, unknown>;
      const detected = this.inferLegacyWalletMeta(flags);
      const alreadyPresent = Array.from(this.wallets.values()).some(
        (w) => w.provider === p || w.name.toLowerCase() === detected.name.toLowerCase()
      );
      if (!alreadyPresent) {
        this.wallets.set(detected.id, {
          id: detected.id,
          name: detected.name,
          rdns: detected.rdns,
          provider: p,
          source: 'INJECTED',
        });
      }
    }
    this.emit();
  }

  private inferLegacyWalletMeta(flags: Record<string, unknown>): { id: string; name: string; rdns: string } {
    if (flags.isRabby) return { id: 'legacy-rabby', name: 'Rabby Wallet', rdns: 'io.rabby' };
    if (flags.isCoinbaseWallet) return { id: 'legacy-coinbase', name: 'Coinbase Wallet', rdns: 'com.coinbase.wallet' };
    if (flags.isTrust) return { id: 'legacy-trust', name: 'Trust Wallet', rdns: 'com.trustwallet.app' };
    if (flags.isPhantom) return { id: 'legacy-phantom', name: 'Phantom EVM', rdns: 'app.phantom' };
    if (flags.isBraveWallet) return { id: 'legacy-brave', name: 'Brave Wallet', rdns: 'com.brave.wallet' };
    if (flags.isOkxWallet) return { id: 'legacy-okx', name: 'OKX Wallet', rdns: 'com.okex.wallet' };
    if (flags.isMetaMask) return { id: 'legacy-metamask', name: 'MetaMask', rdns: 'io.metamask' };
    return { id: 'legacy-injected', name: 'Browser EVM Wallet', rdns: 'evm.injected' };
  }

  public getWallets(): DiscoveredWallet[] {
    return Array.from(this.wallets.values());
  }

  public subscribe(fn: (wallets: DiscoveredWallet[]) => void): () => void {
    this.listeners.add(fn);
    fn(this.getWallets());
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    const list = this.getWallets();
    this.listeners.forEach((fn) => fn(list));
  }
}
