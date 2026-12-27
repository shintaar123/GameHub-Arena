const grpc = require('@grpc/grpc-js');
const { v4: uuidv4 } = require('uuid');

// Skill per rank
const RANK_SKILLS = {
  BRONZE:   { name: 'Basic Attack',   damage: 10, heal: 0,  cooldown: 0 },
  SILVER:   { name: 'Power Strike',   damage: 18, heal: 0,  cooldown: 0 },
  GOLD:     { name: 'Whirlwind',      damage: 25, heal: 5,  cooldown: 0 },
  PLATINUM: { name: 'Special Move',   damage: 35, heal: 10, cooldown: 0 },
};

// Item stats
const ITEM_STATS = {
  SWORD:  { attack_bonus: 10, defense_bonus: 0,  hp_bonus: 0,  description: 'Sword +10 ATK' },
  SHIELD: { attack_bonus: 0,  defense_bonus: 15, hp_bonus: 0,  description: 'Shield +15 DEF' },
  POTION: { attack_bonus: 0,  defense_bonus: 0,  hp_bonus: 30, description: 'Potion +30 HP' },
};

// Power-up types
const POWERUP_TYPES = [
  { type: 'HEAL',         description: 'Restore 25 HP',     effect: 25 },
  { type: 'ATTACK_BOOST', description: '+15 attack power',  effect: 15 },
  { type: 'SHIELD',       description: 'Block next attack', effect: 1  },
  { type: 'SCORE_BOOST',  description: '+20 bonus score',   effect: 20 },
];

const POWERUP_ICONS = {
  HEAL:         '💊',
  ATTACK_BOOST: '⚔️',
  SHIELD:       '🛡️',
  SCORE_BOOST:  '⭐',
};

function getBaseHP(rank) {
  const hp = { BRONZE: 150, SILVER: 200, GOLD: 250, PLATINUM: 300 };
  return hp[rank] || 150;
}

function spawnPowerUps() {
  const template = POWERUP_TYPES[Math.floor(Math.random() * POWERUP_TYPES.length)];
  return [{
    powerup_id:  uuidv4().slice(0, 8),
    type:        template.type,
    description: template.description,
    effect:      template.effect,
    available:   true,
  }];
}

// Broadcast pesan SYSTEM ke semua player di chat
function broadcastSystem(state, gameId, content) {
  const streams = state.chatStreams.get(gameId) || [];
  const msg = {
    player_id: 'SYSTEM',
    username:  'System',
    content,
    timestamp: new Date().toISOString(),
    game_id:   gameId,
  };
  streams.forEach(stream => { try { stream.write(msg); } catch (_) {} });
}

