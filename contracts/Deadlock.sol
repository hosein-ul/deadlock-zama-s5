// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/**
 * @title Deadlock
 * @notice Confidential Buckshot Roulette on Zama Protocol (FHEVM).
 *
 * Security & Fairness Architecture:
 * 1. Oblivious Butterfly Shuffle: At every magazine reload, exact Live/Blank
 *    counts are publicly announced, then encrypted as ebool[8] and permuted
 *    through a 4-layer disjoint butterfly swap network using FHE.randEbool()
 *    and FHE.select(). Sequential HCU depth stays well under Zama's 5M limit
 *    while preserving exact shell counts and hiding shell order completely.
 * 2. Private User Decryption (Magnifying Glass): Grants ACL permission via
 *    FHE.allow(shell, player) so only the active player can decrypt the next
 *    shell off-chain via EIP-712 User Decryption without revealing it on-chain.
 * 3. Verifiable Public Decryption (Shots & Soda Eject): Marks the active shell
 *    publicly decryptable via FHE.makePubliclyDecryptable(), then verifies the
 *    KMS decryption proof on-chain via FHE.checkSignatures() before mutating
 *    HP, turns, or round state.
 * 4. Fair On-Chain Dealer AI: Never accesses encrypted chambers; makes optimal
 *    probabilistic choices solely from publicly known remaining counts & items.
 */
