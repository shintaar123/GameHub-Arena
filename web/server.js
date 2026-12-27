const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const { createClients, call } = require('../client/clientHelper');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: "*" }});

// Melayani statis web assets
app.use(express.static(path.join(__dirname, 'public')));

// Mendapatkan gRPC Clients
const grpcClients = createClients();

// Menyimpan stream aktif per client socket
const lobbyStreams = new Map();
const scoreboardStreams = new Map();

// Local map of lobby_name -> game_id (for Spectate)
const activeGamesMap = new Map();
try {
  const adminStream = grpcClients.admin.WatchAllGames({});
  adminStream.on('data', (update) => {
    (update.games || []).forEach(g => {
      if(g.status === 'ONGOING' || g.status === 'FINISHED') {
         activeGamesMap.set(g.lobby_name, g.game_id);
      }
    });
  });
  adminStream.on('error', () => {});
} catch (e) {}

io.on('connection', (socket) => {
  console.log('🔗 Client Web Connected:', socket.id);

  // === Command & Control Bridge ===
  socket.on('rpc:login', async (data) => {
    try {
      const res = await call(grpcClients.auth, 'LoginPlayer', data);
      socket.emit('rpc:login:response', res);
    } catch (e) {
      socket.emit('rpc:error', e.message);
    }
  });

  socket.on('rpc:register', async (data) => {
    try {
      const res = await call(grpcClients.auth, 'RegisterPlayer', data);
      socket.emit('rpc:register:response', res);
    } catch (e) {
      socket.emit('rpc:error', e.message);
    }
  });

  socket.on('rpc:getLeaderboard', async (data) => {
    try {
      const res = await call(grpcClients.auth, 'GetLeaderboard', { top_n: 10 });
      socket.emit('rpc:getLeaderboard:response', res);
    } catch (e) { socket.emit('rpc:error', e.message); }
  });

  socket.on('rpc:getProfile', async (data) => {
    try {
      const res = await call(grpcClients.auth, 'GetProfile', data);
      socket.emit('rpc:getProfile:response', res);
    } catch (e) { socket.emit('rpc:error', e.message); }
  });

  socket.on('rpc:getServerStats', async (data) => {
    try {
      const res = await call(grpcClients.admin, 'GetServerStats', data || {});
      socket.emit('rpc:getServerStats:response', res);
    } catch (e) { socket.emit('rpc:error', e.message); }
  });

  socket.on('rpc:kickPlayer', async (data) => {
    try {
      const res = await call(grpcClients.admin, 'KickPlayer', data);
      socket.emit('rpc:kickPlayer:response', res);
    } catch (e) { socket.emit('rpc:error', e.message); }
  });

  // Admin: fetch live scoreboard snapshot for a specific game
  socket.on('admin:getScore', (data) => {
    const { game_id } = data;
    if (!game_id) return;
    try {
      const stream = grpcClients.game.StreamScoreboard({ game_id });
      let received = false;
      stream.on('data', (update) => {
        if (!received) {
          received = true;
          socket.emit('admin:score:response', { game_id, players: update.scores || [] });
          stream.cancel(); // only need first snapshot
        }
      });
      stream.on('error', () => {
        if (!received) socket.emit('admin:score:response', { game_id, players: [] });
      });
      // Timeout fallback
      setTimeout(() => {
        if (!received) {
          received = true;
          try { stream.cancel(); } catch(e) {}
          socket.emit('admin:score:response', { game_id, players: [] });
        }
      }, 3000);
    } catch(e) {
      socket.emit('admin:score:response', { game_id, players: [] });
    }
  });

  socket.on('rpc:listLobbies', async () => {
    try {
        const res = await call(grpcClients.lobby, 'ListLobbies', {});
        socket.emit('rpc:listLobbies:response', res);
    } catch (e) {
        socket.emit('rpc:error', e.message);
    }
  });

  socket.on('rpc:createLobby', async (data) => {
      try {
          const res = await call(grpcClients.lobby, 'CreateLobby', data);
          socket.emit('rpc:createLobby:response', res);
      } catch (e) {
          socket.emit('rpc:error', e.message);
      }
  });

  socket.on('rpc:joinLobby', async (data) => {
    try {
      const res = await call(grpcClients.lobby, 'JoinLobby', data);
      socket.emit('rpc:joinLobby:response', res);
    } catch (e) {
      if (e.code === 6 || String(e.message).includes('ALREADY_EXISTS') || String(e.message).includes('sudah ada di lobby')) {
         socket.emit('rpc:joinLobby:response', { success: true, is_rejoin: true, message: "Rejoined" });
      } else {
         socket.emit('rpc:error', e.message);
      }
    }
  });

  socket.on('rpc:startGame', async (data) => {
    try {
      const res = await call(grpcClients.game, 'StartGame', data);
      socket.emit('rpc:startGame:response', res);
    } catch (e) {
      socket.emit('rpc:error', e.message);
    }
  });

  socket.on('rpc:useSkill', async (data) => {
      try {
          const res = await call(grpcClients.game, 'UseSkill', data);
          socket.emit('rpc:useSkill:response', res);
      } catch (e) {
          socket.emit('rpc:error', e.message);
      }
  });

  socket.on('rpc:equipItem', async (data) => {
      try {
          const res = await call(grpcClients.game, 'EquipItem', data);
          socket.emit('rpc:equipItem:response', res);
      } catch (e) {
          socket.emit('rpc:error', e.message);
      }
  });

  socket.on('rpc:updateAvatar', async (data) => {
      try {
          const res = await call(grpcClients.auth, 'UpdateAvatar', data);
          socket.emit('rpc:updateAvatar:response', res);
      } catch (e) {
          socket.emit('rpc:error', e.message);
      }
  });

  socket.on('rpc:claimPowerUp', async (data) => {
    try {
        const res = await call(grpcClients.game, 'ClaimPowerUp', data);
        socket.emit('rpc:claimPowerUp:response', res);
    } catch (e) {
        socket.emit('rpc:error', e.message);
    }
  });

  socket.on('rpc:reconnect', async (data) => {
      try {
          const res = await call(grpcClients.game, 'Reconnect', data);
          socket.emit('rpc:reconnect:response', res);
      } catch (e) {
          socket.emit('rpc:reconnect:response', { success: false, message: e.message });
      }
  });

  socket.on('rpc:forfeit', async (data) => {
      try {
          const res = await call(grpcClients.game, 'Forfeit', data);
          socket.emit('rpc:forfeit:response', res);
      } catch (e) {
          // Forfeit errors are non-critical, just log
          console.log('[Forfeit] Error:', e.message);
      }
  });

  // === gRPC Streams -> Websocket Bridge ===
  socket.on('chat:join', (data) => {
    if(socket.chatStream) { socket.chatStream.end(); }
    const stream = grpcClients.game.InGameChat();
    stream.on('data', msg => socket.emit('chat:message', msg));
    stream.on('error', () => {});
    socket.chatStream = stream;

    // trigger initial connection
    stream.write({
      game_id: data.game_id,
      player_id: data.player_id,
      username: data.username,
      content: "[JOINED CHAT]"
    });
  });

  socket.on('chat:send', (data) => {
    if(socket.chatStream) {
      socket.chatStream.write(data);
    }
  });

  socket.on('lobbyChat:send', (data) => {
      io.to(data.lobby_id).emit('chat:message', {
          username: data.username,
          content: data.content,
          player_id: data.player_id
      });
  });

  socket.on('stream:watchLobby', (data) => {
    if (lobbyStreams.has(socket.id)) lobbyStreams.get(socket.id).cancel();
    socket.join(data.lobby_id);
    
    const stream = grpcClients.lobby.WatchLobby({ lobby_id: data.lobby_id });
    stream.on('data', (event) => {
      socket.emit('stream:lobbyEvent', event);
    });
    stream.on('error', () => {});
    lobbyStreams.set(socket.id, stream);
  });

  socket.on('stream:watchScoreboard', (data) => {
    if (scoreboardStreams.has(socket.id)) scoreboardStreams.get(socket.id).cancel();
    
    const stream = grpcClients.game.StreamScoreboard({ game_id: data.game_id });
    stream.on('data', (update) => {
      // Data yang mengalir langsung dilempar otomatis ke browser UI (Fitur Wajib #1)
      socket.emit('stream:scoreboardUpdate', update);
    });
    stream.on('error', () => {});
    scoreboardStreams.set(socket.id, stream);
  });

  socket.on('stream:spectate', (data) => {
    if (scoreboardStreams.has(socket.id)) scoreboardStreams.get(socket.id).cancel();
    
    let target_game_id = data && data.game_id ? data.game_id : '';
    if (!target_game_id && data && data.lobby_name) {
       target_game_id = activeGamesMap.get(data.lobby_name) || '';
    }

    const stream = grpcClients.game.SpectateGame({ game_id: target_game_id });
    stream.on('data', (update) => {
      socket.emit('stream:scoreboardUpdate', update);
    });
    stream.on('error', () => {});
    scoreboardStreams.set(socket.id, stream);
  });

  // Admin Stream for Client Dashboard
  socket.on('stream:watchAllGames', () => {
    if (lobbyStreams.has(socket.id)) lobbyStreams.get(socket.id).cancel();
    const stream = grpcClients.admin.WatchAllGames({});
    stream.on('data', (update) => {
       socket.emit('stream:allGamesUpdate', update);
    });
    stream.on('error', () => {});
    lobbyStreams.set(socket.id, stream);
  });

  socket.on('disconnect', () => {
    if (lobbyStreams.has(socket.id)) lobbyStreams.get(socket.id).cancel();
    if (scoreboardStreams.has(socket.id)) scoreboardStreams.get(socket.id).cancel();
    if (socket.chatStream) socket.chatStream.end();
    
    lobbyStreams.delete(socket.id);
    scoreboardStreams.delete(socket.id);
    console.log('🔴 Client Disconnected:', socket.id);
  });
});

