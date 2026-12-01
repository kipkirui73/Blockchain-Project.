
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

contract CarbonLedger {

    // ================================================================
    // ENUMS AND STRUCTS
    // ================================================================

    enum Status {
        Submitted,
        Verified,
        Rejected
    }

    struct EmissionReport {
        uint256 id;
        address reporter;
        string source;
        uint256 tonnesCO2e;
        Status status;
        uint256 updatedAt;
        bool exists;
    }

    struct AllocationBatch {
        bytes32 merkleRoot;
        address allocator;
        uint256 totalAmount;
        uint256 remainingAmount;
        bool exists;
    }

    // ================================================================
    // STATE VARIABLES
    // ================================================================

    address public admin;

    uint256 public nextReportId = 1;
    uint256 public totalActiveCredits;
    uint256 public totalRetiredCredits;

    mapping(address => bool) public isAuditor;
    mapping(uint256 => EmissionReport) public reports;
    mapping(address => uint256) public creditBalance;

    // Merkle allocation state
    uint256 public nextBatchId = 1;
    uint256 public totalReservedCredits;

    mapping(uint256 => AllocationBatch) public batches;
    mapping(uint256 => mapping(address => bool)) public hasClaimed;

    // ================================================================
    // EVENTS
    // ================================================================

    event AuditorAdded(address indexed auditor);

    event ReportSubmitted(
        uint256 indexed reportId,
        address indexed reporter,
        string source,
        uint256 tonnesCO2e
    );

    event ReportVerified(
        uint256 indexed reportId,
        address indexed auditor,
        address indexed reporter,
        uint256 creditsIssued
    );

    event ReportRejected(
        uint256 indexed reportId,
        address indexed auditor
    );

    event CreditsTransferred(
        address indexed from,
        address indexed to,
        uint256 amount
    );

    event CreditsRetired(
        address indexed account,
        uint256 amount
    );

    event BatchRegistered(
        uint256 indexed batchId,
        address indexed allocator,
        bytes32 merkleRoot,
        uint256 totalAmount
    );

    event CreditsClaimed(
        uint256 indexed batchId,
        address indexed buyer,
        uint256 amount
    );

    // ================================================================
    // CUSTOM ERRORS
    // ================================================================

    error NotAdmin();
    error NotAuditor();
    error ReportNotFound();

    error ReportAlreadyFinalized(
        uint256 reportId,
        Status currentStatus
    );

    error InvalidAmount();
    error InvalidRecipient();

    error InsufficientCredits(
        uint256 requested,
        uint256 available
    );

    error InvalidMerkleRoot();
    error BatchNotFound();
    error AlreadyClaimed();
    error InvalidProof();
    error InsufficientReservedCredits();

    // ================================================================
    // MODIFIERS
    // ================================================================

    modifier onlyAdmin() {
        if (msg.sender != admin) {
            revert NotAdmin();
        }
        _;
    }

    modifier onlyAuditor() {
        if (!isAuditor[msg.sender]) {
            revert NotAuditor();
        }
        _;
    }

    // ================================================================
    // CONSTRUCTOR
    // ================================================================

    constructor() {
        admin = msg.sender;
        isAuditor[msg.sender] = true;

        emit AuditorAdded(msg.sender);
    }

    // ================================================================
    // ADMIN AND AUDITOR MANAGEMENT
    // ================================================================

    function addAuditor(address auditor) external onlyAdmin {
        if (auditor == address(0)) {
            revert InvalidRecipient();
        }

        isAuditor[auditor] = true;

        emit AuditorAdded(auditor);
    }

    // ================================================================
    // EMISSION REPORT SUBMISSION
    // ================================================================

    function submitReport(
        string calldata source,
        uint256 tonnesCO2e
    ) external returns (uint256 reportId) {

        if (tonnesCO2e == 0) {
            revert InvalidAmount();
        }

        reportId = nextReportId++;

        reports[reportId] = EmissionReport({
            id: reportId,
            reporter: msg.sender,
            source: source,
            tonnesCO2e: tonnesCO2e,
            status: Status.Submitted,
            updatedAt: block.timestamp,
            exists: true
        });

        emit ReportSubmitted(
            reportId,
            msg.sender,
            source,
            tonnesCO2e
        );
    }

    // ================================================================
    // REPORT VERIFICATION
    // ================================================================

    function verifyReport(
        uint256 reportId
    ) external onlyAuditor {

        EmissionReport storage report = reports[reportId];

        if (!report.exists) {
            revert ReportNotFound();
        }

        if (report.status != Status.Submitted) {
            revert ReportAlreadyFinalized(
                reportId,
                report.status
            );
        }

        report.status = Status.Verified;
        report.updatedAt = block.timestamp;

        // One verified tonne of CO2e represents one credit.
        creditBalance[report.reporter] += report.tonnesCO2e;
        totalActiveCredits += report.tonnesCO2e;

        emit ReportVerified(
            reportId,
            msg.sender,
            report.reporter,
            report.tonnesCO2e
        );
    }

    // ================================================================
    // REPORT REJECTION
    // ================================================================

    function rejectReport(
        uint256 reportId
    ) external onlyAuditor {

        EmissionReport storage report = reports[reportId];

        if (!report.exists) {
            revert ReportNotFound();
        }

        if (report.status != Status.Submitted) {
            revert ReportAlreadyFinalized(
                reportId,
                report.status
            );
        }

        report.status = Status.Rejected;
        report.updatedAt = block.timestamp;

        emit ReportRejected(reportId, msg.sender);
    }

    // ================================================================
    // DIRECT CREDIT TRANSFER
    // ================================================================

    function transferCredits(
        address to,
        uint256 amount
    ) external {

        if (to == address(0)) {
            revert InvalidRecipient();
        }

        if (amount == 0) {
            revert InvalidAmount();
        }

        uint256 available = creditBalance[msg.sender];

        if (available < amount) {
            revert InsufficientCredits(
                amount,
                available
            );
        }

        creditBalance[msg.sender] -= amount;
        creditBalance[to] += amount;

        // Total active credits remain unchanged.
        emit CreditsTransferred(
            msg.sender,
            to,
            amount
        );
    }

    // ================================================================
    // CREDIT RETIREMENT
    // ================================================================

    function retireCredits(uint256 amount) external {

        if (amount == 0) {
            revert InvalidAmount();
        }

        uint256 available = creditBalance[msg.sender];

        if (available < amount) {
            revert InsufficientCredits(
                amount,
                available
            );
        }

        creditBalance[msg.sender] -= amount;

        totalActiveCredits -= amount;
        totalRetiredCredits += amount;

        emit CreditsRetired(msg.sender, amount);
    }

    // ================================================================
    // MERKLE BATCH REGISTRATION
    // ================================================================

    /*
       Leaf format:
       keccak256(abi.encode(batchId, buyerAddress, amount))

       Parent format:
       keccak256(abi.encodePacked(smallerHash, largerHash))

       Read nextBatchId before generating the off-chain Merkle tree.
       Each buyer should have one allocation per batch.
    */

    function registerBatch(
        bytes32 merkleRoot,
        uint256 totalAmount
    ) external returns (uint256 batchId) {

        if (merkleRoot == bytes32(0)) {
            revert InvalidMerkleRoot();
        }

        if (totalAmount == 0) {
            revert InvalidAmount();
        }

        uint256 available = creditBalance[msg.sender];

        if (available < totalAmount) {
            revert InsufficientCredits(
                totalAmount,
                available
            );
        }

        batchId = nextBatchId++;

        // Move the credits into contract custody.
        creditBalance[msg.sender] -= totalAmount;
        creditBalance[address(this)] += totalAmount;

        totalReservedCredits += totalAmount;

        batches[batchId] = AllocationBatch({
            merkleRoot: merkleRoot,
            allocator: msg.sender,
            totalAmount: totalAmount,
            remainingAmount: totalAmount,
            exists: true
        });

        emit BatchRegistered(
            batchId,
            msg.sender,
            merkleRoot,
            totalAmount
        );
    }

    // ================================================================
    // MERKLE PROOF VERIFICATION
    // ================================================================

    function verifyProof(
        bytes32[] memory proof,
        bytes32 root,
        bytes32 leaf
    ) public pure returns (bool) {

        bytes32 computedHash = leaf;

        for (uint256 i = 0; i < proof.length; i++) {

            bytes32 proofElement = proof[i];

            // Sort the two hashes before combining them.
            if (computedHash <= proofElement) {

                computedHash = keccak256(
                    abi.encodePacked(
                        computedHash,
                        proofElement
                    )
                );

            } else {

                computedHash = keccak256(
                    abi.encodePacked(
                        proofElement,
                        computedHash
                    )
                );
            }
        }

        return computedHash == root;
    }

    // ================================================================
    // BUYER CREDIT CLAIM
    // ================================================================

    function claimCredits(
        uint256 batchId,
        uint256 amount,
        bytes32[] calldata proof
    ) external {

        AllocationBatch storage batch = batches[batchId];

        if (!batch.exists) {
            revert BatchNotFound();
        }

        if (amount == 0) {
            revert InvalidAmount();
        }

        if (hasClaimed[batchId][msg.sender]) {
            revert AlreadyClaimed();
        }

        if (amount > batch.remainingAmount) {
            revert InsufficientReservedCredits();
        }

        // Reconstruct the buyer's Merkle leaf.
        bytes32 leaf = keccak256(
            abi.encode(
                batchId,
                msg.sender,
                amount
            )
        );

        // Verify the supplied proof against the stored root.
        if (!verifyProof(
            proof,
            batch.merkleRoot,
            leaf
        )) {
            revert InvalidProof();
        }

        // Mark the buyer as having claimed.
        hasClaimed[batchId][msg.sender] = true;

        // Release reserved credits from the contract.
        batch.remainingAmount -= amount;
        totalReservedCredits -= amount;

        creditBalance[address(this)] -= amount;
        creditBalance[msg.sender] += amount;

        // Claiming transfers existing credits; it does not mint new ones.
        emit CreditsClaimed(
            batchId,
            msg.sender,
            amount
        );
    }
}