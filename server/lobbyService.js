const grpc = require("@grpc/grpc-js");
const { v4: uuidv4 } = require("uuid");

// ─────────────────────────────────────────────
// Helpers
// ─────────────────────────────────────────────
function errorResponse(code, message) {
  return { code, message };
}

function success(data = {}) {
  return { success: true, ...data };
}

function log(...args) {
  console.log("[Lobby]", ...args);
}

// ─────────────────────────────────────────────
// Broadcast helper
// ─────────────────────────────────────────────
function broadcastLobbyEvent(state, lobbyId, event) {
  const watchers = state.lobbyWatchers.get(lobbyId) || [];

  watchers.forEach((stream) => {
    try {
      stream.write(event);
    } catch (_) {
      // stream mungkin sudah mati, abaikan
    }
  });
}

// ─────────────────────────────────────────────
// Handlers
// ─────────────────────────────────────────────
function createHandlers(state) {
  return {
    // ── CreateLobby (Unary) ─────────────────────────────
    CreateLobby(call, callback) {
      const { player_id, lobby_name, max_players, mode } = call.request;

      const host = state.players.get(player_id);
      if (!host) {
        return callback(
          errorResponse(
            grpc.status.NOT_FOUND,
            "Player tidak ditemukan. Login dulu!"
          )
        );
      }

      const lobbyId = uuidv4();
      const gameMode = mode === "TEAM" ? "TEAM" : "SOLO";

      state.lobbies.set(lobbyId, {
        lobby_id: lobbyId,
        lobby_name: lobby_name || `${host.username}'s Room`,
        host_id: player_id,
        host_name: host.username,
        players: [player_id],
        max_players: max_players || 4,
        status: "WAITING",
        game_id: null,
        mode: gameMode,
      });

      // daftar empty watcher
      state.lobbyWatchers.set(lobbyId, []);

      log(`"${lobby_name}" dibuat oleh ${host.username} [Mode: ${gameMode}]`);

      return callback(
        null,
        success({
          lobby_id: lobbyId,
          message: `Lobby "${lobby_name}" berhasil dibuat! Mode: ${gameMode}`,
        })
      );
    },

    // ── JoinLobby (Unary) ───────────────────────────────
    JoinLobby(call, callback) {
      const { player_id, lobby_id } = call.request;

      const lobby = state.lobbies.get(lobby_id);
      const player = state.players.get(player_id);

      if (!lobby) {
        return callback(
          errorResponse(
            grpc.status.NOT_FOUND,
            `Lobby "${lobby_id}" tidak ditemukan`
          )
        );
      }
      if (!player) {
        return callback(
          errorResponse(grpc.status.NOT_FOUND, "Player tidak ditemukan")
        );
      }
      if (lobby.status !== "WAITING") {
        return callback(
          errorResponse(
            grpc.status.FAILED_PRECONDITION,
            "Game sudah mulai, tidak bisa bergabung"
          )
        );
      }
      if (lobby.players.length >= lobby.max_players) {
        return callback(
          errorResponse(
            grpc.status.RESOURCE_EXHAUSTED,
            `Lobby penuh! Maksimal ${lobby.max_players} pemain`
          )
        );
      }
      if (lobby.players.includes(player_id)) {
        return callback(
          errorResponse(
            grpc.status.ALREADY_EXISTS,
            "Kamu sudah ada di lobby ini"
          )
        );
      }

      // Tambahkan player
      lobby.players.push(player_id);

      log(`${player.username} bergabung ke "${lobby.lobby_name}"`);

      // Broadcast event
      broadcastLobbyEvent(state, lobby_id, {
        event_type: "PLAYER_JOINED",
        player_name: player.username,
        player_count: lobby.players.length,
        message: `${player.username} bergabung ke lobby!`,
      });

      return callback(
        null,
        success({
          message: `Berhasil bergabung ke "${lobby.lobby_name}" [Mode: ${lobby.mode}]`,
        })
      );
    },

    // ── ListLobbies (Unary) ─────────────────────────────
    ListLobbies(call, callback) {
      const lobbies = [];

      for (const [, lobby] of state.lobbies) {
        lobbies.push({
          lobby_id: lobby.lobby_id,
          lobby_name: lobby.lobby_name,
          host_name: lobby.host_name,
          player_count: lobby.players.length,
          max_players: lobby.max_players,
          status: lobby.status,
          mode: lobby.mode || "SOLO",
        });
      }

      return callback(null, { lobbies });
    },

    // ── WatchLobby (Server-side Streaming) ─────────────
    WatchLobby(call) {
      const { lobby_id } = call.request;

      const lobby = state.lobbies.get(lobby_id);
      if (!lobby) {
        call.destroy(
          errorResponse(
            grpc.status.NOT_FOUND,
            `Lobby "${lobby_id}" tidak ditemukan`
          )
        );
        return;
      }

      // simpan watcher baru
      const watchers = state.lobbyWatchers.get(lobby_id) || [];
      watchers.push(call);
      state.lobbyWatchers.set(lobby_id, watchers);

      log(`Watcher baru untuk lobby "${lobby.lobby_name}"`);

      // kirim state awal
      call.write({
        event_type: "CONNECTED",
        player_name: "",
        player_count: lobby.players.length,
        message: `Terhubung ke lobby "${lobby.lobby_name}" [${lobby.mode}]. Ada ${lobby.players.length} pemain.`,
      });

      // hapus saat disconnect
      call.on("cancelled", () => {
        const list = state.lobbyWatchers.get(lobby_id) || [];
        const idx = list.indexOf(call);

        if (idx > -1) list.splice(idx, 1);

        log(`Watcher disconnect dari lobby "${lobby.lobby_name}"`);
      });
    },
  };
}

module.exports = { createHandlers, broadcastLobbyEvent };