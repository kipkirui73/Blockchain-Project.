# CarbonLedger

## Scenario

GreenFarm has carried out a tree-planting project and submits a report claiming that it has removed 500 tonnes of CO₂ equivalent from the atmosphere.

1. **Carbon reporting and verification**  
   GreenFarm submits a carbon report. An authorised auditor approves or rejects it.

2. **Allocation and Merkle tree generation**  
   Approved credits are allocated to buyers. The allocation data is hashed, a Merkle tree is constructed, and proofs are generated.

3. **On-chain root registration and claim**  
   The root is stored in the contract. Buyer B's proof is supplied. The contract verifies it and issues the allocation.

---

## System Stages

Your system handles this in two stages:

### Stage A — Verify the carbon claim and issue credits

1. GreenFarm submits its carbon report to CarbonLedger.
2. An authorised auditor reviews the report.
3. If the report is rejected, no credits are issued.
4. If approved, the system records the verified claim and makes the corresponding credits available.

### Stage B — Distribute the credits using a Merkle proof

Suppose the project has approved 500 credits and wants to distribute them to four eligible buyers: This module implements off-chain Merkle tree construction for CarbonLedger carbon credit allocations.

It includes:
- Allocation leaf hashing.
- Merkle tree construction.
- Merkle root generation.
- Buyer-specific Merkle proof generation.

---

## Allocations (batch 1)

| Buyer | Address | Amount |
| :--- | :--- | ---: |
| A | `0x78731D3Ca6b7E34aC0F824c42a7cC18A495cabaB` | 100 |
| B | `0x617F2E2fD72FD9D5503197092aC168c91465E7f2` | 150 |
| C | `0x17F6AD8Ef982297579C203069C1DbfFE4348c372` | 120 |
| D | `0x5c6B0f7Bf3E7ce046039Bd8FABdfD3f9F5021678` | 130 |

---

## Merkle Tree

Instead of storing the entire list of buyers on-chain, the system creates one 32-byte fingerprint of the list—the Merkle root—while the full list stays off-chain.

```text
            ROOT  (stored on-chain)
           /      \
       H(A,B)      H(C,D)
       /    \      /    \
    LeafA LeafB  LeafC LeafD
