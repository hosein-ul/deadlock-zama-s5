import QRCode from 'qrcode';
import { SoundEngine } from '../audio/SoundEngine';
import { HitResult, Renderer25D } from '../engine/Renderer25D';
import {
  CONFIDENTIAL_TOKEN_LIST,
  CONFIDENTIAL_TOKENS,
  ConfidentialTokenSymbol,
  formatTokenAmount,
  ZAMA_PIXEL_BADGE,
} from '../fhe/ConfidentialTokens';
import { DiscoveredWallet, MOBILE_WALLET_DEEPLINKS } from '../fhe/WalletDiscovery';
import { OnChainGameState } from '../fhe/SepoliaFHEClient';
import { ZamaFHEEngine } from '../fhe/ZamaFHEEngine';
import {
  OpenTableEntry,
  PvPActionPayload,
  PvPMatchStartPayload,
  PvPMultiplayerEngine,
} from '../multiplayer/PvPMultiplayerEngine';
import { EncryptedShell, GamePhase, ITEM_METADATA, ItemType, ROUND_CONFIGS } from '../types';

import titleBgUrl from '../assets/title_screen_bg.jpg';
import magIconUrl from '../assets/magnifying_glass.png';
import sodaIconUrl from '../assets/soda.png';
import sawIconUrl from '../assets/handsaw.png';
import cuffsIconUrl from '../assets/handcuffs.png';
import medIconUrl from '../assets/medkit.png';
import shellLiveUrl from '../assets/shell_live.png';
import shellBlankUrl from '../assets/shell_blank.png';

const ALL_ITEMS: ItemType[] = ['MAGNIFYING_GLASS', 'SODA', 'HANDSAW', 'HANDCUFFS', 'MEDKIT'];
const CONTRACT_ITEM_MAP: Record<number, ItemType | null> = {
  0: null,
  1: 'MAGNIFYING_GLASS',
  2: 'SODA',
  3: 'HANDSAW',
  4: 'HANDCUFFS',
  5: 'MEDKIT',
};

export class GameController {
  private renderer: Renderer25D;
  private sound: SoundEngine;
  private fhe: ZamaFHEEngine;

  private pvp = new PvPMultiplayerEngine();
  private gameMode: 'SOLO' | 'PVP' = 'SOLO';
  private opponentName = 'DEALER';
  private phase: GamePhase = 'WAIVER';
  private playerName = 'AGENT_01';
  private roundIndex = 0;
  private playerHP = 2;
  private dealerHP = 2;
  private maxHP = 2;
  private dealerCuffed = false;
  private playerCuffed = false;
  private hovered: HitResult | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  // DOM refs
  private elCrosshair = document.getElementById('crosshair')!;
  private elTopBar = document.getElementById('top-bar')!;
  private elHudRound = document.getElementById('hud-round')!;
  private elHudPhase = document.getElementById('hud-phase')!;
  private elHudNetwork = document.getElementById('hud-network')!;
  private elPrompt = document.getElementById('diegetic-prompt')!;
  private elPromptTitle = document.getElementById('prompt-title')!;
  private elPromptSub = document.getElementById('prompt-sub')!;
  private elAimBar = document.getElementById('aim-bar')!;
  private elShellBanner = document.getElementById('shell-banner')!;
  private elShellCounts = document.getElementById('shell-banner-counts')!;
  private elPeekToast = document.getElementById('peek-toast')!;
  private elPeekValue = document.getElementById('peek-value')!;
  private elPeekHandle = document.getElementById('peek-handle')!;
  private elWaiver = document.getElementById('waiver-overlay')!;
  private elNameInput = document.getElementById('player-name-input') as HTMLInputElement;
  private elAuditModal = document.getElementById('audit-modal')!;
  private elAuditRows = document.getElementById('audit-chamber-rows')!;
  private elAuditLogs = document.getElementById('audit-log-list')!;
  private elAuditMeta = document.getElementById('audit-meta')!;
  private elEndModal = document.getElementById('end-modal')!;
  private elEndKicker = document.getElementById('end-kicker')!;
  private elEndTitle = document.getElementById('end-title')!;
  private elEndDesc = document.getElementById('end-desc')!;
  private elEndPrimary = document.getElementById('btn-end-primary')!;
  private elLandingHub = document.getElementById('landing-hub')!;
  private elHowtoModal = document.getElementById('howto-modal')!;
  private elHowItWorksModal = document.getElementById('howitworks-modal')!;
  private howtoStep = 0;
  private elHubCallsign = document.getElementById('hub-callsign-input') as HTMLInputElement;
  private elHudModeBadge = document.getElementById('hud-mode-badge')!;
  private elAimTargetLabel = document.getElementById('aim-target-label')!;
  private elAimTargetDesc = document.getElementById('aim-target-desc')!;
  private elPvpOverlay = document.getElementById('pvp-lobby-overlay')!;
  private elPvpBrowse = document.getElementById('pvp-browse-view')!;
  private elPvpWaiting = document.getElementById('pvp-waiting-view')!;
  private elPvpTablesList = document.getElementById('pvp-tables-list')!;
  private elPvpTablesCount = document.getElementById('pvp-tables-count')!;
  private elPvpCodeInput = document.getElementById('pvp-code-input') as HTMLInputElement;
  private elPvpWaitingCode = document.getElementById('pvp-waiting-code')!;
  private elWalletModal = document.getElementById('wallet-modal')!;
  private crtTxStatus: string | undefined = undefined;
  private activeWcUri = '';
  private activeOnChainPvPId: number | null = null;

  constructor() {
    const mount = document.getElementById('webgl-mount')!;
    this.renderer = new Renderer25D(mount);
    this.sound = new SoundEngine();
    this.fhe = new ZamaFHEEngine();

    this.hydrateHubAssets();
    this.bindUI();
    this.bindWalletAndTokens();
    this.bindPvP();
    this.bindInput();
    this.exposeDebugHooks();
    this.syncCRT();
    this.checkInviteUrlParam();
  }

  private setPhase(phase: GamePhase): void {
    this.phase = phase;
    this.renderer.setPhase(phase);
    if (phase !== 'PLAYER_TURN' && phase !== 'PLAYER_AIMING') {
      this.clearHover();
    } else {
      this.updateHover(this.lastPointerX, this.lastPointerY);
    }
  }

