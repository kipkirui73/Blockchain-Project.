import { expect } from "chai";
import hre from "hardhat";
import {
  allocations,
  buildTree,
  getProof,
  hashAllocation,
} from "../merkle.js";

const CREDIT_TOTAL = 500n;

async function createFixture() {
  await hre.network.provider.send("hardhat_reset");
  const { ethers } = hre;
  const [admin, greenFarm, stranger] = await ethers.getSigners();
  const ledger = await ethers.deployContract("CarbonLedger", [], admin);
  await ledger.waitForDeployment();

  const addresses = allocations.map(({ buyer }) => buyer);
  const leaves = allocations.map(({ buyer, amount }) =>
    hashAllocation(1n, buyer, amount),
  );
  const levels = buildTree(leaves);
  const root = levels.at(-1)[0];

  const buyerBAddress = allocations[1].buyer;
  await hre.network.provider.send("hardhat_setBalance", [
    buyerBAddress,
    "0x56BC75E2D63100000",
  ]);
  await hre.network.provider.send("hardhat_impersonateAccount", [buyerBAddress]);
  const buyerB = await ethers.getSigner(buyerBAddress);

  return {
    admin,
    greenFarm,
    stranger,
    ledger,
    root,
    leaves,
    levels,
    addresses,
    buyerB,
  };
}

async function approveGreenFarmReport(ledger, greenFarm, admin) {
  await ledger.connect(greenFarm).submitReport("GreenFarm tree planting", CREDIT_TOTAL);
  await ledger.connect(admin).verifyReport(1n);
}

async function registerDemoBatch(fixture) {
  const { ledger, greenFarm, admin, root } = fixture;
  await approveGreenFarmReport(ledger, greenFarm, admin);
  await ledger.connect(greenFarm).registerBatch(root, CREDIT_TOTAL);
}

describe("CarbonLedger group demonstration", function () {
  it("issues GreenFarm credits only after an auditor verifies its report", async function () {
    const { ledger, greenFarm, admin, stranger } = await createFixture();

    await ledger.connect(greenFarm).submitReport("GreenFarm tree planting", CREDIT_TOTAL);
    await expect(ledger.connect(stranger).verifyReport(1n)).to.be.revertedWithCustomError(
      ledger,
      "NotAuditor",
    );
    expect(await ledger.creditBalance(await greenFarm.getAddress())).to.equal(0n);

    await ledger.connect(admin).verifyReport(1n);
    expect(await ledger.creditBalance(await greenFarm.getAddress())).to.equal(CREDIT_TOTAL);
    expect(await ledger.totalActiveCredits()).to.equal(CREDIT_TOTAL);
  });

  it("blocks invalid or unknown reports", async function () {
    const { ledger, greenFarm, admin } = await createFixture();

    await expect(
      ledger.connect(greenFarm).submitReport("Empty report", 0n),
    ).to.be.revertedWithCustomError(ledger, "InvalidAmount");
    await expect(ledger.connect(admin).verifyReport(999n)).to.be.revertedWithCustomError(
      ledger,
      "ReportNotFound",
    );
  });

  it("registers batch 1 and reserves the approved credits", async function () {
    const { ledger, greenFarm, root, admin } = await createFixture();
    await approveGreenFarmReport(ledger, greenFarm, admin);

    await expect(ledger.connect(greenFarm).registerBatch(root, CREDIT_TOTAL))
      .to.emit(ledger, "BatchRegistered")
      .withArgs(1n, await greenFarm.getAddress(), root, CREDIT_TOTAL);

    const batch = await ledger.batches(1n);
    expect(batch.merkleRoot).to.equal(root);
    expect(batch.remainingAmount).to.equal(CREDIT_TOTAL);
    expect(await ledger.creditBalance(await greenFarm.getAddress())).to.equal(0n);
    expect(await ledger.totalReservedCredits()).to.equal(CREDIT_TOTAL);
  });

  it("lets Buyer B claim 150 credits with the generated proof", async function () {
    const fixture = await createFixture();
    await registerDemoBatch(fixture);
    const buyerB = fixture.buyerB;
    const proof = getProof(fixture.levels, 1);

    await expect(fixture.ledger.connect(buyerB).claimCredits(1n, 150n, proof))
      .to.emit(fixture.ledger, "CreditsClaimed")
      .withArgs(1n, await buyerB.getAddress(), 150n);

    expect(await fixture.ledger.creditBalance(await buyerB.getAddress())).to.equal(150n);
    expect((await fixture.ledger.batches(1n)).remainingAmount).to.equal(350n);
    expect(await fixture.ledger.totalReservedCredits()).to.equal(350n);
  });

  it("rejects a claim after its allocation amount is changed", async function () {
    const fixture = await createFixture();
    await registerDemoBatch(fixture);
    const buyerB = fixture.buyerB;

    await expect(
      fixture.ledger.connect(buyerB).claimCredits(1n, 151n, getProof(fixture.levels, 1)),
    ).to.be.revertedWithCustomError(fixture.ledger, "InvalidProof");
  });

  it("rejects a tampered proof and a duplicate claim", async function () {
    const fixture = await createFixture();
    await registerDemoBatch(fixture);
    const buyerB = fixture.buyerB;
    const proof = getProof(fixture.levels, 1);
    const tamperedProof = [...proof];
    tamperedProof[0] = `0x${"00".repeat(32)}`;

    await expect(
      fixture.ledger.connect(buyerB).claimCredits(1n, 150n, tamperedProof),
    ).to.be.revertedWithCustomError(fixture.ledger, "InvalidProof");

    await fixture.ledger.connect(buyerB).claimCredits(1n, 150n, proof);
    await expect(
      fixture.ledger.connect(buyerB).claimCredits(1n, 150n, proof),
    ).to.be.revertedWithCustomError(fixture.ledger, "AlreadyClaimed");
  });

  it("supports transferring and retiring claimed credits", async function () {
    const fixture = await createFixture();
    await registerDemoBatch(fixture);
    const buyerB = fixture.buyerB;
    const buyerCAddress = fixture.addresses[2];
    await fixture.ledger
      .connect(buyerB)
      .claimCredits(1n, 150n, getProof(fixture.levels, 1));

    await fixture.ledger.connect(buyerB).transferCredits(buyerCAddress, 20n);
    await fixture.ledger.connect(buyerB).retireCredits(5n);

    expect(await fixture.ledger.creditBalance(await buyerB.getAddress())).to.equal(125n);
    expect(await fixture.ledger.creditBalance(buyerCAddress)).to.equal(20n);
    expect(await fixture.ledger.totalRetiredCredits()).to.equal(5n);
    expect(await fixture.ledger.totalActiveCredits()).to.equal(495n);
  });
});
