import {
  AbiCoder,
  getAddress,
  keccak256,
  concat,
  getBytes,
  hexlify
} from 'ethers';
import { writeFileSync } from 'node:fs';

// IMPORTANT: Set this to the exact batchId assigned by CarbonLedger.sol.
// The project document says registerBatch() auto-assigns the ID, so confirm
// whether the first batch is 0 or 1 before integrating with Member 1.
const BATCH_ID = 1n;

// Demonstration dataset from the project scenario: total = 500 credits.
// Replace these sample wallet addresses with the agreed project/test wallets.
const allocations = [
  { buyer: '0x1111111111111111111111111111111111111111', amount: 100n },
  { buyer: '0x2222222222222222222222222222222222222222', amount: 150n },
  { buyer: '0x3333333333333333333333333333333333333333', amount: 120n },
  { buyer: '0x4444444444444444444444444444444444444444', amount: 130n }
];

const coder = AbiCoder.defaultAbiCoder();

// Must match the agreed Solidity convention:
// leaf = keccak256(abi.encode(batchId, buyerAddress, amount))
function hashAllocation(batchId, buyer, amount) {
  const encoded = coder.encode(
    ['uint256', 'address', 'uint256'],
    [batchId, getAddress(buyer), amount]
  );
  return keccak256(encoded);
}

// Must match the contract convention:
// parent = keccak256(abi.encodePacked(smallerHash, largerHash))
function hashPair(hashA, hashB) {
  const [smaller, larger] = hashA.toLowerCase() < hashB.toLowerCase()
    ? [hashA, hashB]
    : [hashB, hashA];
  return keccak256(concat([getBytes(smaller), getBytes(larger)]));
}

function buildTree(leaves) {
  if (leaves.length === 0) throw new Error('At least one allocation is required.');
  const levels = [leaves];
  let current = leaves;

  while (current.length > 1) {
    const next = [];
    for (let i = 0; i < current.length; i += 2) {
      // Project rule: promote an unpaired node unchanged; do not duplicate it.
      if (i + 1 === current.length) next.push(current[i]);
      else next.push(hashPair(current[i], current[i + 1]));
    }
    levels.push(next);
    current = next;
  }
  return levels;
}

function getProof(levels, leafIndex) {
  const proof = [];
  let index = leafIndex;
  for (let level = 0; level < levels.length - 1; level++) {
    const row = levels[level];
    const siblingIndex = index % 2 === 0 ? index + 1 : index - 1;
    if (siblingIndex < row.length) proof.push(row[siblingIndex]);
    index = Math.floor(index / 2);
  }
  return proof;
}

function verifyProof(leaf, proof, expectedRoot) {
  let computed = leaf;
  for (const sibling of proof) computed = hashPair(computed, sibling);
  return computed.toLowerCase() === expectedRoot.toLowerCase();
}

function run() {
  const total = allocations.reduce((sum, item) => sum + item.amount, 0n);
  if (total !== 500n) throw new Error(`Expected 500 credits, received ${total}.`);

  const leaves = allocations.map(({ buyer, amount }) =>
    hashAllocation(BATCH_ID, buyer, amount)
  );
  const levels = buildTree(leaves);
  const root = levels.at(-1)[0];

  console.log('\n=== CARBONLEDGER: MEMBER 2 MERKLE TREE DEMO ===');
  console.log(`Batch ID: ${BATCH_ID}`);
  console.log(`Total allocations: ${total} credits`);
  console.log('\nAllocation leaves:');
  allocations.forEach((item, i) => {
    console.log(`Buyer ${String.fromCharCode(65 + i)} | ${item.buyer} | ${item.amount} credits`);
    console.log(`Leaf: ${leaves[i]}`);
  });

  console.log('\nMerkle tree levels:');
  levels.forEach((level, i) => {
    console.log(`Level ${i}:`);
    level.forEach((hash) => console.log(`  ${hash}`));
  });
  console.log(`\nMERKLE ROOT: ${root}`);

  const buyerResults = allocations.map((item, index) => {
    const proof = getProof(levels, index);
    const valid = verifyProof(leaves[index], proof, root);
    console.log(`\nBuyer ${String.fromCharCode(65 + index)} proof:`);
    console.log(JSON.stringify(proof, null, 2));
    console.log(`Verification: ${valid ? 'PASS' : 'FAIL'}`);
    return {
      buyer: item.buyer,
      amount: item.amount.toString(),
      leaf: leaves[index],
      proof,
      locallyVerified: valid
    };
  });

  // Tampering test 1: change Buyer B's amount from 150 to 151.
  const changedLeaf = hashAllocation(BATCH_ID, allocations[1].buyer, 151n);
  const changedAmountAccepted = verifyProof(changedLeaf, buyerResults[1].proof, root);
  console.log('\nTampering test 1 — Buyer B amount changed from 150 to 151:');
  console.log(`Expected: REJECT | Actual: ${changedAmountAccepted ? 'ACCEPT' : 'REJECT'}`);

  // Tampering test 2: corrupt one sibling hash in Buyer B's proof.
  const badProof = [...buyerResults[1].proof];
  badProof[0] = `0x${'00'.repeat(32)}`;
  const badProofAccepted = verifyProof(leaves[1], badProof, root);
  console.log('\nTampering test 2 — Buyer B proof modified:');
  console.log(`Expected: REJECT | Actual: ${badProofAccepted ? 'ACCEPT' : 'REJECT'}`);

  const output = {
    batchId: BATCH_ID.toString(),
    totalCredits: total.toString(),
    allocations: buyerResults,
    merkleRoot: root,
    tests: {
      allValidProofsPass: buyerResults.every(x => x.locallyVerified),
      changedAmountRejected: !changedAmountAccepted,
      tamperedProofRejected: !badProofAccepted
    }
  };
  writeFileSync('merkle-output.json', JSON.stringify(output, null, 2));

  if (!output.tests.allValidProofsPass || !output.tests.changedAmountRejected || !output.tests.tamperedProofRejected) {
    throw new Error('One or more Merkle tests failed.');
  }
  console.log('\nAll checks passed. Results saved to merkle-output.json');
}

run();
