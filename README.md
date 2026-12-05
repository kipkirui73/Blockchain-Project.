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

The wallet addresses in `merkle.js` are the four test addresses from the group integration notes. The local Hardhat demo uses the same addresses and tree, and impersonates Buyer B on its temporary chain to demonstrate the claim without a private key.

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
`CarbonLedger.sol` initializes `nextBatchId` to 1, so the first registered batch has ID 1. `merkle.js` uses `BATCH_ID = 1n`; keep that aligned with the ID returned by `registerBatch`. A different batch ID produces different leaves, root and proofs.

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

## Local group test and end-to-end demo

The Hardhat suite and demo run CarbonLedger on a temporary local simulated chain. They do not need a public RPC URL, API key, deployed contract, or real ETH.

From the repository root:

```powershell
npm install
npm test
npm run demo
npm run test:merkle
```

The tests cover report approval, auditor access, credit issuance, batch registration, valid Buyer B claims, changed or tampered claims, duplicate-claim rejection, credit transfer, and retirement. The demo prints the GreenFarm report-to-claim flow, the generated Merkle root and Buyer B proof, and the duplicate-claim rejection.

`npm run test:merkle` runs the standalone off-chain tree and proof demonstration, including changed-amount and tampered-proof rejection.

The live Ethereum state proof is a separate exercise. Set `ETHEREUM_RPC_URL` and `ACCOUNT_ADDRESS`, then run `npm run verify:ethereum`; the endpoint must support `eth_getProof`.
