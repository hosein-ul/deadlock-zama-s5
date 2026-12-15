# DEADLOCK — Cryptographic & Systems Architecture

This document details the FHEVM smart contract design, Homomorphic Computation Unit (HCU) budget, access-control model, and 2-player PvP state machine powering **DEADLOCK** on **Zama Protocol (Ethereum Sepolia)**.

---

## 1. Threat Model & Privacy Guarantees

| Threat Vector | Naive Public EVM Contract | DEADLOCK on Zama FHEVM |
| :--- | :--- | :--- |
| Reading upcoming shells from storage (`eth_getStorageAt`) | Trivial — game is broken | **Impossible** — `chambers[0..7]` stores `ebool` ciphertext handles |
| Validator / MEV front-running shell order | Trivial via mempool/state | **Impossible** — shuffle uses on-chain `FHE.randEbool()` |
| Rival seeing your Magnifying Glass peek in 1v1 PvP | Leaks if revealed on-chain | **Impossible** — `FHE.allow(shell, msg.sender)` restricts EIP-712 decryption strictly to caller |
| Forging a Blank result when hit by a Live shell | Possible without proof | **Impossible** — `resolveAction()` enforces `FHE.checkSignatures()` against Zama KMS |
| Dealer AI cheating in Solo mode | Possible if server-side | **Impossible** — `triggerDealerTurn()` only reads public `liveRemaining` / `blankRemaining` |

---

## 2. 4-Layer Disjoint Butterfly Oblivious Swap Network

When `_loadAndShuffleMagazine()` executes for a magazine of size $n \in \{4, 6, 8\}$ with exact announced `liveCount` and `blankCount`:

1. **Deterministic Initialization:**
   ```solidity
   for (uint8 i = 0; i < n; i++) {
       g.chambers[i] = FHE.asEbool(i < liveCount);
   }
   ```
2. **Oblivious Swap Primitive:**
   ```solidity
   function _obliviousSwap(ebool[8] storage arr, uint8 i, uint8 j) internal {
       ebool swapBit = FHE.randEbool();
       ebool a = arr[i];
       ebool b = arr[j];
       arr[i] = FHE.select(swapBit, b, a);
       arr[j] = FHE.select(swapBit, a, b);
   }
   ```
   Because `swapBit` is an encrypted boolean, both `arr[i]` and `arr[j]` receive fresh ciphertexts on every swap. An observer cannot tell whether a swap occurred, yet the multiset $\{a, b\}$ is **mathematically invariant** — guaranteeing the exact announced number of Live and Blank shells.
3. **4 Disjoint Layers (Parallelizable HCU Depth):**
   - **Layer 1 (Adjacent):** `(0,1), (2,3), (4,5), (6,7)`
   - **Layer 2 (Stride-2):** `(0,2), (1,3), (4,6), (5,7)` (adapted for $n=6$)
   - **Layer 3 (Cross-Half):** `(i, i + n/2)` for $i \in [0, n/2)$
   - **Layer 4 (Final Mix + Wrap):** odd adjacent pairs + `(0, n-1)`
4. **HCU Budget Analysis:**
   - Each layer contains strictly disjoint index pairs, so the sequential HCU dependency depth is **4 swap layers** (~`320,000` sequential HCU vs. Zama's `5,000,000` sequential HCU cap and `20,000,000` global HCU cap).
   - Confirmed live on Sepolia: `startGame()` ($n=4$) consumed `1,899,801` EVM gas in Block `12342525` (`tx: 0x9e44e50d0b6ff9874d29985e8a721f05faa0367f76733d81a242fb2ae145a697`).

---

## 3. Private vs. Public Decryption Flows

### A. Private User Decryption (Magnifying Glass)
1. Active player calls `useMagnifyingGlass(gameId, slot)`.
2. Contract verifies turn ownership (`_requireActiveTurn`), consumes the item slot, and calls `FHE.allow(g.chambers[g.cursor], msg.sender)`.
3. Contract emits `PrivatePeekGranted(gameId, msg.sender, cursor, shellHandle)`.
4. Frontend (`SepoliaFHEClient.ts`) generates an ephemeral NaCl keypair, signs an EIP-712 permit via MetaMask, and calls Zama Relayer `userDecrypt()`.
5. Only the caller receives the cleartext boolean (`LIVE` or `BLANK`); the shell remains `SEALED` on-chain.

### B. Verifiable Public Decryption (Shots & Soda Eject)
1. Active player calls `shootDealer(gameId)`, `shootSelf(gameId)`, or `useSoda(gameId, slot)`.
2. Contract calls `FHE.makePubliclyDecryptable(g.chambers[g.cursor])`, transitions to `GamePhase.AWAITING_REVEAL`, stores `g.pendingHandle`, and emits `RevealRequested`.
3. Client fetches `{ clearValues, abiEncodedClearValues, decryptionProof }` via `instance.publicDecrypt([pendingHandle])`.
4. Client submits `resolveAction(gameId, isLive, abiEncodedClearValues, decryptionProof)`.
5. Contract executes `FHE.checkSignatures(handlesList, abiEncodedCleartexts, decryptionProof)` and validates `abi.decode(abiEncodedCleartexts, (bool)) == isLive` before applying damage, handcuffs, extra-turn logic, or auto-reloading the next magazine.

---

## 4. 2-Player PvP Matchmaking & State Machine

`Deadlock.sol` natively supports both Solo and 1v1 PvP without a centralized backend:
- `WAITING_FOR_OPPONENT`: Created by `createPvPGame()` or `quickMatchPvP()` when no open table exists; tracked in `openLobbies[]`.
- `PLAYER_TURN` (Seat 1 / Host) <-> `DEALER_TURN` (Seat 2 / Guest in PvP mode, or Fair AI in Solo mode).
- Both seats share the exact same encrypted `ebool[8]` chamber, full 5-item pool, handcuffs skip-turn logic, and `AWAITING_REVEAL` KMS proof verification.
