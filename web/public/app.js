const socket = io();

// State
let myPlayerId = '';
let myUsername = '';
let currentLobbyId = '';
let currentGameId = '';

// DOM Elements
const pages = {
  main: document.getElementById('page-main'),
  login: document.getElementById('page-login'),
  lobbies: document.getElementById('page-lobbies'),
  battle: document.getElementById('page-battle'),
  admin: document.getElementById('page-admin'),
  profile: document.getElementById('page-profile'),
  leaderboard: document.getElementById('page-leaderboard')
};

// Start Screen
document.getElementById('btn-start-splash').addEventListener('click', () => {
    showPage('login');
});

// Navigate
function showPage(pageId) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + pageId).classList.add('active');
}

// ── Admin Dashboard ──────────────────────────────────
let adminStatsInterval;
document.getElementById('link-admin-login').addEventListener('click', (e) => {
   e.preventDefault();
   const pwd = prompt("System Override Key:");
   if(pwd === "gamehub-admin-2024") {
      document.getElementById('admin-secret-token').value = pwd;
      showPage('admin');
      
      // Request Stats Loop
      socket.emit('rpc:getServerStats', {});
      adminStatsInterval = setInterval(() => {
          socket.emit('rpc:getServerStats', {});
      }, 5000);

      // Mulai watch stream
      socket.emit('stream:watchAllGames');
   } else {
      alert("Invalid Clearance.");
   }
});

// Track previous page so Leave Arena can return correctly
let previousPage = 'lobbies';

window.closeAdmin = function() {
   clearInterval(adminStatsInterval);
   showPage('lobbies');
   refreshLobbies();
};

window.logoutFromAdmin = function() {
   clearInterval(adminStatsInterval);
   doLogout();
};

socket.on('rpc:getServerStats:response', (res) => {
   if(res.total_players !== undefined) {
       document.getElementById('admin-stats').innerHTML = `
           <li>👥 Total Players: <b class="pink-text">${res.total_players}</b></li>
           <li>🟢 Online: <b style="color:var(--green-ok)">${res.online_players}</b></li>
           <li>⚔️ Active Matches: <b>${res.active_games}</b></li>
           <li>🌐 Total Lobbies: <b>${res.total_lobbies}</b></li>
           <li>🎮 Total Games Ever: <b>${res.total_games}</b></li>
       `;
   }
});

socket.on('stream:allGamesUpdate', (res) => {
   if(res.games) {
       let html = '';
       res.games.forEach(g => {
           const isActive = g.status === 'PLAYING' || g.status === 'IN_GAME' || g.status === 'ONGOING';
           const isFinished = g.status === 'FINISHED';

           let actionBtn;
           if(isFinished) {
               actionBtn = '<span style="color:#aaa;font-size:0.85rem;">Finished</span>';
           } else if(isActive) {
               actionBtn = `<button class="game-btn btn-secondary btn-small" style="margin-bottom:4px;" onclick="spectateAdmin('${g.game_id}', '${g.lobby_name}')">👁️ Watch</button>
                            <button class="game-btn btn-warning btn-small" onclick="adminFetchScore('${g.game_id}')">📊 Score</button>`;
           } else {
               actionBtn = `<span style="color:var(--btn-play);font-weight:bold;">WAITING</span>`;
           }

           html += `<tr>
              <td><b>${g.lobby_name}</b><br><small style="color:#999;font-size:0.7rem">${g.game_id}</small></td>
              <td><span style="font-weight:bold;color:${isActive ? 'var(--btn-danger)' : isFinished ? '#aaa' : 'var(--btn-play)'}">${g.status}</span></td>
              <td>${g.player_count}</td>
              <td>${g.time_elapsed}s</td>
              <td style="white-space:nowrap">${actionBtn}</td>
           </tr>
           <tr id="score-row-${g.game_id}" style="display:none"><td colspan="5" style="background:#f0f8ff;padding:8px 16px;font-size:0.9rem;"
           ><em>Loading scores...</em></td></tr>`;
       });
       document.getElementById('admin-games-body').innerHTML = html || '<tr><td colspan="5" style="text-align:center;color:#aaa;">No active games yet</td></tr>';
   }
});

// Admin fetch live score for a specific game
window.adminFetchScore = function(game_id) {
    const row = document.getElementById('score-row-' + game_id);
    if(!row) return;
    if(row.style.display !== 'none') { row.style.display = 'none'; return; } // toggle
    row.style.display = 'table-row';
    socket.emit('admin:getScore', { game_id });
};

socket.on('admin:score:response', ({ game_id, players }) => {
    const row = document.getElementById('score-row-' + game_id);
    if(!row) return;
    if(!players || players.length === 0) {
        row.querySelector('td').innerHTML = '<em style="color:#aaa">No player data available yet.</em>';
        return;
    }
    const sorted = [...players].sort((a,b) => b.score - a.score);
    row.querySelector('td').innerHTML = `
      <table style="width:100%;border-collapse:collapse;">
        <tr style="font-weight:bold;color:var(--btn-secondary-shade);">
          <td>Rank</td><td>Player</td><td>HP</td><td>Score</td><td>Status</td>
        </tr>
        ${sorted.map((p,i) => `<tr style="background:${i===0?'rgba(255,215,0,0.2)':'transparent'};">
          <td>${i===0?'🥇':i===1?'🥈':i===2?'🥉':'#'+(i+1)}</td>
          <td><b>${p.username}</b></td>
          <td>${p.is_alive ? '❤️ '+p.hp : '💀 Dead'}</td>
          <td style="font-family:var(--font-title);color:var(--btn-primary-shade)">${p.score}</td>
          <td>${p.status === 'ALIVE' ? '<span style="color:var(--green-ok)">Alive</span>' : '<span style="color:#aaa">KO</span>'}</td>
        </tr>`).join('')}
      </table>`;
});

