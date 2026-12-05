import hre from "hardhat";
import {
  allocations,
  buildTree,
  getProof,
  hashAllocation,
} from "../merkle.js";

const TOTAL = 500n;

async function main() {
  const { ethers } = hre;
  const [admin, greenFarm] = await ethers.getSigners();
  const ledger = await ethers.deployContract("CarbonLedger", [], admin);
  await ledger.waitForDeployment();

  const addresses = allocations.map(({ buyer }) => buyer);
  const buyerBAddress = addresses[1];
  await hre.network.provider.send("hardhat_setBalance", [
    buyerBAddress,
    "0x56BC75E2D63100000",
  ]);
  await hre.network.provider.send("hardhat_impersonateAccount", [buyerBAddress]);
  const buyerB = await ethers.getSigner(buyerBAddress);
  const batchId = await ledger.nextBatchId();
  const leaves = allocations.map(({ buyer, amount }) =>
    hashAllocation(batchId, buyer, amount),
  );
  const levels = buildTree(leaves);
  const root = levels.at(-1)[0];
  const buyerBProof = getProof(levels, 1);

  console.log("\n=== CARBONLEDGER GROUP END-TO-END DEMO ===");
  console.log("Local simulated chain: no public RPC or real funds required");
  console.log(`CarbonLedger deployed at: ${await ledger.getAddress()}`);
  console.log(`Batch ID: ${batchId}`);

  console.log("\n1. GreenFarm submits its 500 tonne CO2e report");
  await (await ledger.connect(greenFarm).submitReport("GreenFarm tree planting", TOTAL)).wait();
  console.log(`   Report #1 submitted by ${await greenFarm.getAddress()}`);

  console.log("\n2. Auditor verifies the report and credits are issued");
  await (await ledger.connect(admin).verifyReport(1n)).wait();
  console.log(`   GreenFarm balance: ${await ledger.creditBalance(await greenFarm.getAddress())} credits`);

  console.log("\n3. Allocation tree is built for buyers A-D");
  allocations.forEach(({ buyer, amount }, index) => {
    console.log(`   Buyer ${String.fromCharCode(65 + index)}: ${buyer} -> ${amount} credits`);
  });
  console.log(`   Total allocation: ${allocations.reduce((sum, item) => sum + item.amount, 0n)} credits`);
  console.log(`   Merkle root: ${root}`);

  console.log("\n4. GreenFarm registers the root and reserves 500 credits");
  await (await ledger.connect(greenFarm).registerBatch(root, TOTAL)).wait();
  console.log(`   Contract stored root: ${(await ledger.batches(batchId)).merkleRoot}`);
  console.log(`   Reserved credits: ${await ledger.totalReservedCredits()}`);

  console.log("\n5. Buyer B claims 150 credits with their Merkle proof");
  console.log(`   Proof: ${JSON.stringify(buyerBProof)}`);
  await (await ledger.connect(buyerB).claimCredits(batchId, allocations[1].amount, buyerBProof)).wait();
  console.log(`   Buyer B balance: ${await ledger.creditBalance(await buyerB.getAddress())} credits`);
  console.log(`   Remaining in batch: ${(await ledger.batches(batchId)).remainingAmount} credits`);

  console.log("\n6. A duplicate claim is rejected");
  try {
    await ledger.connect(buyerB).claimCredits(batchId, allocations[1].amount, buyerBProof);
    throw new Error("Duplicate claim unexpectedly succeeded.");
  } catch (error) {
    if (error instanceof Error && error.message === "Duplicate claim unexpectedly succeeded.") {
      throw error;
    }
    console.log("   Duplicate claim: REJECTED (AlreadyClaimed)");
  }

  await hre.network.provider.send("hardhat_stopImpersonatingAccount", [buyerBAddress]);

  console.log("\nDemo complete. No real Ethereum transaction was sent.");
  console.log("Run npm run verify:ethereum separately to demonstrate Ethereum's live account state proof.");
}

main().catch((error) => {
  console.error("\nCarbonLedger demo failed:", error);
  process.exitCode = 1;
});
