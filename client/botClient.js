// botClient.js — AI Bot Player untuk GameHub Arena
// Jalankan: node client/botClient.js
// Bot akan auto register, join lobby, dan bermain sendiri!

const { createClients, call, sleep } = require('./clientHelper');
const fs   = require('fs');
const path = require('path');

const ROOT_DIR   = path.join(__dirname, '..');
const LOBBY_FILE = path.join(ROOT_DIR, 'lobby_id.txt');
const GAME_FILE  = path.join(ROOT_DIR, 'game_id.txt');

// ── Konfigurasi Bot ───────────────────────────────────
const BOT_NAMES = ['[BOT] Zephyr', '[BOT] Vex', '[BOT] Orion', '[BOT] Lyra'];
const BOT_PASS  = 'botpass123';

// Behavior per difficulty
const BEHAVIOR = {
  EASY:   { attackChance: 0.2, healThreshold: 0.3, itemChance: 0.1, grabChance: 0.15 },
  NORMAL: { attackChance: 0.4, healThreshold: 0.4, itemChance: 0.2, grabChance: 0.25 },
  HARD:   { attackChance: 0.6, healThreshold: 0.5, itemChance: 0.4, grabChance: 0.4  },
};

function randomName() {
  return BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)] + '_' + Math.floor(Math.random() * 99);
}

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function log(botName, msg) {
  const time = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  console.log(`\x1b[33m[${time}]\x1b[0m \x1b[35m[BOT: ${botName}]\x1b[0m ${msg}`);
}

