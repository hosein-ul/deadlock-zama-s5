// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {FHE, ebool, euint64, externalEuint64} from "@fhevm/solidity/lib/FHE.sol";
import {ZamaEthereumConfig} from "@fhevm/solidity/config/ZamaConfig.sol";

/**
 * @title DeadlockConfidentialVault
 * @notice ERC-7984 Confidential Table Token & Encrypted Wager Vault for DEADLOCK on Zama FHEVM.
 *
 * Supports four confidential table currencies in a single gas-conservative Sepolia deployment:
 *   - Token 0: cUSDT (Confidential Tether, 6 decimals)
 *   - Token 1: cUSDC (Confidential USD Coin, 6 decimals)
 *   - Token 2: cETH  (Confidential Ether, 6 decimals — 1e6 = 1.000000 cETH)
 *   - Token 3: cZAMA (Confidential Zama, 6 decimals)
 *
 * Privacy Guarantees:
 * - All holder balances and table wager pots are stored strictly as encrypted `euint64`.
 * - Transfers and wager locks execute obliviously via `FHE.le` + `FHE.select`, leaking
 *   neither balance sufficiency nor wager size on-chain.
 * - Holders decrypt their own balances off-chain using EIP-712 User Decryption via
 *   `FHE.allow(balance, holder)` granted after every balance mutation.
 */
