# Member 3 — Ethereum State Verification

This demonstration retrieves a block state root, requests an EIP-1186 account proof from an Ethereum JSON-RPC endpoint, verifies the account trie path with @ethereumjs/mpt, decodes the four-field account value, and confirms that a modified proof is rejected.

## Requirements

- Node.js 20 or later
- An Ethereum JSON-RPC endpoint that supports eth_getProof
- An account address to inspect

Install dependencies from the repository root with npm install.

Set ETHEREUM_RPC_URL and ACCOUNT_ADDRESS, then run npm run verify:ethereum.

PowerShell:
    $env:ETHEREUM_RPC_URL = "https://your-ethereum-rpc-endpoint"
    $env:ACCOUNT_ADDRESS = "0xYourAccountAddress"
    npm run verify:ethereum

Bash:
    export ETHEREUM_RPC_URL="https://your-ethereum-rpc-endpoint"
    export ACCOUNT_ADDRESS="0xYourAccountAddress"
    npm run verify:ethereum

Keep API keys in your local environment; do not commit them to the repository.

The script requests the latest block and requests the account proof at that block number. Some RPC providers do not serve proofs for historical block numbers; in that case, use a provider that supports eth_getProof at the requested height.

## What the output demonstrates

- The block state root.
- RLP node shapes along the account path: fork/branch nodes and shortcut/extension or leaf nodes.
- The decoded account tuple: nonce, balance, storage root, and code hash.
- A successful proof check against the block state root.
- Rejection of a proof after a byte in its first node is changed.

The account tuple is the value stored at the account leaf. Ethereum's Merkle Patricia Trie is separate from CarbonLedger's buyer-allocation Merkle tree: this script proves Ethereum account state, not a carbon-credit allocation.
