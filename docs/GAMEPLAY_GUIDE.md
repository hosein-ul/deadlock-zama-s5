# DEADLOCK — Gameplay & Tactical Manual

## 1. Core Philosophy
**DEADLOCK** is a psychological tabletop duel inspired by *Buckshot Roulette*. Every magazine begins by revealing the exact count of **Live (Red)** and **Blank (Blue)** shells on the steel table before shuffling them blind into a 12-gauge pump shotgun. Survival comes from counting remaining probabilities, sequencing your tabletop tools, and knowing when to gamble on firing at yourself.

## 2. Core Rules
- **Fire at Opponent (`SHOOT DEALER` / `SHOOT RIVAL`):** If Live, deals `1` damage (`2` if barrel is sawed off) and passes the turn. If Blank, passes the turn.
- **Fire at Yourself (`SHOOT SELF`):** If Blank, you keep the initiative and earn an **immediate extra turn**. If Live, you take damage and trigger a **Defibrillator Blackout & Shock Revival** (losing 1 charge) while passing the turn.
- **3 Escalating Solo Rounds:**
  - **Round I:** 2 Defibrillator Charges · 4 Shells
  - **Round II:** 4 Defibrillator Charges · 6 Shells · Tabletop tools active
  - **Round III (Sudden Death):** 5 Defibrillator Charges · 8 Shells · Healing (`Medkit`) locks when dropping to `<= 2` charges.

## 3. Five Tabletop Tools
| Tool | Effect | Zama FHEVM Primitive |
| :--- | :--- | :--- |
| **Magnifying Glass** | Privately inspect the next shell in the chamber | `FHE.allow(shell, msg.sender)` + EIP-712 User Decrypt |
| **Soda Can** | Rack the shotgun to eject & reveal the current shell without firing | `FHE.makePubliclyDecryptable()` + KMS `checkSignatures()` |
| **Handsaw** | Saw off the barrel so the next Live shot deals `2x` damage | On-chain `damageMultiplier = 2` |
| **Handcuffs** | Bind the opponent to skip their next turn | On-chain `dealerHandcuffed` / `playerHandcuffed` |
| **Medkit** | Restore `+1` Defibrillator Charge (up to round max; locked in Round 3 Sudden Death `<=2`) | On-chain HP restoration |

## 4. Playing 1v1 Multiplayer
1. From the Title Screen, select **`1v1 MULTIPLAYER`**.
2. Enter your callsign and click **`QUICK MATCH — FIND OPPONENT`** (joins an open table immediately or creates `#DL-XXXX`), or click **`SIT DOWN`** on any live open table.
3. To test locally without gas, open `frontend/dist/index.html` in **two browser tabs** simultaneously — both tabs discover each other and play a full synchronized 1v1 match with private Magnifying Glass peeks.