// === Server-Initiated Events (Fitur Wajib #3) ===
// Mensimulasikan broadcast notifikasi proaktif dari server tanpa di-trigger oleh user request
const alertMessages = [
  { title: "EVENT: DOUBLE DROP", msg: "Special magic items are falling from the sky!" },
  { title: "WARNING: MONSTER", msg: "A Shadow Dragon has been spotted near the Arena." },
  { title: "SYSTEM UPDATE", msg: "Weekly maintenance will begin in approx. 12 hours." },
  { title: "EVENT: BLOOD MOON", msg: "All attacks deal +5% bonus damage during the Blood Moon." },
  { title: "ARENA VIBES", msg: "Don't forget to use your coolest skills today, heroes!" }
];

setInterval(() => {
    const randomAlert = alertMessages[Math.floor(Math.random() * alertMessages.length)];
    // Mendorong data secara proaktif ke browser (via socket.io namespace '/' ke semua io client)
    io.emit('server:alert', randomAlert);
    console.log('[PROACTIVE EVENT] Broadcasted Alert to UI');
}, 25000); // Tiap 25 detik lempar alert

const PORT = 3000;
server.listen(PORT, () => {
  console.log(`===============================================`);
  console.log(`🚀 RPG WEB UI & WebSocket Bridge Server Ready!`);
  console.log(`👉 Buka: http://localhost:${PORT}`);
  console.log(`===============================================`);
});
