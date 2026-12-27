const { createClients, call, sleep } = require('./clientHelper');
const readline = require('readline');
const fs   = require('fs');
const path = require('path');
const ui   = require('./ui');

const ROOT_DIR   = path.join(__dirname, '..');
const LOBBY_FILE = path.join(ROOT_DIR, 'lobby_id.txt');
const GAME_FILE  = path.join(ROOT_DIR, 'game_id.txt');

async function main() {
  const { auth, lobby, game } = createClients();

  ui.banner();
  console.log(ui.c(ui.CYAN, '\n  ⚔  Welcome, Warrior! Prepare for Battle.\n'));

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  const question = (prompt) => new Promise(resolve => rl.question(prompt, resolve));

  // ── Login / Register ──────────────────────────────────
  console.log(ui.c(ui.YELLOW + ui.BOLD, '  [ CHARACTER SELECTION ]\n'));
  const username = await question(ui.c(ui.CYAN,   '  Hero Name  : '));
  const password = await question(ui.c(ui.CYAN,   '  Secret Key : '));
  console.log('');

  try {
    await call(auth, 'RegisterPlayer', {
      username: username.trim(),
      password: password.trim(),
      rank:     'BRONZE',
    });
    ui.printSystem(`New hero registered: ${username.trim()}`);
  } catch (err) {
    if (err.code === 6) {
      ui.printSystem('Hero already exists, logging in...');
    } else {
      console.error(ui.c(ui.RED, '  Registration failed: ' + err.message));
      rl.close(); process.exit(1);
    }
  }

  let playerId;
  try {
    const loginRes = await call(auth, 'LoginPlayer', {
      username: username.trim(),
      password: password.trim(),
    });
    ui.printSystem(`Welcome back, ${ui.c(ui.YELLOW + ui.BOLD, username.trim())}! You are now online.`);
    playerId = loginRes.player_id;
  } catch (err) {
    console.error(ui.c(ui.RED, '  Login failed: ' + err.message));
    rl.close(); process.exit(1);
  }

  await sleep(800);

  // ── Cek reconnect ─────────────────────────────────────
  console.log('\n' + ui.c(ui.YELLOW + ui.BOLD, '  [ ARENA SELECTION ]\n'));
  console.log(ui.c(ui.GREEN,   '  [1] Create new arena'));
  console.log(ui.c(ui.CYAN,    '  [2] Join existing arena'));
  console.log(ui.c(ui.MAGENTA, '  [3] Reconnect to active game'));
  console.log('');
  const pilihan = await question(ui.c(ui.WHITE, '  Your choice: '));

  let lobbyId;
  let gameId;
  let skipWait = false;

  if (pilihan.trim() === '1') {
    // ── Create lobby ──────────────────────────────────
    console.log('');
    const lobbyName = await question(ui.c(ui.CYAN, '  Arena name         : '));
    const maxStr    = await question(ui.c(ui.CYAN, '  Max warriors (2-4) : '));
    const maxP      = parseInt(maxStr) || 4;

    console.log('');
    console.log(ui.c(ui.YELLOW, '  Game Mode:'));
    console.log(ui.c(ui.WHITE,  '  [1] SOLO  — free-for-all, semua lawan semua'));
    console.log(ui.c(ui.WHITE,  '  [2] TEAM  — dibagi 2 tim otomatis'));
    const modeChoice = await question(ui.c(ui.CYAN, '  Mode (1/2)          : '));
    const mode = modeChoice.trim() === '2' ? 'TEAM' : 'SOLO';

    const lobbyRes = await call(lobby, 'CreateLobby', {
      player_id:   playerId,
      lobby_name:  lobbyName.trim(),
      max_players: maxP,
      mode:        mode,
    });
    lobbyId = lobbyRes.lobby_id;
    fs.writeFileSync(LOBBY_FILE, lobbyId);

    console.log('');
    console.log(ui.c(ui.GREEN + ui.BOLD, `  ✓ Arena "${lobbyName.trim()}" has been created! [${mode}]`));
    console.log(ui.c(ui.YELLOW, `  Arena ID: ${lobbyId}`));
    console.log(ui.c(ui.DIM,   `  Share this ID with your allies.\n`));

  } else if (pilihan.trim() === '2') {
    // ── Join lobby ────────────────────────────────────
    let defaultId = '';
    try { defaultId = fs.readFileSync(LOBBY_FILE, 'utf8').trim(); } catch (_) {}
    console.log('');
    const inputId = await question(ui.c(ui.CYAN, `  Arena ID [${defaultId || 'none'}]: `));
    lobbyId = inputId.trim() || defaultId;

    if (!lobbyId) {
      console.error(ui.c(ui.RED, '  Arena ID cannot be empty!'));
      rl.close(); process.exit(1);
    }

    try {
      const joinRes = await call(lobby, 'JoinLobby', { player_id: playerId, lobby_id: lobbyId });
      console.log(ui.c(ui.GREEN + ui.BOLD, `\n  ✓ ${joinRes.message}`));
    } catch (err) {
      console.error(ui.c(ui.RED, `\n  ✗ ${err.message}`));
      rl.close(); process.exit(1);
    }

  } else if (pilihan.trim() === '3') {
    // ── Reconnect ─────────────────────────────────────
    let defaultGameId = '';
    try { defaultGameId = fs.readFileSync(GAME_FILE, 'utf8').trim(); } catch (_) {}
    console.log('');
    const inputGameId = await question(ui.c(ui.CYAN, `  Game ID [${defaultGameId || 'none'}]: `));
    const reconnectGameId = inputGameId.trim() || defaultGameId;

    try {
      const rcRes = await call(game, 'Reconnect', { player_id: playerId, game_id: reconnectGameId });
      ui.printSystem(rcRes.message);
      gameId   = rcRes.game_id;
      skipWait = true;
      console.log(ui.c(ui.GREEN + ui.BOLD, '\n  ✓ Reconnected! Entering battle chat...\n'));
    } catch (err) {
      console.error(ui.c(ui.RED, `\n  ✗ Reconnect failed: ${err.message}`));
      rl.close(); process.exit(1);
    }
  }

  if (!skipWait) {
    // ── Watch Lobby ─────────────────────────────────────
    console.log('\n' + ui.c(ui.MAGENTA + ui.BOLD, '  [ ARENA LOBBY ]\n'));
    const watchStream = lobby.WatchLobby({ lobby_id: lobbyId });
    watchStream.on('data', ui.printLobbyEvent);
    watchStream.on('error', () => {});

    // ── Host atau player biasa ───────────────────────────
    const lobbyData = await call(lobby, 'ListLobbies', {});
    const myLobby   = lobbyData.lobbies.find(l => l.lobby_id === lobbyId);
    const isHost    = myLobby && myLobby.host_name === username.trim();

    if (isHost) {
      console.log('');
      await question(ui.c(ui.YELLOW + ui.BOLD, '  Press ENTER when all warriors are ready to battle...\n'));
      try {
        const startRes = await call(game, 'StartGame', { lobby_id: lobbyId, player_id: playerId });
        gameId = startRes.game_id;
        fs.writeFileSync(GAME_FILE, gameId);
        console.log('\n' + ui.c(ui.RED + ui.BOLD, '  ⚔  BATTLE HAS BEGUN! ⚔\n'));
      } catch (err) {
        console.error(ui.c(ui.RED, '  Failed to start: ' + err.message));
        rl.close(); process.exit(1);
      }
    } else {
      process.stdout.write(ui.c(ui.DIM, '\n  Waiting for host to start the battle'));
      while (true) {
        await sleep(2000);
        process.stdout.write(ui.c(ui.DIM, '.'));
        try {
          const listRes    = await call(lobby, 'ListLobbies', {});
          const myLobbyNow = listRes.lobbies.find(l => l.lobby_id === lobbyId);
          if (myLobbyNow && myLobbyNow.status === 'IN_GAME') {
            await sleep(1500);
            const gid = fs.readFileSync(GAME_FILE, 'utf8').trim();
            if (gid) { gameId = gid; break; }
          }
        } catch (_) {}
      }
      console.log('\n' + ui.c(ui.RED + ui.BOLD, '\n  ⚔  BATTLE HAS BEGUN! ⚔\n'));
    }

    await sleep(3000);
  }

  // ── Chat Stream ───────────────────────────────────────
  const chatStream = game.InGameChat();

  chatStream.on('data', (msg) => {
    if (msg.player_id === 'SYSTEM') { ui.printSystem(msg.content); return; }
    if (msg.player_id !== playerId)  { ui.printChat(msg.username, msg.content); }
  });
  chatStream.on('error', () => {});

  chatStream.write({
    player_id: playerId,
    username:  username.trim(),
    content:   `⚔ ${username.trim()} has entered the arena!`,
    timestamp: new Date().toISOString(),
    game_id:   gameId,
  });

  // ── Battle commands ───────────────────────────────────
  console.log(ui.c(ui.DIM, '\n  ─────────────────────────────────────────────────────'));
  console.log(ui.c(ui.YELLOW, '  [ BATTLE CHAT — commands ]\n'));
  console.log(ui.c(ui.WHITE,  '  /skill <target_id> [ATTACK|DEFEND|SPECIAL]  — gunakan skill'));
  console.log(ui.c(ui.WHITE,  '  /item  <SWORD|SHIELD|POTION>                — equip item'));
  console.log(ui.c(ui.WHITE,  '  /grab  <powerup_id>                         — ambil power-up'));
  console.log(ui.c(ui.WHITE,  '  /players                                    — lihat semua player & ID'));
  console.log(ui.c(ui.WHITE,  '  /status                                     — lihat status kamu'));
  console.log(ui.c(ui.WHITE,  '  /quit                                       — keluar arena'));
  console.log(ui.c(ui.DIM,    '\n  atau ketik pesan biasa untuk chat\n'));

  // ── Input handler ─────────────────────────────────────
  rl.on('line', async (input) => {
    const text = input.trim();
    if (!text) return;

    // /quit
    if (text.toLowerCase() === '/quit') {
      ui.printSystem('Leaving the arena...');
      chatStream.end();
      rl.close();
      process.exit(0);
    }

    // /status
    if (text.toLowerCase() === '/status') {
      ui.printSystem(`Player ID: ${playerId}`);
      ui.printSystem(`Game ID  : ${gameId}`);
      return;
    }

    // /players — snapshot semua player ALIVE + ID mereka
    if (text.toLowerCase() === '/players') {
      ui.printSystem('Fetching players in arena...');
      const spectate = game.SpectateGame({ game_id: gameId });
      let printed = false;
      spectate.on('data', (snapshot) => {
        if (printed) return;
        printed = true;
        spectate.cancel();

        const alive = snapshot.scores.filter(s => s.status === 'ALIVE');
        const elim  = snapshot.scores.filter(s => s.status !== 'ALIVE');

        console.log(ui.c(ui.CYAN + ui.BOLD, '\n  ┌─────────────────────────────────────────────────┐'));
        console.log(ui.c(ui.CYAN + ui.BOLD, '  │              ⚔  PLAYERS IN ARENA                │'));
        console.log(ui.c(ui.CYAN + ui.BOLD, '  ├─────────────────────────────────────────────────┤'));

        if (alive.length === 0) {
          console.log(ui.c(ui.DIM, '  │  No alive players found.                        │'));
        } else {
          alive.forEach(s => {
            const isMe   = s.player_id === playerId;
            const tag    = isMe ? ui.c(ui.YELLOW + ui.BOLD, ' [YOU]') : '      ';
            const name   = ui.c(ui.GREEN + ui.BOLD, s.username.padEnd(16));
            const hp     = ui.c(ui.GREEN, `HP:${s.hp}`.padEnd(10));
            const idStr  = ui.c(ui.CYAN,  s.player_id);
            console.log(`  │ ${name} ${hp} ${tag}`);
            console.log(`  │   ID: ${idStr}`);
            console.log(ui.c(ui.DIM, '  │ ·················································'));
          });
        }

        if (elim.length > 0) {
          console.log(ui.c(ui.RED + ui.BOLD, '  │  ✖ ELIMINATED:'));
          elim.forEach(s => {
            console.log(ui.c(ui.DIM, `  │    ${s.username.padEnd(16)} ${s.player_id}`));
          });
        }

        console.log(ui.c(ui.CYAN + ui.BOLD, '  └─────────────────────────────────────────────────┘'));
        console.log(ui.c(ui.DIM, '  Tip: /skill <ID> ATTACK untuk menyerang\n'));
      });
      spectate.on('error', () => {
        if (!printed) ui.printSystem('Gagal fetch players.');
      });
      return;
    }

    // /skill <target_id> [skill_type]
    if (text.toLowerCase().startsWith('/skill')) {
      const parts     = text.split(' ');
      const targetId  = parts[1] || '';
      const skillType = (parts[2] || 'ATTACK').toUpperCase();
      if (!targetId) { ui.printSystem('Usage: /skill <target_player_id> [ATTACK|DEFEND|SPECIAL]'); return; }
      try {
        const res = await call(game, 'UseSkill', {
          game_id:    gameId,
          player_id:  playerId,
          target_id:  targetId,
          skill_type: skillType,
        });
        ui.printSystem(res.message);
      } catch (err) { ui.printSystem('Skill gagal: ' + err.message); }
      return;
    }

    // /item <item_type>
    if (text.toLowerCase().startsWith('/item')) {
      const parts    = text.split(' ');
      const itemType = (parts[1] || '').toUpperCase();
      if (!itemType) { ui.printSystem('Usage: /item <SWORD|SHIELD|POTION>'); return; }
      try {
        const res = await call(game, 'EquipItem', {
          game_id:   gameId,
          player_id: playerId,
          item_type: itemType,
        });
        ui.printSystem(res.message);
      } catch (err) { ui.printSystem('Equip gagal: ' + err.message); }
      return;
    }

    // /grab <powerup_id>
    if (text.toLowerCase().startsWith('/grab')) {
      const parts     = text.split(' ');
      const powerupId = parts[1] || '';
      if (!powerupId) { ui.printSystem('Usage: /grab <powerup_id>'); return; }
      try {
        const res = await call(game, 'ClaimPowerUp', {
          game_id:    gameId,
          player_id:  playerId,
          powerup_id: powerupId,
        });
        ui.printSystem(res.message);
      } catch (err) { ui.printSystem('Grab gagal: ' + err.message); }
      return;
    }

    // Chat biasa
    ui.printChat('YOU', text, true);
    chatStream.write({
      player_id: playerId,
      username:  username.trim(),
      content:   text,
      timestamp: new Date().toISOString(),
      game_id:   gameId,
    });
  });

  rl.on('close', () => process.exit(0));
}

main().catch(err => {
  console.error(ui.c(ui.RED, 'Fatal error: ' + err.message));
  process.exit(1);
});