window.spectateAdmin = function(game_id, lobbyName) {
   previousPage = 'admin';   // remember we came from admin
   // Admin watch: show as ADMIN not SPECTATOR
   spectatorChatJoined = false;
   currentLobbyId = game_id;
   currentGameId = null;
   showPage('battle');
   document.getElementById('page-battle').classList.remove('spectator-view');
   document.getElementById('page-battle').classList.add('admin-view');
   document.getElementById('ui-lobby-name').innerText = lobbyName + ' \ud83d\udee1\ufe0f';
   document.getElementById('my-player-name').innerText = '\ud83d\udcca ADMIN';
   document.getElementById('activity-log').innerHTML = '';
   const payload = { game_id };
   socket.emit('stream:spectate', payload);
   document.getElementById('warriors-list').innerHTML = '<p class="dim" style="text-align:center;">\ud83d\udd04 Loading admin view...</p>';
   addLog('\ud83d\udee1\ufe0f Admin monitoring started.', 'sys');
};

document.getElementById('btn-admin-kick').addEventListener('click', () => {
   const id = document.getElementById('kick-player-id').value;
   const reason = document.getElementById('kick-reason').value;
   const token = document.getElementById('admin-secret-token').value;
   if(id) socket.emit('rpc:kickPlayer', { admin_token: token, player_id: id, reason });
});
socket.on('rpc:kickPlayer:response', res => {
   alert(res.message);
});

// ── Player Profile ───────────────────────────────────
document.getElementById('btn-nav-profile').addEventListener('click', () => {
   showPage('profile');
   socket.emit('rpc:getProfile', { player_id: myPlayerId });
   document.getElementById('profile-display-name').innerText = myUsername || 'Hero';
   document.getElementById('profile-container').innerHTML = '<p class="dim">Loading...</p>';
});

socket.on('rpc:getProfile:response', (res) => {
   if(res.username) {
       const wins = res.total_wins || 0;
       const matches = res.total_games || 0;
       const wr = matches > 0 ? ((wins/matches)*100).toFixed(1) : '0';
       const kills = res.total_kills || 0;

       document.getElementById('profile-display-name').innerText = res.username;
       document.getElementById('profile-wins').innerText = wins;
       document.getElementById('profile-matches').innerText = matches;
       document.getElementById('profile-winrate').innerText = wr + '%';
       document.getElementById('profile-kills').innerText = kills;

       if (res.avatar) {
           const avRing = document.querySelector('.hero-avatar');
           if (res.avatar.startsWith('http') || res.avatar.startsWith('data:image')) {
               let objFit = res.avatar.startsWith('data:image') ? 'cover' : 'contain'; avRing.innerHTML = `<img src="${res.avatar}" style="width:100%; height:100%; border-radius:50%; object-fit:${objFit}; transform: scale(0.95); display:block;">`;
               // Also sync local builder state if possible (optional, skipping for now)
               document.getElementById('ab-preview-img').src = res.avatar;
           } else {
               avRing.innerHTML = res.avatar; // fallback for emojis
           }
       }

       let tier = '🌱 NOVICE';
       if(wins >= 50) tier = '💎 LEGEND';
       else if(wins >= 20) tier = '🏆 CHAMPION';
       else if(wins >= 10) tier = '⚔️ WARRIOR';
       else if(wins >= 3)  tier = '🌟 ADVENTURER';
       document.getElementById('profile-tier-badge').innerText = tier;

       document.getElementById('profile-container').innerHTML = `
           <p>Hero ID: <code style="color:#999; font-size:0.85rem;">${res.player_id}</code></p>
           <p>Rank: <b style="color:var(--green-ok)">${res.rank || 'Unranked'}</b></p>
       `;
   } else {
       document.getElementById('profile-container').innerHTML = '<p class="text-danger">Gagal memuat profil.</p>';
   }
});

// ── LOGOUT ────────────────────────────────────────────
function doLogout() {
    myPlayerId = null; myUsername = null;
    currentLobbyId = null; currentGameId = null;
    document.getElementById('username').value = '';
    document.getElementById('password').value = '';
    showPage('login');
}
document.getElementById('btn-logout').addEventListener('click', doLogout);
document.getElementById('btn-logout-profile').addEventListener('click', doLogout);


// ── Global Leaderboard ───────────────────────────────
document.getElementById('btn-nav-leaderboard').addEventListener('click', () => {
   showPage('leaderboard');
   socket.emit('rpc:getLeaderboard');
});

socket.on('rpc:getLeaderboard:response', (res) => {
   if(res.entries) {
       let html = '';
       res.entries.forEach(e => {
           let color = e.rank === 1 ? '#ffd166' : (e.rank === 2 ? '#c0c0c0' : (e.rank === 3 ? '#cd7f32' : 'inherit'));
           html += `<tr>
              <td style="color:${color}; font-weight:bold">${e.rank}</td>
              <td>${e.username}</td>
              <td style="color:var(--pink-light)">${e.player_rank}</td>
              <td style="color:var(--green-ok)">${e.total_wins}</td>
              <td>${e.total_games}</td>
              <td>${(e.win_rate * 100).toFixed(1)}%</td>
           </tr>`;
       });
       document.getElementById('leaderboard-body').innerHTML = html || '<tr><td colspan="6">Belum ada data.</td></tr>';
   }
});