function createHandlers(state) {
  return {

    // ── StartGame (Unary) ───────────────────────────────
    StartGame(call, callback) {
      const { lobby_id, player_id, use_bots, bot_difficulty } = call.request;
      const lobby  = state.lobbies.get(lobby_id);
      const player = state.players.get(player_id);

      if (!lobby) {
        return callback({ code: grpc.status.NOT_FOUND, message: 'Lobby tidak ditemukan' });
      }
      if (lobby.host_id !== player_id) {
        return callback({ code: grpc.status.PERMISSION_DENIED, message: 'Hanya host yang bisa memulai game' });
      }
      if (lobby.players.length < 2) {
        return callback({ code: grpc.status.FAILED_PRECONDITION, message: 'Minimal 2 pemain untuk memulai game' });
      }
      if (lobby.status === 'IN_GAME') {
        return callback({ code: grpc.status.FAILED_PRECONDITION, message: 'Game sudah berjalan' });
      }

      const gameId  = uuidv4();
      const mode    = lobby.mode || 'SOLO';
      const maxPlayers = lobby.max_players || 10;
      const playersList = [...lobby.players];
      
      if (use_bots && playersList.length < maxPlayers) {
         const botCount = maxPlayers - playersList.length;
         for (let i = 1; i <= botCount; i++) {
            playersList.push(`BOT_${i}`);
         }
      }

      const scores = playersList.map((pid, idx) => {
        const is_bot = pid.startsWith('BOT_');
        const p      = state.players.get(pid);
        let rank     = p ? p.rank : 'BRONZE';
        let username = p ? p.username : 'Unknown';

        if(is_bot) {
            const diff = (bot_difficulty || 'EASY').toUpperCase();
            const ranksByDifficulty = {
              EASY:   ['BRONZE'],
              NORMAL: ['BRONZE', 'SILVER'],
              HARD:   ['SILVER', 'GOLD'],
            };
            const pool = ranksByDifficulty[diff] || ranksByDifficulty['EASY'];
            rank = pool[Math.floor(Math.random() * pool.length)];
            username = `[AI-${diff}] Bot-${pid.split('_')[1]} (${rank})`;
        }

        const baseHP = getBaseHP(rank);
        return {
          player_id:     pid,
          username:      username,
          score:         0,
          kills:         0,
          status:        'ALIVE',
          hp:            baseHP,
          max_hp:        baseHP,
          rank:          rank,
          team:          mode === 'TEAM' ? (idx % 2 === 0 ? 'TEAM_A' : 'TEAM_B') : 'SOLO',
          equipment:     'NONE',
          attack_bonus:  0,
          defense_bonus: 0,
          shield_active: false,
          attack_boost:  0,
          disconnected:  false,
          is_bot:        is_bot
        };
      });

      const initialPowerups = spawnPowerUps();

      state.games.set(gameId, {
        game_id:      gameId,
        lobby_id:     lobby_id,
        lobby_name:   lobby.lobby_name,
        mode:         mode,
        scores:       scores,
        time_elapsed: 0,
        status:       'ONGOING',
        logs:         [],
        powerups:     initialPowerups,
      });

      lobby.status  = 'IN_GAME';
      lobby.game_id = gameId;
      state.chatStreams.set(gameId, []);

      console.log(`[Game] Game dimulai! ID: ${gameId}, Lobby: "${lobby.lobby_name}", Mode: ${mode}`);

      const lobbyWatchers = state.lobbyWatchers.get(lobby_id) || [];
      lobbyWatchers.forEach(stream => {
        try {
          stream.write({ event_type: 'GAME_STARTED', player_name: player.username, player_count: lobby.players.length, message: 'Game dimulai! Semangat!' });
        } catch (_) {}
      });

      callback(null, { success: true, game_id: gameId, message: `Game dimulai! ID: ${gameId}` });
    },

    // ── StreamScoreboard (Server-side Streaming) ────────
    StreamScoreboard(call) {
      const { game_id } = call.request;
      const game = state.games.get(game_id);

      if (!game) {
        call.destroy({ code: grpc.status.NOT_FOUND, message: `Game "${game_id}" tidak ditemukan` });
        return;
      }

      console.log(`[Game] Client mulai stream scoreboard game ${game_id}`);

      const interval = setInterval(() => {
        if (call.cancelled || game.status === 'FINISHED') {
          clearInterval(interval);
          call.end();
          return;
        }

        game.time_elapsed += 2;

        // Spawn power-up tiap 20 detik + broadcast ke chat
        if (game.time_elapsed % 20 === 0) {
          const newPowerups = spawnPowerUps();
          game.powerups.push(...newPowerups);
          console.log(`[Game] Power-up baru muncul di arena!`);

          newPowerups.forEach(p => {
            const icon = POWERUP_ICONS[p.type] || '⚡';
            broadcastSystem(state, game_id,
              `⚡ POWER-UP MUNCUL! ${icon} ${p.type} — ${p.description} | ID: ${p.powerup_id} | Ketik: /grab ${p.powerup_id}`
            );
          });
        }

        // Real player: randomized passive score (1-4) + buff decay
        game.scores.forEach(entry => {
          if (entry.status === 'ALIVE' && !entry.is_bot && !entry.disconnected) {
             entry.score += Math.floor(Math.random() * 4) + 1; // 1-4 pts, varies by luck
             if (entry.attack_boost > 0) entry.attack_boost = Math.max(0, entry.attack_boost - 1);
          }
        });

        // Auto-combat: real players also fight each other automatically each tick
        // Manual UseSkill still adds EXTRA burst damage on top of this
        game.scores.forEach(entry => {
          if (entry.status === 'ALIVE' && !entry.is_bot && !entry.disconnected) {
            const autoAttackChance = entry.rank === 'PLATINUM' ? 0.55
                                   : entry.rank === 'GOLD'     ? 0.40
                                   : entry.rank === 'SILVER'   ? 0.30
                                   :                             0.25; // BRONZE

            if (Math.random() < autoAttackChance) {
              const enemies = game.scores.filter(e =>
                e.status === 'ALIVE' && e.player_id !== entry.player_id &&
                (game.mode === 'SOLO' || e.team !== entry.team)
              );
              if (enemies.length === 0) return;

              const target = enemies[Math.floor(Math.random() * enemies.length)];
              const skill  = RANK_SKILLS[entry.rank] || RANK_SKILLS.BRONZE;
              // Auto-attack deals 40-60% of manual skill damage for balance
              let dmg = Math.floor(skill.damage * (0.4 + Math.random() * 0.2)) + (entry.attack_bonus || 0);

              if (target.shield_active) {
                dmg = 0;
                target.shield_active = false;
              } else {
                dmg = Math.max(1, dmg - (target.defense_bonus || 0));
                target.hp = Math.max(0, target.hp - dmg);
                entry.score += 2; // small score bonus for auto-hit
                console.log(`[AutoCombat] ${entry.username} auto-attacks ${target.username} -${dmg} HP`);
              }

              if (target.hp <= 0) {
                target.status = 'ELIMINATED';
                entry.kills += 1;
                entry.score += 20;
                const killer = state.players.get(entry.player_id);
                if (killer) killer.total_kills = (killer.total_kills || 0) + 1;
                console.log(`[AutoCombat] ${target.username} eliminated by ${entry.username}!`);
                broadcastSystem(state, game_id,
                  `⚔️ ${entry.username} mengalahkan ${target.username} dalam auto-combat!`);
              }
            }
          }
        });

        // Simulasi Combat Khusus BOT (AI Logic)
        game.scores.forEach(entry => {
          if (entry.status === 'ALIVE' && entry.is_bot) {
            const baseScore = Math.floor(Math.random() * 4) + 1;
            entry.score += baseScore + (entry.attack_boost || 0);

            if (entry.attack_boost > 0) entry.attack_boost = Math.max(0, entry.attack_boost - 1);

            const aliveEnemies = game.scores.filter(e =>
              e.status === 'ALIVE' && e.player_id !== entry.player_id &&
              (game.mode === 'SOLO' || e.team !== entry.team)
            );

            let attackChance = 0.2;
            if(entry.rank === 'SILVER') attackChance = 0.35;
            else if(entry.rank === 'GOLD') attackChance = 0.45;

            if (aliveEnemies.length > 0 && Math.random() < attackChance) {
              let target = aliveEnemies[Math.floor(Math.random() * aliveEnemies.length)];

              const skill  = RANK_SKILLS[entry.rank] || RANK_SKILLS.BRONZE;
              let damage   = skill.damage + (entry.attack_bonus || 0);

              if (target.shield_active) {
                damage = 0;
                target.shield_active = false;
              }

              damage = Math.max(1, damage - (target.defense_bonus || 0));
              target.hp = Math.max(0, target.hp - damage);

              if (damage > 0) console.log(`[Bot] ${entry.username} attacks ${target.username} -${damage}HP`);

              if (target.hp <= 0) {
                target.status = 'ELIMINATED';
                entry.kills  += 1;
                entry.score  += 15;
                const killer = state.players.get(entry.player_id);
                if (killer) killer.total_kills = (killer.total_kills || 0) + 1;
              }
            }
          }
        });

        // Cek kondisi menang
        let gameOver   = false;
        let winnerTeam = '';

        if (game.mode === 'TEAM') {
          const aliveA = game.scores.filter(e => e.status === 'ALIVE' && e.team === 'TEAM_A');
          const aliveB = game.scores.filter(e => e.status === 'ALIVE' && e.team === 'TEAM_B');

          if (aliveA.length === 0 || aliveB.length === 0) {
            gameOver   = true;
            winnerTeam = aliveA.length > 0 ? 'TEAM_A' : 'TEAM_B';

            if (!game.stats_recorded) {
              game.scores.filter(e => e.team === winnerTeam).forEach(e => {
                const winner = state.players.get(e.player_id);
                if (winner) {
                  winner.total_wins  += 1;
                  winner.total_games += 1;
                  const rankOrder    = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'];
                  const currentIndex = rankOrder.indexOf(winner.rank);
                  if (currentIndex < rankOrder.length - 1) {
                    const oldRank = winner.rank;
                    winner.rank   = rankOrder[currentIndex + 1];
                    e.rank        = winner.rank;
                    console.log(`[Game] ${winner.username} rank naik: ${oldRank} → ${winner.rank}`);
                  }
                }
              });

              game.scores.filter(e => e.team !== winnerTeam).forEach(e => {
                const loser = state.players.get(e.player_id);
                if (loser) loser.total_games += 1;
              });
              game.stats_recorded = true;
            }
          }

        } else {
          // SOLO mode
          const alive = game.scores.filter(e => e.status === 'ALIVE');
          if (alive.length <= 1) {
            gameOver = true;
            if (alive.length === 1 && !game.stats_recorded) {
              alive[0].score += 100;
              const winner = state.players.get(alive[0].player_id);
              if (winner) {
                winner.total_wins  += 1;
                winner.total_games += 1;
                const rankOrder    = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'];
                const currentIndex = rankOrder.indexOf(winner.rank);
                if (currentIndex < rankOrder.length - 1) {
                  const oldRank = winner.rank;
                  winner.rank   = rankOrder[currentIndex + 1];
                  alive[0].rank = winner.rank;
                  console.log(`[Game] ${winner.username} rank naik: ${oldRank} → ${winner.rank}`);
                }
              }

              game.scores.filter(e => e.status === 'ELIMINATED').forEach(e => {
                const loser = state.players.get(e.player_id);
                if (loser) loser.total_games += 1;
              });
              game.stats_recorded = true;
            } else if (alive.length === 0 && !game.stats_recorded) {
              game.scores.filter(e => e.status === 'ELIMINATED').forEach(e => {
                const loser = state.players.get(e.player_id);
                if (loser) loser.total_games += 1;
              });
              game.stats_recorded = true;
            }
          }
        }

        if (gameOver) {
          game.status      = 'FINISHED';
          game.winner_team = winnerTeam;
          console.log(`[Game] Game selesai! ID: ${game_id}`);
        }

        call.write({
          game_id:        game_id,
          scores:         game.scores,
          time_elapsed:   game.time_elapsed,
          game_status:    game.status,
          winner_team:    game.winner_team || '',
          active_powerups: game.powerups.filter(p => p.available).map(p => ({
            powerup_id:  p.powerup_id,
            type:        p.type,
            description: p.description,
            available:   p.available,
          })),
        });

        if (game.status === 'FINISHED') {
          clearInterval(interval);
          setTimeout(() => call.end(), 500);
        }
      }, 4000);

      call.on('cancelled', () => {
        clearInterval(interval);
        console.log(`[Game] Client berhenti stream scoreboard`);
      });
    },

    // ── SpectateGame (Server-side Streaming) ────────────
    SpectateGame(call) {
      const { game_id } = call.request;

      let game = state.games.get(game_id);

      if (!game) {
        for (const [, g] of state.games) {
          if (g.status === 'ONGOING') { game = g; break; }
        }
      }

      if (!game) {
        call.destroy({ code: grpc.status.NOT_FOUND, message: 'Tidak ada game aktif saat ini' });
        return;
      }

      console.log(`[Spectator] Spectator bergabung ke game ${game.game_id}`);

      call.write({
        game_id:      game.game_id,
        scores:       game.scores,
        time_elapsed: game.time_elapsed,
        game_status:  game.status,
        winner_team:  game.winner_team || '',
        active_powerups: game.powerups.filter(p => p.available).map(p => ({
          powerup_id: p.powerup_id, type: p.type, description: p.description, available: p.available,
        })),
      });

      const interval = setInterval(() => {
        if (call.cancelled || game.status === 'FINISHED') {
          clearInterval(interval);
          if (game.status === 'FINISHED') {
            call.write({
              game_id: game.game_id, scores: game.scores,
              time_elapsed: game.time_elapsed, game_status: 'FINISHED',
              winner_team: game.winner_team || '', active_powerups: [],
            });
          }
          call.end();
          return;
        }

        call.write({
          game_id:      game.game_id,
          scores:       game.scores,
          time_elapsed: game.time_elapsed,
          game_status:  game.status,
          winner_team:  game.winner_team || '',
          active_powerups: game.powerups.filter(p => p.available).map(p => ({
            powerup_id: p.powerup_id, type: p.type, description: p.description, available: p.available,
          })),
        });
      }, 4000);

      call.on('cancelled', () => {
        clearInterval(interval);
        console.log(`[Spectator] Spectator disconnect`);
      });
    },

    // ── ClaimPowerUp (Unary) ────────────────────────────
    ClaimPowerUp(call, callback) {
      const { game_id, player_id, powerup_id } = call.request;
      const game   = state.games.get(game_id);
      if (!game) return callback({ code: grpc.status.NOT_FOUND, message: 'Game tidak ditemukan' });

      const entry   = game.scores.find(e => e.player_id === player_id);
      if (!entry)   return callback({ code: grpc.status.NOT_FOUND, message: 'Player tidak ada di game ini' });
      if (entry.status === 'ELIMINATED') return callback({ code: grpc.status.FAILED_PRECONDITION, message: 'Kamu sudah tereliminasi' });

      const powerup = game.powerups.find(p => p.powerup_id === powerup_id && p.available);
      if (!powerup) return callback({ code: grpc.status.NOT_FOUND, message: 'Power-up tidak tersedia' });

      powerup.available = false;
      let effectMsg = '';

      switch (powerup.type) {
        case 'HEAL':
          entry.hp = Math.min(entry.max_hp, entry.hp + powerup.effect);
          effectMsg = `+${powerup.effect} HP`;
          break;
        case 'ATTACK_BOOST':
          entry.attack_boost = (entry.attack_boost || 0) + powerup.effect;
          effectMsg = `+${powerup.effect} Attack Boost`;
          break;
        case 'SHIELD':
          entry.shield_active = true;
          effectMsg = 'Shield aktif!';
          break;
        case 'SCORE_BOOST':
          entry.score += powerup.effect;
          effectMsg = `+${powerup.effect} Score`;
          break;
      }

      console.log(`[Game] ${entry.username} mengambil power-up ${powerup.type}: ${effectMsg}`);

      // Broadcast ke chat siapa yang ngambil power-up
      broadcastSystem(state, game_id,
        `${POWERUP_ICONS[powerup.type] || '⚡'} ${entry.username} mengambil ${powerup.type}! ${effectMsg}`
      );

      callback(null, { success: true, message: `Power-up ${powerup.type} diambil! ${effectMsg}`, effect: powerup.effect });
    },

    // ── UseSkill (Unary) ────────────────────────────────
    UseSkill(call, callback) {
      const { game_id, player_id, target_id, skill_type } = call.request;
      const game = state.games.get(game_id);
      if (!game) return callback({ code: grpc.status.NOT_FOUND, message: 'Game tidak ditemukan' });

      const attacker = game.scores.find(e => e.player_id === player_id);
      if (!attacker) return callback({ code: grpc.status.NOT_FOUND, message: 'Player tidak ditemukan' });
      if (attacker.status === 'ELIMINATED') return callback({ code: grpc.status.FAILED_PRECONDITION, message: 'Kamu sudah tereliminasi' });

      const skill  = RANK_SKILLS[attacker.rank] || RANK_SKILLS.BRONZE;
      let damage   = 0;
      let heal     = 0;
      let msg      = '';

      if (skill_type === 'DEFEND') {
        attacker.shield_active = true;
        msg = `${attacker.username} bersiap bertahan!`;
      } else {
        const target = game.scores.find(e => e.player_id === target_id && e.status === 'ALIVE');
        if (!target) return callback({ code: grpc.status.NOT_FOUND, message: 'Target tidak ditemukan atau sudah eliminasi' });

        damage = skill.damage + (attacker.attack_bonus || 0) + (attacker.attack_boost || 0);
        if (target.shield_active) {
          damage = 0;
          target.shield_active = false;
          msg = `${target.username} memblok serangan ${attacker.username}!`;
        } else {
          damage = Math.max(1, damage - (target.defense_bonus || 0));
          target.hp = Math.max(0, target.hp - damage);
          attacker.score += 5;
          msg = `${attacker.username} menggunakan ${skill.name} ke ${target.username}! -${damage} HP`;

          if (target.hp <= 0) {
            target.status = 'ELIMINATED';
            attacker.kills += 1;
            attacker.score += 20;
            msg += ` | ${target.username} tereliminasi!`;
            const killer = state.players.get(attacker.player_id);
            if (killer) killer.total_kills = (killer.total_kills || 0) + 1;
          }
        }

        if (skill.heal > 0) {
          heal = skill.heal;
          attacker.hp = Math.min(attacker.max_hp, attacker.hp + heal);
        }
      }

      console.log(`[Skill] ${msg}`);
      callback(null, { success: true, message: msg, damage, heal });
    },

    // ── EquipItem (Unary) ───────────────────────────────
    EquipItem(call, callback) {
      const { game_id, player_id, item_type } = call.request;
      const game = state.games.get(game_id);
      if (!game) return callback({ code: grpc.status.NOT_FOUND, message: 'Game tidak ditemukan' });

      const entry = game.scores.find(e => e.player_id === player_id);
      if (!entry) return callback({ code: grpc.status.NOT_FOUND, message: 'Player tidak ditemukan' });
      if (entry.status === 'ELIMINATED') return callback({ code: grpc.status.FAILED_PRECONDITION, message: 'Kamu sudah tereliminasi' });

      const item = ITEM_STATS[item_type];
      if (!item) return callback({ code: grpc.status.INVALID_ARGUMENT, message: `Item "${item_type}" tidak valid. Pilih: SWORD, SHIELD, POTION` });

      entry.attack_bonus  = item.attack_bonus;
      entry.defense_bonus = item.defense_bonus;
      if (item.hp_bonus > 0) {
        entry.hp = Math.min(entry.max_hp, entry.hp + item.hp_bonus);
      }
      entry.equipment = item_type;

      console.log(`[Item] ${entry.username} equip ${item_type}: ${item.description}`);
      callback(null, { success: true, message: `${item.description} berhasil diequip!`, item_equipped: item_type });
    },

    // ── Reconnect (Unary) ───────────────────────────────
    Reconnect(call, callback) {
      const { player_id, game_id } = call.request;
      const player = state.players.get(player_id);
      if (!player) return callback({ code: grpc.status.NOT_FOUND, message: 'Player tidak ditemukan' });

      let targetGame  = null;
      let targetEntry = null;

      if (game_id) {
        targetGame  = state.games.get(game_id);
        if (targetGame) targetEntry = targetGame.scores.find(e => e.player_id === player_id);
      } else {
        for (const [, g] of state.games) {
          if (g.status === 'ONGOING') {
            const entry = g.scores.find(e => e.player_id === player_id);
            if (entry) { targetGame = g; targetEntry = entry; break; }
          }
        }
      }

      if (!targetGame || !targetEntry) {
        return callback({ code: grpc.status.NOT_FOUND, message: 'Tidak ada game aktif yang bisa di-reconnect' });
      }

      if (targetGame.status === 'FINISHED') {
        return callback({ code: grpc.status.FAILED_PRECONDITION, message: 'Game sudah selesai' });
      }

      targetEntry.disconnected = false;
      player.is_online = true;

      console.log(`[Reconnect] ${player.username} reconnect ke game ${targetGame.game_id}`);
      callback(null, { success: true, message: `Berhasil reconnect ke game! Status: ${targetEntry.status}, HP: ${targetEntry.hp}`, game_id: targetGame.game_id });
    },

    // ── Forfeit (Unary) ─────────────────────────────────
    Forfeit(call, callback) {
      const { game_id, player_id } = call.request;
      const game = state.games.get(game_id);
      if (!game) return callback({ code: grpc.status.NOT_FOUND, message: 'Game tidak ditemukan' });
      if (game.status === 'FINISHED') return callback({ code: grpc.status.FAILED_PRECONDITION, message: 'Game sudah selesai' });

      const entry = game.scores.find(e => e.player_id === player_id);
      if (!entry) return callback({ code: grpc.status.NOT_FOUND, message: 'Player tidak ditemukan di game ini' });
      if (entry.status === 'ELIMINATED') return callback(null, { success: true, message: 'Player sudah eliminasi' });

      // Eliminate the forfeiting player
      entry.hp = 0;
      entry.status = 'ELIMINATED';
      entry.disconnected = true;

      console.log(`[Forfeit] ${entry.username} melarikan diri dari game ${game_id}!`);

      // Broadcast forfeit to chat
      broadcastSystem(state, game_id, `🏳️ ${entry.username} melarikan diri dari arena! (FORFEIT)`);

      // Check win condition immediately
      const aliveCount = game.scores.filter(e => e.status === 'ALIVE').length;
      if (aliveCount <= 1) {
        if (!game.stats_recorded) {
          const winner = game.scores.find(e => e.status === 'ALIVE');
          if (winner) {
            winner.score += 100;
            const wPlayer = state.players.get(winner.player_id);
            if (wPlayer) {
              wPlayer.total_wins += 1;
              wPlayer.total_games += 1;
              const rankOrder = ['BRONZE', 'SILVER', 'GOLD', 'PLATINUM'];
              const idx = rankOrder.indexOf(wPlayer.rank);
              if (idx < rankOrder.length - 1) {
                wPlayer.rank = rankOrder[idx + 1];
                winner.rank = wPlayer.rank;
              }
            }
            broadcastSystem(state, game_id, `🏆 ${winner.username} MENANG! Game selesai.`);
          }
          // Update loser stats
          game.scores.filter(e => e.status === 'ELIMINATED').forEach(e => {
            const loser = state.players.get(e.player_id);
            if (loser) loser.total_games += 1;
          });
          game.stats_recorded = true;
        }
        game.status = 'FINISHED';
        console.log(`[Forfeit] Game ${game_id} selesai karena forfeit!`);
      }

      callback(null, { success: true, message: `${entry.username} telah forfeit!` });
    },

    // ── InGameChat (Bi-directional Streaming) ───────────
    InGameChat(call) {
      let registeredGameId = null;

      call.on('data', (msg) => {
        const { game_id, player_id, username, content } = msg;
        const game = state.games.get(game_id);

        if (!game) {
          call.write({ player_id: 'SYSTEM', username: 'System', content: `Game "${game_id}" tidak ditemukan`, timestamp: new Date().toISOString(), game_id });
          return;
        }

        if (!registeredGameId) {
          registeredGameId = game_id;
          const streams = state.chatStreams.get(game_id) || [];
          streams.push(call);
          state.chatStreams.set(game_id, streams);
          console.log(`[Chat] ${username} masuk ke chat game ${game_id}`);
          call.write({ player_id: 'SYSTEM', username: 'System', content: `Halo ${username}! Kamu terhubung ke chat. Ada ${streams.length} pemain online.`, timestamp: new Date().toISOString(), game_id });
        }

        const fullMsg = { player_id, username, content, timestamp: new Date().toISOString(), game_id };
        console.log(`[Chat] [${username}]: ${content}`);

        const streams = state.chatStreams.get(game_id) || [];
        streams.forEach(stream => { try { stream.write(fullMsg); } catch (_) {} });
      });

      call.on('end', () => {
        if (registeredGameId) {
          const streams = state.chatStreams.get(registeredGameId) || [];
          const idx = streams.indexOf(call);
          if (idx > -1) streams.splice(idx, 1);
        }
        call.end();
      });

      call.on('error', () => {
        if (registeredGameId) {
          const streams = state.chatStreams.get(registeredGameId) || [];
          const idx = streams.indexOf(call);
          if (idx > -1) streams.splice(idx, 1);
        }
      });
    },

    // ── UploadGameLog (Client-side Streaming) ───────────
    UploadGameLog(call, callback) {
      let entriesCount = 0;

      call.on('data', (logEntry) => {
        entriesCount++;
        const game = state.games.get(logEntry.game_id);
        if (game) game.logs.push(logEntry);
        console.log(`[Log] Entry #${entriesCount}: ${logEntry.action} oleh ${logEntry.player_id}`);
      });

      call.on('end', () => {
        console.log(`[Log] Upload selesai: ${entriesCount} entries diterima`);
        callback(null, { success: true, entries_saved: entriesCount, message: `${entriesCount} log entries berhasil disimpan` });
      });

      call.on('error', (err) => {
        console.error('[Log] Error upload:', err.message);
      });
    },
  };
}

module.exports = { createHandlers };