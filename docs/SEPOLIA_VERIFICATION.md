# Ethereum Sepolia End-to-End Verification Report

This report documents the live deployment and end-to-end on-chain verification of **`Deadlock.sol`** on **Ethereum Sepolia (Chain ID `11155111`)** using Zama Protocol (`@fhevm/solidity@0.13.4` + `@zama-fhe/relayer-sdk@0.4.5`).

All raw JSON logs are also stored in [`deployments/sepolia/Deadlock.json`](../deployments/sepolia/Deadlock.json) and [`deployments/sepolia/e2e_verification_log.json`](../deployments/sepolia/e2e_verification_log.json).

---

## 1. Deployment Metadata

- **Network:** Ethereum Sepolia Testnet (`chainId: 11155111`)
- **Contract Address:** [`0x418BDB683Bfc9107E699339162Ad39e53Ed70127`](https://sepolia.etherscan.io/address/0x418BDB683Bfc9107E699339162Ad39e53Ed70127)
- **Deployer Wallet:** `0xD21D0E3c577C5F837db73DE4B0183DdC5CF99d0A`
- **Deploy Tx Hash:** [`0x8dc1f04cde14945e1ea2aeb91ef83477a5d2c184ff8ec5da623ee33618abaa5e`](https://sepolia.etherscan.io/tx/0x8dc1f04cde14945e1ea2aeb91ef83477a5d2c184ff8ec5da623ee33618abaa5e)
- **Block Number:** `12342515`
- **Gas Used:** `21,603,063`
- **Deploy Cost:** `0.001100893105823961 ETH` (at ~`0.05 gwei`)

---

## 2. Step-by-Step Live E2E Execution Trace

### Step 1 — Start Solo Match & Run 4-Layer FHE Butterfly Shuffle (`startGame()`)
- **Tx Hash:** [`0x9e44e50d0b6ff9874d29985e8a721f05faa0367f76733d81a242fb2ae145a697`](https://sepolia.etherscan.io/tx/0x9e44e50d0b6ff9874d29985e8a721f05faa0367f76733d81a242fb2ae145a697)
- **Block:** `12342525` | **Gas Used:** `1,899,801`
- **Emitted Events:** `GameStarted(gameId=1, round=1, maxHP=2)` & `MagazineLoaded(chamberSize=4, liveCount=2, blankCount=2)`
- **Returned Encrypted Handles (`getChamberHandles(1)`):**
  1. `0x8543f8cfce7cc497ff3836fccce435fdef2c7c3311ff0000000000aa36a70000`
  2. `0x461b6fed3c8d644e9ff1262cae74cbdd9aba55ec31ff0000000000aa36a70000`
  3. `0x8ef236df6b360f736cd0d2b1ad746b20c17d638befff0000000000aa36a70000`
  4. `0xd87ac70086220f750eaf4c42b3510b151995cc1509ff0000000000aa36a70000`

### Step 2 — Fire Shotgun & Request Public KMS Decryption (`shootDealer(1)`)
- **Tx Hash:** [`0xcbdc4959fb4ed790378ed6a6d018056c98384068a6d179bd3794c38f49b48607`](https://sepolia.etherscan.io/tx/0xcbdc4959fb4ed790378ed6a6d018056c98384068a6d179bd3794c38f49b48607)
- **Block:** `12342530` | **Gas Used:** `288,082`
- **Action:** Marked handle `0x8543f8cfce7cc497ff3836fccce435fdef2c7c3311ff0000000000aa36a70000` publicly decryptable via `FHE.makePubliclyDecryptable()` and emitted `RevealRequested`.

### Step 3 — Zama Sepolia KMS Public Decryption & On-Chain `FHE.checkSignatures()` (`resolveAction()`)
- **SDK Call:** `instance.publicDecrypt(["0x8543f8cfce7cc497ff3836fccce435fdef2c7c3311ff0000000000aa36a70000"])`
- **KMS Result:** `clearValues = false` (`BLANK / BLUE`), `abiEncodedClearValues = 0x0000...0000`, `decryptionProof` length = `914 hex chars`
- **On-Chain Resolution Tx Hash:** [`0x4b06ec57a451a8cbe7e0e1d603f4c7d7a4b7463b7e16fcfa76a5ce886d991f65`](https://sepolia.etherscan.io/tx/0x4b06ec57a451a8cbe7e0e1d603f4c7d7a4b7463b7e16fcfa76a5ce886d991f65)
- **Block:** `12342546` | **Gas Used:** `485,890`
- **Verified Post-Tx State (`getGameState(1)`):**
  - `playerHP = 2`, `dealerHP = 2` (Blank dealt 0 damage)
  - `cursor = 1`, `liveRemaining = 2`, `blankRemaining = 1`
  - `phase = 3` (`DEALER_TURN`)

### Step 4 & 5 — 2-Player PvP On-Chain Lobby Discovery & Teardown
- **`createPvPGame()`:** [`0x78c91798330a789a39c6650f17c93278dd63d01d78f434ffb3b4376bf3c6163e`](https://sepolia.etherscan.io/tx/0x78c91798330a789a39c6650f17c93278dd63d01d78f434ffb3b4376bf3c6163e) (Block `12342534`, Gas `592,661`) -> `getOpenLobbies()` returned `["2"]`.
- **`cancelPvPLobby(2)`:** [`0xda50ae48abc561711863383f761b75f1ceff900cdb8e5ffe63e5f2fe202ced3e`](https://sepolia.etherscan.io/tx/0xda50ae48abc561711863383f761b75f1ceff900cdb8e5ffe63e5f2fe202ced3e) (Block `12342536`, Gas `46,196`) -> `getOpenLobbies()` returned `[]`.

---

## 3. How Judges Can Independently Verify

1. Open [`https://sepolia.etherscan.io/address/0x418BDB683Bfc9107E699339162Ad39e53Ed70127`](https://sepolia.etherscan.io/address/0x418BDB683Bfc9107E699339162Ad39e53Ed70127) and inspect all 6 transactions above.
2. Open `frontend/dist/index.html`, click **`HOW IT WORKS`** -> **`CONNECT METAMASK (SEPOLIA)`** — the deployed address is already pre-loaded.
3. Click **`FAIRNESS`** (or press `TAB` in-game) to inspect live ciphertext handles and proof logs.