// -------------------------------------------------------------
// EVENT DRIVEN UI #3: Server Initiated Events
// -------------------------------------------------------------
socket.on('server:alert', (alertData) => {
  const container = document.getElementById('server-alert-container');
  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.innerHTML = `<h4>${alertData.title}</h4><p>${alertData.msg}</p>`;
  
  container.appendChild(toast);
  
  // Hapus alert setelah 8 detik
  setTimeout(() => {
    toast.classList.add('hide');
    setTimeout(() => { toast.remove(); }, 500);
  }, 8000);
});

// Helper Logger
function addLog(msg, type = 'norm') {
  const logPane = document.getElementById('activity-log');
  const time = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const div = document.createElement('div');
  div.className = 'log-entry';
  div.innerHTML = `<span class="log-time">[${time}]</span> <span class="log-${type}">${msg}</span>`;
  logPane.appendChild(div);
  // Auto-scroll
  logPane.scrollTop = logPane.scrollHeight;
}

// -------------------------------------------------------------
// LOGIN & REGISTRATION
// -------------------------------------------------------------
document.getElementById('btn-login').addEventListener('click', () => {
  const username = document.getElementById('username').value.trim();
  const password = document.getElementById('password').value.trim();
  if(!username) return alert("Isi hero name!");
  myUsername = username;
  currentAvatarState.seed = username; // Update avatar seed with username
  updateAbPreview();
  socket.emit('rpc:login', { username, password });
});

document.getElementById('btn-register').addEventListener('click', () => {
    const username = document.getElementById('username').value.trim();
    const password = document.getElementById('password').value.trim();
    if(!username) return alert("Isi hero name!");
    myUsername = username;
    socket.emit('rpc:register', { username, password, rank: 'BRONZE' });
});

socket.on('rpc:login:response', (res) => {
  if(res.success) {
    myPlayerId = res.player_id;
    showPage('lobbies');
    refreshLobbies();
  } else {
    document.getElementById('login-error').innerText = res.message;
  }
});
socket.on('rpc:register:response', (res) => {
    if(res.success) {
      alert("Registration success! You can login now.");
    } else {
      document.getElementById('login-error').innerText = res.message;
    }
});

socket.on('rpc:error', err => { console.error("RPC Error:", err); alert("Error: " + err); });

// -------------------------------------------------------------
// LOBBY BROWSER
// -------------------------------------------------------------
function refreshLobbies() {
  socket.emit('rpc:listLobbies');
}
document.getElementById('btn-refresh-lobbies').addEventListener('click', refreshLobbies);

socket.on('rpc:listLobbies:response', (res) => {
  const list = document.getElementById('lobby-list');
  list.innerHTML = '';
  if (!res.lobbies || res.lobbies.length === 0) {
    list.innerHTML = `<p class="dim">Tidak ada arena terbuka. Buat arena baru!</p>`;
    return;
  }
  
  res.lobbies.forEach(l => {
    const card = document.createElement('div');
    card.className = 'lobby-card';
    let btnGroup = '';
    if(l.status === 'IN_GAME' || l.status === 'PLAYING') {
       btnGroup = `
         <div class="lobby-btn-group">
           <button class="game-btn btn-secondary btn-block btn-small" onclick="spectateArena('${l.lobby_id}', '${l.lobby_name}')">👁️ Spectate</button>
           <button class="game-btn btn-primary btn-block btn-small" onclick="joinMidGame('${l.lobby_id}', '${l.lobby_name}')">⚔️ Join Running</button>
         </div>`;
    } else {
       btnGroup = `<button class="game-btn btn-primary btn-block btn-small" onclick="joinLobby('${l.lobby_id}', '${l.lobby_name}', '${l.status}', '${l.host_name}')">🏰 Join Arena</button>`;
    }
    const statusClass = (l.status === 'IN_GAME' || l.status === 'PLAYING') ? 'status-PLAYING' : 'status-WAITING';
    card.innerHTML = `
      <div class="lobby-info">
        <strong>${l.lobby_name}</strong>
        <p class="dim">${l.player_count}/${l.max_players} Players | Mode: ${l.mode}</p>
        <p class="${statusClass}">[${l.status}]</p>
      </div>
      ${btnGroup}
    `;
    list.appendChild(card);
  });
});

document.getElementById('btn-create-lobby').addEventListener('click', () => {
  const name = document.getElementById('new-arena-name').value.trim();
  const mode = document.getElementById('new-arena-mode').value;
  const maxP = parseInt(document.getElementById('new-arena-max').value) || 10;
  
  if(name) {
    socket.emit('rpc:createLobby', { player_id: myPlayerId, lobby_name: name, max_players: maxP, mode: mode });
  } else {
    alert("Silakan isi nama arena!");
  }
});
socket.on('rpc:createLobby:response', (res) => {
    if(res.success) {
        currentLobbyId = res.lobby_id;
        window.amIHost = true;  // <-- CRITICAL: mark as host
        showPage('battle');
        document.getElementById('ui-lobby-name').innerText = "Arena Terhubung (Host)";
        document.getElementById('my-player-name').innerText = myUsername;
        document.getElementById('activity-log').innerHTML = ''; 
        
        socket.emit('stream:watchLobby', { lobby_id: currentLobbyId });
        
        document.getElementById('lobby-wait-controls').classList.remove('hidden');
        document.getElementById('ingame-controls').classList.add('hidden');
        // Show HOST-specific options
        document.getElementById('lobby-host-status').innerText = 'Anda adalah Host!';
        document.getElementById('host-options').classList.remove('hidden');  // <-- show Fill AI Bots
        document.getElementById('btn-start-game').classList.remove('hidden');
        document.getElementById('warriors-list').innerHTML = '<p class="dim" style="text-align:center;">Menunggu game dimulai...</p>';
        addLog('System: You created and joined the arena as HOST.', 'sys');
        document.getElementById('new-arena-name').value = '';
    }
    else alert(res.message);
});

