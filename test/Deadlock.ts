import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import type { HardhatEthersSigner } from "@nomicfoundation/hardhat-ethers/signers";

describe("Deadlock (Zama FHEVM Confidential Buckshot Roulette)", function () {
  let deployer: HardhatEthersSigner;
  let player: HardhatEthersSigner;
  let outsider: HardhatEthersSigner;
  let deadlock: any;
  let contractAddress: string;

  beforeEach(async function () {
    [deployer, player, outsider] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("Deadlock");
    deadlock = await Factory.connect(deployer).deploy();
    await deadlock.waitForDeployment();
    contractAddress = await deadlock.getAddress();
  });

  it("initializes Round 1 with 2 HP, 4 encrypted shells, and exact Live/Blank counts", async function () {
    const tx = await deadlock.connect(player).startGame();
    await tx.wait();

    const gameId = await deadlock.activeGameOf(player.address);
    expect(gameId).to.equal(1n);

    const state = await deadlock.getGameState(gameId);
    expect(state.player).to.equal(player.address);
    expect(state.round).to.equal(1n);
    expect(state.playerHP).to.equal(2n);
    expect(state.dealerHP).to.equal(2n);
    expect(state.chamberSize).to.equal(4n);
    expect(state.liveRemaining + state.blankRemaining).to.equal(4n);
    expect(state.liveRemaining).to.equal(2n);
    expect(state.blankRemaining).to.equal(2n);

    const handles = await deadlock.getChamberHandles(gameId);
    expect(handles.length).to.equal(4);
    for (const h of handles) {
      expect(h).to.not.equal(ethers.ZeroHash);
    }
  });

  it("prevents non-players from acting on someone else's match", async function () {
    await (await deadlock.connect(player).startGame()).wait();
    const gameId = await deadlock.activeGameOf(player.address);

    await expect(deadlock.connect(outsider).shootDealer(gameId)).to.be.revertedWithCustomError(
      deadlock,
      "NotPlayer"
    );
  });

  it("requests public decryption on shootDealer and enforces AWAITING_REVEAL lock", async function () {
    await (await deadlock.connect(player).startGame()).wait();
    const gameId = await deadlock.activeGameOf(player.address);

    const shootTx = await deadlock.connect(player).shootDealer(gameId);
    const receipt = await shootTx.wait();
    expect(receipt).to.not.be.null;

    const state = await deadlock.getGameState(gameId);
    // GamePhase.AWAITING_REVEAL == 3
    expect(state.phase).to.equal(3n);
    expect(state.pendingHandle).to.not.equal(ethers.ZeroHash);

    // Double-firing before resolveAction must revert
    await expect(deadlock.connect(player).shootDealer(gameId)).to.be.revertedWithCustomError(
      deadlock,
      "InvalidPhase"
    );
  });

  it("resolves a full verified shot using FHEVM public decryption proof", async function () {
    await (await deadlock.connect(player).startGame()).wait();
    const gameId = await deadlock.activeGameOf(player.address);

    await (await deadlock.connect(player).shootDealer(gameId)).wait();
    const pendingState = await deadlock.getGameState(gameId);

    // Obtain verifiable public decryption & KMS proof via Hardhat FHEVM plugin
    const decrypted = await fhevm.publicDecrypt([pendingState.pendingHandle]);
    const isLive = Boolean(decrypted.clearValues[pendingState.pendingHandle]);

    await (
      await deadlock
        .connect(player)
        .resolveAction(gameId, isLive, decrypted.abiEncodedClearValues, decrypted.decryptionProof)
    ).wait();

    const afterState = await deadlock.getGameState(gameId);
    expect(afterState.cursor).to.equal(1n);
    if (isLive) {
      expect(afterState.dealerHP).to.equal(1n);
      expect(afterState.liveRemaining).to.equal(1n);
    } else {
      expect(afterState.dealerHP).to.equal(2n);
      expect(afterState.blankRemaining).to.equal(1n);
    }
  });
});
