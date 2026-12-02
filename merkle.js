import {
  AbiCoder,
  getAddress,
  keccak256,
  concat,
  getBytes,
  hexlify
} from 'ethers';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

// IMPORTANT: CarbonLedger starts nextBatchId at 1. Keep this in sync with the
// batch ID returned by registerBatch() before generating the final root/proofs.
const BATCH_ID = 1n;

// Demonstration dataset from the project scenario: total = 500 credits.
// Group integration wallet addresses; the local demo uses these same addresses.
export const allocations = [
  { buyer: '0x78731D3Ca6b7E34aC0F824c42a7cC18A495cabaB', amount: 100n },
  { buyer: '0x617F2E2fD72FD9D5503197092aC168c91465E7f2', amount: 150n },
  { buyer: '0x17F6AD8Ef982297579C203069C1DbfFE4348c372', amount: 120n },
  { buyer: '0x5c6B0f7Bf3E7ce046039Bd8FABdfD3f9F5021678', amount: 130n }
];

const coder = AbiCoder.defaultAbiCoder();

// Must match the agreed Solidity convention:
// leaf = keccak256(abi.encode(batchId, buyerAddress, amount))
export function hashAllocation(batchId, buyer, amount) {
  const encoded = coder.encode(
    ['uint256', 'address', 'uint256'],
    [batchId, getAddress(buyer), amount]
  );
  return keccak256(encoded);
}

// Must match the contract convention:
// parent = keccak256(abi.encodePacked(smallerHash, largerHash))
export function hashPair(hashA, hashB) {
  const [smaller, larger] = hashA.toLowerCase() < hashB.toLowerCase()
    ? [hashA, hashB]
    : [hashB, hashA];
  return keccak256(concat([getBytes(smaller), getBytes(larger)]));
}

export function buildTree(leaves) {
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

export function getProof(levels, leafIndex) {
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

export function verifyProof(leaf, proof, expectedRoot) {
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

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) run();