function leaveArena() {
    // If in active game, forfeit first so the player is eliminated and opponent wins
    if(currentGameId && !document.getElementById('page-battle').classList.contains('spectator-view')) {
        socket.emit('rpc:forfeit', { game_id: currentGameId, player_id: myPlayerId });
        socket.emit('chat:send', { game_id: currentGameId, player_id: myPlayerId, username: myUsername, content: '🏳️ Melarikan diri dari arena... (FORFEIT)' });
    }
    currentLobbyId = null;
    currentGameId = null;
    window.amIHost = false;
    document.getElementById('page-battle').classList.remove('spectator-view');
    document.getElementById('activity-log').innerHTML = '';
    document.getElementById('winner-overlay').classList.add('hidden');

    if (previousPage === 'admin') {
        previousPage = 'lobbies';
        showPage('admin');
        socket.emit('rpc:getServerStats', {});
        socket.emit('stream:watchAllGames');
        adminStatsInterval = setInterval(() => socket.emit('rpc:getServerStats', {}), 5000);
    } else {
        showPage('lobbies');
        refreshLobbies();
    }
}
document.getElementById('btn-leave-arena').addEventListener('click', leaveArena);
document.getElementById('btn-winner-leave').addEventListener('click', leaveArena);

// => JOIN MID-GAME (ikut join ke game yang sedang berjalan)
// Strategy: skip JoinLobby (which rejects IN_GAME lobbies),
//           call Reconnect directly. If player was in the game, it works.
//           If not, fall back to spectate.
let _joiningMidGame = false;
window.joinMidGame = function(lid, lname) {
  _joiningMidGame = true;
  currentLobbyId = lid;
  currentGameId = null;
  document.getElementById('page-battle').classList.remove('spectator-view');
  showPage('battle');
  document.getElementById('ui-lobby-name').innerText = lname + ' (Joining...)';
  document.getElementById('my-player-name').innerText = myUsername;
  document.getElementById('activity-log').innerHTML = '';
  document.getElementById('winner-overlay').classList.add('hidden');
  document.getElementById('lobby-wait-controls').classList.add('hidden');
  document.getElementById('ingame-controls').classList.remove('hidden');
  document.getElementById('warriors-list').innerHTML = '<p class="dim" style="text-align:center;">🔄 Reconnecting to running battle...</p>';
  addLog('System: Attempting to rejoin running battle...', 'sys');

  // Go straight to reconnect (skip joinLobby which blocks IN_GAME)
  socket.emit('rpc:reconnect', { player_id: myPlayerId });

  // If reconnect doesn't work within 2s, fall back to spectate
  setTimeout(() => {
    if (_joiningMidGame && !currentGameId) {
      _joiningMidGame = false;
      addLog('⚠️ Not in this game — switching to Spectator mode', 'sys');
      spectateArena(lid, lname);
    }
  }, 2000);
};

// => JOIN
window.joinLobby = function(lid, lname, status, hostName) {
  if (status === 'IN_GAME' || status === 'PLAYING') return alert("Game sedang berjalan!");
  currentLobbyId = lid;
  currentGameId = null;
  document.getElementById('page-battle').classList.remove('spectator-view');
  showPage('battle');
  document.getElementById('ui-lobby-name').innerText = lname;
  document.getElementById('my-player-name').innerText = myUsername;
  document.getElementById('lobby-wait-controls').classList.remove('hidden');
  document.getElementById('ingame-controls').classList.add('hidden');
  document.getElementById('activity-log').innerHTML = '';
  document.getElementById('winner-overlay').classList.add('hidden');

  if (hostName === myUsername) {
      window.amIHost = true;
      document.getElementById('btn-start-game').classList.remove('hidden');
      document.getElementById('host-options').classList.remove('hidden');
      document.getElementById('lobby-host-status').innerText = 'Anda adalah Host!';
  } else {
      document.getElementById('btn-start-game').classList.add('hidden');
      document.getElementById('host-options').classList.add('hidden');
      document.getElementById('lobby-host-status').innerText = 'Menunggu Host...';
  }
  socket.emit('rpc:joinLobby', { player_id: myPlayerId, lobby_id: lid });
};

// => VIEW SPECTATOR
let spectatorChatJoined = false;
window.spectateArena = function(lobbyId_or_GameId, lname) {
  spectatorChatJoined = false;  // reset so scoreboardUpdate can join chat with real game_id
  currentLobbyId = lobbyId_or_GameId;
  currentGameId = null;  // don't set yet — real game_id comes from first stream event
  showPage('battle');
  document.getElementById('page-battle').classList.add('spectator-view');
  document.getElementById('ui-lobby-name').innerText = lname + " (SPECTATOR)";
  document.getElementById('my-player-name').innerText = "SPECTATOR";
  document.getElementById('activity-log').innerHTML = '';

  const payload = lobbyId_or_GameId.includes('-') && lobbyId_or_GameId.length > 20
      ? { game_id: lobbyId_or_GameId }
      : { lobby_name: lname };

  socket.emit('stream:spectate', payload);
  // DO NOT join chat here — spectatorChatJoined=false so scoreboardUpdate will
  // join with the correct game_id once first data event arrives
  document.getElementById('warriors-list').innerHTML = '<p class="dim" style="text-align:center;">🔄 Connecting to live game...</p>';
};

