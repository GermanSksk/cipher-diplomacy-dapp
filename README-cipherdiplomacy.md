# CipherDiplomacy — Encrypted On-Chain Diplomacy dApp

A decentralized diplomatic negotiation web application built with Solidity (`DiplomacyVault.sol`) and vanilla JavaScript (`ethers.js`). Players register their kingdoms, send confidential diplomatic dispatches (with encrypted intent: *Romance*, *Friendly*, or *Hostile*), and attach optional ETH gifts.

## How It Works

* **On-Chain Transparency:** Sender, recipient, timestamp, ETH tribute amount, and a `keccak256` message hash are recorded publicly on the Ethereum blockchain.
* **Client-Side Privacy:** Diplomatic intent and message text are encrypted in the browser (**AES-GCM + PBKDF2**) before being sent to the smart contract and can only be decrypted off-chain using a shared secret password.
* **Secure ETH Transfers:** Attached ETH gifts are held safely in the contract and claimed by recipients via a pull-payment function (`withdrawTribute`).

---

## Prerequisites

* **Python 3** (to run the local static web server)
* **Foundry (`anvil`)** (local Ethereum node — no MetaMask or testnet faucets required)

  ```bash
  curl -L https://foundry.paradigm.xyz | bash
  foundryup
  ```

---

## Quick Start (Local Setup)

### 1. Start the Local Ethereum Node

Open a terminal and run:

```bash
anvil
```

Keep this terminal open. It starts a local RPC node at `http://127.0.0.1:8545` with 10 pre-funded test accounts (`10,000 ETH` each).

### 2. Deploy the Smart Contract

1. Open [Remix IDE](https://remix.ethereum.org/) and compile `DiplomacyVault.sol` (Solidity `0.8.30`).
2. In the **Deploy & Run Transactions** tab, select **Environment** → **`Custom - External Http Provider`** (`http://127.0.0.1:8545`).
3. Enter a game title (e.g., `"Kingdoms of Web3"`) and click **Deploy**.
4. Copy the deployed contract address (`0x...`).

### 3. Start the Web Interface

Open a second terminal in the project root directory and run:

```bash
python3 server.py
```

Open **`http://127.0.0.1:8000/game.html`** in your browser.

---

## Testing Scenario (Two Players)

1. **Register Player 1 (Anvil Account #0):**

   * **RPC URL:** `http://127.0.0.1:8545`
   * **Private Key:** `0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80`
   * **Contract Address:** Paste your deployed `0x...` address from Remix.
   * Click **Connect & Load Game State**, enter a nickname (e.g., `King Arthur`), and click **Register Player**.

2. **Register Player 2 (Anvil Account #1) & Send a Dispatch:**

   * Replace the **Private Key** with: `0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d`
   * Click **Connect & Load Game State**, register `Lady Morgana`.
   * Under **Send Secret Dispatch**, select `King Arthur`, choose an intent, enter a shared secret password (e.g., `dragon123`), write a message, optionally attach `0.5` ETH, and click **Encrypt & Send Transaction**.

3. **Decrypt & Withdraw ETH:**

   * In the **Public Blockchain Negotiation Feed**, enter `dragon123` on the dispatch card and click **Decrypt** to reveal the message and verify the `keccak256` hash.
   * Switch back to Player 1's private key (`0xac09...`), click **Connect & Load Game State**, and click **Withdraw Received ETH** to claim the `0.5 ETH`.