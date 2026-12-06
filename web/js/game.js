import { ethers } from 'https://cdn.jsdelivr.net/npm/ethers@6.15.0/+esm';
import { encryptDispatch, decryptDispatch } from './crypto.js';

let wallet = null;
let contract = null;
let abiCache = null;

const statusEl = document.getElementById('status');

function setStatus(msg) {
  statusEl.textContent = msg;
}

async function getAbi() {
  if (!abiCache) {
    const res = await fetch('./js/abi.json');
    if (!res.ok) throw new Error('Failed to load ./js/abi.json');
    abiCache = await res.json();
  }
  return abiCache;
}

async function loadGame() {
  const rpcUrl = document.getElementById('rpcUrl').value.trim();
  const privKey = document.getElementById('privateKeyInput').value.trim();
  const contractAddr = document.getElementById('contractAddress').value.trim();

  if (!privKey) throw new Error('Enter a test Private Key from Anvil.');
  if (!ethers.isAddress(contractAddr)) throw new Error('Invalid contract address.');

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  wallet = new ethers.Wallet(privKey, provider);

  const code = await provider.getCode(contractAddr);
  if (code === '0x') throw new Error('No contract found at this address on Anvil.');

  const abi = await getAbi();
  contract = new ethers.Contract(contractAddr, abi, wallet);

  const balance = await provider.getBalance(wallet.address);
  document.getElementById('accountInfo').textContent =
    `Active Account: ${wallet.address} (Balance: ${Number(ethers.formatEther(balance)).toFixed(2)} ETH)`;

  await refreshAll();
  setStatus('Connected to Anvil & game state loaded!');
}

async function refreshAll() {
  if (!contract || !wallet) return;
  const myAddr = wallet.address;

  const player = await contract.players(myAddr);
  const playerStatusEl = document.getElementById('playerStatus');
  if (player.registered) {
    playerStatusEl.textContent = `Registered as: ${player.nickname} (Sent: ${player.sentCount}, Received: ${player.receivedCount})`;
  } else {
    playerStatusEl.textContent = 'Not registered yet. Choose a nickname below.';
  }

  const pendingWei = await contract.pendingTributes(myAddr);
  document.getElementById('tributeInfo').textContent =
    `Pending ETH Gifts / Tributes: ${ethers.formatEther(pendingWei)} ETH`;

  const allPlayers = await contract.getAllPlayers();
  const select = document.getElementById('recipientSelect');
  select.innerHTML = '';

  let othersCount = 0;
  for (const addr of allPlayers) {
    if (addr.toLowerCase() === myAddr.toLowerCase()) continue;
    const p = await contract.players(addr);
    const opt = document.createElement('option');
    opt.value = addr;
    opt.textContent = `${p.nickname} (${addr.slice(0, 6)}...${addr.slice(-4)})`;
    select.appendChild(opt);
    othersCount++;
  }

  if (othersCount === 0) {
    const opt = document.createElement('option');
    opt.value = '';
    opt.textContent = '-- No other players registered yet --';
    select.appendChild(opt);
  }

  await loadFeed();
}

async function registerPlayer() {
  if (!contract) throw new Error('Connect and load the contract first.');
  const nickname = document.getElementById('nicknameInput').value.trim();
  if (!nickname) throw new Error('Enter a nickname.');

  setStatus('Sending registration transaction...');
  const tx = await contract.registerPlayer(nickname);
  await tx.wait();
  setStatus(`Registered as "${nickname}"! Tx: ${tx.hash}`);
  await refreshAll();
}

async function sendSecretDispatch() {
  if (!contract) throw new Error('Connect and load the contract first.');
  const recipient = document.getElementById('recipientSelect').value;
  const msgType = document.getElementById('messageType').value;
  const secretKey = document.getElementById('secretKeyInput').value;
  const text = document.getElementById('messageText').value.trim();
  const ethVal = document.getElementById('ethAmount').value || '0';

  if (!recipient) throw new Error('Select a valid recipient.');
  if (!secretKey) throw new Error('Enter a secret password to encrypt the message.');
  if (!text) throw new Error('Message text cannot be empty.');

  const { hexPayload, plaintext } = await encryptDispatch(msgType, text, secretKey);
  const contentHash = ethers.keccak256(ethers.toUtf8Bytes(plaintext));
  const valueWei = ethers.parseEther(ethVal.toString());

  setStatus('Sending encrypted dispatch transaction...');
  const tx = await contract.sendEncryptedDispatch(recipient, hexPayload, contentHash, {
    value: valueWei
  });
  await tx.wait();

  document.getElementById('messageText').value = '';
  setStatus(`Encrypted dispatch sent! Tx: ${tx.hash}`);
  await refreshAll();
}

