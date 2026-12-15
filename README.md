<p align="center">
  <img src="docs/images/banner_title.png" alt="DEADLOCK — Confidential Buckshot Roulette on Zama FHEVM" width="100%" />
</p>

<h1 align="center">DEADLOCK</h1>

<p align="center">
  <strong>Confidential Buckshot Roulette Powered by Zama Protocol (FHEVM) on Ethereum Sepolia</strong><br/>
  <em>A high-stakes tabletop duel of nerve, probability, and cryptographically hidden 12-gauge shells — playable Solo vs. The Dealer or 1v1 Online Multiplayer.</em>
</p>

<p align="center">
  <a href="https://sepolia.etherscan.io/address/0x418BDB683Bfc9107E699339162Ad39e53Ed70127"><img src="https://img.shields.io/badge/Sepolia_Contract-0x418B...0127-d9a043?style=for-the-badge" alt="Sepolia Contract" /></a>
  <img src="https://img.shields.io/badge/Zama_FHEVM-@fhevm%2Fsolidity_0.13.4-b83227?style=for-the-badge" alt="Zama FHEVM" />
  <img src="https://img.shields.io/badge/KMS_Proof-FHE.checkSignatures_Verified-4a6b53?style=for-the-badge" alt="KMS Proof Verified" />
  <img src="https://img.shields.io/badge/Modes-Solo_%2B_1v1_PvP-2b2620?style=for-the-badge" alt="Solo and 1v1 PvP" />
</p>

> **Disclaimer:** This project is not audited, endorsed or operated by Zama. Use at your own risk.

---

## Table of Contents

