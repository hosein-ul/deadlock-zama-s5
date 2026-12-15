import { expect } from "chai";
import { ethers, fhevm } from "hardhat";
import { FhevmType } from "@fhevm/hardhat-plugin";

describe("DeadlockConfidentialVault (ERC-7984)", function () {
  it("mints confidential cUSDT/cUSDC/cETH/cZAMA balances and locks/settles encrypted euint64 wagers", async function () {
    if (!fhevm.isMock) {
      this.skip();
    }

    const [alice, bob] = await ethers.getSigners();
    const Factory = await ethers.getContractFactory("DeadlockConfidentialVault");
    const vault = await Factory.deploy();
    const vaultAddr = await vault.getAddress();

    // 1. Alice & Bob claim cUSDT (token 0) confidential chips from faucet
    await (await vault.connect(alice).requestFaucet(0)).wait();
    await (await vault.connect(bob).requestFaucet(0)).wait();

    const aliceEncBal = await vault.confidentialBalanceOf(0, alice.address);
    const aliceClear = await fhevm.userDecryptEuint(
      FhevmType.euint64,
      aliceEncBal,
      vaultAddr,
      alice
    );
    expect(aliceClear).to.equal(500_000_000n); // 500 cUSDT

    // 2. Alice locks 50 cUSDT encrypted wager into gameId 42
    const encInputAlice = await fhevm
      .createEncryptedInput(vaultAddr, alice.address)
      .add64(50_000_000n)
      .encrypt();
    await (
      await vault
        .connect(alice)
        .lockTableWager(42, 0, encInputAlice.handles[0], encInputAlice.inputProof)
    ).wait();

    // 3. Bob matches 50 cUSDT encrypted wager into gameId 42
    const encInputBob = await fhevm
      .createEncryptedInput(vaultAddr, bob.address)
      .add64(50_000_000n)
      .encrypt();
    await (
      await vault
        .connect(bob)
        .lockTableWager(42, 0, encInputBob.handles[0], encInputBob.inputProof)
    ).wait();

    // 4. Settle pot to Alice -> Alice should have 550 cUSDT, Bob 450 cUSDT
    await (await vault.connect(alice).settleTableWager(42, alice.address)).wait();

    const aliceFinalEnc = await vault.confidentialBalanceOf(0, alice.address);
    const bobFinalEnc = await vault.confidentialBalanceOf(0, bob.address);

    const aliceFinal = await fhevm.userDecryptEuint(FhevmType.euint64, aliceFinalEnc, vaultAddr, alice);
    const bobFinal = await fhevm.userDecryptEuint(FhevmType.euint64, bobFinalEnc, vaultAddr, bob);

    expect(aliceFinal).to.equal(550_000_000n);
    expect(bobFinal).to.equal(450_000_000n);
  });
});