async function withdrawTribute() {
  if (!contract) throw new Error('Connect and load the contract first.');
  setStatus('Withdrawing pending ETH...');
  const tx = await contract.withdrawTribute();
  await tx.wait();
  setStatus(`ETH withdrawn! Tx: ${tx.hash}`);
  await refreshAll();
}

async function loadFeed() {
  if (!contract) return;
  const feedEl = document.getElementById('feedContainer');
  feedEl.innerHTML = '';

  const count = Number(await contract.getDispatchCount());
  if (count === 0) {
    feedEl.innerHTML = '<p>No diplomatic dispatches yet.</p>';
    return;
  }

  for (let i = count - 1; i >= 0; i--) {
    const d = await contract.getDispatch(i);
    const id = Number(d[0]);
    const senderNick = d[2];
    const recipientNick = d[4];
    const encryptedPayload = d[5];
    const contentHash = d[6];
    const tributeWei = d[7];
    const timestamp = new Date(Number(d[8]) * 1000).toLocaleString();

    const tributeEth = ethers.formatEther(tributeWei);
    const tributeBadge = tributeWei > 0n
      ? `<span class="badge badge-tribute">Gift attached: ${tributeEth} ETH</span>`
      : '';

    const card = document.createElement('div');
    card.className = 'dispatch-card';
    card.innerHTML = `
      <div class="dispatch-header">
        <strong>#${id}: ${senderNick} &rarr; ${recipientNick}</strong>
        <span>${timestamp}</span>
      </div>
      ${tributeBadge}
      <div class="cipher-box">Encrypted On-Chain Payload: ${encryptedPayload}</div>
      <div class="decrypt-row">
        <input type="password" id="key-${id}" placeholder="Enter shared secret key to decrypt...">
        <button class="secondary" id="btn-dec-${id}">Decrypt</button>
      </div>
      <div id="result-${id}"></div>
    `;
    feedEl.appendChild(card);

    document.getElementById(`btn-dec-${id}`).onclick = async () => {
      const pass = document.getElementById(`key-${id}`).value;
      const resBox = document.getElementById(`result-${id}`);
      try {
        const { parsed, plaintext } = await decryptDispatch(encryptedPayload, pass);
        const computedHash = ethers.keccak256(ethers.toUtf8Bytes(plaintext));
        const hashValid = computedHash.toLowerCase() === contentHash.toLowerCase();

        resBox.innerHTML = `
          <div class="decrypted-box type-${parsed.type}">
            <span class="badge badge-${parsed.type}">${parsed.type.toUpperCase()}</span>
            <span style="font-size:0.8rem; color: var(--muted); margin-left:8px;">
              Integrity: ${hashValid ? 'Verified (keccak256 match)' : 'Mismatch!'}
            </span>
            <div style="margin-top:6px;">${parsed.text}</div>
          </div>
        `;
      } catch (e) {
        resBox.innerHTML = `<p style="color: var(--hostile); margin-top:8px;">Decryption failed: Wrong secret key or corrupted data.</p>`;
      }
    };
  }
}

document.getElementById('loadContractBtn').onclick = () =>
  loadGame().catch(e => setStatus(`Error: ${e.reason || e.message}`));

document.getElementById('registerBtn').onclick = () =>
  registerPlayer().catch(e => setStatus(`Error: ${e.reason || e.message}`));

document.getElementById('sendDispatchBtn').onclick = () =>
  sendSecretDispatch().catch(e => setStatus(`Error: ${e.reason || e.message}`));

document.getElementById('withdrawBtn').onclick = () =>
  withdrawTribute().catch(e => setStatus(`Error: ${e.reason || e.message}`));

document.getElementById('refreshFeedBtn').onclick = () =>
  loadFeed().catch(e => setStatus(`Error: ${e.message}`));