  private bindUI(): void {
    const syncNetworkUI = (mode: 'SIM' | 'SEPOLIA') => {
      this.fhe.setMode(mode);
      this.elHudNetwork.textContent = mode === 'SIM' ? 'FHEVM LOCAL SIM' : 'SEPOLIA FHEVM';
      document.getElementById('btn-mode-sim')?.classList.toggle('active', mode === 'SIM');
      document.getElementById('btn-mode-sepolia')?.classList.toggle('active', mode === 'SEPOLIA');
      document.getElementById('hub-net-sim')?.classList.toggle('active', mode === 'SIM');
      document.getElementById('hub-net-sepolia')?.classList.toggle('active', mode === 'SEPOLIA');
    };

    document.getElementById('hub-net-sim')?.addEventListener('click', () => syncNetworkUI('SIM'));
    document.getElementById('hub-net-sepolia')?.addEventListener('click', () => syncNetworkUI('SEPOLIA'));
    document.getElementById('hub-btn-audit')?.addEventListener('click', () => this.openAuditModal());
    const HOWTO_META = [
      { kicker: 'STEP 01 / 04 · THE PHILOSOPHY', title: 'WHAT IS DEADLOCK?' },
      { kicker: 'STEP 02 / 04 · THE CHAMBER', title: 'LIVE VS BLANK SHELLS' },
      { kicker: 'STEP 03 / 04 · TABLETOP TOOLS', title: 'FIVE TACTICAL ITEMS' },
      { kicker: 'STEP 04 / 04 · GAME MODES', title: 'SOLO OR 1v1 MULTIPLAYER' },
    ];
    const renderHowtoStep = (step: number) => {
      this.howtoStep = Math.max(0, Math.min(3, step));
      const slides = document.querySelectorAll<HTMLElement>('.onboard-slide');
      slides.forEach((s) => s.classList.toggle('hidden', Number(s.dataset.step) !== this.howtoStep));
      const dots = document.querySelectorAll<HTMLButtonElement>('.onboard-dot');
      dots.forEach((d) => d.classList.toggle('active', Number(d.dataset.dot) === this.howtoStep));
      const kickerEl = document.getElementById('howto-step-kicker');
      const titleEl = document.getElementById('howto-step-title');
      if (kickerEl) kickerEl.textContent = HOWTO_META[this.howtoStep].kicker;
      if (titleEl) titleEl.textContent = HOWTO_META[this.howtoStep].title;
      const prevBtn = document.getElementById('btn-howto-prev') as HTMLButtonElement | null;
      const nextBtn = document.getElementById('btn-howto-next') as HTMLButtonElement | null;
      if (prevBtn) prevBtn.disabled = this.howtoStep === 0;
      if (nextBtn) nextBtn.textContent = this.howtoStep === 3 ? 'GOT IT — READY' : 'NEXT STEP';
    };

    document.getElementById('btn-open-howto')?.addEventListener('click', () => {
      renderHowtoStep(0);
      this.elHowtoModal.classList.remove('hidden');
    });
    document.getElementById('btn-close-howto')?.addEventListener('click', () => {
      this.elHowtoModal.classList.add('hidden');
    });
    document.getElementById('btn-howto-prev')?.addEventListener('click', () => renderHowtoStep(this.howtoStep - 1));
    document.getElementById('btn-howto-next')?.addEventListener('click', () => {
      if (this.howtoStep >= 3) this.elHowtoModal.classList.add('hidden');
      else renderHowtoStep(this.howtoStep + 1);
    });
    document.querySelectorAll<HTMLButtonElement>('.onboard-dot').forEach((d) => {
      d.addEventListener('click', () => renderHowtoStep(Number(d.dataset.dot || 0)));
    });

    const openHowItWorks = () => {
      const input = document.getElementById('input-sepolia-contract') as HTMLInputElement | null;
      if (input && this.fhe.sepolia.contractAddress) input.value = this.fhe.sepolia.contractAddress;
      this.elHowItWorksModal.classList.remove('hidden');
    };
    document.getElementById('btn-open-howitworks')?.addEventListener('click', openHowItWorks);
    document.getElementById('btn-zama-footer')?.addEventListener('click', openHowItWorks);
    document.getElementById('btn-close-howitworks')?.addEventListener('click', () => {
      this.elHowItWorksModal.classList.add('hidden');
    });
    document.getElementById('btn-hiw-open-audit')?.addEventListener('click', () => {
      this.elHowItWorksModal.classList.add('hidden');
      this.openAuditModal();
    });

    const walletStatusEl = document.getElementById('sepolia-wallet-status');
    document.getElementById('btn-connect-sepolia')?.addEventListener('click', () => {
      this.openWalletModal();
    });

    document.getElementById('btn-hiw-switch-sepolia')?.addEventListener('click', async () => {
      try {
        await this.fhe.sepolia.switchToSepolia();
        syncNetworkUI('SEPOLIA');
        this.syncWalletUI();
      } catch (err) {
        if (walletStatusEl) walletStatusEl.textContent = `Network note: ${(err as Error).message}`;
      }
    });

    document.getElementById('btn-save-contract')?.addEventListener('click', () => {
      const input = document.getElementById('input-sepolia-contract') as HTMLInputElement | null;
      const ok = input ? this.fhe.sepolia.setContractAddress(input.value) : false;
      if (ok) {
        syncNetworkUI('SEPOLIA');
        if (walletStatusEl) walletStatusEl.textContent = `Sepolia Contract Saved: ${this.fhe.sepolia.contractAddress}`;
      } else if (walletStatusEl) {
        walletStatusEl.textContent = 'Invalid address — paste a 42-character 0x... Sepolia contract address.';
      }
    });

    const menuItems = Array.from(document.querySelectorAll<HTMLButtonElement>('.title-menu-item'));
    menuItems.forEach((btn) => {
      btn.addEventListener('mouseenter', () => {
        menuItems.forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
      });
    });

    document.getElementById('btn-enter-solo')?.addEventListener('click', () => {
      this.sound.unlock();
      this.gameMode = 'SOLO';
      this.opponentName = 'DEALER';
      this.playerName = (this.elHubCallsign.value || 'AGENT_01').trim().toUpperCase().slice(0, 14);
      this.elNameInput.value = this.playerName;
      this.elLandingHub.classList.add('hidden');
      this.elWaiver.classList.remove('hidden');
    });

    document.getElementById('btn-enter-pvp')?.addEventListener('click', () => {
      this.sound.unlock();
      this.playerName = (this.elHubCallsign.value || 'AGENT_01').trim().toUpperCase().slice(0, 14);
      this.elLandingHub.classList.add('hidden');
      this.openPvPLobby();
    });

    document.getElementById('btn-waiver-back')?.addEventListener('click', () => {
      this.elWaiver.classList.add('hidden');
      this.elLandingHub.classList.remove('hidden');
    });

    document.getElementById('btn-exit-hub')?.addEventListener('click', () => {
      this.returnToHub();
    });

    document.getElementById('btn-sign-waiver')!.addEventListener('click', () => {
      this.sound.unlock();
      this.sound.playRack();
      this.gameMode = 'SOLO';
      this.opponentName = 'DEALER';
      this.playerName = (this.elNameInput.value || 'AGENT_01').trim().toUpperCase().slice(0, 14);
      this.elHudModeBadge.textContent = 'VS DEALER';
      this.elAimTargetLabel.textContent = 'CLICK DEALER';
      this.elAimTargetDesc.textContent = 'FIRE AT DEALER';
      this.elWaiver.classList.add('hidden');
      this.elTopBar.classList.remove('hidden');
      this.fhe.log('GameStarted', `Player ${this.playerName} signed liability waiver on Deadlock.sol`, 'system');
      void this.startRound(0);
    });

    const btnSim = document.getElementById('btn-mode-sim')!;
    const btnSep = document.getElementById('btn-mode-sepolia')!;
    btnSim.addEventListener('click', () => {
      btnSim.classList.add('active');
      btnSep.classList.remove('active');
      this.fhe.setMode('SIM');
      this.elHudNetwork.textContent = 'FHEVM LOCAL SIM';
    });
    btnSep.addEventListener('click', () => {
      btnSep.classList.add('active');
      btnSim.classList.remove('active');
      this.fhe.setMode('SEPOLIA');
      this.elHudNetwork.textContent = 'SEPOLIA FHEVM';
      if (!this.fhe.sepolia.isConnected) {
        this.openWalletModal();
      }
    });

    document.getElementById('btn-mute')!.addEventListener('click', (e) => {
      const muted = this.sound.toggleMute();
      (e.currentTarget as HTMLElement).textContent = muted ? 'SFX OFF' : 'SFX ON';
    });

    document.getElementById('btn-audit-top')!.addEventListener('click', () => this.openAuditModal());
    document.getElementById('btn-close-audit')!.addEventListener('click', () => this.closeAuditModal());
    document.getElementById('btn-end-audit')!.addEventListener('click', () => this.openAuditModal());

    const btnAimDealer = document.getElementById('btn-aim-dealer')!;
    const btnAimSelf = document.getElementById('btn-aim-self')!;
    btnAimDealer.addEventListener('mouseenter', () => {
      if (this.phase === 'PLAYER_AIMING') this.renderer.setShotgunPose('AIM_DEALER');
    });
    btnAimSelf.addEventListener('mouseenter', () => {
      if (this.phase === 'PLAYER_AIMING') this.renderer.setShotgunPose('AIM_SELF');
    });

    btnAimDealer.addEventListener('click', () => void this.playerFireAt('DEALER'));
    btnAimSelf.addEventListener('click', () => void this.playerFireAt('SELF'));
    document.getElementById('btn-aim-cancel')!.addEventListener('click', () => this.cancelAiming());

    this.elEndPrimary.addEventListener('click', () => {
      this.elEndModal.classList.add('hidden');
      if (this.phase === 'ROUND_OVER' && this.roundIndex < ROUND_CONFIGS.length - 1) {
        void this.startRound(this.roundIndex + 1);
      } else {
        void this.startRound(0);
      }
    });
  }

  private setNetworkModeUI(mode: 'SIM' | 'SEPOLIA'): void {
    this.fhe.setMode(mode);
    this.elHudNetwork.textContent = mode === 'SIM' ? 'FHEVM LOCAL SIM' : 'SEPOLIA FHEVM';
    document.getElementById('btn-mode-sim')?.classList.toggle('active', mode === 'SIM');
    document.getElementById('btn-mode-sepolia')?.classList.toggle('active', mode === 'SEPOLIA');
    document.getElementById('hub-net-sim')?.classList.toggle('active', mode === 'SIM');
    document.getElementById('hub-net-sepolia')?.classList.toggle('active', mode === 'SEPOLIA');
  }

  private setCrtTxStatus(status?: string): void {
    this.crtTxStatus = status;
    this.syncCRT();
  }

  private applyOnChainItems(state: OnChainGameState): void {
    state.playerItems.forEach((code, i) => {
      this.renderer.setSlotItem('PLAYER', i, CONTRACT_ITEM_MAP[code] ?? null);
    });
    state.dealerItems.forEach((code, i) => {
      this.renderer.setSlotItem('DEALER', i, CONTRACT_ITEM_MAP[code] ?? null);
    });
  }