socket.on('rpc:joinLobby:response', (res) => {
  if (res.success) {
    showPage('battle');
    document.getElementById('ui-lobby-name').innerText = "Arena Terhubung";
    document.getElementById('my-player-name').innerText = myUsername;
    document.getElementById('activity-log').innerHTML = '';

    socket.emit('stream:watchLobby', { lobby_id: currentLobbyId });
    document.getElementById('lobby-wait-controls').classList.remove('hidden');
    document.getElementById('ingame-controls').classList.add('hidden');

    if(window.amIHost) {
      document.getElementById('btn-start-game').classList.remove('hidden');
      document.getElementById('warriors-list').innerHTML = '<p class="dim" style="text-align:center;">Menunggu game dimulai (Host)...</p>';
    } else {
      document.getElementById('btn-start-game').classList.add('hidden');
      document.getElementById('warriors-list').innerHTML = '<p class="dim" style="text-align:center;">Menunggu host memulai game...</p>';
    }
    addLog('System: You joined the arena.', 'sys');
  } else {
    // Suppress error when mid-game join already handled by reconnect
    if (!_joiningMidGame) alert(res.message);
  }
});

// -------------------------------------------------------------
// EVENT DRIVEN UI #2: Lobby Event Log (Stream)
// -------------------------------------------------------------
socket.on('stream:lobbyEvent', (evt) => {
  let text = '';
  if(evt.event_type === 'GAME_STARTED') {
      text = `⚔️ ${evt.message}`;
      if (!currentGameId) {
          // as a non-host, we need to Reconnect to backend to fetch the game_id
          setTimeout(() => {
              socket.emit('rpc:reconnect', { player_id: myPlayerId });
          }, 800);
      }
  }
  else if(evt.event_type === 'PLAYER_JOINED') text = `[+] ${evt.player_name} masuk arena.`;
  else if(evt.event_type === 'PLAYER_LEFT') text = `[-] ${evt.player_name} kabur.`;
  else text = `[*] ${evt.message}`;
  
  addLog(text, 'norm');
});

// START
document.addEventListener("DOMContentLoaded", () => {
    initLobby();
});
document.getElementById('btn-start-game').addEventListener('click', () => {
   const use_bots = document.getElementById('chk-use-bots') ? document.getElementById('chk-use-bots').checked : false;
   const bot_difficulty = document.getElementById('sel-bot-difficulty') ? document.getElementById('sel-bot-difficulty').value : 'EASY';
   socket.emit('rpc:startGame', { lobby_id: currentLobbyId, player_id: myPlayerId, use_bots: use_bots, bot_difficulty: bot_difficulty });
});

socket.on('rpc:startGame:response', (res) => {
   if (res.success) {
      currentGameId = res.game_id;
      socket.emit('stream:watchScoreboard', { game_id: currentGameId });
      socket.emit('chat:join', { game_id: currentGameId, player_id: myPlayerId, username: myUsername });
      document.getElementById('lobby-wait-controls').classList.add('hidden');
      document.getElementById('ingame-controls').classList.remove('hidden');
      document.getElementById('winner-overlay').classList.add('hidden');
      // Show host controls mid-game (Add Bot, etc.)
      if(window.amIHost) document.getElementById('host-ingame-options').classList.remove('hidden');
   } else {
      alert(res.message);
   }
});

socket.on('rpc:reconnect:response', (res) => {
   if (res.success && res.game_id) {
        _joiningMidGame = false; // clear mid-game flag
        currentGameId = res.game_id;
        socket.emit('stream:watchScoreboard', { game_id: currentGameId });
        socket.emit('chat:join', { game_id: currentGameId, player_id: myPlayerId, username: myUsername });
        document.getElementById('lobby-wait-controls').classList.add('hidden');
        document.getElementById('ingame-controls').classList.remove('hidden');
        if(window.amIHost) document.getElementById('host-ingame-options').classList.remove('hidden');
        document.getElementById('winner-overlay').classList.add('hidden');
        document.getElementById('ui-lobby-name').innerText = '⚔️ Battle Arena (Rejoined!)';
        addLog('✅ System: Reconnected to battle!', 'sys');
        showToast('🔄 RECONNECTED', 'You have rejoined the running battle!');
   } else {
        if (_joiningMidGame) {
            // Will be handled by the setTimeout fallback in joinMidGame → spectate
            addLog('⚠️ You are not registered in this game. Switching to spectator...', 'sys');
        } else {
            addLog('⚠️ No active game found to reconnect to.', 'sys');
        }
   }
});

// Add Bot button (host mid-game)
if(document.getElementById('btn-add-bot')) {
  document.getElementById('btn-add-bot').addEventListener('click', () => {
    const useBots = document.getElementById('chk-use-bots-ingame').checked;
    const botDiff = document.getElementById('sel-bot-difficulty-ingame') ? document.getElementById('sel-bot-difficulty-ingame').value : 'EASY';
    socket.emit('rpc:startGame', { lobby_id: currentLobbyId, player_id: myPlayerId, use_bots: useBots, bot_difficulty: botDiff });
    addLog(`🤖 System: Bot (${botDiff}) addition requested...`, 'sys');
  });
}

// Disconnect detection + auto reconnect prompt
socket.on('disconnect', () => {
    showToast('⚠️ DISCONNECTED', 'Connection lost. Attempting to reconnect...');
});
socket.on('connect', () => {
    // If we were in a game, attempt auto-reconnect
    if (myPlayerId && currentGameId) {
        socket.emit('rpc:reconnect', { player_id: myPlayerId });
    }
});

// Helper: show custom toast
function showToast(title, msg) {
    const container = document.getElementById('server-alert-container');
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.innerHTML = `<h4>${title}</h4><p>${msg}</p>`;
    container.appendChild(toast);
    setTimeout(() => {
        toast.classList.add('hide');
        setTimeout(() => { toast.remove(); }, 500);
    }, 6000);
}