contract DeadlockConfidentialVault is ZamaEthereumConfig {
    uint8 public constant TOKEN_CUSDT = 0;
    uint8 public constant TOKEN_CUSDC = 1;
    uint8 public constant TOKEN_CETH  = 2;
    uint8 public constant TOKEN_CZAMA = 3;
    uint8 public constant TOKEN_COUNT = 4;

    struct TokenInfo {
        string symbol;
        string name;
        uint8 decimals;
        uint64 faucetGrant;
    }

    struct EncryptedWager {
        uint8 tokenId;
        address host;
        address guest;
        euint64 pot;
        bool active;
        bool settled;
    }

    mapping(uint8 => TokenInfo) public tokens;
    mapping(uint8 => mapping(address => euint64)) private _balances;
    mapping(uint8 => euint64) private _totalSupplies;
    mapping(uint256 => EncryptedWager) private _wagers;
    mapping(uint8 => mapping(address => uint64)) public lastFaucetClaim;

    event ConfidentialMint(uint8 indexed tokenId, address indexed to, bytes32 newBalanceHandle);
    event ConfidentialTransfer(uint8 indexed tokenId, address indexed from, address indexed to, bytes32 amountHandle);
    event WagerLocked(uint256 indexed gameId, uint8 indexed tokenId, address indexed player, bytes32 potHandle);
    event WagerSettled(uint256 indexed gameId, uint8 indexed tokenId, address indexed winner, bytes32 payoutHandle);

    error InvalidTokenId();
    error WagerAlreadySettled();
    error WagerNotActive();
    error NotWagerParticipant();

    constructor() {
        tokens[TOKEN_CUSDT] = TokenInfo("cUSDT", "Confidential Tether", 6, 500_000_000);   // 500 cUSDT
        tokens[TOKEN_CUSDC] = TokenInfo("cUSDC", "Confidential USD Coin", 6, 500_000_000); // 500 cUSDC
        tokens[TOKEN_CETH]  = TokenInfo("cETH",  "Confidential Ether", 6, 250_000);        // 0.25 cETH
        tokens[TOKEN_CZAMA] = TokenInfo("cZAMA", "Confidential Zama", 6, 1_000_000_000);   // 1000 cZAMA

        for (uint8 i = 0; i < TOKEN_COUNT; i++) {
            _totalSupplies[i] = FHE.asEuint64(0);
            FHE.allowThis(_totalSupplies[i]);
        }
    }

    modifier validToken(uint8 tokenId) {
        if (tokenId >= TOKEN_COUNT) revert InvalidTokenId();
        _;
    }

    /**
     * @notice Returns the encrypted euint64 balance handle for (tokenId, account).
     *         Only `account` holds EIP-712 ACL permission to decrypt this handle.
     */
    function confidentialBalanceOf(uint8 tokenId, address account) external view validToken(tokenId) returns (euint64) {
        return _balances[tokenId][account];
    }

    /**
     * @notice Returns the raw bytes32 ciphertext handles for all 4 confidential tokens of `account`.
     */
    function getAllBalanceHandles(address account) external view returns (bytes32[4] memory handles) {
        for (uint8 i = 0; i < TOKEN_COUNT; i++) {
            handles[i] = euint64.unwrap(_balances[i][account]);
        }
    }

    /**
     * @notice Returns the encrypted pot handle and public metadata for a table wager.
     */
    function getWagerInfo(uint256 gameId)
        external
        view
        returns (uint8 tokenId, address host, address guest, bytes32 potHandle, bool active, bool settled)
    {
        EncryptedWager storage w = _wagers[gameId];
        return (w.tokenId, w.host, w.guest, euint64.unwrap(w.pot), w.active, w.settled);
    }

    /**
     * @notice Sepolia testnet faucet: mints starter confidential chips to msg.sender
     *         and grants holder-only EIP-712 decryption ACL via FHE.allow().
     */
    function requestFaucet(uint8 tokenId) external validToken(tokenId) returns (euint64 newBalance) {
        uint64 grant = tokens[tokenId].faucetGrant;
        euint64 encGrant = FHE.asEuint64(grant);

        euint64 prev = _balances[tokenId][msg.sender];
        newBalance = FHE.isInitialized(prev) ? FHE.add(prev, encGrant) : encGrant;

        _balances[tokenId][msg.sender] = newBalance;
        _totalSupplies[tokenId] = FHE.add(_totalSupplies[tokenId], encGrant);

        FHE.allowThis(newBalance);
        FHE.allow(newBalance, msg.sender);
        FHE.allowThis(_totalSupplies[tokenId]);

        lastFaucetClaim[tokenId][msg.sender] = uint64(block.timestamp);
        emit ConfidentialMint(tokenId, msg.sender, euint64.unwrap(newBalance));
    }

    /**
     * @notice Standard ERC-7984 oblivious confidential transfer.
     *         If sender has insufficient balance, transfers 0 without reverting or leaking state.
     */
    function confidentialTransfer(
        uint8 tokenId,
        address to,
        externalEuint64 encryptedAmount,
        bytes calldata inputProof
    ) external validToken(tokenId) returns (euint64 transferred) {
        euint64 amount = FHE.fromExternal(encryptedAmount, inputProof);
        transferred = _transferOblivious(tokenId, msg.sender, to, amount);
    }

    /**
     * @notice Locks an encrypted euint64 wager into the table pot for `gameId` (Solo buy-in or 1v1 PvP stake).
     */
    function lockTableWager(
        uint256 gameId,
        uint8 tokenId,
        externalEuint64 encryptedWager,
        bytes calldata inputProof
    ) external validToken(tokenId) {
        EncryptedWager storage w = _wagers[gameId];
        if (w.settled) revert WagerAlreadySettled();

        euint64 wager = FHE.fromExternal(encryptedWager, inputProof);
        euint64 senderBal = _balances[tokenId][msg.sender];
        ebool hasEnough = FHE.isInitialized(senderBal) ? FHE.le(wager, senderBal) : FHE.asEbool(false);
        euint64 actualWager = FHE.select(hasEnough, wager, FHE.asEuint64(0));

        if (FHE.isInitialized(senderBal)) {
            euint64 updatedBal = FHE.sub(senderBal, actualWager);
            _balances[tokenId][msg.sender] = updatedBal;
            FHE.allowThis(updatedBal);
            FHE.allow(updatedBal, msg.sender);
        }

        if (!w.active) {
            w.tokenId = tokenId;
            w.host = msg.sender;
            w.pot = actualWager;
            w.active = true;
        } else {
            if (w.guest == address(0) && msg.sender != w.host) {
                w.guest = msg.sender;
            }
            w.pot = FHE.add(w.pot, actualWager);
        }

        FHE.allowThis(w.pot);
        FHE.allow(w.pot, w.host);
        if (w.guest != address(0)) {
            FHE.allow(w.pot, w.guest);
        }

        emit WagerLocked(gameId, w.tokenId, msg.sender, euint64.unwrap(w.pot));
    }

    /**
     * @notice Settles an active confidential table pot to `winner` (with encrypted balance update).
     */
    function settleTableWager(uint256 gameId, address winner) external {
        EncryptedWager storage w = _wagers[gameId];
        if (!w.active) revert WagerNotActive();
        if (w.settled) revert WagerAlreadySettled();
        if (msg.sender != w.host && msg.sender != w.guest) revert NotWagerParticipant();

        w.settled = true;
        w.active = false;

        uint8 tokenId = w.tokenId;
        euint64 payout = w.pot;
        euint64 prevWinnerBal = _balances[tokenId][winner];
        euint64 newWinnerBal = FHE.isInitialized(prevWinnerBal) ? FHE.add(prevWinnerBal, payout) : payout;

        _balances[tokenId][winner] = newWinnerBal;
        FHE.allowThis(newWinnerBal);
        FHE.allow(newWinnerBal, winner);

        emit WagerSettled(gameId, tokenId, winner, euint64.unwrap(payout));
    }

    function _transferOblivious(
        uint8 tokenId,
        address from,
        address to,
        euint64 amount
    ) internal returns (euint64 transferred) {
        euint64 fromBal = _balances[tokenId][from];
        ebool canTransfer = FHE.isInitialized(fromBal) ? FHE.le(amount, fromBal) : FHE.asEbool(false);
        transferred = FHE.select(canTransfer, amount, FHE.asEuint64(0));

        if (FHE.isInitialized(fromBal)) {
            euint64 newFrom = FHE.sub(fromBal, transferred);
            _balances[tokenId][from] = newFrom;
            FHE.allowThis(newFrom);
            FHE.allow(newFrom, from);
        }

        euint64 toBal = _balances[tokenId][to];
        euint64 newTo = FHE.isInitialized(toBal) ? FHE.add(toBal, transferred) : transferred;
        _balances[tokenId][to] = newTo;
        FHE.allowThis(newTo);
        FHE.allow(newTo, to);

        emit ConfidentialTransfer(tokenId, from, to, euint64.unwrap(transferred));
    }
}
