import { MerklePatriciaTrie, verifyMPTWithMerkleProof } from '@ethereumjs/mpt';
import { decodeRlp, getAddress, getBytes, hexlify, isAddress } from 'ethers';

const RPC_URL = process.env.ETHEREUM_RPC_URL;
const ACCOUNT_ADDRESS = process.env.ACCOUNT_ADDRESS;

if (!RPC_URL) throw new Error('Set ETHEREUM_RPC_URL to an Ethereum JSON-RPC endpoint.');
if (!ACCOUNT_ADDRESS || !isAddress(ACCOUNT_ADDRESS)) {
  throw new Error('Set ACCOUNT_ADDRESS to a valid Ethereum address.');
}

const address = getAddress(ACCOUNT_ADDRESS);
const trie = new MerklePatriciaTrie({ useKeyHashing: true });
let rpcRequestId = 0;

async function rpc(method, params) {
  const response = await fetch(RPC_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: ++rpcRequestId, method, params }),
    signal: AbortSignal.timeout(20_000)
  });

  if (!response.ok) {
    throw new Error('RPC HTTP error ' + response.status + ' (' + response.statusText + ').');
  }

  const payload = await response.json();
  if (payload.error) throw new Error('RPC ' + method + ' failed: ' + payload.error.message);
  return payload.result;
}

function parseQuantity(value) {
  if (typeof value !== 'string' || !/^0x[0-9a-f]*$/i.test(value)) {
    throw new Error('Invalid JSON-RPC quantity: ' + value);
  }
  return BigInt(value === '0x' ? '0x0' : value);
}

function classifyTrieNode(encodedNode) {
  const node = decodeRlp(encodedNode);
  if (!Array.isArray(node)) return 'Unknown (not an RLP list)';
  if (node.length === 17) return 'Fork (17-item branch node)';
  if (node.length === 2) {
    const compactPath = getBytes(node[0]);
    if (compactPath.length === 0) return 'Shortcut (empty compact path)';
    const hexPrefixFlag = compactPath[0] >> 4;
    return hexPrefixFlag >= 2
      ? 'Shortcut (leaf node carrying an account value)'
      : 'Shortcut (extension node)';
  }
  return 'Unknown (' + node.length + '-item RLP list)';
}

async function verifyAccountProof(stateRoot, rawProof, accountAddress) {
  const nodeBytes = rawProof.map((node) => getBytes(node));
  return verifyMPTWithMerkleProof(
    trie,
    getBytes(stateRoot),
    getBytes(accountAddress),
    nodeBytes
  );
}

async function main() {
  const block = await rpc('eth_getBlockByNumber', ['latest', false]);
  if (!block) throw new Error('The RPC endpoint returned no latest block.');

  const proof = await rpc('eth_getProof', [address, [], block.number]);
  if (!proof || !Array.isArray(proof.accountProof)) {
    throw new Error('eth_getProof did not return an accountProof array.');
  }
  if (getAddress(proof.address) !== address) {
    throw new Error('The proof response address does not match the requested account.');
  }

  console.log('\n=== MEMBER 3: ETHEREUM ACCOUNT STATE PROOF ===');
  console.log('Block number: ' + BigInt(block.number).toString());
  console.log('Block hash: ' + block.hash);
  console.log('State root: ' + block.stateRoot);
  console.log('Account: ' + address);
  console.log('Proof nodes: ' + proof.accountProof.length);

  if (proof.accountProof.length === 0) {
    throw new Error('The RPC returned an empty account proof.');
  }

  console.log('\nMPT node shapes (RLP):');
  proof.accountProof.forEach((node, index) => {
    console.log('  Node ' + (index + 1) + ': ' + classifyTrieNode(node));
  });

  const accountRlp = await verifyAccountProof(block.stateRoot, proof.accountProof, address);
  if (accountRlp === null) {
    throw new Error('Proof is valid, but it proves the account does not exist.');
  }

  const account = decodeRlp(hexlify(accountRlp));
  if (!Array.isArray(account) || account.length !== 4) {
    throw new Error('Verified trie value is not a four-field Ethereum account RLP.');
  }

  const [nonceRlp, balanceRlp, storageRootRlp, codeHashRlp] = account;
  const verifiedNonce = parseQuantity(nonceRlp);
  const verifiedBalance = parseQuantity(balanceRlp);
  const rpcBalance = parseQuantity(proof.balance);
  const rpcNonce = parseQuantity(proof.nonce);

  if (verifiedBalance !== rpcBalance || verifiedNonce !== rpcNonce) {
    throw new Error('Decoded account values do not match eth_getProof metadata.');
  }

  console.log('\nVerified Account value (RLP):');
  console.log('  Nonce: ' + verifiedNonce);
  console.log('  Balance: ' + verifiedBalance + ' wei');
  console.log('  Storage root: ' + storageRootRlp);
  console.log('  Code hash: ' + codeHashRlp);
  console.log('\nAccount proof against block stateRoot: PASS');

  const tamperedProof = proof.accountProof.map((node) => getBytes(node));
  tamperedProof[0][0] ^= 0x01;
  let tamperedProofAccepted = false;
  try {
    const tamperedValue = await verifyAccountProof(
      block.stateRoot,
      tamperedProof.map((node) => hexlify(node)),
      address
    );
    tamperedProofAccepted =
      tamperedValue !== null && hexlify(tamperedValue) === hexlify(accountRlp);
  } catch {
    // A malformed node or root mismatch is the expected tampering result.
  }

  console.log('Tampered account proof: ' +
    (tamperedProofAccepted ? 'UNEXPECTEDLY ACCEPTED' : 'REJECTED'));
  if (tamperedProofAccepted) {
    throw new Error('Tampering check failed: the modified proof was accepted.');
  }

  console.log('\nThis proves the Ethereum account state at the selected block.');
  console.log('It does not prove a CarbonLedger buyer allocation; that uses the separate project Merkle proof.');
}

main().catch((error) => {
  console.error('\nMember 3 verification failed: ' + error.message);
  process.exitCode = 1;
});