// Chat Logics
document.getElementById('btn-send-chat').addEventListener('click', () => {
   const msg = document.getElementById('chat-input').value.trim();
   if(!msg) return;
   
   if(currentGameId) {
       let displayUsername = myUsername;
       if (document.getElementById('page-battle').classList.contains('spectator-view')) {
           displayUsername += " (SPECTATOR)";
       }
       socket.emit('chat:send', { game_id: currentGameId, player_id: myPlayerId, username: displayUsername, content: msg });
   } else {
       if(!currentLobbyId) return addLog('Masuk lobby dulu!', 'sys');
       socket.emit('lobbyChat:send', { lobby_id: currentLobbyId, player_id: myPlayerId, username: myUsername, content: msg });
   }
   document.getElementById('chat-input').value = '';
});
document.getElementById('chat-input').addEventListener('keypress', (e) => {
   if(e.key === 'Enter') document.getElementById('btn-send-chat').click();
});
socket.on('chat:message', (msg) => {
    const isSys = msg.username === 'System';
    const isMe = msg.player_id === myPlayerId;
    const color = isSys ? 'var(--pink-light)' : (isMe ? '#fff' : 'var(--green-ok)');
    addLog(`<b style="color: ${color}">${msg.username}:</b> ${msg.content}`);
});

// COMMAND: CAST SKILL
document.getElementById('btn-cast-skill').addEventListener('click', () => {
    const sType = document.getElementById('skill-type').value;
    let targetId = document.getElementById('target-player').value;

    // Auto-select first alive enemy if none chosen for ATTACK/SPECIAL
    if (!targetId && sType !== 'DEFEND') {
        const firstOpt = document.querySelector('#target-player option[value]:not([value=""])');
        if (firstOpt) {
            targetId = firstOpt.value;
            document.getElementById('target-player').value = targetId;
        } else {
            addLog('❌ Tidak ada target yang bisa diserang!', 'sys');
            return;
        }
    }

    if (!currentGameId) { addLog('❌ Game belum aktif!', 'sys'); return; }

    socket.emit('rpc:useSkill', {
        game_id: currentGameId,
        player_id: myPlayerId,
        target_id: targetId || "",
        skill_type: sType
    });
});

socket.on('rpc:useSkill:response', (res) => {
   if(res.success) {
       const dmgText = res.damage > 0 ? `⚔️ Dealt ${res.damage} DMG!` : '';
       const healText = res.heal > 0 ? `💊 Healed ${res.heal} HP!` : '';
       const msg = res.message || `${dmgText} ${healText}`;
       addLog(`✅ ${msg}`, 'sys');
       // also push to chat so spectators see it
       if(currentGameId) {
           socket.emit('chat:send', { game_id: currentGameId, player_id: myPlayerId, username: myUsername, content: `⚔️ ${msg}` });
       }
   } else {
       addLog(`❌ Action Failed: ${res.message}`, 'sys');
   }
});

// COMMAND: CLAIM POWERUP
window.claimPu = function(pId) {
    if (!currentGameId) return;
    socket.emit('rpc:claimPowerUp', {
        game_id: currentGameId,
        player_id: myPlayerId,
        powerup_id: pId
    });
};
socket.on('rpc:claimPowerUp:response', (res) => {
    addLog(`✨ Powerup: ${res.message}`, 'sys');
});

// COMMAND: EQUIP ITEM
window.equipItem = function(itemType) {
    if (!currentGameId) { addLog('❌ Game belum aktif!', 'sys'); return; }
    socket.emit('rpc:equipItem', {
        game_id: currentGameId,
        player_id: myPlayerId,
        item_type: itemType
    });
};
socket.on('rpc:equipItem:response', (res) => {
    if(res.success) {
        addLog(`🎒 ${res.message}`, 'sys');
    } else {
        addLog(`❌ Failed to equip: ${res.message}`, 'sys');
    }
});

let currentAvatarState = {
    seed: 'Hero',
    skinColor: 'f2d3b1',
    mouth: 'variant04',
    eyes: 'variant12',
    top: 'short07',
    clothing: '',
    accessories: '',
    hairColor: 'a55728',
    isUpload: false,
    uploadData: null
};

