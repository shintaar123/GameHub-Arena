const grpc = require('@grpc/grpc-js');

const ADMIN_TOKEN = 'gamehub-admin-2024'; // token demo untuk tugas, bukan rahasia

function createHandlers(state) {
  return {

    // ── GetServerStats (Unary) ──────────────────────────
    GetServerStats(call, callback) {
      let onlinePlayers = 0;
      let totalGames    = 0;
      let activeGames   = 0;

      for (const [, player] of state.players) {
        if (player.is_online) onlinePlayers++;
      }
      for (const [, game] of state.games) {
        totalGames++;
        if (game.status === 'ONGOING') activeGames++;
      }

      console.log(`[Admin] Server stats diminta`);

      callback(null, {
        total_players:  state.players.size,
        online_players: onlinePlayers,
        active_games:   activeGames,
        total_games:    totalGames,
        total_lobbies:  state.lobbies.size,
      });
    },

    // ── WatchAllGames (Server-side Streaming) ───────────
    WatchAllGames(call) {
      console.log(`[Admin] Admin mulai watch semua game`);

      // Kirim state awal
      const sendUpdate = () => {
        const games = [];
        for (const [, game] of state.games) {
          const lobby = state.lobbies.get(game.lobby_id);
          games.push({
            game_id:      game.game_id,
            lobby_name:   game.lobby_name || (lobby ? lobby.lobby_name : 'Unknown'),
            player_count: game.scores.length,
            status:       game.status,
            time_elapsed: game.time_elapsed,
            mode:         game.mode || 'SOLO',
          });
        }
        try {
          call.write({
            games,
            timestamp: Math.floor(Date.now() / 1000),
          });
        } catch (_) {}
      };

      sendUpdate();

      const interval = setInterval(() => {
        if (call.cancelled) {
          clearInterval(interval);
          return;
        }
        sendUpdate();
      }, 3000);

      call.on('cancelled', () => {
        clearInterval(interval);
        console.log(`[Admin] Admin disconnect dari WatchAllGames`);
      });
    },

    // ── KickPlayer (Unary) ──────────────────────────────
    KickPlayer(call, callback) {
      const { admin_token, player_id, reason } = call.request;

      if (admin_token !== ADMIN_TOKEN) {
        return callback({ code: grpc.status.UNAUTHENTICATED, message: 'Admin token tidak valid' });
      }

      const player = state.players.get(player_id);
      if (!player) {
        return callback({ code: grpc.status.NOT_FOUND, message: `Player "${player_id}" tidak ditemukan` });
      }

      // Set offline
      player.is_online = false;

      // Eliminasi dari game aktif
      for (const [, game] of state.games) {
        if (game.status === 'ONGOING') {
          const entry = game.scores.find(e => e.player_id === player_id);
          if (entry && entry.status === 'ALIVE') {
            entry.status       = 'ELIMINATED';
            entry.disconnected = true;
            console.log(`[Admin] ${player.username} di-kick dari game ${game.game_id}`);
          }
        }
      }

      console.log(`[Admin] Player ${player.username} di-kick. Alasan: ${reason || 'tidak disebutkan'}`);
      callback(null, { success: true, message: `Player "${player.username}" berhasil di-kick. Alasan: ${reason || '-'}` });
    },
  };
}

module.exports = { createHandlers };