async function runBot(difficulty = 'NORMAL') {
  const { auth, lobby, game } = createClients();
  const behavior = BEHAVIOR[difficulty] || BEHAVIOR.NORMAL;
  const botName  = randomName();

  console.log('\x1b[35m╔══════════════════════════════════════════════╗\x1b[0m');
  console.log('\x1b[35m║        GAMEH ARENA — AI BOT PLAYER           ║\x1b[0m');
  console.log(`\x1b[35m║  Bot: ${botName.padEnd(38)}║\x1b[0m`);
  console.log(`\x1b[35m║  Difficulty: ${difficulty.padEnd(31)}║\x1b[0m`);
  console.log('\x1b[35m╚══════════════════════════════════════════════╝\x1b[0m\n');

  // ── 1. Register & Login ───────────────────────────────
  try {
    await call(auth, 'RegisterPlayer', { username: botName, password: BOT_PASS, rank: 'BRONZE' });
    log(botName, 'Registered!');
  } catch (err) {
    if (err.code !== 6) { console.error('Register error:', err.message); process.exit(1); }
  }

  let playerId;
  try {
    const res = await call(auth, 'LoginPlayer', { username: botName, password: BOT_PASS });
    playerId  = res.player_id;
    log(botName, `Logged in! Player ID: ${playerId.slice(0, 8)}...`);
  } catch (err) {
    console.error('Login error:', err.message);
    process.exit(1);
  }

  // ── 2. Join Lobby ─────────────────────────────────────
  let lobbyId = '';
  try { lobbyId = fs.readFileSync(LOBBY_FILE, 'utf8').trim(); } catch (_) {}

  if (!lobbyId) {
    log(botName, 'Tidak ada lobby. Menunggu lobby dibuat...');
    while (!lobbyId) {
      await sleep(2000);
      try { lobbyId = fs.readFileSync(LOBBY_FILE, 'utf8').trim(); } catch (_) {}
    }
  }

  try {
    await call(lobby, 'JoinLobby', { player_id: playerId, lobby_id: lobbyId });
    log(botName, `Joined lobby: ${lobbyId.slice(0, 8)}...`);
  } catch (err) {
    log(botName, `Join error: ${err.message}`);
    process.exit(1);
  }

  // ── 3. Tunggu Game Mulai ──────────────────────────────
  log(botName, 'Menunggu game dimulai...');
  let gameId = '';
  while (!gameId) {
    await sleep(2000);
    process.stdout.write('.');
    try {
      const listRes    = await call(lobby, 'ListLobbies', {});
      const myLobby    = listRes.lobbies.find(l => l.lobby_id === lobbyId);
      if (myLobby && myLobby.status === 'IN_GAME') {
        try { gameId = fs.readFileSync(GAME_FILE, 'utf8').trim(); } catch (_) {}
      }
    } catch (_) {}
  }
  console.log('');
  log(botName, `Game started! ID: ${gameId.slice(0, 8)}...`);

  // ── 4. Join Chat ──────────────────────────────────────
  const chatStream = game.InGameChat();
  chatStream.on('data', (msg) => {
    if (msg.player_id === 'SYSTEM') {
      log(botName, `[SYSTEM] ${msg.content}`);
    }
  });
  chatStream.on('error', () => {});

  chatStream.write({
    player_id: playerId,
    username:  botName,
    content:   `⚡ Bot ${botName} siap bertarung! | 🎯 Target aku di: ${playerId}`,
    timestamp: new Date().toISOString(),
    game_id:   gameId,
  });

  await sleep(1000);

  // ── 5. Game Loop — Bot AI ─────────────────────────────
  log(botName, `AI loop dimulai [${difficulty}]`);
  let isAlive  = true;
  let loopCount = 0;

  while (isAlive) {
    await sleep(3000 + Math.floor(Math.random() * 2000)); // delay acak 3-5 detik
    loopCount++;

    try {
      // a) Coba equip item (sekali per beberapa loop)
      if (Math.random() < behavior.itemChance) {
        const items = ['SWORD', 'SHIELD', 'POTION'];
        const item  = randomFrom(items);
        try {
          const res = await call(game, 'EquipItem', { game_id: gameId, player_id: playerId, item_type: item });
          log(botName, `Equip ${item}: ${res.message}`);
        } catch (err) {
          if (err.message.includes('tereliminasi')) { isAlive = false; break; }
        }
      }

      // b) Coba DEFEND kadang-kadang
      if (Math.random() < behavior.attackChance) {
        if (Math.random() < 0.3) {
          try {
            const res = await call(game, 'UseSkill', {
              game_id:    gameId,
              player_id:  playerId,
              target_id:  '',
              skill_type: 'DEFEND',
            });
            log(botName, `DEFEND: ${res.message}`);
          } catch (err) {
            if (err.message.includes('tereliminasi')) { isAlive = false; break; }
          }
        }
      }

      // c) Occasional chat + re-announce ID tiap 8 loop biar player gampang nyari
      if (loopCount % 8 === 0) {
        chatStream.write({
          player_id: playerId,
          username:  botName,
          content:   `🎯 Reminder — serang aku! ID: ${playerId}`,
          timestamp: new Date().toISOString(),
          game_id:   gameId,
        });
        log(botName, `Re-announce ID: ${playerId}`);
      } else if (loopCount % 4 === 0) {
        const taunts = [
          'Siapa yang berani lawan aku?!',
          'Hehehe, kalian tidak akan menang!',
          `[${difficulty}] Bot tidak kenal lelah!`,
          'Ayo maju semua! Aku tidak takut!',
          '*mengasah pedang*',
        ];
        const taunt = randomFrom(taunts);
        chatStream.write({
          player_id: playerId,
          username:  botName,
          content:   taunt,
          timestamp: new Date().toISOString(),
          game_id:   gameId,
        });
        log(botName, `Chat: "${taunt}"`);
      }

    } catch (err) {
      if (err.message && err.message.includes('tereliminasi')) {
        isAlive = false;
      } else if (err.message && err.message.includes('FINISHED')) {
        isAlive = false;
      }
    }

    // Bot berhenti setelah max 60 loop (~3-5 menit)
    if (loopCount > 60) break;
  }

  log(botName, 'Game selesai atau bot tereliminasi. Bot offline.');
  chatStream.end();
  process.exit(0);
}

// ── Main ──────────────────────────────────────────────
const difficulty = (process.argv[2] || 'NORMAL').toUpperCase();
if (!['EASY', 'NORMAL', 'HARD'].includes(difficulty)) {
  console.log('Usage: node client/botClient.js [EASY|NORMAL|HARD]');
  console.log('Default: NORMAL');
  process.exit(0);
}

runBot(difficulty).catch(err => {
  console.error('Bot error:', err.message);
  process.exit(1);
});