// Populate the visual Face grids
function initAvatarVisualGrids() {
    const mouthGrid = document.getElementById('ab-mouth-grid');
    const eyesGrid = document.getElementById('ab-eyes-grid');
    const hairShortGrid = document.getElementById('ab-hair-short-grid');
    const hairLongGrid = document.getElementById('ab-hair-long-grid');
    
    if (mouthGrid) {
        let html = '';
        for(let i=1; i<=30; i++) {
            let v = 'variant' + String(i).padStart(2, '0');
            html += `<div class="ab-color" style="overflow:hidden; border-radius:10px; background:#e2e8f0; display:flex; justify-content:center; align-items:center;" onclick="setAb('mouth', '${v}')" title="Mouth ${i}">
                <img src="https://api.dicebear.com/9.x/adventurer/svg?seed=F&mouth=${v}&eyes=variant01&hair=short02&backgroundColor=transparent" style="width:100%; height:100%; object-fit:contain; transform: scale(1.15) translateY(4px); pointer-events:none;">
            </div>`;
        }
        mouthGrid.innerHTML = html;
    }

    if (eyesGrid) {
        let html = '';
        for(let i=1; i<=26; i++) {
            let v = 'variant' + String(i).padStart(2, '0');
            html += `<div class="ab-color" style="overflow:hidden; border-radius:10px; background:#e2e8f0; display:flex; justify-content:center; align-items:center;" onclick="setAb('eyes', '${v}')" title="Eyes ${i}">
                <img src="https://api.dicebear.com/9.x/adventurer/svg?seed=F&mouth=variant01&eyes=${v}&hair=short02&backgroundColor=transparent" style="width:100%; height:100%; object-fit:contain; transform: scale(1.15) translateY(4px); pointer-events:none;">
            </div>`;
        }
        eyesGrid.innerHTML = html;
    }
    
    if (hairShortGrid) {
        let html = '';
        for(let i=1; i<=19; i++) {
            let v = 'short' + String(i).padStart(2, '0');
            html += `<div class="ab-color" style="overflow:hidden; border-radius:10px; background:#e2e8f0; display:flex; justify-content:center; align-items:center;" onclick="setAb('top', '${v}')" title="Short ${i}">
                <img src="https://api.dicebear.com/9.x/adventurer/svg?seed=F&mouth=variant14&eyes=variant02&hair=${v}&hairColor=a55728&backgroundColor=transparent" style="width:100%; height:100%; object-fit:contain; transform: scale(1.1) translateY(4px); pointer-events:none;">
            </div>`;
        }
        hairShortGrid.innerHTML = html;
    }

    if (hairLongGrid) {
        let html = '';
        for(let i=1; i<=26; i++) {
            let v = 'long' + String(i).padStart(2, '0');
            html += `<div class="ab-color" style="overflow:hidden; border-radius:10px; background:#e2e8f0; display:flex; justify-content:center; align-items:center;" onclick="setAb('top', '${v}')" title="Long ${i}">
                <img src="https://api.dicebear.com/9.x/adventurer/svg?seed=F&mouth=variant14&eyes=variant02&hair=${v}&hairColor=a55728&backgroundColor=transparent" style="width:100%; height:100%; object-fit:contain; transform: scale(1.1) translateY(4px); pointer-events:none;">
            </div>`;
        }
        hairLongGrid.innerHTML = html;
    }
}

// Ensure the grids are initialized
initAvatarVisualGrids();

function buildAvatarUrl() {
    // adventurer style: very cute. Using radius=50 so the API automatically centers and crops perfectly.
    let url = `https://api.dicebear.com/9.x/adventurer/svg?seed=${currentAvatarState.seed}`
        + `&skinColor=${currentAvatarState.skinColor}`
        + `&mouth=${currentAvatarState.mouth}`
        + `&eyes=${currentAvatarState.eyes}`
        + `&hair=${currentAvatarState.top}`
        + `&hairColor=${currentAvatarState.hairColor}`
        + `&featuresProbability=30`
        + `&features=blush`
        + `&radius=50`
        + `&backgroundColor=transparent`;
    if (currentAvatarState.accessories) {
        url += `&glasses=${currentAvatarState.accessories}&glassesProbability=100`;
    } else {
        url += `&glassesProbability=0`;
    }
    return url;
}

function updateAbPreview() {
    if (currentAvatarState.isUpload && currentAvatarState.uploadData) {
        document.getElementById('ab-preview-img').src = currentAvatarState.uploadData;
        return;
    }
    document.getElementById('ab-preview-img').src = buildAvatarUrl();
}

window.setAb = function(key, value) {
    currentAvatarState.isUpload = false;
    currentAvatarState[key] = value;
    updateAbPreview();
};

// Convenience: set two keys atomically (e.g. mouth + eyes together)
window.setAb2 = function(k1, v1, k2, v2) {
    currentAvatarState.isUpload = false;
    currentAvatarState[k1] = v1;
    currentAvatarState[k2] = v2;
    updateAbPreview();
};

window.handleAvatarUpload = function() {
    const input = document.getElementById('avatar-upload-input');
    if(input.files && input.files[0]) {
        const file = input.files[0];
        
        const reader = new FileReader();
        reader.onload = function(e) {
            const img = new Image();
            img.onload = function() {
                const canvas = document.createElement('canvas');
                const ctx = canvas.getContext('2d');
                // Resize to max 200x200 for avatar
                const MAX_SIZE = 200;
                let width = img.width;
                let height = img.height;
                if (width > height) {
                    if (width > MAX_SIZE) {
                        height *= MAX_SIZE / width;
                        width = MAX_SIZE;
                    }
                } else {
                    if (height > MAX_SIZE) {
                        width *= MAX_SIZE / height;
                        height = MAX_SIZE;
                    }
                }
                canvas.width = width;
                canvas.height = height;
                ctx.drawImage(img, 0, 0, width, height);
                const base64Str = canvas.toDataURL('image/jpeg', 0.8);
                
                currentAvatarState.isUpload = true;
                currentAvatarState.uploadData = base64Str;
                updateAbPreview();
                alert('Foto berhasil diload! Klik "Save My Hero" untuk menyimpan.');
            };
            img.src = e.target.result;
        }
        reader.readAsDataURL(file);
    } else {
        alert('Pilih file terlebih dahulu!');
    }
};

window.switchAbTab = function(tabName) {
    // Hide all
    document.querySelectorAll('.ab-tab').forEach(t => t.classList.remove('active'));
    document.querySelectorAll('.ab-tab-content').forEach(c => c.classList.remove('active'));
    // Show target
    document.getElementById(`tab-btn-${tabName}`).classList.add('active');
    document.getElementById(`ab-tab-${tabName}`).classList.add('active');
};

window.saveCustomAvatar = function() {
    let finalUrl = '';
    if (currentAvatarState.isUpload && currentAvatarState.uploadData) {
        finalUrl = currentAvatarState.uploadData;
    } else {
        finalUrl = buildAvatarUrl();
    }
    socket.emit('rpc:updateAvatar', { player_id: myPlayerId, avatar: finalUrl });
};