  private bindWalletAndTokens(): void {
    const openWallet = () => this.openWalletModal();
    document.getElementById('btn-wallet-top')?.addEventListener('click', openWallet);
    document.getElementById('btn-hub-wallet')?.addEventListener('click', openWallet);
    document.getElementById('btn-pvp-wallet')?.addEventListener('click', openWallet);
    document.getElementById('btn-close-wallet')?.addEventListener('click', () => {
      this.elWalletModal.classList.add('hidden');
    });

    const renderEip6963 = (wallets: DiscoveredWallet[]) => {
      const container = document.getElementById('wallet-eip6963-list');
      if (!container) return;
      if (wallets.length === 0) {
        const popular = [
          { name: 'MetaMask', tag: 'MM', color: '#e2761b' },
          { name: 'Rabby Wallet', tag: 'RB', color: '#8697ff' },
          { name: 'Coinbase Wallet', tag: 'CB', color: '#3b82f6' },
          { name: 'Trust Wallet', tag: 'TW', color: '#3375bb' },
          { name: 'Phantom', tag: 'PH', color: '#ab9ff2' },
        ];
        container.innerHTML = popular
          .map(
            (w) => `<button type="button" class="wallet-row-btn wallet-quick-wc" data-wallet-name="${w.name}">
              <span class="wallet-row-left">
                <span class="wallet-monogram" style="border-color:${w.color}55;color:${w.color};">${w.tag}</span>
                <span class="wallet-row-text"><strong>${w.name}</strong></span>
              </span>
              <span class="wallet-row-chevron">›</span>
            </button>`
          )
          .join('');
        container.querySelectorAll<HTMLButtonElement>('.wallet-quick-wc').forEach((btn) => {
          btn.addEventListener('click', () => {
            document.getElementById('btn-wallet-connect-wc')?.click();
          });
        });
        return;
      }
      container.innerHTML = wallets
        .map((w, idx) => {
          const iconHtml = w.icon
            ? `<img src="${w.icon}" alt="" class="wallet-row-img" />`
            : `<span class="wallet-monogram">${w.name.slice(0, 2).toUpperCase()}</span>`;
          return `<button type="button" class="wallet-row-btn wallet-provider-btn" data-wallet-idx="${idx}">
            <span class="wallet-row-left">
              ${iconHtml}
              <span class="wallet-row-text"><strong>${w.name}</strong></span>
            </span>
            <span class="wallet-row-tag installed">Installed</span>
          </button>`;
        })
        .join('');
      container.querySelectorAll<HTMLButtonElement>('.wallet-provider-btn').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const w = wallets[Number(btn.dataset.walletIdx)];
          if (!w) return;
          btn.disabled = true;
          try {
            const summary = await this.fhe.sepolia.connectInjectedWallet(w);
            if (summary.isSepolia) this.setNetworkModeUI('SEPOLIA');
            this.syncWalletUI();
          } catch (err) {
            this.fhe.log('WalletError', (err as Error).message, 'system');
          } finally {
            btn.disabled = false;
          }
        });
      });
    };

    this.fhe.sepolia.discovery.subscribe(renderEip6963);

    document.getElementById('btn-wallet-connect-wc')?.addEventListener('click', async () => {
      const qrPanel = document.getElementById('wallet-wc-qr-panel');
      const qrCanvas = document.getElementById('wallet-wc-qr-canvas') as HTMLCanvasElement | null;
      const wcStatus = document.getElementById('wallet-wc-status');
      const deeplinksEl = document.getElementById('wallet-wc-deeplinks');
      qrPanel?.classList.remove('hidden');
      if (wcStatus) wcStatus.textContent = 'Generating encrypted WalletConnect v2 pairing URI...';
      try {
        const summary = await this.fhe.sepolia.connectWalletConnect((uri) => {
          this.activeWcUri = uri;
          if (qrCanvas) {
            void QRCode.toCanvas(qrCanvas, uri, {
              width: 184,
              margin: 1,
              color: { dark: '#e6dfd1', light: '#14120e' },
            });
          }
          if (deeplinksEl) {
            deeplinksEl.innerHTML = MOBILE_WALLET_DEEPLINKS.map(
              (dl) =>
                `<a class="wc-deeplink-pill" href="${dl.buildUrl(uri)}" target="_blank" rel="noopener noreferrer">[${dl.shortTag}] ${dl.name}</a>`
            ).join('');
          }
          if (wcStatus) wcStatus.textContent = 'Scan QR or tap a mobile wallet below to pair.';
        });
        qrPanel?.classList.add('hidden');
        if (summary.isSepolia) this.setNetworkModeUI('SEPOLIA');
        this.syncWalletUI();
      } catch (err) {
        if (wcStatus) wcStatus.textContent = `WalletConnect note: ${(err as Error).message}`;
      }
    });

    document.getElementById('btn-wc-copy-uri')?.addEventListener('click', (e) => {
      if (!this.activeWcUri) return;
      if (navigator.clipboard) void navigator.clipboard.writeText(this.activeWcUri);
      const btn = e.currentTarget as HTMLElement;
      btn.textContent = 'PAIRING URI COPIED';
      window.setTimeout(() => {
        btn.textContent = 'COPY PAIRING URI';
      }, 1600);
    });

    document.getElementById('btn-wallet-switch-sepolia')?.addEventListener('click', async () => {
      const sub = document.getElementById('wallet-modal-sub');
      try {
        await this.fhe.sepolia.switchToSepolia();
        this.setNetworkModeUI('SEPOLIA');
        this.syncWalletUI();
      } catch (err) {
        if (sub) sub.textContent = `Network switch note: ${(err as Error).message}`;
      }
    });

    document.getElementById('btn-wallet-disconnect')?.addEventListener('click', async () => {
      await this.fhe.sepolia.disconnect();
      this.syncWalletUI();
    });

    document.getElementById('btn-decrypt-balances')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget as HTMLButtonElement;
      const orig = btn.textContent || 'DECRYPT VIA EIP-712';
      btn.disabled = true;
      btn.textContent = 'DECRYPTING...';
      try {
        await this.fhe.sepolia.decryptConfidentialBalances(!this.fhe.isLiveSepoliaActive);
        this.fhe.log('BalancesDecrypted', 'Holder-only EIP-712 decryption revealed ERC-7984 euint64 balances', 'proof');
      } catch (err) {
        this.fhe.log('DecryptError', (err as Error).message, 'system');
      } finally {
        btn.disabled = false;
        btn.textContent = orig;
        this.syncWalletUI();
      }
    });

    this.fhe.sepolia.setOnAccountOrChainChanged(() => this.syncWalletUI());
    this.syncWalletUI();
  }

  private renderStakeSelectors(): void {
    const activeSym = this.fhe.activeWager.token;
    const activeAmt = this.fhe.activeWager.stakeAmount;

    const buildTokenPills = (containerId: string) => {
      const el = document.getElementById(containerId);
      if (!el) return;
      el.innerHTML = CONFIDENTIAL_TOKEN_LIST.map(
        (cfg) => `<button type="button" class="token-pill ${cfg.symbol === activeSym ? 'active' : ''}" data-sym="${cfg.symbol}">
          <img src="${cfg.icon}" class="pixel-icon-xs" alt="${cfg.symbol}" />
          <span>${cfg.symbol}</span>
        </button>`
      ).join('');
      el.querySelectorAll<HTMLButtonElement>('.token-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          const sym = btn.dataset.sym as ConfidentialTokenSymbol;
          if (!sym || !CONFIDENTIAL_TOKENS[sym]) return;
          this.fhe.activeWager.token = sym;
          this.fhe.activeWager.stakeAmount = CONFIDENTIAL_TOKENS[sym].defaultStake;
          this.syncWalletUI();
        });
      });
    };

    buildTokenPills('pvp-token-pills');
    buildTokenPills('waiver-token-pills');

    const amtEl = document.getElementById('pvp-amount-pills');
    if (amtEl) {
      const cfg = CONFIDENTIAL_TOKENS[activeSym];
      amtEl.innerHTML = cfg.stakePresets
        .map(
          (val) =>
            `<button type="button" class="amount-pill ${val === activeAmt ? 'active' : ''}" data-amt="${val}">${formatTokenAmount(val, activeSym)} ${activeSym}</button>`
        )
        .join('');
      amtEl.querySelectorAll<HTMLButtonElement>('.amount-pill').forEach((btn) => {
        btn.addEventListener('click', () => {
          const val = Number(btn.dataset.amt);
          if (!Number.isNaN(val)) {
            this.fhe.activeWager.stakeAmount = val;
            this.syncWalletUI();
          }
        });
      });
    }
  }

  private openWalletModal(): void {
    this.fhe.sepolia.discovery.refresh();
    this.syncWalletUI();
    this.elWalletModal.classList.remove('hidden');
    this.clearHover();
  }

  private syncWalletUI(): void {
    const sep = this.fhe.sepolia;
    const wager = this.fhe.activeWager;
    const activeTokenCfg = CONFIDENTIAL_TOKENS[wager.token];

    const imgHud = document.getElementById('img-hud-token') as HTMLImageElement | null;
    const imgHub = document.getElementById('img-hub-token') as HTMLImageElement | null;
    if (imgHud) imgHud.src = activeTokenCfg.icon;
    if (imgHub) imgHub.src = activeTokenCfg.icon;

    const hudLbl = document.getElementById('hud-wallet-label');
    if (hudLbl) hudLbl.textContent = sep.isConnected ? sep.getShortAddress() : 'CONNECT WALLET';

    const hubTxt = document.getElementById('hub-wallet-text');
    if (hubTxt) {
      hubTxt.textContent = sep.isConnected
        ? `${sep.getShortAddress()} · ${wager.token}`
        : `WALLET · ${wager.token}`;
    }

    document.getElementById('wallet-connected-card')?.classList.toggle('hidden', !sep.isConnected);
    document.getElementById('wallet-balances-section')?.classList.toggle('hidden', !sep.isConnected);

    const modalStatus = document.getElementById('wallet-modal-status');
    const modalSub = document.getElementById('wallet-modal-sub');
    if (modalStatus && sep.isConnected) {
      modalStatus.textContent = `${sep.activeWalletName} · ${sep.getShortAddress()}`;
    }
    if (modalSub && sep.isConnected) {
      modalSub.textContent = sep.isSepolia
        ? 'Ethereum Sepolia (11155111)'
        : 'Wrong network — switch to Ethereum Sepolia';
    }

    document.getElementById('btn-wallet-switch-sepolia')?.classList.toggle('hidden', !sep.isConnected || sep.isSepolia);
    document.getElementById('btn-wallet-disconnect')?.classList.toggle('hidden', !sep.isConnected);

    const hiwStatus = document.getElementById('sepolia-wallet-status');
    if (hiwStatus) {
      hiwStatus.textContent = sep.isConnected
        ? `Wallet: ${sep.getShortAddress()} (${sep.getNetworkLabel()}) · Mode: ${this.fhe.isLiveSepoliaActive ? 'Live Sepolia FHEVM' : 'Local Sim'}`
        : 'Wallet: Not connected · Mode: Local FHEVM Simulator';
    }
    document.getElementById('btn-hiw-switch-sepolia')?.classList.toggle('hidden', !sep.isConnected || sep.isSepolia);

    const pvpDot = document.getElementById('pvp-wallet-dot');
    const pvpSum = document.getElementById('pvp-wallet-summary');
    const pvpStake = document.getElementById('pvp-stake-readout');
    pvpDot?.classList.toggle('live', sep.isConnected);
    if (pvpSum) {
      pvpSum.textContent = sep.isConnected
        ? `${sep.activeWalletName}: ${sep.getShortAddress()} · ${sep.getNetworkLabel()}`
        : 'Wallet: Local Sim · Click to connect EVM wallet';
    }
    if (pvpStake) {
      pvpStake.textContent = `${formatTokenAmount(wager.stakeAmount, wager.token)} ${wager.token} (ENCRYPTED)`;
    }

    const decryptBtn = document.getElementById('btn-decrypt-balances') as HTMLButtonElement | null;
    if (decryptBtn) {
      const canDecrypt = Boolean(sep.isConnected && sep.isSepolia && sep.vaultContract);
      decryptBtn.disabled = !canDecrypt;
      decryptBtn.classList.toggle('hidden', !sep.isConnected);
    }

    const tokenGrid = document.getElementById('wallet-token-grid');
    if (tokenGrid) {
      if (!sep.isConnected) {
        tokenGrid.innerHTML = `<div class="wallet-empty-note">Connect your wallet on Ethereum Sepolia (11155111) to view real on-chain ERC-7984 balances.</div>`;
      } else if (!sep.vaultContract) {
        tokenGrid.innerHTML = `<div class="wallet-empty-note">Wallet connected on ${sep.getNetworkLabel()}. Supported ERC-7984 table tokens: cUSDT, cUSDC, cETH, cZAMA.</div>`;
      } else {
        tokenGrid.innerHTML = CONFIDENTIAL_TOKEN_LIST.map((cfg) => {
          const entry = sep.tokenBalances[cfg.symbol];
          const hasHandle = Boolean(entry.handle && entry.handle.length > 10);
          const balStr =
            entry.isDecrypted && entry.decryptedBalance !== null
              ? `${formatTokenAmount(entry.decryptedBalance, cfg.symbol)} ${cfg.symbol}`
              : hasHandle
                ? 'ENCRYPTED (euint64)'
                : '0 (NO BALANCE)';
          const handleLine = hasHandle ? `<div class="token-card-handle">${entry.handle.slice(0, 18)}...</div>` : '';
          return `<div class="token-card">
            <div class="token-card-left">
              <img src="${cfg.icon}" class="pixel-icon-sm" alt="${cfg.symbol}" />
              <div style="min-width:0;">
                <div class="token-card-symbol">${cfg.symbol}</div>
                <div class="token-card-balance">${balStr}</div>
                ${handleLine}
              </div>
            </div>
            <button type="button" class="token-faucet-btn" data-faucet="${cfg.symbol}">CLAIM</button>
          </div>`;
        }).join('');
        tokenGrid.querySelectorAll<HTMLButtonElement>('.token-faucet-btn').forEach((btn) => {
          btn.addEventListener('click', async () => {
            const sym = btn.dataset.faucet as ConfidentialTokenSymbol;
            if (!sym) return;
            btn.disabled = true;
            btn.textContent = 'SIGN...';
            try {
              const res = await this.fhe.sepolia.claimConfidentialFaucet(sym);
              this.fhe.log('ConfidentialMint', `On-chain ERC-7984 ${sym} claimed (${res.txHash.slice(0, 14)}...)`, 'fhe', res.txHash);
            } catch (err) {
              this.fhe.log('FaucetError', (err as Error).message, 'system');
            } finally {
              this.syncWalletUI();
            }
          });
        });
      }
    }

    const hiwStrip = document.getElementById('hiw-token-strip');
    if (hiwStrip) {
      hiwStrip.innerHTML = CONFIDENTIAL_TOKEN_LIST.map(
        (cfg) => `<span class="hiw-token-chip"><img src="${cfg.icon}" class="pixel-icon-xs" alt="${cfg.symbol}" />${cfg.symbol}</span>`
      ).join('');
    }

    this.renderStakeSelectors();
    this.syncCRT();
  }

  private isAnyModalOpen(): boolean {
    return (
      !this.elAuditModal.classList.contains('hidden') ||
      !this.elWaiver.classList.contains('hidden') ||
      !this.elLandingHub.classList.contains('hidden') ||
      !this.elPvpOverlay.classList.contains('hidden') ||
      !this.elWalletModal.classList.contains('hidden') ||
      !this.elHowtoModal.classList.contains('hidden') ||
      !this.elHowItWorksModal.classList.contains('hidden')
    );
  }

  private bindInput(): void {
    window.addEventListener('resize', () => {
      this.renderer.resize();
    });

    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'touch') return;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      const nx = (e.clientX / window.innerWidth) * 2 - 1;
      const ny = (e.clientY / window.innerHeight) * 2 - 1;
      this.renderer.setMouseNormalized(nx, ny);
      this.updateHover(e.clientX, e.clientY);
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Tab') {
        e.preventDefault();
        if (this.elAuditModal.classList.contains('hidden')) this.openAuditModal();
        else this.closeAuditModal();
      } else if (e.key === 'Escape') {
        if (!this.elWalletModal.classList.contains('hidden')) this.elWalletModal.classList.add('hidden');
        else if (!this.elHowItWorksModal.classList.contains('hidden')) this.elHowItWorksModal.classList.add('hidden');
        else if (!this.elHowtoModal.classList.contains('hidden')) this.elHowtoModal.classList.add('hidden');
        else if (!this.elAuditModal.classList.contains('hidden')) this.closeAuditModal();
        else if (this.phase === 'PLAYER_AIMING') this.cancelAiming();
      }
    });

    // Unified pointerdown handles both desktop click and mobile touch tap immediately without hover dependency
    this.renderer.canvas.addEventListener('pointerdown', (e) => {
      if (this.isAnyModalOpen()) return;
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      this.sound.unlock();
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.updateHover(e.clientX, e.clientY);
      this.handleSceneClick();
    });
  }

  private clearHover(): void {
    this.hovered = null;
    this.renderer.setHovered(null);
    this.elCrosshair.classList.remove('hovering');
    document.body.style.cursor = 'default';
  }

  private updateHover(clientX: number, clientY: number): void {
    if (
      (this.phase !== 'PLAYER_TURN' && this.phase !== 'PLAYER_AIMING') ||
      !this.elAuditModal.classList.contains('hidden') ||
      !this.elWaiver.classList.contains('hidden')
    ) {
      this.clearHover();
      return;
    }

    const hit = this.renderer.hitTest(clientX, clientY);
    this.hovered = hit;
    this.renderer.setHovered(hit);

    const hovering = hit !== null;
    this.elCrosshair.classList.toggle('hovering', hovering);
    document.body.style.cursor = hovering ? 'pointer' : 'default';

    if (hit?.type === 'SHOTGUN') {
      this.showTransientWhisper('12-GAUGE SHOTGUN', 'Click to pick up and choose target (Dealer or Self)');
    } else if (hit?.type === 'CRT_AUDIT') {
      this.showTransientWhisper('CRT-04 CHARGE & FHE MONITOR', 'Click to inspect Zama ebool ciphertexts & KMS proofs');
    } else if (hit?.type === 'DEALER') {
      this.showTransientWhisper('AIMING AT DEALER', 'Click to pull the trigger');
    } else if (hit?.type === 'PLAYER_ITEM' && hit.itemType) {
      const meta = ITEM_METADATA[hit.itemType];
      this.showTransientWhisper(meta.label, `${meta.shortDesc} · ${meta.fheNote}`);
    } else {
      this.elPrompt.classList.add('hidden');
    }
  }

  private handleSceneClick(): void {
    if (!this.hovered) return;

    if (this.hovered.type === 'CRT_AUDIT') {
      this.openAuditModal();
      return;
    }

    if (this.phase === 'PLAYER_TURN') {
      if (this.hovered.type === 'SHOTGUN') {
        this.enterAiming();
      } else if (this.hovered.type === 'PLAYER_ITEM' && this.hovered.slotIndex !== undefined) {
        this.usePlayerItem(this.hovered.slotIndex);
      }
    } else if (this.phase === 'PLAYER_AIMING') {
      if (this.hovered.type === 'DEALER') {
        this.playerFireAt('DEALER');
      }
    }
  }

  private async startRound(index: number): Promise<void> {
    this.roundIndex = index;
    const cfg = ROUND_CONFIGS[index];
    this.maxHP = cfg.maxHP;
    this.playerHP = cfg.maxHP;
    this.dealerHP = cfg.maxHP;
    this.dealerCuffed = false;
    this.playerCuffed = false;
    this.renderer.setDealerCuffed(false);
    this.renderer.setDealerReaching(false);
    this.renderer.setSawed(false);
    this.renderer.setShotgunPose('REST');
    this.renderer.clearAllItems();

    const roman = ['I', 'II', 'III'][index] || `${index + 1}`;
    this.elHudRound.textContent = `ROUND ${roman}`;
    this.syncCRT();

    if (this.fhe.isLiveSepoliaActive) {
      this.setPhase('LOADING_SHELLS');
      this.renderer.setDealerPose('LOAD');
      this.setPhaseTag('SEPOLIA TX', false);
      try {
        const onStatus = (m: string) => this.setCrtTxStatus(m);
        let handles: string[];
        let state: OnChainGameState;
        if (index === 0) {
          const res = await this.fhe.sepolia.startGameOnChain(onStatus);
          this.fhe.gameId = res.gameId;
          handles = res.handles;
          state = res.state;
          this.fhe.log('GameStarted', `Sepolia startGame() confirmed (gameId=${res.gameId})`, 'fhe', res.txHash);
        } else {
          const res = await this.fhe.sepolia.startNextRoundOnChain(this.fhe.gameId, onStatus);
          handles = res.handles;
          state = res.state;
          this.fhe.log('NextRoundStarted', `Sepolia startNextRound(${this.fhe.gameId}) confirmed`, 'fhe', res.txHash);
        }

        this.playerHP = state.playerHP;
        this.dealerHP = state.dealerHP;
        this.maxHP = state.maxHP;
        this.fhe.syncFromOnChainHandles(handles, state.cursor, state.revealedMask, state.revealedLiveMask);

        const liveCount = state.liveRemaining;
        const blankCount = state.blankRemaining;
        const total = liveCount + blankCount;
        this.renderer.showShellLineup(liveCount, blankCount);
        this.sound.playShellClink();
        this.elShellCounts.innerHTML = `<span class="count-live">${liveCount} LIVE</span><span class="count-blank">${blankCount} BLANK</span>`;
        this.elShellBanner.classList.remove('hidden');
        this.setCrtTxStatus(undefined);

        await this.wait(1800);
        this.elShellBanner.classList.add('hidden');
        for (let i = 0; i < total; i++) {
          this.renderer.popOneTrayShell();
          this.sound.playShellInsert();
          this.renderer.triggerRack();
          await this.wait(190);
        }
        this.renderer.hideShellLineup();
        this.sound.playRack();
        this.renderer.setDealerPose('IDLE');
        this.applyOnChainItems(state);
        this.setPhase('PLAYER_TURN');
        this.setPhaseTag('YOUR TURN', false);
        this.syncCRT();
        return;
      } catch (err) {
        this.setCrtTxStatus(undefined);
        this.fhe.log('SepoliaFallback', `On-chain startRound failed (${(err as Error).message}) — falling back to Local Sim`, 'system');
        this.showTransientWhisper('SEPOLIA TX CANCELLED', 'Continuing with Local FHEVM Simulator.');
        await this.wait(1400);
        this.elPrompt.classList.add('hidden');
      }
    }

    await this.beginMagazineLoad();
  }

  private async beginMagazineLoad(): Promise<void> {
    this.phase = 'LOADING_SHELLS';
    this.renderer.setPhase(this.phase);
    this.renderer.setDealerPose('LOAD');
    this.setPhaseTag('LOADING CHAMBER', false);
    this.elAimBar.classList.add('hidden');
    this.elPrompt.classList.add('hidden');

    const { liveCount, blankCount, total } = this.fhe.loadAndObliviousShuffle(this.roundIndex + 1);
    this.renderer.showShellLineup(liveCount, blankCount);
    this.sound.playShellClink();

    this.elShellCounts.innerHTML = `<span class="count-live">${liveCount} LIVE</span><span class="count-blank">${blankCount} BLANK</span>`;
    this.elShellBanner.classList.remove('hidden');
    this.syncCRT();

    // Let player inspect exact Live/Blank composition clearly
    await this.wait(2200);
    this.elShellBanner.classList.add('hidden');

    // Authentic Buckshot Roulette shell-by-shell loading choreography (clack... clack... clack...)
    for (let i = 0; i < total; i++) {
      this.renderer.popOneTrayShell();
      this.sound.playShellInsert();
      this.renderer.triggerRack();
      await this.wait(210);
    }

    this.renderer.hideShellLineup();
    this.sound.playRack();
    this.renderer.setDealerPose('IDLE');

    // Deal fresh items into empty slots
    this.dealItems(ROUND_CONFIGS[this.roundIndex].itemsPerSide);
    await this.wait(480);

    if (this.gameMode === 'PVP') {
      const mySlots = [...this.renderer.getPlayerSlots()];
      const oppSlots = [...this.renderer.getDealerSlots()];
      this.pvp.broadcastAction({
        kind: 'MAGAZINE_RELOAD',
        chamber: this.fhe.chamber.map((c) => ({ ...c })),
        hostItems: this.pvp.mySeat === 1 ? mySlots : oppSlots,
        guestItems: this.pvp.mySeat === 1 ? oppSlots : mySlots,
      });
    }
    this.phase = 'PLAYER_TURN';
    this.renderer.setPhase(this.phase);
    this.setPhaseTag('YOUR TURN', false);
    this.syncCRT();
  }

  private dealItems(count: number): void {
    const dealSide = (side: 'PLAYER' | 'DEALER', slots: ReadonlyArray<ItemType | null>) => {
      let dealt = 0;
      for (let i = 0; i < slots.length && dealt < count; i++) {
        if (!slots[i]) {
          // Ensure Round 1 always includes a Magnifying Glass for the player so Zama EIP-712 peek is immediately playable
          const r1Player: ItemType[] = ['MAGNIFYING_GLASS', 'HANDSAW', 'SODA', 'MEDKIT'];
          const r1Dealer: ItemType[] = ['HANDCUFFS', 'SODA', 'MEDKIT', 'HANDSAW'];
          const pick =
            this.roundIndex === 0 && dealt < 4
              ? (side === 'PLAYER' ? r1Player[dealt] : r1Dealer[dealt])
              : ALL_ITEMS[Math.floor(Math.random() * ALL_ITEMS.length)];
          this.renderer.setSlotItem(side, i, pick);
          dealt++;
        }
      }
    };
    dealSide('PLAYER', this.renderer.getPlayerSlots());
    dealSide('DEALER', this.renderer.getDealerSlots());
  }

  private enterAiming(): void {
    this.setPhase('PLAYER_AIMING');
    this.sound.playRack();
    this.renderer.setShotgunPose('AIM_DEALER');
    this.elAimBar.classList.remove('hidden');
    this.elPrompt.classList.add('hidden');
  }

  private cancelAiming(): void {
    this.setPhase('PLAYER_TURN');
    this.renderer.setShotgunPose('REST');
    this.elAimBar.classList.add('hidden');
  }

  private async usePlayerItem(slotIndex: number): Promise<void> {
    const type = this.renderer.getPlayerSlots()[slotIndex];
    if (!type) return;

    // Validate unusable cases cleanly
    if (type === 'HANDSAW' && this.renderer.isSawed) return;
    if (type === 'HANDCUFFS' && this.dealerCuffed) return;
    if (type === 'MEDKIT') {
      const suddenDeath = ROUND_CONFIGS[this.roundIndex].suddenDeathThreshold;
      if (this.playerHP >= this.maxHP || (suddenDeath > 0 && this.playerHP <= suddenDeath)) return;
    }

    this.setPhase('ANIMATING');
    this.renderer.setSlotItem('PLAYER', slotIndex, null);
    this.elPrompt.classList.add('hidden');

    if (this.fhe.isLiveSepoliaActive) {
      const onStatus = (m: string) => this.setCrtTxStatus(m);
      try {
        if (type === 'MAGNIFYING_GLASS') {
          const peek = await this.fhe.sepolia.privatePeekOnChain(this.fhe.gameId, slotIndex, onStatus);
          this.setCrtTxStatus(undefined);
          this.sound.playPeekChime();
          this.fhe.log('PrivatePeekGranted', `Sepolia EIP-712 userDecrypt = ${peek.isLive ? 'LIVE' : 'BLANK'}`, 'proof', peek.txHash);
          this.elPeekValue.textContent = peek.isLive ? 'LIVE ROUND (RED)' : 'BLANK ROUND (BLUE)';
          this.elPeekValue.className = `peek-value ${peek.isLive ? 'live' : 'blank'}`;
          this.elPeekHandle.textContent = `ebool handle: ${peek.handle.slice(0, 26)}...`;
          this.elPeekToast.classList.remove('hidden');
          await this.wait(2200);
          this.elPeekToast.classList.add('hidden');
        } else if (type === 'SODA') {
          this.sound.playSoda();
          const res = await this.fhe.sepolia.requestRevealAndResolve(this.fhe.gameId, 'useSoda', slotIndex, onStatus);
          this.setCrtTxStatus(undefined);
          this.fhe.syncFromOnChainHandles(res.handles, res.state.cursor, res.state.revealedMask, res.state.revealedLiveMask);
          this.fhe.log('ActionResolved', `Sepolia Soda Eject => ${res.isLive ? 'LIVE' : 'BLANK'}`, 'action', res.resolveTxHash);
          this.sound.playRack();
          this.renderer.triggerRack(res.isLive);
          this.showTransientWhisper(
            `EJECTED: ${res.isLive ? 'LIVE SHELL (RED)' : 'BLANK SHELL (BLUE)'}`,
            `Sepolia KMS Proof: ${res.proofHash.slice(0, 18)}...`
          );
          await this.wait(1400);
          this.elPrompt.classList.add('hidden');
        } else {
          const method =
            type === 'HANDSAW' ? 'useHandsaw' : type === 'HANDCUFFS' ? 'useHandcuffs' : 'useMedkit';
          const res = await this.fhe.sepolia.useSimpleItemOnChain(this.fhe.gameId, method, slotIndex, onStatus);
          this.setCrtTxStatus(undefined);
          if (type === 'HANDSAW') {
            this.sound.playSaw();
            this.renderer.setSawed(true);
          } else if (type === 'HANDCUFFS') {
            this.sound.playCuffs();
            this.dealerCuffed = true;
            this.renderer.setDealerCuffed(true);
          } else {
            this.sound.playHeal();
            this.playerHP = res.state.playerHP;
          }
          this.fhe.log('ItemUsed', `Sepolia ${method}() confirmed`, 'action', res.txHash);
          await this.wait(500);
        }
        this.setPhase('PLAYER_TURN');
        this.syncCRT();
        return;
      } catch (err) {
        this.setCrtTxStatus(undefined);
        this.renderer.setSlotItem('PLAYER', slotIndex, type);
        this.fhe.log('SepoliaTxError', `Item ${type} failed: ${(err as Error).message}`, 'system');
        this.showTransientWhisper('SEPOLIA TX FAILED', (err as Error).message.slice(0, 72));
        await this.wait(1600);
        this.elPrompt.classList.add('hidden');
        this.setPhase('PLAYER_TURN');
        this.syncCRT();
        return;
      }
    }

    if (type === 'MAGNIFYING_GLASS') {
      const peek = this.fhe.privatePeekCurrent();
      this.sound.playPeekChime();
      if (this.gameMode === 'PVP') {
        this.pvp.broadcastAction({ kind: 'ITEM_PEEK', slotIndex, handle: peek?.handle });
      }
      if (peek) {
        this.elPeekValue.textContent = peek.isLive ? 'LIVE ROUND (RED)' : 'BLANK ROUND (BLUE)';
        this.elPeekValue.className = `peek-value ${peek.isLive ? 'live' : 'blank'}`;
        this.elPeekHandle.textContent = `ebool handle: ${peek.handle.slice(0, 26)}...`;
        this.elPeekToast.classList.remove('hidden');
        await this.wait(2200);
        this.elPeekToast.classList.add('hidden');
      }
    } else if (type === 'SODA') {
      this.sound.playSoda();
      await this.wait(350);
      const res = this.fhe.publicDecryptAndConsume('Player Soda Eject');
      if (this.gameMode === 'PVP' && res) {
        this.pvp.broadcastAction({ kind: 'ITEM_SODA', slotIndex, isLive: res.isLive, proofHash: res.proofHash, handle: res.handle });
      }
      this.sound.playRack();
      if (res) {
        this.renderer.triggerRack(res.isLive);
        this.showTransientWhisper(
          `EJECTED: ${res.isLive ? 'LIVE SHELL (RED)' : 'BLANK SHELL (BLUE)'}`,
          `KMS Public Decryption Proof: ${res.proofHash.slice(0, 18)}...`
        );
        await this.wait(1400);
        this.elPrompt.classList.add('hidden');
      }
      if (this.fhe.remainingCount === 0) {
        await this.beginMagazineLoad();
        return;
      }
    } else if (type === 'HANDSAW') {
      this.sound.playSaw();
      this.renderer.setSawed(true);
      if (this.gameMode === 'PVP') this.pvp.broadcastAction({ kind: 'ITEM_SAW', slotIndex });
      this.fhe.log('ItemUsed', 'Player used HANDSAW — next shot deals 2x damage', 'action');
      await this.wait(650);
    } else if (type === 'HANDCUFFS') {
      this.sound.playCuffs();
      this.dealerCuffed = true;
      this.renderer.setDealerCuffed(true);
      if (this.gameMode === 'PVP') this.pvp.broadcastAction({ kind: 'ITEM_CUFFS', slotIndex });
      this.fhe.log('ItemUsed', 'Player cuffed opponent — skips next turn', 'action');
      await this.wait(600);
    } else if (type === 'MEDKIT') {
      this.sound.playHeal();
      this.playerHP = Math.min(this.maxHP, this.playerHP + 1);
      if (this.gameMode === 'PVP') this.pvp.broadcastAction({ kind: 'ITEM_MEDKIT', slotIndex });
      this.fhe.log('ItemUsed', `Player used MEDKIT — restored to ${this.playerHP}/${this.maxHP} charges`, 'action');
      await this.wait(600);
    }

    this.setPhase('PLAYER_TURN');
    this.syncCRT();
  }

  private async playerFireAt(target: 'DEALER' | 'SELF'): Promise<void> {
    if (this.phase !== 'PLAYER_AIMING') return;
    this.setPhase('ANIMATING');
    this.elAimBar.classList.add('hidden');

    if (target === 'SELF') {
      this.renderer.setShotgunPose('AIM_SELF');
    } else {
      this.renderer.setShotgunPose('AIM_DEALER');
    }
    this.renderer.setSuspenseZoom(1.065);
    this.sound.playHeartbeat();
    await this.wait(640);
    this.renderer.setSuspenseZoom(1.0);

    let isLive = false;
    let onChainState: OnChainGameState | null = null;
    if (this.fhe.isLiveSepoliaActive) {
      try {
        const res = await this.fhe.sepolia.requestRevealAndResolve(
          this.fhe.gameId,
          target === 'DEALER' ? 'shootDealer' : 'shootSelf',
          undefined,
          (m) => this.setCrtTxStatus(m)
        );
        this.setCrtTxStatus(undefined);
        isLive = res.isLive;
        onChainState = res.state;
        this.fhe.syncFromOnChainHandles(res.handles, res.state.cursor, res.state.revealedMask, res.state.revealedLiveMask);
        this.fhe.log('ActionResolved', `Sepolia Shot (${target}) => ${isLive ? 'LIVE' : 'BLANK'}`, 'action', res.resolveTxHash);
      } catch (err) {
        this.setCrtTxStatus(undefined);
        this.fhe.log('SepoliaTxError', `Shot failed: ${(err as Error).message}`, 'system');
        this.showTransientWhisper('SEPOLIA TX FAILED', (err as Error).message.slice(0, 72));
        this.renderer.setShotgunPose('REST');
        await this.wait(1500);
        this.elPrompt.classList.add('hidden');
        this.setPhase('PLAYER_TURN');
        this.syncCRT();
        return;
      }
    } else {
      const res = this.fhe.publicDecryptAndConsume(`Player Shot -> ${target}`);
      isLive = res ? res.isLive : false;
      if (this.gameMode === 'PVP' && res) {
        this.pvp.broadcastAction({
          kind: target === 'DEALER' ? 'SHOOT_OPPONENT' : 'SHOOT_SELF',
          isLive,
          proofHash: res.proofHash,
          handle: res.handle,
        });
      }
    }
    const dmg = this.renderer.isSawed ? 2 : 1;

    this.renderer.triggerFire(isLive, target);
    if (isLive) {
      this.sound.playBlast(this.renderer.isSawed);
      if (target === 'DEALER') {
        this.dealerHP = onChainState ? onChainState.dealerHP : Math.max(0, this.dealerHP - dmg);
        this.renderer.triggerDealerFlinch();
      } else {
        this.playerHP = onChainState ? onChainState.playerHP : Math.max(0, this.playerHP - dmg);
        this.renderer.triggerDefibBlackout();
        this.sound.playDefibRevival();
      }
    } else {
      this.sound.playDryClick();
    }

    if (onChainState) {
      this.playerHP = onChainState.playerHP;
      this.dealerHP = onChainState.dealerHP;
      this.applyOnChainItems(onChainState);
    }

    this.renderer.setSawed(false);
    this.syncCRT();
    await this.wait(950);
    this.renderer.setShotgunPose('REST');

    if (this.checkRoundOutcome()) return;

    if (!onChainState && this.fhe.remainingCount === 0) {
      await this.beginMagazineLoad();
      return;
    }

    // Authentic Buckshot Roulette rule: shooting SELF with a BLANK grants an EXTRA TURN!
    if (target === 'SELF' && !isLive) {
      this.showTransientWhisper('BLANK — EXTRA TURN GRANTED', 'You kept the initiative.');
      await this.wait(1100);
      this.elPrompt.classList.add('hidden');
      this.setPhase('PLAYER_TURN');
      this.syncCRT();
      return;
    }

    if (this.dealerCuffed) {
      this.dealerCuffed = false;
      this.renderer.setDealerCuffed(false);
      this.showTransientWhisper('DEALER CUFFED — TURN SKIPPED', 'Cuffs broken. Still your turn.');
      await this.wait(1200);
      this.elPrompt.classList.add('hidden');
      this.setPhase('PLAYER_TURN');
      this.syncCRT();
      return;
    }

    if (this.gameMode === 'PVP') {
      this.setPhase('DEALER_TURN');
      this.setPhaseTag(`${this.opponentName} TURN`, true);
      this.syncCRT();
      return;
    }
    this.runDealerTurn();
  }

  private async runDealerTurn(): Promise<void> {
    this.setPhase('DEALER_TURN');
    this.setPhaseTag('DEALER TURN', true);
    this.syncCRT();
    this.renderer.setDealerReaching(true);
    await this.wait(850);

    if (this.fhe.isLiveSepoliaActive) {
      try {
        this.renderer.setDealerPose('AIM');
        this.renderer.setShotgunPose('DEALER_AIM_PLAYER');
        this.sound.playRack();
        const res = await this.fhe.sepolia.requestRevealAndResolve(
          this.fhe.gameId,
          'triggerDealerTurn',
          undefined,
          (m) => this.setCrtTxStatus(m)
        );
        this.setCrtTxStatus(undefined);
        const prevPlayerHP = this.playerHP;
        const prevDealerHP = this.dealerHP;
        this.playerHP = res.state.playerHP;
        this.dealerHP = res.state.dealerHP;
        this.fhe.syncFromOnChainHandles(res.handles, res.state.cursor, res.state.revealedMask, res.state.revealedLiveMask);
        this.applyOnChainItems(res.state);
        const hitPlayer = this.playerHP < prevPlayerHP;
        const hitDealer = this.dealerHP < prevDealerHP;
        this.renderer.triggerFire(res.isLive, hitDealer ? 'DEALER' : 'PLAYER');
        if (res.isLive) {
          this.sound.playBlast(this.renderer.isSawed);
          if (hitPlayer) {
            this.renderer.triggerDefibBlackout();
            this.sound.playDefibRevival();
          } else if (hitDealer) {
            this.renderer.triggerDealerFlinch();
          }
        } else {
          this.sound.playDryClick();
        }
        this.renderer.setSawed(false);
        this.renderer.setDealerReaching(false);
        this.syncCRT();
        await this.wait(1000);
        this.renderer.setDealerPose('IDLE');
        this.renderer.setShotgunPose('REST');
        if (this.checkRoundOutcome()) return;
        this.setPhase('PLAYER_TURN');
        this.setPhaseTag('YOUR TURN', false);
        this.syncCRT();
        return;
      } catch (err) {
        this.setCrtTxStatus(undefined);
        this.renderer.setDealerReaching(false);
        this.renderer.setDealerPose('IDLE');
        this.renderer.setShotgunPose('REST');
        this.fhe.log('SepoliaTxError', `Dealer turn failed: ${(err as Error).message}`, 'system');
        this.showTransientWhisper('SEPOLIA DEALER TX FAILED', (err as Error).message.slice(0, 72));
        await this.wait(1500);
        this.elPrompt.classList.add('hidden');
        this.setPhase('PLAYER_TURN');
        this.setPhaseTag('YOUR TURN', false);
        this.syncCRT();
        return;
      }
    }

    // Tactical Dealer AI using only fair public remaining counts
    const est = this.fhe.getPublicRemainingEstimate();
    const totalLeft = est.liveLeft + est.blankLeft;
    const liveProb = totalLeft > 0 ? est.liveLeft / totalLeft : 0.5;

    // Dealer uses MEDKIT if hurt
    if (this.dealerHP < this.maxHP) {
      const medIdx = this.renderer.getDealerSlots().findIndex((item) => item === 'MEDKIT');
      if (medIdx !== -1) {
        this.renderer.setSlotItem('DEALER', medIdx, null);
        this.sound.playHeal();
        this.dealerHP = Math.min(this.maxHP, this.dealerHP + 1);
        this.fhe.log('ItemUsed', 'Dealer used CIGARETTES (+1 charge)', 'action');
        this.syncCRT();
        await this.wait(700);
      }
    }

    // Dealer uses HANDSAW if likely live
    if (liveProb >= 0.55 && !this.renderer.isSawed) {
      const sawIdx = this.renderer.getDealerSlots().findIndex((item) => item === 'HANDSAW');
      if (sawIdx !== -1) {
        this.renderer.setSlotItem('DEALER', sawIdx, null);
        this.sound.playSaw();
        this.renderer.setSawed(true);
        this.fhe.log('ItemUsed', 'Dealer sawed off the barrel (2x damage)', 'action');
        this.syncCRT();
        await this.wait(700);
      }
    }

    const shootPlayer = liveProb >= 0.5;
    if (shootPlayer) {
      this.renderer.setDealerPose('AIM');
      this.renderer.setShotgunPose('DEALER_AIM_PLAYER');
      this.renderer.setSuspenseZoom(1.06);
    } else {
      this.renderer.setDealerPose('IDLE');
      this.renderer.setShotgunPose('DEALER_AIM_SELF');
    }
    this.sound.playRack();
    this.sound.playHeartbeat();
    await this.wait(980);
    this.renderer.setSuspenseZoom(1.0);

    const res = this.fhe.publicDecryptAndConsume(`Dealer Shot -> ${shootPlayer ? 'PLAYER' : 'SELF'}`);
    const isLive = res ? res.isLive : false;
    const dmg = this.renderer.isSawed ? 2 : 1;

    this.renderer.triggerFire(isLive, shootPlayer ? 'PLAYER' : 'DEALER');
    if (isLive) {
      this.sound.playBlast(this.renderer.isSawed);
      if (shootPlayer) {
        this.playerHP = Math.max(0, this.playerHP - dmg);
        this.renderer.triggerDefibBlackout();
        this.sound.playDefibRevival();
      } else {
        this.dealerHP = Math.max(0, this.dealerHP - dmg);
        this.renderer.triggerDealerFlinch();
      }
    } else {
      this.sound.playDryClick();
    }

    this.renderer.setSawed(false);
    this.renderer.setDealerReaching(false);
    this.syncCRT();
    await this.wait(1100);
    this.renderer.setDealerPose('IDLE');
    this.renderer.setShotgunPose('REST');

    if (this.checkRoundOutcome()) return;

    if (this.fhe.remainingCount === 0) {
      await this.beginMagazineLoad();
      return;
    }

    // Dealer blank on self = extra Dealer turn
    if (!shootPlayer && !isLive) {
      await this.wait(450);
      this.runDealerTurn();
      return;
    }

    this.setPhase('PLAYER_TURN');
    this.setPhaseTag('YOUR TURN', false);
    this.syncCRT();
  }

  private checkRoundOutcome(): boolean {
    if (this.dealerHP <= 0) {
      const isFinal = this.roundIndex >= ROUND_CONFIGS.length - 1;
      this.setPhase(isFinal ? 'MATCH_OVER' : 'ROUND_OVER');
      this.elEndKicker.textContent = isFinal ? 'MATCH COMPLETE · ALL 3 ROUNDS CLEARED' : `ROUND ${this.roundIndex + 1} CLEARED`;
      this.elEndTitle.textContent = isFinal ? 'YOU BEAT THE DEALER' : 'DEALER FLATLINED';
      this.elEndTitle.style.color = '#e0a242';
      this.elEndDesc.textContent = isFinal
        ? 'Every shell in all three rounds was encrypted via Zama FHEVM and verified on-chain. Open the Fairness Audit to inspect every ciphertext handle and KMS decryption proof.'
        : 'The Dealer is reviving for the next round with higher defibrillator charges and fresh tabletop items.';
      this.elEndPrimary.textContent = isFinal ? 'PLAY NEW MATCH' : `ENTER ROUND ${this.roundIndex + 2}`;
      this.elEndModal.classList.remove('hidden');
      return true;
    }
    if (this.playerHP <= 0) {
      this.setPhase('MATCH_OVER');
      this.elEndKicker.textContent = `ROUND ${this.roundIndex + 1} TERMINATED`;
      this.elEndTitle.textContent = 'YOU FLATLINED';
      this.elEndTitle.style.color = '#ef5349';
      this.elEndDesc.textContent = 'Defibrillator charges depleted. Every shell outcome is cryptographically provable in the Zama FHEVM Fairness Audit.';
      this.elEndPrimary.textContent = 'SIGN NEW WAIVER & RETRY';
      this.elEndModal.classList.remove('hidden');
      return true;
    }
    return false;
  }

  private setPhaseTag(text: string, isDealer: boolean): void {
    this.elHudPhase.textContent = text;
    this.elHudPhase.classList.toggle('dealer', isDealer);
  }

  private showTransientWhisper(title: string, sub: string): void {
    this.elPromptTitle.textContent = title;
    this.elPromptSub.textContent = sub;
    this.elPrompt.classList.remove('hidden');
  }

  private syncCRT(): void {
    const wager = this.fhe.activeWager;
    this.renderer.setCRTState({
      playerName: this.playerName,
      playerHP: this.playerHP,
      dealerHP: this.dealerHP,
      maxHP: this.maxHP,
      round: this.roundIndex + 1,
      remainingShells: this.fhe.remainingCount,
      sawed: this.renderer.isSawed,
      cuffed: this.dealerCuffed,
      turnText: this.phase === 'DEALER_TURN' ? (this.gameMode === 'PVP' ? `${this.opponentName} TURN` : 'DEALER TURN') : 'YOUR TURN',
      txStatus: this.crtTxStatus,
      wagerBadge: `${formatTokenAmount(wager.stakeAmount, wager.token)} ${wager.token}`,
    });
  }

  private openAuditModal(): void {
    this.elAuditMeta.textContent = `Contract: ${this.fhe.contractAddress} · Round ${this.roundIndex + 1}/3 · 4-Layer Butterfly (~320k / 5M Seq HCU)`;
    this.elAuditRows.innerHTML = this.fhe.chamber
      .map((s) => {
        const stateCls =
          s.status === 'SEALED' ? 'tag-sealed' : s.status === 'PEEKED_PRIVATE' ? 'tag-private' : 'tag-public';
        const stateLbl =
          s.status === 'SEALED'
            ? 'SEALED (ebool)'
            : s.status === 'PEEKED_PRIVATE'
              ? 'EIP-712 PRIVATE PEEK'
              : 'KMS PUBLIC PROOF';
        const valText =
          s.revealedValue === null ? '████████ (ENCRYPTED)' : s.revealedValue ? 'LIVE (RED)' : 'BLANK (BLUE)';
        return `<tr>
          <td>#${s.index}</td>
          <td><code>${s.handle.slice(0, 24)}...</code></td>
          <td class="${stateCls}">${stateLbl}</td>
          <td>${valText}</td>
        </tr>`;
      })
      .join('');

    this.elAuditLogs.innerHTML = this.fhe.auditLog
      .map(
        (e) =>
          `<div class="audit-log-item"><span class="log-time">[${e.timestamp}]</span><span class="log-ev">${e.event}</span><span>${e.detail}</span></div>`
      )
      .join('');

    this.elAuditModal.classList.remove('hidden');
    this.clearHover();
  }

  private closeAuditModal(): void {
    this.elAuditModal.classList.add('hidden');
  }

  private wait(ms: number): Promise<void> {
    return new Promise((r) => setTimeout(r, ms));
  }

  /** Clean automation/audit hooks for deterministic QA testing */
  private exposeDebugHooks(): void {
    (window as unknown as Record<string, unknown>).__DEADLOCK__ = {
      getState: () => ({
        phase: this.phase,
        round: this.roundIndex + 1,
        playerHP: this.playerHP,
        dealerHP: this.dealerHP,
        remainingShells: this.fhe.remainingCount,
        sawed: this.renderer.isSawed,
        cuffed: this.dealerCuffed,
        playerItems: [...this.renderer.getPlayerSlots()],
      }),
      enterAiming: () => { if (this.phase === 'PLAYER_TURN') this.enterAiming(); },
      aimSelf: () => { if (this.phase === 'PLAYER_AIMING') this.renderer.setShotgunPose('AIM_SELF'); },
      aimDealer: () => { if (this.phase === 'PLAYER_AIMING') this.renderer.setShotgunPose('AIM_DEALER'); },
      useSlot: (idx: number) => this.usePlayerItem(idx),
      openAudit: () => this.openAuditModal(),
      closeAudit: () => this.closeAuditModal(),
      openWalletModal: () => this.openWalletModal(),
      fireDealer: () => this.playerFireAt('DEALER'),
      fireSelf: () => this.playerFireAt('SELF'),
      setSawed: (v: boolean) => { this.renderer.setSawed(v); this.syncCRT(); },
      setDealerPose: (p: 'IDLE' | 'LOAD' | 'AIM' | 'HIT') => { this.renderer.setDealerPose(p); },
      triggerHitShowcase: () => { this.renderer.triggerDealerFlinch(); this.renderer.triggerFire(true, 'DEALER'); },
      triggerDefibShowcase: () => { this.renderer.triggerDefibBlackout(); },
      setCuffed: (v: boolean) => { this.dealerCuffed = v; this.renderer.setDealerCuffed(v); this.syncCRT(); },
    };
  }

  private hydrateHubAssets(): void {
    const setSrc = (id: string, url: string) => {
      const el = document.getElementById(id) as HTMLImageElement | null;
      if (el) el.src = url;
    };
    setSrc('img-title-bg', titleBgUrl);
    setSrc('img-howto-room', titleBgUrl);
    setSrc('img-howto-live', shellLiveUrl);
    setSrc('img-howto-blank', shellBlankUrl);
    setSrc('icon-item-mag', magIconUrl);
    setSrc('icon-item-soda', sodaIconUrl);
    setSrc('icon-item-saw', sawIconUrl);
    setSrc('icon-item-cuffs', cuffsIconUrl);
    setSrc('icon-item-med', medIconUrl);
    setSrc('img-zama-footer-badge', ZAMA_PIXEL_BADGE);
    const activeIcon = CONFIDENTIAL_TOKENS[this.fhe.activeWager.token].icon;
    setSrc('img-hud-token', activeIcon);
    setSrc('img-hub-token', activeIcon);
  }

  private checkInviteUrlParam(): void {
    try {
      const params = new URLSearchParams(window.location.search);
      const room = params.get('room');
      if (room && room.trim().length >= 3) {
        this.elLandingHub.classList.add('hidden');
        this.openPvPLobby();
        this.elPvpCodeInput.value = room.trim().toUpperCase();
        this.pvp.joinTable(room.trim().toUpperCase(), this.playerName);
      }
    } catch {
      // ignore invalid URLs
    }
  }

  private bindPvP(): void {
    this.pvp.bindCallbacks({
      onTablesChanged: (tables) => this.renderOpenTables(tables),
      onGuestJoinRequest: (roomCode, guestId, guestCallsign) => {
        this.startPvPAsHost(roomCode, guestId, guestCallsign);
      },
      onMatchStarted: (payload) => {
        this.startPvPAsGuest(payload);
      },
      onRemoteAction: (action) => {
        void this.handleRemotePvPAction(action);
      },
    });

    document.getElementById('btn-pvp-back')?.addEventListener('click', () => {
      this.pvp.cancelHosting();
      if (this.activeOnChainPvPId !== null && this.fhe.isLiveSepoliaActive) {
        const id = this.activeOnChainPvPId;
        this.activeOnChainPvPId = null;
        void this.fhe.sepolia.cancelPvPLobbyOnChain(id).catch(() => {});
      }
      this.elPvpOverlay.classList.add('hidden');
      this.elLandingHub.classList.remove('hidden');
    });

    document.getElementById('btn-pvp-quickmatch')?.addEventListener('click', async () => {
      this.sound.unlock();
      this.sound.playRack();
      const { token, stakeAmount } = this.fhe.activeWager;
      if (this.fhe.isLiveSepoliaActive) {
        try {
          const onChain = await this.fhe.sepolia.quickMatchPvPOnChain((m) => this.setCrtTxStatus(m));
          this.setCrtTxStatus(undefined);
          this.activeOnChainPvPId = onChain.gameId;
          this.fhe.gameId = onChain.gameId;
          this.fhe.log('PvPQuickMatch', `Sepolia quickMatchPvP() confirmed (gameId=${onChain.gameId})`, 'fhe', onChain.txHash);
        } catch (err) {
          this.setCrtTxStatus(undefined);
          this.fhe.log('SepoliaPvPFallback', `On-chain quickMatchPvP failed: ${(err as Error).message}`, 'system');
        }
      }
      const res = this.pvp.quickMatch(this.playerName, this.fhe.mode, token, stakeAmount);
      if (res.action === 'HOSTING') {
        this.showPvPWaiting(res.roomCode);
      } else {
        this.showTransientWhisper(`JOINING TABLE #${res.roomCode}`, 'Syncing encrypted FHE chamber...');
      }
    });

    document.getElementById('btn-pvp-create')?.addEventListener('click', async () => {
      this.sound.unlock();
      const { token, stakeAmount } = this.fhe.activeWager;
      if (this.fhe.isLiveSepoliaActive) {
        try {
          const onChain = await this.fhe.sepolia.createPvPGameOnChain((m) => this.setCrtTxStatus(m));
          this.setCrtTxStatus(undefined);
          this.activeOnChainPvPId = onChain.gameId;
          this.fhe.gameId = onChain.gameId;
          this.fhe.log('PvPLobbyCreated', `Sepolia createPvPGame() confirmed (gameId=${onChain.gameId})`, 'fhe', onChain.txHash);
        } catch (err) {
          this.setCrtTxStatus(undefined);
          this.fhe.log('SepoliaPvPFallback', `On-chain createPvPGame failed: ${(err as Error).message}`, 'system');
        }
      }
      const code = this.pvp.createTable(this.playerName, this.fhe.mode, token, stakeAmount);
      this.showPvPWaiting(code);
    });

    document.getElementById('btn-pvp-join-code')?.addEventListener('click', () => {
      const code = this.elPvpCodeInput.value.trim().toUpperCase();
      if (!code) return;
      this.sound.unlock();
      this.pvp.joinTable(code, this.playerName);
      this.showTransientWhisper(`CONNECTING TO #${code}`, 'Waiting for host FHE chamber handshake...');
    });

    document.getElementById('btn-pvp-cancel-wait')?.addEventListener('click', () => {
      this.pvp.cancelHosting();
      if (this.activeOnChainPvPId !== null && this.fhe.isLiveSepoliaActive) {
        const id = this.activeOnChainPvPId;
        this.activeOnChainPvPId = null;
        void this.fhe.sepolia.cancelPvPLobbyOnChain(id).catch(() => {});
      }
      this.elPvpWaiting.classList.add('hidden');
      this.elPvpBrowse.classList.remove('hidden');
      this.renderOpenTables(this.pvp.listOpenTables());
    });

    document.getElementById('btn-pvp-copy-link')?.addEventListener('click', (e) => {
      const code = this.pvp.activeRoomCode || '';
      const url = `${window.location.origin}${window.location.pathname}?room=${encodeURIComponent(code)}`;
      if (navigator.clipboard) {
        void navigator.clipboard.writeText(url);
      }
      const btn = e.currentTarget as HTMLElement;
      btn.textContent = 'INVITE LINK COPIED';
      window.setTimeout(() => {
        btn.textContent = 'COPY INVITE LINK';
      }, 1800);
    });

    window.setInterval(() => {
      if (!this.elPvpOverlay.classList.contains('hidden') && !this.elPvpBrowse.classList.contains('hidden')) {
        this.renderOpenTables(this.pvp.listOpenTables());
      }
    }, 1500);
  }

  private openPvPLobby(): void {
    this.elPvpOverlay.classList.remove('hidden');
    this.elPvpBrowse.classList.remove('hidden');
    this.elPvpWaiting.classList.add('hidden');
    this.renderOpenTables(this.pvp.listOpenTables());
  }

  private showPvPWaiting(roomCode: string): void {
    this.elPvpBrowse.classList.add('hidden');
    this.elPvpWaiting.classList.remove('hidden');
    this.elPvpWaitingCode.textContent = roomCode;
  }

  private renderOpenTables(tables: OpenTableEntry[]): void {
    const others = tables.filter((t) => t.hostId !== this.pvp.peerId);
    this.elPvpTablesCount.textContent = `${others.length} OPEN`;
    if (others.length === 0) {
      this.elPvpTablesList.innerHTML =
        '<div class="pvp-table-empty">No open tables right now. Click <strong>QUICK MATCH</strong> to open a table instantly — the next player who joins will sit across from you.</div>';
      return;
    }
    this.elPvpTablesList.innerHTML = others
      .map((t) => {
        const sym = t.tokenSymbol ?? 'cUSDT';
        const cfg = CONFIDENTIAL_TOKENS[sym];
        const amt = formatTokenAmount(t.stakeAmount ?? cfg.defaultStake, sym);
        return `
        <div class="pvp-table-row">
          <div class="pvp-table-meta">
            <span class="pvp-table-code">#${t.roomCode} · ${t.network === 'SEPOLIA' ? 'SEPOLIA' : 'LOCAL SIM'}<span class="pvp-table-stake-badge"><img src="${cfg.icon}" class="pixel-icon-xs" alt="${sym}" />${amt} ${sym}</span></span>
            <span class="pvp-table-host">HOST: ${t.hostCallsign} · WAITING FOR OPPONENT</span>
          </div>
          <button class="pvp-sit-btn" data-room="${t.roomCode}">SIT DOWN</button>
        </div>`;
      })
      .join('');
    this.elPvpTablesList.querySelectorAll<HTMLButtonElement>('.pvp-sit-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const room = btn.dataset.room;
        if (!room) return;
        this.sound.unlock();
        this.pvp.joinTable(room, this.playerName);
      });
    });
  }

  private async startPvPAsHost(roomCode: string, guestId: string, guestCallsign: string): Promise<void> {
    this.gameMode = 'PVP';
    this.opponentName = guestCallsign;
    this.roundIndex = 0;
    const cfg = ROUND_CONFIGS[0];
    this.maxHP = cfg.maxHP;
    this.playerHP = cfg.maxHP;
    this.dealerHP = cfg.maxHP;
    this.dealerCuffed = false;
    this.playerCuffed = false;

    const { liveCount, blankCount } = this.fhe.loadAndObliviousShuffle(1);
    const hostItems: (ItemType | null)[] = ['MAGNIFYING_GLASS', 'HANDSAW', 'SODA', 'MEDKIT'];
    const guestItems: (ItemType | null)[] = ['MAGNIFYING_GLASS', 'HANDCUFFS', 'SODA', 'MEDKIT'];

    this.pvp.confirmMatchStart({
      roomCode,
      hostId: this.pvp.peerId,
      hostCallsign: this.playerName,
      guestId,
      guestCallsign,
      round: 1,
      maxHP: cfg.maxHP,
      chamber: this.fhe.chamber.map((c) => ({ ...c })),
      hostItems,
      guestItems,
    });

    await this.enterPvPTable(roomCode, liveCount, blankCount, hostItems, guestItems, true);
  }

  private async startPvPAsGuest(payload: PvPMatchStartPayload): Promise<void> {
    this.gameMode = 'PVP';
    this.opponentName = payload.hostCallsign;
    this.roundIndex = payload.round - 1;
    this.maxHP = payload.maxHP;
    this.playerHP = payload.maxHP;
    this.dealerHP = payload.maxHP;
    this.dealerCuffed = false;
    this.playerCuffed = false;

    this.fhe.chamber = payload.chamber.map((c) => ({ ...c }));
    this.fhe.chamberIndex = 0;
    const liveCount = payload.chamber.filter((c) => c._secretIsLive).length;
    const blankCount = payload.chamber.length - liveCount;
    this.fhe.log('PvPMatched', `Joined 1v1 Table #${payload.roomCode} vs ${payload.hostCallsign} (${liveCount} LIVE / ${blankCount} BLANK)`, 'fhe');

    await this.enterPvPTable(payload.roomCode, liveCount, blankCount, payload.guestItems, payload.hostItems, false);
  }

  private async enterPvPTable(
    roomCode: string,
    liveCount: number,
    blankCount: number,
    myItems: (ItemType | null)[],
    oppItems: (ItemType | null)[],
    isMyTurnFirst: boolean
  ): Promise<void> {
    this.elPvpOverlay.classList.add('hidden');
    this.elLandingHub.classList.add('hidden');
    this.elTopBar.classList.remove('hidden');
    this.elHudModeBadge.textContent = `1v1 #${roomCode}`;
    this.elHudRound.textContent = `ROUND ${['I', 'II', 'III'][this.roundIndex] || 'I'}`;
    this.elAimTargetLabel.textContent = `SHOOT ${this.opponentName}`;
    this.elAimTargetDesc.textContent = 'FIRE AT OPPONENT';

    this.renderer.clearAllItems();
    this.renderer.setDealerCuffed(false);
    this.renderer.setSawed(false);
    this.renderer.setShotgunPose('REST');
    this.renderer.setDealerPose('LOAD');
    this.setPhase('LOADING_SHELLS');
    this.setPhaseTag('LOADING CHAMBER', false);

    this.renderer.showShellLineup(liveCount, blankCount);
    this.sound.playShellClink();
    this.elShellCounts.innerHTML = `<span class="count-live">${liveCount} LIVE</span><span class="count-blank">${blankCount} BLANK</span>`;
    this.elShellBanner.classList.remove('hidden');
    this.syncCRT();

    await this.wait(1800);
    this.elShellBanner.classList.add('hidden');

    const total = liveCount + blankCount;
    for (let i = 0; i < total; i++) {
      this.renderer.popOneTrayShell();
      this.sound.playShellInsert();
      this.renderer.triggerRack();
      await this.wait(190);
    }

    this.renderer.hideShellLineup();
    this.sound.playRack();
    this.renderer.setDealerPose('IDLE');

    myItems.forEach((it, i) => this.renderer.setSlotItem('PLAYER', i, it));
    oppItems.forEach((it, i) => this.renderer.setSlotItem('DEALER', i, it));

    if (isMyTurnFirst) {
      this.setPhase('PLAYER_TURN');
      this.setPhaseTag('YOUR TURN', false);
    } else {
      this.setPhase('DEALER_TURN');
      this.setPhaseTag(`${this.opponentName} TURN`, true);
    }
    this.syncCRT();
  }

  private async handleRemotePvPAction(action: PvPActionPayload): Promise<void> {
    if (this.gameMode !== 'PVP') return;

    if (action.kind === 'LEAVE') {
      this.showTransientWhisper(`${this.opponentName} LEFT THE TABLE`, 'Returning to Lobby...');
      await this.wait(1600);
      this.returnToHub();
      return;
    }

    if (action.kind === 'ITEM_PEEK') {
      if (action.slotIndex !== undefined) this.renderer.setSlotItem('DEALER', action.slotIndex, null);
      this.sound.playPeekChime();
      this.fhe.log('PrivatePeekGranted', `${this.opponentName} used Magnifying Glass (EIP-712 private — hidden from you)`, 'proof');
      this.showTransientWhisper(`${this.opponentName} PEEKED CHAMBER`, 'Zama FHE.allow() — Result hidden from you');
      await this.wait(1800);
      this.elPrompt.classList.add('hidden');
      return;
    }

    if (action.kind === 'ITEM_SODA') {
      if (action.slotIndex !== undefined) this.renderer.setSlotItem('DEALER', action.slotIndex, null);
      this.sound.playSoda();
      const shell = this.fhe.currentShell;
      if (shell) {
        shell.status = 'REVEALED_PUBLIC';
        shell.revealedValue = Boolean(action.isLive);
        shell.proofHash = action.proofHash ?? null;
        this.fhe.chamberIndex++;
      }
      this.sound.playRack();
      this.renderer.triggerRack(Boolean(action.isLive));
      this.showTransientWhisper(
        `${this.opponentName} EJECTED ${action.isLive ? 'LIVE SHELL' : 'BLANK SHELL'}`,
        'Verified via Zama KMS Public Decryption'
      );
      this.syncCRT();
      await this.wait(1400);
      this.elPrompt.classList.add('hidden');
      return;
    }

    if (action.kind === 'ITEM_SAW') {
      if (action.slotIndex !== undefined) this.renderer.setSlotItem('DEALER', action.slotIndex, null);
      this.sound.playSaw();
      this.renderer.setSawed(true);
      this.syncCRT();
      return;
    }

    if (action.kind === 'ITEM_CUFFS') {
      if (action.slotIndex !== undefined) this.renderer.setSlotItem('DEALER', action.slotIndex, null);
      this.sound.playCuffs();
      this.playerCuffed = true;
      this.showTransientWhisper(`${this.opponentName} CUFFED YOU`, 'Your next turn will be skipped.');
      await this.wait(1400);
      this.elPrompt.classList.add('hidden');
      return;
    }

    if (action.kind === 'ITEM_MEDKIT') {
      if (action.slotIndex !== undefined) this.renderer.setSlotItem('DEALER', action.slotIndex, null);
      this.sound.playHeal();
      this.dealerHP = Math.min(this.maxHP, this.dealerHP + 1);
      this.syncCRT();
      return;
    }

    if (action.kind === 'MAGAZINE_RELOAD' && action.chamber) {
      this.fhe.chamber = action.chamber.map((c: EncryptedShell) => ({ ...c }));
      this.fhe.chamberIndex = 0;
      const liveCount = action.chamber.filter((c) => c._secretIsLive).length;
      const blankCount = action.chamber.length - liveCount;
      const myItems = this.pvp.mySeat === 1 ? action.hostItems : action.guestItems;
      const oppItems = this.pvp.mySeat === 1 ? action.guestItems : action.hostItems;
      myItems?.forEach((it, i) => this.renderer.setSlotItem('PLAYER', i, it));
      oppItems?.forEach((it, i) => this.renderer.setSlotItem('DEALER', i, it));
      this.renderer.showShellLineup(liveCount, blankCount);
      this.sound.playShellClink();
      this.elShellCounts.innerHTML = `<span class="count-live">${liveCount} LIVE</span><span class="count-blank">${blankCount} BLANK</span>`;
      this.elShellBanner.classList.remove('hidden');
      await this.wait(1600);
      this.elShellBanner.classList.add('hidden');
      this.renderer.hideShellLineup();
      this.syncCRT();
      return;
    }

    if (action.kind === 'SHOOT_OPPONENT' || action.kind === 'SHOOT_SELF') {
      const aimedAtMe = action.kind === 'SHOOT_OPPONENT';
      if (aimedAtMe) {
        this.renderer.setDealerPose('AIM');
        this.renderer.setShotgunPose('DEALER_AIM_PLAYER');
        this.renderer.setSuspenseZoom(1.06);
      } else {
        this.renderer.setDealerPose('IDLE');
        this.renderer.setShotgunPose('DEALER_AIM_SELF');
      }
      this.sound.playRack();
      this.sound.playHeartbeat();
      await this.wait(720);
      this.renderer.setSuspenseZoom(1.0);

      const shell = this.fhe.currentShell;
      if (shell) {
        shell.status = 'REVEALED_PUBLIC';
        shell.revealedValue = Boolean(action.isLive);
        shell.proofHash = action.proofHash ?? null;
        this.fhe.chamberIndex++;
      }

      const isLive = Boolean(action.isLive);
      const dmg = this.renderer.isSawed ? 2 : 1;
      this.renderer.triggerFire(isLive, aimedAtMe ? 'PLAYER' : 'DEALER');

      if (isLive) {
        this.sound.playBlast(this.renderer.isSawed);
        if (aimedAtMe) {
          this.playerHP = Math.max(0, this.playerHP - dmg);
          this.renderer.triggerDefibBlackout();
          this.sound.playDefibRevival();
        } else {
          this.dealerHP = Math.max(0, this.dealerHP - dmg);
          this.renderer.triggerDealerFlinch();
        }
      } else {
        this.sound.playDryClick();
      }

      this.renderer.setSawed(false);
      this.syncCRT();
      await this.wait(1050);
      this.renderer.setDealerPose('IDLE');
      this.renderer.setShotgunPose('REST');

      if (this.checkRoundOutcome()) return;

      if (!aimedAtMe && !isLive) {
        this.setPhase('DEALER_TURN');
        this.setPhaseTag(`${this.opponentName} EXTRA TURN`, true);
        this.syncCRT();
        return;
      }

      if (this.playerCuffed) {
        this.playerCuffed = false;
        this.setPhase('DEALER_TURN');
        this.setPhaseTag(`${this.opponentName} TURN`, true);
        this.syncCRT();
        return;
      }

      this.setPhase('PLAYER_TURN');
      this.setPhaseTag('YOUR TURN', false);
      this.syncCRT();
    }
  }

  private returnToHub(): void {
    if (this.gameMode === 'PVP') {
      this.pvp.leaveMatch();
    }
    this.elTopBar.classList.add('hidden');
    this.elWaiver.classList.add('hidden');
    this.elPvpOverlay.classList.add('hidden');
    this.elEndModal.classList.add('hidden');
    this.elAimBar.classList.add('hidden');
    this.elPrompt.classList.add('hidden');
    this.elLandingHub.classList.remove('hidden');
    this.setPhase('WAIVER');
  }

}