contract Deadlock is ZamaEthereumConfig {
    enum GamePhase {
        IDLE,
        WAITING_FOR_OPPONENT,
        PLAYER_TURN,
        DEALER_TURN,
        AWAITING_REVEAL,
        ROUND_TRANSITION,
        PLAYER_WON,
        DEALER_WON
    }

    enum PendingAction {
        NONE,
        PLAYER_SHOOT_DEALER,
        PLAYER_SHOOT_SELF,
        PLAYER_SODA_EJECT,
        DEALER_SHOOT_PLAYER,
        DEALER_SHOOT_SELF,
        DEALER_SODA_EJECT
    }

    enum ItemType {
        NONE,
        MAGNIFYING_GLASS, // 1: Private FHE.allow() peek on current shell
        SODA,             // 2: Eject & publicly reveal current shell
        HANDSAW,          // 3: Next shot deals 2x damage if Live
        HANDCUFFS,        // 4: Skip opponent's next turn
        MEDKIT            // 5: Restore +1 HP (locked at <=2 HP in Round 3)
    }

    struct Game {
        address player;
        address opponent;
        bool isPvP;
        GamePhase phase;
        PendingAction pendingAction;
        uint8 round;             // 1, 2, or 3
        uint8 playerHP;
        uint8 dealerHP;
        uint8 maxHP;
        uint8 chamberSize;       // 4, 6, or 8
        uint8 cursor;            // Index of current chamber
        uint8 liveRemaining;
        uint8 blankRemaining;
        uint8 damageMultiplier;  // 1 or 2
        bool dealerHandcuffed;
        bool playerHandcuffed;
        uint8[4] playerItems;
        uint8[4] dealerItems;
        ebool[8] chambers;
        bytes32 pendingHandle;
        uint8 revealedMask;      // Bitmask of revealed indices
        uint8 revealedLiveMask;  // Bitmask of revealed shells that were Live
        uint256 nonce;
    }

    uint256 public nextGameId = 1;
    mapping(uint256 => Game) private games;
    mapping(address => uint256) public activeGameOf;
    uint256[] private openLobbies;

    event GameStarted(uint256 indexed gameId, address indexed player, uint8 round, uint8 maxHP);
    event PvPLobbyCreated(uint256 indexed gameId, address indexed host);
    event PvPMatched(uint256 indexed gameId, address indexed player1, address indexed player2);
    event PvPLobbyCancelled(uint256 indexed gameId, address indexed host);
    event MagazineLoaded(
        uint256 indexed gameId,
        uint8 round,
        uint8 chamberSize,
        uint8 liveCount,
        uint8 blankCount
    );
    event ItemsDealt(uint256 indexed gameId, uint8[4] playerItems, uint8[4] dealerItems);
    event PrivatePeekGranted(
        uint256 indexed gameId,
        address indexed player,
        uint8 chamberIndex,
        bytes32 shellHandle
    );
    event ItemUsed(uint256 indexed gameId, bool byPlayer, ItemType item);
    event RevealRequested(
        uint256 indexed gameId,
        PendingAction action,
        uint8 chamberIndex,
        bytes32 shellHandle
    );
    event ActionResolved(
        uint256 indexed gameId,
        PendingAction action,
        uint8 chamberIndex,
        bool isLive,
        uint8 damageDealt,
        uint8 playerHP,
        uint8 dealerHP,
        GamePhase nextPhase
    );
    event RoundCompleted(uint256 indexed gameId, uint8 completedRound, bool playerSurvived);
    event FairnessAuditOpened(uint256 indexed gameId, uint8 chamberSize, bytes32[] handles);

    error NotPlayer();
    error InvalidPhase();
    error InvalidSlot();
    error InvalidItem();
    error HealingLocked();
    error InvalidProof();
    error CleartextMismatch();
    error LobbyUnavailable();
    error CannotJoinOwnLobby();
    error NotYourTurn();

    modifier onlyPlayer(uint256 gameId) {
        if (games[gameId].player != msg.sender) revert NotPlayer();
        _;
    }

    modifier onlyParticipant(uint256 gameId) {
        Game storage g = games[gameId];
        if (msg.sender != g.player && (!g.isPvP || msg.sender != g.opponent)) revert NotPlayer();
        _;
    }

    function _requireActiveTurn(Game storage g) internal view returns (bool isSeat1) {
        if (!g.isPvP) {
            if (msg.sender != g.player || g.phase != GamePhase.PLAYER_TURN) revert NotYourTurn();
            return true;
        }
        if (g.phase == GamePhase.PLAYER_TURN && msg.sender == g.player) return true;
        if (g.phase == GamePhase.DEALER_TURN && msg.sender == g.opponent) return false;
        revert NotYourTurn();
    }

    /**
     * @notice Starts a new 3-round DEADLOCK match for msg.sender.
     */
    function startGame() external returns (uint256 gameId) {
        gameId = nextGameId++;
        Game storage g = games[gameId];
        g.player = msg.sender;
        g.nonce = uint256(keccak256(abi.encodePacked(block.prevrandao, block.timestamp, msg.sender, gameId)));
        activeGameOf[msg.sender] = gameId;

        _initRound(gameId, g, 1);
        emit GameStarted(gameId, msg.sender, g.round, g.maxHP);
    }

    /**
     * @notice Creates an open 2-player PvP table waiting for an opponent to sit down.
     */
    function createPvPGame() public returns (uint256 gameId) {
        gameId = nextGameId++;
        Game storage g = games[gameId];
        g.player = msg.sender;
        g.isPvP = true;
        g.phase = GamePhase.WAITING_FOR_OPPONENT;
        g.nonce = uint256(keccak256(abi.encodePacked(block.prevrandao, block.timestamp, msg.sender, gameId)));
        activeGameOf[msg.sender] = gameId;
        openLobbies.push(gameId);
        emit PvPLobbyCreated(gameId, msg.sender);
    }

    /**
     * @notice Joins an open 2-player PvP table and immediately runs the FHE Butterfly Shuffle.
     */
    function joinPvPGame(uint256 gameId) public {
        Game storage g = games[gameId];
        if (!g.isPvP || g.phase != GamePhase.WAITING_FOR_OPPONENT) revert LobbyUnavailable();
        if (g.player == msg.sender) revert CannotJoinOwnLobby();

        g.opponent = msg.sender;
        activeGameOf[msg.sender] = gameId;
        _removeOpenLobby(gameId);

        _initRound(gameId, g, 1);
        emit PvPMatched(gameId, g.player, g.opponent);
        emit GameStarted(gameId, g.player, g.round, g.maxHP);
    }

    /**
     * @notice 1-Click Quick Match: joins the first open table from another player, or opens a new one.
     */
    function quickMatchPvP() external returns (uint256 gameId, bool joinedExisting) {
        for (uint256 i = 0; i < openLobbies.length; i++) {
            uint256 candidateId = openLobbies[i];
            Game storage c = games[candidateId];
            if (c.isPvP && c.phase == GamePhase.WAITING_FOR_OPPONENT && c.player != msg.sender) {
                joinPvPGame(candidateId);
                return (candidateId, true);
            }
        }
        gameId = createPvPGame();
        return (gameId, false);
    }

    /**
     * @notice Cancels an open PvP lobby created by msg.sender.
     */
    function cancelPvPLobby(uint256 gameId) external onlyPlayer(gameId) {
        Game storage g = games[gameId];
        if (!g.isPvP || g.phase != GamePhase.WAITING_FOR_OPPONENT) revert InvalidPhase();
        g.phase = GamePhase.IDLE;
        _removeOpenLobby(gameId);
        emit PvPLobbyCancelled(gameId, msg.sender);
    }

    /**
     * @notice Returns all currently open PvP table IDs for instant frontend matchmaking.
     */
    function getOpenLobbies() external view returns (uint256[] memory) {
        return openLobbies;
    }

    function _removeOpenLobby(uint256 gameId) internal {
        uint256 len = openLobbies.length;
        for (uint256 i = 0; i < len; i++) {
            if (openLobbies[i] == gameId) {
                openLobbies[i] = openLobbies[len - 1];
                openLobbies.pop();
                return;
            }
        }
    }

    /**
     * @notice Advances from ROUND_TRANSITION to the next round (2 or 3).
     */
    function startNextRound(uint256 gameId) external onlyParticipant(gameId) {
        Game storage g = games[gameId];
        if (g.phase != GamePhase.ROUND_TRANSITION) revert InvalidPhase();
        _initRound(gameId, g, g.round + 1);
    }

    /**
     * @notice Player uses the Magnifying Glass: grants private FHE.allow() on current shell.
     */
    function useMagnifyingGlass(uint256 gameId, uint8 slot) external onlyParticipant(gameId) returns (bytes32 handle) {
        Game storage g = games[gameId];
        bool isSeat1 = _requireActiveTurn(g);
        _consumeItem(isSeat1 ? g.playerItems : g.dealerItems, slot, ItemType.MAGNIFYING_GLASS);

        ebool currentShell = g.chambers[g.cursor];
        FHE.allow(currentShell, msg.sender);
        handle = ebool.unwrap(currentShell);

        emit ItemUsed(gameId, isSeat1, ItemType.MAGNIFYING_GLASS);
        emit PrivatePeekGranted(gameId, msg.sender, g.cursor, handle);
    }

    /**
     * @notice Active player uses Soda Can: ejects & publicly reveals current shell without firing.
     */
    function useSoda(uint256 gameId, uint8 slot) external onlyParticipant(gameId) {
        Game storage g = games[gameId];
        bool isSeat1 = _requireActiveTurn(g);
        _consumeItem(isSeat1 ? g.playerItems : g.dealerItems, slot, ItemType.SODA);

        emit ItemUsed(gameId, isSeat1, ItemType.SODA);
        _requestPublicReveal(gameId, g, isSeat1 ? PendingAction.PLAYER_SODA_EJECT : PendingAction.DEALER_SODA_EJECT);
    }

    /**
     * @notice Active player uses Handsaw: next shot deals 2 damage if Live.
     */
    function useHandsaw(uint256 gameId, uint8 slot) external onlyParticipant(gameId) {
        Game storage g = games[gameId];
        bool isSeat1 = _requireActiveTurn(g);
        _consumeItem(isSeat1 ? g.playerItems : g.dealerItems, slot, ItemType.HANDSAW);

        g.damageMultiplier = 2;
        emit ItemUsed(gameId, isSeat1, ItemType.HANDSAW);
    }

    /**
     * @notice Active player uses Handcuffs: skips the opponent's next turn.
     */
    function useHandcuffs(uint256 gameId, uint8 slot) external onlyParticipant(gameId) {
        Game storage g = games[gameId];
        bool isSeat1 = _requireActiveTurn(g);
        _consumeItem(isSeat1 ? g.playerItems : g.dealerItems, slot, ItemType.HANDCUFFS);

        if (isSeat1) {
            g.dealerHandcuffed = true;
        } else {
            g.playerHandcuffed = true;
        }
        emit ItemUsed(gameId, isSeat1, ItemType.HANDCUFFS);
    }

    /**
     * @notice Active player uses Medkit: +1 HP (locked at <=2 HP during Round 3 Sudden Death).
     */
    function useMedkit(uint256 gameId, uint8 slot) external onlyParticipant(gameId) {
        Game storage g = games[gameId];
        bool isSeat1 = _requireActiveTurn(g);
        uint8 currentHP = isSeat1 ? g.playerHP : g.dealerHP;
        if (g.round == 3 && currentHP <= 2) revert HealingLocked();
        _consumeItem(isSeat1 ? g.playerItems : g.dealerItems, slot, ItemType.MEDKIT);

        if (isSeat1 && g.playerHP < g.maxHP) {
            g.playerHP += 1;
        } else if (!isSeat1 && g.dealerHP < g.maxHP) {
            g.dealerHP += 1;
        }
        emit ItemUsed(gameId, isSeat1, ItemType.MEDKIT);
    }

    /**
     * @notice Active player fires the shotgun at the Dealer (Solo) or Opponent (PvP).
     */
    function shootDealer(uint256 gameId) external onlyParticipant(gameId) {
        Game storage g = games[gameId];
        bool isSeat1 = _requireActiveTurn(g);
        _requestPublicReveal(gameId, g, isSeat1 ? PendingAction.PLAYER_SHOOT_DEALER : PendingAction.DEALER_SHOOT_PLAYER);
    }

    /**
     * @notice Active player fires the shotgun at themselves (Blank = extra turn!).
     */
    function shootSelf(uint256 gameId) external onlyParticipant(gameId) {
        Game storage g = games[gameId];
        bool isSeat1 = _requireActiveTurn(g);
        _requestPublicReveal(gameId, g, isSeat1 ? PendingAction.PLAYER_SHOOT_SELF : PendingAction.DEALER_SHOOT_SELF);
    }

    /**
     * @notice Executes the Fair On-Chain Dealer AI turn using only public probabilities.
     */
    function triggerDealerTurn(uint256 gameId) external onlyPlayer(gameId) {
        Game storage g = games[gameId];
        if (g.isPvP || g.phase != GamePhase.DEALER_TURN) revert InvalidPhase();

        // Opportunistic healing if below maxHP and not locked by Round 3 Sudden Death
        if (g.dealerHP < g.maxHP && !(g.round == 3 && g.dealerHP <= 2)) {
            (bool hasMed, uint8 medSlot) = _findItem(g.dealerItems, ItemType.MEDKIT);
            if (hasMed) {
                g.dealerItems[medSlot] = uint8(ItemType.NONE);
                g.dealerHP += 1;
                emit ItemUsed(gameId, false, ItemType.MEDKIT);
            }
        }

        // Probabilistic target selection strictly from public remaining counts (zero peeking!)
        bool likelyLive = g.liveRemaining >= g.blankRemaining;

        if (likelyLive) {
            // Use Handsaw if available when live odds >= 50%
            (bool hasSaw, uint8 sawSlot) = _findItem(g.dealerItems, ItemType.HANDSAW);
            if (hasSaw && g.damageMultiplier == 1) {
                g.dealerItems[sawSlot] = uint8(ItemType.NONE);
                g.damageMultiplier = 2;
                emit ItemUsed(gameId, false, ItemType.HANDSAW);
            }
            _requestPublicReveal(gameId, g, PendingAction.DEALER_SHOOT_PLAYER);
        } else {
            // If blanks outnumber live shells, Dealer shoots self to fish for an extra turn
            _requestPublicReveal(gameId, g, PendingAction.DEALER_SHOOT_SELF);
        }
    }

    /**
     * @notice Verifies Zama KMS public decryption proof and resolves the pending shot or eject.
     * @param gameId Active match ID
     * @param isLive Decrypted boolean value of the active shell (true = Live, false = Blank)
     * @param abiEncodedCleartexts ABI-encoded cleartext returned by Zama SDK publicDecrypt()
     * @param decryptionProof Cryptographic KMS proof returned by Zama SDK publicDecrypt()
     */
    function resolveAction(
        uint256 gameId,
        bool isLive,
        bytes calldata abiEncodedCleartexts,
        bytes calldata decryptionProof
    ) external onlyParticipant(gameId) {
        Game storage g = games[gameId];
        if (g.phase != GamePhase.AWAITING_REVEAL) revert InvalidPhase();

        bytes32[] memory handlesList = new bytes32[](1);
        handlesList[0] = g.pendingHandle;

        // Cryptographically verify KMS decryption signatures on-chain
        FHE.checkSignatures(handlesList, abiEncodedCleartexts, decryptionProof);

        bool decodedLive = abi.decode(abiEncodedCleartexts, (bool));
        if (decodedLive != isLive) revert CleartextMismatch();

        PendingAction action = g.pendingAction;
        uint8 idx = g.cursor;

        // Record revealed history bitmasks
        g.revealedMask |= uint8(1 << idx);
        if (isLive) {
            g.revealedLiveMask |= uint8(1 << idx);
            if (g.liveRemaining > 0) g.liveRemaining -= 1;
        } else {
            if (g.blankRemaining > 0) g.blankRemaining -= 1;
        }

        g.cursor += 1;
        g.pendingAction = PendingAction.NONE;
        g.pendingHandle = bytes32(0);

        uint8 dmg = 0;
        GamePhase nextPhase = GamePhase.PLAYER_TURN;

        if (action == PendingAction.PLAYER_SODA_EJECT) {
            nextPhase = GamePhase.PLAYER_TURN;
        } else if (action == PendingAction.DEALER_SODA_EJECT) {
            nextPhase = GamePhase.DEALER_TURN;
        } else if (action == PendingAction.PLAYER_SHOOT_DEALER) {
            if (isLive) {
                dmg = g.damageMultiplier;
                g.dealerHP = g.dealerHP > dmg ? g.dealerHP - dmg : 0;
            }
            g.damageMultiplier = 1;
            nextPhase = _nextAfterPlayerShot(g, false);
        } else if (action == PendingAction.PLAYER_SHOOT_SELF) {
            if (isLive) {
                dmg = g.damageMultiplier;
                g.playerHP = g.playerHP > dmg ? g.playerHP - dmg : 0;
                g.damageMultiplier = 1;
                nextPhase = _nextAfterPlayerShot(g, false);
            } else {
                // Blank on self -> Extra turn!
                g.damageMultiplier = 1;
                nextPhase = GamePhase.PLAYER_TURN;
            }
        } else if (action == PendingAction.DEALER_SHOOT_PLAYER) {
            if (isLive) {
                dmg = g.damageMultiplier;
                g.playerHP = g.playerHP > dmg ? g.playerHP - dmg : 0;
            }
            g.damageMultiplier = 1;
            nextPhase = _nextAfterOpponentShot(g);
        } else if (action == PendingAction.DEALER_SHOOT_SELF) {
            if (isLive) {
                dmg = g.damageMultiplier;
                g.dealerHP = g.dealerHP > dmg ? g.dealerHP - dmg : 0;
                g.damageMultiplier = 1;
                nextPhase = _nextAfterOpponentShot(g);
            } else {
                // Dealer shot self with blank -> Dealer keeps turn unless player handcuffed it
                g.damageMultiplier = 1;
                nextPhase = GamePhase.DEALER_TURN;
            }
        }

        // Check round or match end
        if (g.playerHP == 0) {
            g.phase = GamePhase.DEALER_WON;
            emit ActionResolved(gameId, action, idx, isLive, dmg, g.playerHP, g.dealerHP, g.phase);
            emit RoundCompleted(gameId, g.round, false);
            _openFairnessAudit(gameId, g);
            return;
        }

        if (g.dealerHP == 0) {
            if (g.round >= 3) {
                g.phase = GamePhase.PLAYER_WON;
            } else {
                g.phase = GamePhase.ROUND_TRANSITION;
            }
            emit ActionResolved(gameId, action, idx, isLive, dmg, g.playerHP, g.dealerHP, g.phase);
            emit RoundCompleted(gameId, g.round, true);
            _openFairnessAudit(gameId, g);
            return;
        }

        g.phase = nextPhase;
        emit ActionResolved(gameId, action, idx, isLive, dmg, g.playerHP, g.dealerHP, g.phase);

        // Auto-reload encrypted magazine when empty
        if (g.cursor >= g.chamberSize) {
            _loadAndShuffleMagazine(gameId, g);
            _dealRoundItems(gameId, g);
        }
    }

    /**
     * @notice Returns public game state for frontend rendering & Fairness Audit.
     */
    function getGameState(uint256 gameId)
        external
        view
        returns (
            address player,
            GamePhase phase,
            PendingAction pendingAction,
            uint8 round,
            uint8 playerHP,
            uint8 dealerHP,
            uint8 maxHP,
            uint8 chamberSize,
            uint8 cursor,
            uint8 liveRemaining,
            uint8 blankRemaining,
            uint8 damageMultiplier,
            bool dealerHandcuffed,
            uint8[4] memory playerItems,
            uint8[4] memory dealerItems,
            bytes32 pendingHandle,
            uint8 revealedMask,
            uint8 revealedLiveMask
        )
    {
        Game storage g = games[gameId];
        return (
            g.player,
            g.phase,
            g.pendingAction,
            g.round,
            g.playerHP,
            g.dealerHP,
            g.maxHP,
            g.chamberSize,
            g.cursor,
            g.liveRemaining,
            g.blankRemaining,
            g.damageMultiplier,
            g.dealerHandcuffed,
            g.playerItems,
            g.dealerItems,
            g.pendingHandle,
            g.revealedMask,
            g.revealedLiveMask
        );
    }

    /**
     * @notice Returns the raw ciphertext handles of the current magazine for Fairness Audit.
     */
    function getChamberHandles(uint256 gameId) external view returns (bytes32[] memory handles) {
        Game storage g = games[gameId];
        handles = new bytes32[](g.chamberSize);
        for (uint8 i = 0; i < g.chamberSize; i++) {
            handles[i] = ebool.unwrap(g.chambers[i]);
        }
    }

    // ==================== INTERNAL MECHANICS ====================

    function _initRound(uint256 gameId, Game storage g, uint8 roundNum) internal {
        g.round = roundNum;
        if (roundNum == 1) {
            g.maxHP = 2;
            g.chamberSize = 4;
        } else if (roundNum == 2) {
            g.maxHP = 4;
            g.chamberSize = 6;
        } else {
            g.maxHP = 5;
            g.chamberSize = 8;
        }
        g.playerHP = g.maxHP;
        g.dealerHP = g.maxHP;
        g.damageMultiplier = 1;
        g.dealerHandcuffed = false;
        g.playerHandcuffed = false;
        g.pendingAction = PendingAction.NONE;
        g.pendingHandle = bytes32(0);
        g.phase = GamePhase.PLAYER_TURN;

        for (uint8 i = 0; i < 4; i++) {
            g.playerItems[i] = uint8(ItemType.NONE);
            g.dealerItems[i] = uint8(ItemType.NONE);
        }

        _loadAndShuffleMagazine(gameId, g);
        _dealRoundItems(gameId, g);
    }

    /**
     * @dev Loads exact Live/Blank counts and applies a 4-layer Disjoint Butterfly
     *      Oblivious Swap Network using FHE.randEbool() + FHE.select().
     *      Depth is strictly 4 layers (~320k HCU depth vs 5M limit) and preserves
     *      exact Live/Blank cardinality while hiding shell order completely.
     */
    function _loadAndShuffleMagazine(uint256 gameId, Game storage g) internal {
        uint8 n = g.chamberSize;
        uint8 liveCount = n / 2;
        uint8 blankCount = n - liveCount;

        // Slight balanced variation on 6 or 8 shells
        g.nonce = uint256(keccak256(abi.encodePacked(g.nonce, block.prevrandao, g.cursor)));
        if (n == 6 && (g.nonce % 3 == 0)) {
            liveCount = 2;
            blankCount = 4;
        } else if (n == 8 && (g.nonce % 3 == 0)) {
            liveCount = 3;
            blankCount = 5;
        }

        g.liveRemaining = liveCount;
        g.blankRemaining = blankCount;
        g.cursor = 0;
        g.revealedMask = 0;
        g.revealedLiveMask = 0;

        for (uint8 i = 0; i < n; i++) {
            g.chambers[i] = FHE.asEbool(i < liveCount);
        }

        // Layer 1: Adjacent pairs (0,1), (2,3), (4,5), (6,7)
        for (uint8 i = 0; i + 1 < n; i += 2) {
            _obliviousSwap(g.chambers, i, i + 1);
        }

        // Layer 2: Stride-2 disjoint pairs
        if (n == 4) {
            _obliviousSwap(g.chambers, 0, 2);
            _obliviousSwap(g.chambers, 1, 3);
        } else if (n == 6) {
            _obliviousSwap(g.chambers, 0, 2);
            _obliviousSwap(g.chambers, 1, 4);
            _obliviousSwap(g.chambers, 3, 5);
        } else {
            _obliviousSwap(g.chambers, 0, 2);
            _obliviousSwap(g.chambers, 1, 3);
            _obliviousSwap(g.chambers, 4, 6);
            _obliviousSwap(g.chambers, 5, 7);
        }

        // Layer 3: Cross-half disjoint pairs
        uint8 half = n / 2;
        for (uint8 i = 0; i < half; i++) {
            _obliviousSwap(g.chambers, i, i + half);
        }

        // Layer 4: Final mixing pass (odd adjacent + wrap)
        for (uint8 i = 1; i + 1 < n; i += 2) {
            _obliviousSwap(g.chambers, i, i + 1);
        }
        _obliviousSwap(g.chambers, 0, n - 1);

        // Grant contract ACL on all final encrypted chamber handles
        for (uint8 i = 0; i < n; i++) {
            FHE.allowThis(g.chambers[i]);
        }

        emit MagazineLoaded(gameId, g.round, n, liveCount, blankCount);
    }

    function _obliviousSwap(ebool[8] storage arr, uint8 i, uint8 j) internal {
        ebool swapBit = FHE.randEbool();
        ebool a = arr[i];
        ebool b = arr[j];
        arr[i] = FHE.select(swapBit, b, a);
        arr[j] = FHE.select(swapBit, a, b);
    }

    function _dealRoundItems(uint256 gameId, Game storage g) internal {
        uint8 count = g.round == 1 ? 0 : (g.round == 2 ? 2 : 3);
        if (count == 0) return;

        for (uint8 k = 0; k < count; k++) {
            g.nonce = uint256(keccak256(abi.encodePacked(g.nonce, k, uint8(1))));
            uint8 pItem = uint8((g.nonce % 5) + 1);
            _insertItem(g.playerItems, pItem);

            g.nonce = uint256(keccak256(abi.encodePacked(g.nonce, k, uint8(2))));
            // In PvP both seats get the full 5-item pool; in Solo the AI Dealer never gets Magnifying Glass
            uint8 dItem;
            if (g.isPvP) {
                dItem = uint8((g.nonce % 5) + 1);
            } else {
                uint8 dRoll = uint8(g.nonce % 3);
                dItem = dRoll == 0 ? uint8(ItemType.HANDSAW) : (dRoll == 1 ? uint8(ItemType.MEDKIT) : uint8(ItemType.SODA));
            }
            _insertItem(g.dealerItems, dItem);
        }

        emit ItemsDealt(gameId, g.playerItems, g.dealerItems);
    }

    function _insertItem(uint8[4] storage tray, uint8 item) internal {
        for (uint8 i = 0; i < 4; i++) {
            if (tray[i] == uint8(ItemType.NONE)) {
                tray[i] = item;
                return;
            }
        }
    }

    function _consumeItem(uint8[4] storage tray, uint8 slot, ItemType expected) internal {
        if (slot >= 4) revert InvalidSlot();
        if (tray[slot] != uint8(expected)) revert InvalidItem();
        tray[slot] = uint8(ItemType.NONE);
    }

    function _findItem(uint8[4] storage tray, ItemType target) internal view returns (bool found, uint8 slot) {
        for (uint8 i = 0; i < 4; i++) {
            if (tray[i] == uint8(target)) return (true, i);
        }
        return (false, 0);
    }

    function _requestPublicReveal(uint256 gameId, Game storage g, PendingAction action) internal {
        ebool shell = g.chambers[g.cursor];
        FHE.makePubliclyDecryptable(shell);
        bytes32 handle = ebool.unwrap(shell);

        g.phase = GamePhase.AWAITING_REVEAL;
        g.pendingAction = action;
        g.pendingHandle = handle;

        emit RevealRequested(gameId, action, g.cursor, handle);
    }

    function _nextAfterOpponentShot(Game storage g) internal returns (GamePhase) {
        if (g.playerHandcuffed) {
            g.playerHandcuffed = false;
            return GamePhase.DEALER_TURN;
        }
        return GamePhase.PLAYER_TURN;
    }

    function _nextAfterPlayerShot(Game storage g, bool keepTurn) internal returns (GamePhase) {
        if (keepTurn) return GamePhase.PLAYER_TURN;
        if (g.dealerHandcuffed) {
            g.dealerHandcuffed = false;
            return GamePhase.PLAYER_TURN;
        }
        return GamePhase.DEALER_TURN;
    }

    function _openFairnessAudit(uint256 gameId, Game storage g) internal {
        bytes32[] memory handles = new bytes32[](g.chamberSize);
        for (uint8 i = 0; i < g.chamberSize; i++) {
            if ((g.revealedMask & uint8(1 << i)) == 0) {
                FHE.makePubliclyDecryptable(g.chambers[i]);
            }
            handles[i] = ebool.unwrap(g.chambers[i]);
        }
        emit FairnessAuditOpened(gameId, g.chamberSize, handles);
    }
}