socket.on('rpc:updateAvatar:response', (res) => {
    if(res.success) {
        showToast('✨ Avatar Saved!', 'Your hero look has been updated.');
        socket.emit('rpc:getProfile', { player_id: myPlayerId });
    } else {
        alert(res.message);
    }
});

// -------------------------------------------------------------
// EVENT DRIVEN UI #1: Scoreboard & HP BARS (Stream)
// -------------------------------------------------------------
socket.on('stream:scoreboardUpdate', (res) => {
    const isSpectator = document.getElementById('page-battle').classList.contains('spectator-view');

    // Hide controls untuk spectator
    if (isSpectator) {
        document.getElementById('ingame-controls').classList.add('hidden');
        document.getElementById('lobby-wait-controls').classList.add('hidden');
    }

    // Jika SPECTATOR dan belum join chat, join sekarang karena game_id sudah dapat
    if(isSpectator && res.game_id && !spectatorChatJoined) {
        currentGameId = res.game_id;
        socket.emit('chat:join', { game_id: res.game_id, player_id: 'SPEC_' + myPlayerId, username: myUsername + " (SPEC)" });
        spectatorChatJoined = true;
        addLog('Terhubung ke Live Chat sebagai Observer.', 'sys');
    }

    // Update Indikator Game
    document.getElementById('ui-time').innerText = res.time_elapsed;
    const badge = document.getElementById('ui-game-status');
    badge.innerText = res.game_status;
    badge.className = `status-badge ${res.game_status} pulse`;

    // Dropdown target-player & Warriors List
    const wList = document.getElementById('warriors-list');
    wList.innerHTML = '';
    const tSelect = document.getElementById('target-player');
    const oldVal = tSelect.value;
    tSelect.innerHTML = '<option value="">-- Target (Optional) --</option>';

    res.scores.forEach(s => {
        // Dropdown opti (tidak untuk spectator)
        if(!isSpectator && s.player_id !== myPlayerId && s.status === 'ALIVE') {
            tSelect.innerHTML += `<option value="${s.player_id}">${s.username} (HP:${s.hp})</option>`;
        }
        
        // Buat Card Warrior
        const isMe = !isSpectator && s.player_id === myPlayerId;
        const hpPct = s.max_hp > 0 ? (s.hp / s.max_hp) * 100 : 0;
        let hpColorClass = '';
        if (hpPct <= 25) hpColorClass = 'danger';
        else if (hpPct <= 50) hpColorClass = 'warn';

        const card = document.createElement('div');
        card.className = `warrior-card ${isMe ? 'ME' : ''} ${s.status !== 'ALIVE' ? 'DEAD' : ''}`;
        
        card.innerHTML = `
            <div class="w-top">
                <span class="w-name">${s.username} ${isMe ? '(You)' : ''}</span>
                <span class="w-stats">Score: ${s.score} | Kills: ${s.kills}</span>
            </div>
            <div class="hp-bar-container">
                <div class="hp-fill ${hpColorClass}" style="width: ${hpPct}%"></div>
                <div class="hp-text">${s.hp} / ${s.max_hp} (${s.status})</div>
            </div>
        `;
        wList.appendChild(card);
    });

    tSelect.value = oldVal;

    // Powerups list update
    const puList = document.getElementById('powerup-list');
    puList.innerHTML = '';
    if(res.active_powerups && res.active_powerups.length > 0) {
        res.active_powerups.forEach(p => {
             if(p.available) {
                  if (!isSpectator) {
                      puList.innerHTML += `<button class="btn btn-small btn-block" style="border-color: #ffd166; color:#ffd166;" onclick="claimPu('${p.powerup_id}')">Grab ${p.type}</button>`;
                  } else {
                      puList.innerHTML += `<p class="dim" style="color:#ffd166">✨ ${p.type} — watching only</p>`;
                  }
             }
        });
    } else {
        puList.innerHTML = '<p class="dim">No active magic items.</p>';
    }

    // GAME OVER LOGIC
    if (res.game_status === 'FINISHED') {
        document.getElementById('winner-overlay').classList.remove('hidden');
        if (res.winner_team) {
             document.getElementById('winner-name').innerText = "Team: " + res.winner_team;
        } else {
             // Cari score tertinggi yang alive
             const alive = res.scores.filter(e => e.status === 'ALIVE').sort((a,b)=>b.score-a.score);
             if(alive.length > 0) {
                 document.getElementById('winner-name').innerText = "Champion: " + alive[0].username;
             } else {
                 document.getElementById('winner-name').innerText = "IT'S A DRAW";
             }
        }
        
        // Render Scoreboard
        const sortedScores = [...res.scores].sort((a,b) => b.score - a.score);
        let tableHtml = `<table class="final-score-table">
          <thead><tr><th>#</th><th>Hero</th><th>Score</th><th>Kills</th><th>Status</th></tr></thead>
          <tbody>`;
        sortedScores.forEach((s, idx) => {
            tableHtml += `<tr class="${s.status === 'ELIMINATED' ? 'dead' : ''}">
               <td>${idx + 1}</td>
               <td>${s.username} ${s.player_id === myPlayerId ? '(You)' : ''}</td>
               <td style="color:var(--green-ok)">${s.score}</td>
               <td>${s.kills}</td>
               <td>${s.status}</td>
            </tr>`;
        });
        tableHtml += `</tbody></table>`;
        document.getElementById('winner-scoreboard').innerHTML = tableHtml;

        document.getElementById('ingame-controls').classList.add('hidden');
    }
});
