// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

/*
============================================================
ENCRYPTED DIPLOMACY & SECRET NEGOTIATIONS (STRATEGY dApp)
Features:
- Player registration with in-game nicknames
- Public negotiation feed (sender, recipient, timestamp, optional ETH tribute/gift)
- Client-side encrypted message payload (hiding message type: Romance / Friendly / Hostile)
- Content integrity verification using keccak256 hashes
- Optional ETH gift/tribute attachment & withdrawal by recipient
============================================================
*/

contract DiplomacyBase {
    string public gameTitle;
    address public immutable gameMaster;
    uint256 public playerCount;

    constructor(string memory _gameTitle) {
        require(bytes(_gameTitle).length > 0, "Empty game title");
        gameTitle = _gameTitle;
        gameMaster = msg.sender;
    }
}

contract DiplomacyVault is DiplomacyBase {
    // ========================================================
    // 1. STRUCTS & STATE VARIABLES
    // ========================================================
    struct Player {
        string nickname;
        bool registered;
        uint256 sentCount;
        uint256 receivedCount;
    }

    struct SecretDispatch {
        uint256 id;
        address sender;
        address recipient;
        bytes encryptedPayload; // AES-GCM ciphertext (contains hidden type + text)
        bytes32 contentHash;    // keccak256 hash of plaintext for integrity check
        uint256 tributeWei;     // Optional ETH gift / tribute attached
        uint256 timestamp;
    }

    mapping(address => Player) public players;
    address[] public playerAddresses;

    SecretDispatch[] private dispatches;
    mapping(address => uint256) public pendingTributes;

    bool transient private locked;

    // ========================================================
    // 2. EVENTS & CUSTOM ERRORS
    // ========================================================
    event PlayerRegistered(address indexed player, string nickname);
    event SecretDispatchSent(
        uint256 indexed dispatchId,
        address indexed sender,
        address indexed recipient,
        bytes32 contentHash,
        uint256 tributeWei
    );
    event TributeWithdrawn(address indexed player, uint256 amount);

    error AlreadyRegistered();
    error NotRegistered(address account);
    error InvalidRecipient();
    error EmptyPayload();
    error DispatchNotFound();
    error NothingToWithdraw();

    // ========================================================
    // 3. MODIFIERS
    // ========================================================
    modifier onlyRegistered() {
        if (!players[msg.sender].registered) {
            revert NotRegistered(msg.sender);
        }
        _;
    }

    modifier nonReentrant() {
        require(!locked, "Reentrancy forbidden");
        locked = true;
        _;
        locked = false;
    }

    // ========================================================
    // 4. CONSTRUCTOR
    // ========================================================
    constructor(string memory _gameTitle) DiplomacyBase(_gameTitle) {}

    // ========================================================
    // 5. PLAYER REGISTRATION
    // ========================================================
    function registerPlayer(string calldata nickname) external {
        if (players[msg.sender].registered) {
            revert AlreadyRegistered();
        }
        require(bytes(nickname).length > 0 && bytes(nickname).length <= 32, "Invalid nickname length");

        players[msg.sender] = Player({
            nickname: nickname,
            registered: true,
            sentCount: 0,
            receivedCount: 0
        });
        playerAddresses.push(msg.sender);
        playerCount += 1;

        emit PlayerRegistered(msg.sender, nickname);
    }

    // ========================================================
    // 6. SEND ENCRYPTED DIPLOMATIC MESSAGE (+ OPTIONAL ETH GIFT)
    // ========================================================
    function sendEncryptedDispatch(
        address recipient,
        bytes calldata encryptedPayload,
        bytes32 contentHash
    ) external payable onlyRegistered {
        if (recipient == address(0) || recipient == msg.sender) {
            revert InvalidRecipient();
        }
        if (!players[recipient].registered) {
            revert NotRegistered(recipient);
        }
        if (encryptedPayload.length == 0) {
            revert EmptyPayload();
        }

        uint256 dispatchId = dispatches.length;

        dispatches.push(
            SecretDispatch({
                id: dispatchId,
                sender: msg.sender,
                recipient: recipient,
                encryptedPayload: encryptedPayload,
                contentHash: contentHash,
                tributeWei: msg.value,
                timestamp: block.timestamp
            })
        );

        players[msg.sender].sentCount += 1;
        players[recipient].receivedCount += 1;

        if (msg.value > 0) {
            pendingTributes[recipient] += msg.value;
        }

        emit SecretDispatchSent(
            dispatchId,
            msg.sender,
            recipient,
            contentHash,
            msg.value
        );
    }

    // ========================================================
    // 7. WITHDRAW RECEIVED ETH GIFTS / TRIBUTES
    // ========================================================
    function withdrawTribute() external onlyRegistered nonReentrant {
        uint256 amount = pendingTributes[msg.sender];
        if (amount == 0) {
            revert NothingToWithdraw();
        }

        pendingTributes[msg.sender] = 0;

        (bool success, ) = payable(msg.sender).call{value: amount}("");
        require(success, "ETH transfer failed");

        emit TributeWithdrawn(msg.sender, amount);
    }

    // ========================================================
    // 8. VIEW FUNCTIONS FOR PUBLIC FEED & VERIFICATION
    // ========================================================
    function getDispatchCount() external view returns (uint256) {
        return dispatches.length;
    }

    function getDispatch(uint256 id)
        external
        view
        returns (
            uint256 dispatchId,
            address sender,
            string memory senderNickname,
            address recipient,
            string memory recipientNickname,
            bytes memory encryptedPayload,
            bytes32 contentHash,
            uint256 tributeWei,
            uint256 timestamp
        )
    {
        if (id >= dispatches.length) {
            revert DispatchNotFound();
        }
        SecretDispatch storage d = dispatches[id];
        return (
            d.id,
            d.sender,
            players[d.sender].nickname,
            d.recipient,
            players[d.recipient].nickname,
            d.encryptedPayload,
            d.contentHash,
            d.tributeWei,
            d.timestamp
        );
    }

    function getAllPlayers() external view returns (address[] memory) {
        return playerAddresses;
    }
}
