const grpc = require('@grpc/grpc-js');
const { v4: uuidv4 } = require('uuid');

function createHandlers(state) {
  return {

    // ── RegisterPlayer (Unary) ──────────────────────────
    // Client kirim username+password → server simpan → balas success/fail
    RegisterPlayer(call, callback) {
      const { username, password, rank } = call.request;

      // Validasi input — Error Handling
      if (!username || username.trim() === '') {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Username tidak boleh kosong',
        });
      }
      if (!password || password.length < 4) {
        return callback({
          code: grpc.status.INVALID_ARGUMENT,
          message: 'Password minimal 4 karakter',
        });
      }

      // Cek duplikat username
      for (const [, player] of state.players) {
        if (player.username === username) {
          return callback({
            code: grpc.status.ALREADY_EXISTS,
            message: `Username "${username}" sudah dipakai`,
          });
        }
      }

      // Buat player baru, simpan ke state
      const playerId = uuidv4();
      state.players.set(playerId, {
        player_id:   playerId,
        username:    username,
        password:    password,   // produksi: hash dulu, ini demo
        rank:        rank || 'BRONZE',
        total_wins:  0,
        total_games: 0,
        total_kills: 0,
        avatar:      '⚔️',
        is_online:   false,
        token:       null,
      });

      console.log(`[Auth] Pemain baru terdaftar: ${username} (${playerId})`);

      callback(null, {
        success:   true,
        player_id: playerId,
        message:   `Registrasi berhasil! Selamat datang, ${username}`,
      });
    },

    // ── LoginPlayer (Unary) ─────────────────────────────
    LoginPlayer(call, callback) {
      const { username, password } = call.request;

      // Cari player berdasarkan username
      let foundPlayer = null;
      for (const [, player] of state.players) {
        if (player.username === username) {
          foundPlayer = player;
          break;
        }
      }

      if (!foundPlayer) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: `Username "${username}" tidak ditemukan`,
        });
      }

      if (foundPlayer.password !== password) {
        return callback({
          code: grpc.status.UNAUTHENTICATED,
          message: 'Password salah',
        });
      }

      // Buat token sederhana (simulasi JWT)
      const token = `token-${foundPlayer.player_id}-${Date.now()}`;
      foundPlayer.token     = token;
      foundPlayer.is_online = true;

      console.log(`[Auth] Login: ${username}`);

      callback(null, {
        success:   true,
        player_id: foundPlayer.player_id,
        token:     token,
        message:   `Login berhasil! Halo, ${username}`,
      });
    },

    // ── GetProfile (Unary) ──────────────────────────────
    GetProfile(call, callback) {
      const { player_id } = call.request;
      const player = state.players.get(player_id);

      if (!player) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: `Player ID "${player_id}" tidak ditemukan`,
        });
      }

      callback(null, {
        player_id:   player.player_id,
        username:    player.username,
        rank:        player.rank,
        total_wins:  player.total_wins,
        total_games: player.total_games,
        total_kills: player.total_kills || 0,
        avatar:      player.avatar || '⚔️',
        is_online:   player.is_online,
      });
    },

    // Unary RPC: ambil leaderboard global berdasarkan win rate
    GetLeaderboard(call, callback) {
      const { top_n } = call.request;
      const limit = top_n > 0 ? top_n : 10; // default top 10

      // Ambil semua pemain yang sudah pernah main
      const entries = [];
      for (const [, player] of state.players) {
        if (player.total_games > 0) {
          entries.push({
          username:    player.username,
          player_rank: player.rank,
          total_wins:  player.total_wins,
          total_games: player.total_games,
          win_rate:    player.total_wins / player.total_games,
        });
      }
    }

    // Sort berdasarkan win rate, kalau sama lihat total wins
      entries.sort((a, b) => {
        if (b.win_rate !== a.win_rate) return b.win_rate - a.win_rate;
        return b.total_wins - a.total_wins;
      });

      // Ambil top N dan tambahkan rank
      const topEntries = entries.slice(0, limit).map((e, i) => ({
        rank:        i + 1,
        username:    e.username,
        player_rank: e.player_rank,
        total_wins:  e.total_wins,
        total_games: e.total_games,
        win_rate:    parseFloat(e.win_rate.toFixed(2)),
      }));

        console.log(`[Auth] Leaderboard diminta, ${topEntries.length} pemain ditampilkan`);

        callback(null, { entries: topEntries });
    },

    // ── UpdateAvatar (Unary) ─────────────────────────────
    UpdateAvatar(call, callback) {
      const { player_id, avatar } = call.request;
      const player = state.players.get(player_id);

      if (!player) {
        return callback({
          code: grpc.status.NOT_FOUND,
          message: `Player ID "${player_id}" tidak ditemukan`,
        });
      }

      player.avatar = avatar;
      callback(null, {
        success: true,
        message: 'Avatar berhasil diperbarui',
      });
    },
  };
}

module.exports = { createHandlers };