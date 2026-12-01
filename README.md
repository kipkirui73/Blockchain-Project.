# Member 2: Merkle Tree Construction and Proof Generation

## Objective
Build the off-chain component that converts approved carbon-credit allocations into a Merkle tree, calculates its root, generates a proof for each buyer, and locally verifies valid and tampered claims.

## Technologies
- Node.js: runs the off-chain JavaScript program.
- ethers.js v6: provides Ethereum-compatible ABI encoding, address handling and Keccak-256 hashing.

## Demonstration data
| Buyer | Allocation |
|---|---:|
| A | 100 credits |
| B | 150 credits |
| C | 120 credits |
| D | 130 credits |
| **Total** | **500 credits** |

The wallet addresses in `merkle.js` are demonstration addresses. Replace them with the test wallet addresses agreed by the group if required.

## Installation and execution
1. Install Node.js (LTS) if it is not already installed.
2. Open this folder in VS Code.
3. Open the terminal in this folder.
4. Run `npm install`.
5. Run `npm start`.
6. Inspect the terminal output and the generated `merkle-output.json` file.

## Hashing rules — must match the Solidity contract
Leaf:

`keccak256(abi.encode(batchId, buyerAddress, amount))`

Parent:

`keccak256(abi.encodePacked(smallerHash, largerHash))`

Proof type: `bytes32[]`.

The parent hashes are sorted before hashing, matching the convention specified in the project document. If a level has an odd number of nodes, the unpaired node is promoted unchanged rather than duplicated.

## Tests included
1. Every buyer's generated proof is checked against the calculated Merkle root.
2. Buyer B's amount is changed from 150 to 151; the old proof must fail.
3. A sibling hash in Buyer B's proof is replaced with a zero hash; verification must fail.

## Integration with Member 1
- Give Member 1 the calculated Merkle root for registration in the contract.
- Give the relevant buyer's allocation and `bytes32[]` proof to the claim process.
- The contract must use the same leaf encoding, batch ID, sorted-pair hashing and proof convention.

## Important integration check
The project specification says `registerBatch(bytes32 root, uint256 totalAmount)` assigns the batch ID automatically. Confirm whether the first assigned ID is 0 or 1 with Member 1, then set `BATCH_ID` in `merkle.js` to that exact value before generating the final root and proofs. A different batch ID produces different leaves, root and proofs.

## Expected demonstration
- Display the four allocations and their leaf hashes.
- Display the Merkle root.
- Select Buyer B and display their proof.
- Show that the valid proof passes local verification.
- Change Buyer B's amount or tamper with the proof and show rejection.
- Pass the root and proof to Member 1 for the on-chain claim demonstration.

## Member 3: Ethereum state verification

The `member3/verify-ethereum.mjs` script retrieves the latest block state root, requests an account proof with `eth_getProof`, verifies the proof with the Ethereum Merkle Patricia Trie, decodes the account record, and demonstrates rejection after proof tampering.

See `member3/README.md` for setup and run instructions. Run it from the repository root with `ETHEREUM_RPC_URL` and `ACCOUNT_ADDRESS` set, then execute `npm run verify:ethereum`.

This proves Ethereum account state. CarbonLedger buyer allocations use the separate allocation Merkle proof handled by Member 2 and the Solidity contract.