1. [Executive Summary & Hackathon Alignment](#1-executive-summary--hackathon-alignment)
2. [Live Ethereum Sepolia Deployment & Verified Transactions](#2-live-ethereum-sepolia-deployment--verified-transactions)
3. [Why Zama FHEVM Is Essential for DEADLOCK](#3-why-zama-fhevm-is-essential-for-deadlock)
4. [Cryptographic Architecture & Oblivious Butterfly Shuffle](#4-cryptographic-architecture--oblivious-butterfly-shuffle)
5. [Gameplay Showcase & Visual Tour](#5-gameplay-showcase--visual-tour)
6. [2-Player Online PvP Matchmaking](#6-2-player-online-pvp-matchmaking)
7. [Smart Contract API Reference (`Deadlock.sol`)](#7-smart-contract-api-reference-deadlocksol)
8. [Repository Structure](#8-repository-structure)
9. [Quickstart: Compile, Test, Deploy & Run Locally](#9-quickstart-compile-test-deploy--run-locally)
10. [Companion Technical Documentation](#10-companion-technical-documentation)

---

## 1. Executive Summary & Hackathon Alignment

**DEADLOCK** is built for the **Zama Developer Program — Mainnet Season 5: Confidential Gaming** track. It brings the psychological tension of *Buckshot Roulette* on-chain with **zero trusted dealer server** and **zero information leakage** in EVM storage or mempool.

### Direct Mapping to Zama Season 5 Judging Criteria

| Judging Question | How DEADLOCK Satisfies It (Verified On-Chain) |
| :--- | :--- |
| **Where the game involves chance, is randomness generated onchain and can players verify the outcome?** | **Yes.** Every magazine reload generates on-chain encrypted randomness via `FHE.randEbool()` inside `Deadlock.sol::_loadAndShuffleMagazine()` and permutes `ebool[8]` through a **4-Layer Disjoint Butterfly Oblivious Swap Network** (~320k sequential HCU depth vs. Zama's 5M limit). Every shot or Soda eject calls `FHE.makePubliclyDecryptable()`, fetches a cryptographic KMS proof via `@zama-fhe/relayer-sdk` `publicDecrypt()`, and verifies it on-chain via `FHE.checkSignatures()` before mutating HP or turns. At round end, `_openFairnessAudit()` makes all remaining handles publicly decryptable for full post-game auditing. |
| **Does the game work end-to-end on Sepolia? Can a full round be played and verified?** | **Yes.** `Deadlock.sol` is deployed live on **Ethereum Sepolia (`11155111`)** at [`0x418BDB683Bfc9107E699339162Ad39e53Ed70127`](https://sepolia.etherscan.io/address/0x418BDB683Bfc9107E699339162Ad39e53Ed70127). We executed and documented a live end-to-end playtest including `startGame()` (encrypted `ebool[4]` shuffle), `shootDealer()`, real Zama Sepolia KMS `publicDecrypt()` (914-byte proof), on-chain `resolveAction()` (`FHE.checkSignatures()` confirmed in Block `12342546`), and on-chain 2-player PvP lobby lifecycle (`createPvPGame` -> `getOpenLobbies` -> `cancelPvPLobby`). See [`docs/SEPOLIA_VERIFICATION.md`](docs/SEPOLIA_VERIFICATION.md). |
| **Does FHE unlock a mechanic impossible on a public blockchain?** | **Yes.** In both Solo and **1v1 PvP**, the **Magnifying Glass** calls `FHE.allow(chambers[cursor], msg.sender)` so **only the active player** can privately decrypt the next shell via EIP-712 User Decryption — their human rival and every Ethereum validator remain cryptographically blind. |

---

## 2. Live Ethereum Sepolia Deployment & Verified Transactions

All transactions below were executed live on **Ethereum Sepolia (Chain ID `11155111`)** against Zama's Sepolia FHEVM coprocessor and KMS (`ZamaEthereumConfig`).

- **Contract Address:** [`0x418BDB683Bfc9107E699339162Ad39e53Ed70127`](https://sepolia.etherscan.io/address/0x418BDB683Bfc9107E699339162Ad39e53Ed70127)
- **Deployer Address:** `0xD21D0E3c577C5F837db73DE4B0183DdC5CF99d0A`
- **Compiler:** Solidity `0.8.24` (`evmVersion: cancun`, `viaIR: true`, `optimizer: 200 runs`, bytecode size `14,175 bytes`)
- **Zama Solidity Library:** `@fhevm/solidity@0.13.4` (`ZamaEthereumConfig`)
- **Total Sepolia ETH Spent (Deploy + Full E2E Playtest):** `0.0012698 ETH`

| # | On-Chain Action | Block | Gas Used | Sepolia Etherscan Verification |
| :-: | :--- | :---: | :---: | :--- |
| 0 | **Deploy `Deadlock.sol`** | `12342515` | `21,603,063` | [`0x8dc1f04c...18abaa5e`](https://sepolia.etherscan.io/tx/0x8dc1f04cde14945e1ea2aeb91ef83477a5d2c184ff8ec5da623ee33618abaa5e) |
| 1 | **`startGame()`** — 4-Layer FHE Butterfly Shuffle (`2 LIVE / 2 BLANK` -> `ebool[4]`) | `12342525` | `1,899,801` | [`0x9e44e50d...2ae145a697`](https://sepolia.etherscan.io/tx/0x9e44e50d0b6ff9874d29985e8a721f05faa0367f76733d81a242fb2ae145a697) |
| 2 | **`shootDealer(1)`** — `FHE.makePubliclyDecryptable(chambers[0])` | `12342530` | `288,082` | [`0xcbdc4959...8f49b48607`](https://sepolia.etherscan.io/tx/0xcbdc4959fb4ed790378ed6a6d018056c98384068a6d179bd3794c38f49b48607) |
| 3 | **`resolveAction(1, false, cleartexts, proof)`** — Verified 914-byte Zama KMS proof via `FHE.checkSignatures()` -> `BLANK (BLUE)` | `12342546` | `485,890` | [`0x4b06ec57...6d991f65`](https://sepolia.etherscan.io/tx/0x4b06ec57a451a8cbe7e0e1d603f4c7d7a4b7463b7e16fcfa76a5ce886d991f65) |
| 4 | **`createPvPGame()`** — Open 1v1 PvP Lobby (`gameId = 2`, `getOpenLobbies() => [2]`) | `12342534` | `592,661` | [`0x78c91798...3c6163e`](https://sepolia.etherscan.io/tx/0x78c91798330a789a39c6650f17c93278dd63d01d78f434ffb3b4376bf3c6163e) |
| 5 | **`cancelPvPLobby(2)`** — Clean lobby teardown (`getOpenLobbies() => []`) | `12342536` | `46,196` | [`0xda50ae48...202ced3e`](https://sepolia.etherscan.io/tx/0xda50ae48abc561711863383f761b75f1ceff900cdb8e5ffe63e5f2fe202ced3e) |

### Live Encrypted `ebool[4]` Ciphertext Handles Observed on Sepolia (`gameId = 1`)

```text
Slot 0: 0x8543f8cfce7cc497ff3836fccce435fdef2c7c3311ff0000000000aa36a70000  -> KMS Verified: BLANK (false)
Slot 1: 0x461b6fed3c8d644e9ff1262cae74cbdd9aba55ec31ff0000000000aa36a70000  -> SEALED (Encrypted)
Slot 2: 0x8ef236df6b360f736cd0d2b1ad746b20c17d638befff0000000000aa36a70000  -> SEALED (Encrypted)
Slot 3: 0xd87ac70086220f750eaf4c42b3510b151995cc1509ff0000000000aa36a70000  -> SEALED (Encrypted)
```

*(Note the `0xaa36a7` suffix encoding Sepolia Chain ID `11155111` directly inside Zama's native FHEVM ciphertext handles.)*

---

## 3. Why Zama FHEVM Is Essential for DEADLOCK

On a standard EVM chain, **Buckshot Roulette is impossible without a centralized server**:
- Every storage slot (`chambers[0..7]`) is publicly readable via `eth_getStorageAt`.
- Commit-reveal schemes break down in Solo play (no honest second party) and leak information or enable griefing/aborting in 2-player PvP when one player uses a **Magnifying Glass** to inspect only the next shell.

**Zama FHEVM** solves all three problems natively inside `Deadlock.sol`:
1. **Confidential Chamber State (`ebool[8]`):** Shell order is encrypted on-chain; neither players, opponents, nor validators can inspect upcoming shells.
2. **Selective Private Access Control (`FHE.allow`):** The Magnifying Glass grants decryption permission **exclusively to `msg.sender`** for `chambers[cursor]`, decrypted off-chain via EIP-712 User Decryption.
3. **Trustless Public Resolution (`FHE.makePubliclyDecryptable` + `FHE.checkSignatures`):** Firing or ejecting a shell reveals only that single shell with a threshold KMS signature verified on-chain.

---

## 4. Cryptographic Architecture & Oblivious Butterfly Shuffle

```mermaid
flowchart LR
    A["startGame() / joinPvPGame()"] --> B["Init Exact Counts\nFHE.asEbool(i < liveCount)"]
    B --> C["4-Layer Disjoint Butterfly\nFHE.randEbool() + FHE.select()\n~320k Seq HCU Depth"]
    C --> D["Encrypted Chamber\nebool[8] + FHE.allowThis()"]
    D --> E["Magnifying Glass\nFHE.allow(shell, msg.sender)\nEIP-712 Private Peek"]
    D --> F["Shot / Soda Eject\nFHE.makePubliclyDecryptable()"]
    F --> G["Zama Relayer SDK\npublicDecrypt(handle)"]
    G --> H["resolveAction()\nFHE.checkSignatures()\nMutate HP & Turn"]
```

### Why a 4-Layer Disjoint Butterfly Network?
A naive Fisher-Yates shuffle in FHE requires $O(n^2)$ sequential homomorphic muxes, which quickly approaches Zama's sequential HCU (Homomorphic Computation Unit) depth limit (`5,000,000`). Our **4-Layer Disjoint Butterfly Oblivious Swap Network** executes disjoint swap pairs in parallel across 4 fixed layers:
- **Exact Cardinality Guarantee:** Swapping `a, b` via `FHE.select(swapBit, b, a)` and `FHE.select(swapBit, a, b)` mathematically preserves the exact publicly announced Live/Blank count.
- **Low Sequential HCU Depth:** Strictly 4 sequential swap layers (**~320k sequential HCU**, <7% of Zama's 5M sequential cap).
- **Zero Cheating AI in Solo Mode:** `triggerDealerTurn()` never accesses encrypted handles; it calculates optimal probabilities solely from publicly known `liveRemaining` and `blankRemaining`.

For the full cryptographic specification, see [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## 5. Gameplay Showcase & Visual Tour

DEADLOCK features a custom **6-layer 2.5D parallax Canvas engine** with bespoke art-directed assets, a **4-pose dynamic Dealer sprite sheet** (`IDLE`, `LOAD`, `AIM`, `HIT`), procedural WebAudio synthesis (gunshot blast, rack clack, shell insert, heartbeat suspense, and defibrillator shock revival), and a unified industrial **Aged Amber / Dirty Bone / Dried Blood Rust** aesthetic.

| Shell-by-Shell Chamber Loading | First-Person Aiming & Tactical Choice |
| :---: | :---: |
| ![Shell Loading](docs/images/gameplay_shell_load.png) | ![First-Person Aiming](docs/images/gameplay_aiming.png) |
| **Dealer Blast-Back Into Shadow (Live Hit)** | **4-Step Visual Onboarding (`HOW TO PLAY`)** |
| ![Dealer Blasted Back](docs/images/gameplay_dealer_hit.png) | ![Visual Onboarding](docs/images/howto_onboarding.png) |
| **Judge Architecture & Sepolia Connect (`HOW IT WORKS`)** | **Live Zama FHEVM Fairness Audit (`CRT-04`)** |
| ![How It Works](docs/images/how_it_works_zama.png) | ![FHE Fairness Audit](docs/images/fhe_fairness_audit.png) |

---

## 6. 2-Player Online PvP Matchmaking

<p align="center">
  <img src="docs/images/pvp_lobby.png" alt="1v1 Underground Tables Matchmaking Lobby" width="85%" />
</p>

DEADLOCK supports **1v1 Confidential PvP** with zero external matchmaking server required:
- **1-Click `QUICK MATCH`:** Calls `Deadlock.sol::quickMatchPvP()` on Sepolia (or instant cross-tab `BroadcastChannel` sync in Local FHEVM Sim mode) — joins the first open table immediately or opens a new table (`#DL-XXXX`).
- **Live Open Tables & Invite Links:** Browse open tables via `getOpenLobbies()` and click **`SIT DOWN`**, or share `?room=DL-XXXX`.
- **True Asymmetric Information:** Both seats receive all 5 items (including Magnifying Glass & Handcuffs). When Player 1 peeks with the Magnifying Glass, `FHE.allow()` decrypts the shell *only* for Player 1 while Player 2 sees `"RIVAL PEEKED CHAMBER — HIDDEN FROM YOU"`.

---

## 7. Smart Contract API Reference (`Deadlock.sol`)

| Function | Access | FHEVM Operations | Purpose |
| :--- | :--- | :--- | :--- |
| `startGame()` | Public | `FHE.asEbool`, `FHE.randEbool`, `FHE.select`, `FHE.allowThis` | Starts a 3-round Solo match & shuffles encrypted chamber |
| `createPvPGame()` | Public | — | Opens a 1v1 lobby and registers it in `openLobbies[]` |
| `joinPvPGame(gameId)` | Public | 4-Layer Butterfly Shuffle | Joins open lobby & starts Round 1 PvP duel |
| `quickMatchPvP()` | Public | 4-Layer Butterfly Shuffle | 1-click matchmaking: joins first open table or creates one |
| `cancelPvPLobby(gameId)` | Host | — | Cancels an open waiting lobby cleanly |
| `getOpenLobbies()` | View | — | Returns all active open PvP table IDs |
| `useMagnifyingGlass(gameId, slot)` | Active Seat | `FHE.allow(shell, msg.sender)` | Grants private EIP-712 decryption on current shell |
| `useSoda(gameId, slot)` | Active Seat | `FHE.makePubliclyDecryptable` | Ejects & publicly reveals current shell without firing |
| `useHandsaw(gameId, slot)` | Active Seat | — | Sets `damageMultiplier = 2` for next shot |
| `useHandcuffs(gameId, slot)` | Active Seat | — | Skips opponent's next turn |
| `useMedkit(gameId, slot)` | Active Seat | — | Restores `+1 HP` (locked at `<= 2 HP` in Round 3 Sudden Death) |
| `shootDealer(gameId)` / `shootSelf(gameId)` | Active Seat | `FHE.makePubliclyDecryptable` | Requests public KMS reveal for the active shell |
| `triggerDealerTurn(gameId)` | Solo Player | `FHE.makePubliclyDecryptable` | Executes fair probabilistic Dealer AI turn |
| `resolveAction(gameId, isLive, cleartexts, proof)` | Participant | `FHE.checkSignatures` | Verifies KMS proof on-chain and applies damage/turn logic |
| `getChamberHandles(gameId)` | View | `ebool.unwrap` | Returns raw `bytes32[]` ciphertext handles for Fairness Audit |

### ERC-7984 Confidential Table Vault (`DeadlockConfidentialVault.sol`)

DEADLOCK integrates Zama's **ERC-7984 Confidential Token** pattern via `contracts/DeadlockConfidentialVault.sol`, supporting four confidential table chip assets (`cUSDT`, `cUSDC`, `cETH`, `cZAMA`) with `euint64` encrypted balances and holder-only EIP-712 decryption:

| Function | FHEVM Operations | Purpose |
| :--- | :--- | :--- |
| `requestFaucet(tokenId)` | `FHE.asEuint64`, `FHE.add`, `FHE.allowThis`, `FHE.allow` | Mints encrypted testnet chips (`cUSDT`/`cUSDC`/`cETH`/`cZAMA`) |
| `confidentialTransfer(tokenId, to, encAmount, proof)` | `FHE.fromExternal`, `FHE.ge`, `FHE.select`, `FHE.sub`, `FHE.add` | Branchless confidential transfer without leaking balances |
| `lockTableWager(gameId, tokenId, encWager, proof)` | `FHE.fromExternal`, `FHE.select`, `FHE.add` | Locks encrypted `euint64` wager into a table pot |
| `settleTableWager(gameId, winner)` | `FHE.add`, `FHE.allow` | Credits the encrypted pot to the match winner |
| `confidentialBalanceOf(tokenId, account)` / `getAllBalanceHandles(account)` | `euint64.unwrap` | Returns `bytes32` handles for holder-only EIP-712 `userDecrypt` |

### Universal EVM Wallet & Multi-Device Responsive Frontend

- **Universal EVM Wallet Support (`WalletDiscovery.ts`, `SepoliaFHEClient.ts`):** EIP-6963 multi-injected wallet discovery (MetaMask, Rabby, Coinbase, Trust, Phantom, Brave, OKX, etc.) + WalletConnect v2 QR & mobile deep links, with automatic Ethereum Sepolia (`11155111`) detection and one-click network switching.
- **Responsive Mobile & Desktop Experience (`SceneConfig.ts`, `Renderer25D.ts`, `styles.css`):** Adaptive 2.5D scene layout, unified touch (`pointerdown`) input, safe-area insets, and verified zero-overflow layouts across desktop (`1280x720`), mobile portrait (`390x844`, `360x780`), and mobile landscape (`844x390`).

---

## 8. Repository Structure

```text
deadlock-zama-s5/
├── contracts/
│   ├── Deadlock.sol                  # Core Zama FHEVM Solo + 1v1 PvP smart contract
│   └── DeadlockConfidentialVault.sol # ERC-7984 multi-token (cUSDT/cUSDC/cETH/cZAMA) encrypted wager vault
├── deploy/
│   ├── 01_deploy_deadlock.ts         # Hardhat deploy script for Deadlock.sol
│   └── 02_deploy_confidential_vault.ts # Hardhat deploy script for DeadlockConfidentialVault.sol
├── deployments/sepolia/
│   ├── Deadlock.json                 # Live Sepolia deployment artifact & ABI
│   └── e2e_verification_log.json     # Recorded live Sepolia tx hashes, handles & KMS proof
├── test/
│   ├── Deadlock.ts                   # Hardhat FHEVM test suite for Deadlock.sol
│   └── DeadlockConfidentialVault.ts  # Hardhat FHEVM E2E test suite for ERC-7984 vault
├── docs/
│   ├── ARCHITECTURE.md               # Deep cryptographic & HCU architecture specification
│   ├── SEPOLIA_VERIFICATION.md       # Reproducible Sepolia E2E verification report
│   ├── GAMEPLAY_GUIDE.md             # Complete rules, items & 1v1 multiplayer guide
│   └── images/                       # Verified gameplay & UI screenshots
├── frontend/
│   ├── index.html                    # Minimal Style-1 Title Screen, Wallet Modal, 4-Step Onboarding & Modals
│   ├── vercel.json                   # Vercel Vite production deployment config
│   └── src/
│       ├── assets/tokens/            # Retro-industrial pixel-art ERC-7984 token icons & Zama badge
│       ├── engine/SceneConfig.ts     # Adaptive desktop/mobile portrait/landscape scene layout
│       ├── engine/Renderer25D.ts     # 6-layer 2.5D parallax Canvas engine & 4-pose Dealer state machine
│       ├── fhe/ConfidentialTokens.ts # ERC-7984 token metadata, vault ABI & formatting helpers
│       ├── fhe/WalletDiscovery.ts    # EIP-6963 multi-wallet discovery & mobile WalletConnect deep links
│       ├── fhe/SepoliaFHEClient.ts   # Universal EVM Wallet + WalletConnect v2 + ethers v6 + Zama Relayer SDK
│       ├── fhe/ZamaFHEEngine.ts      # Unified FHEVM state manager & Local FHEVM Simulator
│       ├── multiplayer/PvPMultiplayerEngine.ts # 1v1 matchmaking & live duel sync engine
│       ├── audio/SoundEngine.ts      # Procedural WebAudio SFX (blast, heartbeat, defib revival)
│       └── game/GameController.ts    # Full game loop, Solo AI, PvP sync, Wallet/ERC-7984 UI & CRT Audit
├── hardhat.config.ts
├── package.json
└── README.md
```

---

## 9. Quickstart: Compile, Test, Deploy & Run Locally

### Play Immediately (Frontend)
Build and open `frontend/dist/index.html` (or run the Vite dev server below) — the live Sepolia contract address (`0x418BDB683Bfc9107E699339162Ad39e53Ed70127`) is already pre-configured. Click **WALLET** (top-right on the Title Screen, in-game HUD, **HOW IT WORKS**, or **1v1 MULTIPLAYER**) to connect any EIP-6963 browser wallet or mobile wallet via WalletConnect v2, or play **Local FHEVM Sim** instantly offline (including 2-tab 1v1 multiplayer!).

### Run Frontend Dev Server & Production Build
```bash
cd frontend
npm install
npm run dev
npm run build
```

### Compile, Test & Deploy Smart Contracts (Requires Node.js >= 20 for Hardhat FHEVM Plugin)
```bash
npm install --legacy-peer-deps
npm test
npx hardhat compile
npx hardhat deploy --network sepolia
```

---

## 10. Companion Technical Documentation

- **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** — Mathematical proof of the 4-Layer Butterfly Oblivious Shuffle, HCU depth analysis, ACL security model, and PvP state machine.
- **[`docs/SEPOLIA_VERIFICATION.md`](docs/SEPOLIA_VERIFICATION.md)** — Full live Sepolia E2E audit trail with every transaction hash, block number, gas cost, encrypted `ebool` handle, and verified 914-byte KMS proof.
- **[`docs/GAMEPLAY_GUIDE.md`](docs/GAMEPLAY_GUIDE.md)** — Complete player manual covering shell probability, all 5 tactical items, Solo 3-round escalation, and 1v1 matchmaking.

---

## Disclaimer

This project is not audited, endorsed or operated by Zama. Use at your own risk.
