// Helper UI — semua fungsi tampilan RPG

const RESET   = '\x1b[0m';
const BOLD    = '\x1b[1m';
const DIM     = '\x1b[2m';
const RED     = '\x1b[31m';
const GREEN   = '\x1b[32m';
const YELLOW  = '\x1b[33m';
const BLUE    = '\x1b[34m';
const MAGENTA = '\x1b[35m';
const CYAN    = '\x1b[36m';
const WHITE   = '\x1b[37m';
const BG_RED    = '\x1b[41m';
const BG_GREEN  = '\x1b[42m';
const BG_BLUE   = '\x1b[44m';
const BG_YELLOW = '\x1b[43m';

function c(color, text) {
  return `${color}${text}${RESET}`;
}

function rawLen(str) {
  return String(str).replace(/\x1b\[[0-9;]*m/g, '').length;
}

function padEnd(str, width) {
  const len = rawLen(str);
  return str + ' '.repeat(Math.max(0, width - len));
}

function padStart(str, width) {
  const len = rawLen(str);
  return ' '.repeat(Math.max(0, width - len)) + str;
}

function banner() {
  console.clear();
  console.log(c(YELLOW + BOLD, `
╔═══════════════════════════════════════════════════════╗
║                                                       ║
║      ██████╗  █████╗ ███╗   ███╗███████╗██╗  ██╗      ║
║     ██╔════╝ ██╔══██╗████╗ ████║██╔════╝██║  ██║      ║
║     ██║  ███╗███████║██╔████╔██║█████╗  ███████║      ║
║     ██║   ██║██╔══██║██║╚██╔╝██║██╔══╝  ██╔══██║      ║
║     ╚██████╔╝██║  ██║██║ ╚═╝ ██║███████╗██║  ██║      ║
║      ╚═════╝ ╚═╝  ╚═╝╚═╝     ╚═╝╚══════╝╚═╝  ╚═╝      ║
║                                                       ║
║              ⚔  A R E N A   R P G  ⚔                 ║
║           gRPC Multiplayer Battle System              ║
╚═══════════════════════════════════════════════════════╝`));
}

function divider(color = DIM) {
  console.log(c(color, '─'.repeat(60)));
}

function rankColor(rank) {
  switch (rank) {
    case 'PLATINUM': return CYAN + BOLD;
    case 'GOLD':     return YELLOW + BOLD;
    case 'SILVER':   return WHITE + BOLD;
    default:         return DIM;
  }
}

function rankBadge(rank) {
  switch (rank) {
    case 'PLATINUM': return c(CYAN + BOLD,   '[PLAT]');
    case 'GOLD':     return c(YELLOW + BOLD, '[GOLD]');
    case 'SILVER':   return c(WHITE + BOLD,  '[SLVR]');
    default:         return c(DIM,           '[BRNZ]');
  }
}

function teamColor(team) {
  if (team === 'TEAM_A') return CYAN;
  if (team === 'TEAM_B') return MAGENTA;
  return DIM;
}

function statusColor(status) {
  switch (status) {
    case 'ALIVE':      return GREEN;
    case 'ELIMINATED': return RED;
    case 'FINISHED':   return YELLOW;
    default:           return WHITE;
  }
}

function medal(pos) {
  if (pos === 0) return c(YELLOW + BOLD, '🥇');
  if (pos === 1) return c(WHITE  + BOLD, '🥈');
  if (pos === 2) return c(YELLOW,        '🥉');
  return c(DIM, ` ${pos + 1}. `);
}

function hpBar(hp, maxHp) {
  if (!maxHp || maxHp <= 0) return '';
  const pct    = Math.max(0, Math.min(1, hp / maxHp));
  const filled = Math.round(pct * 14);
  const bar    = '█'.repeat(filled) + '░'.repeat(14 - filled);
  const color  = pct > 0.5 ? GREEN : pct > 0.25 ? YELLOW : RED;
  return c(color, bar) + ' ' + c(pct > 0.5 ? GREEN : pct > 0.25 ? YELLOW : RED, `${hp}/${maxHp} HP`);
}

// ── Scoreboard ────────────────────────────────────────
function printScoreboard(update) {
  const sorted = [...update.scores].sort((a, b) => b.score - a.score);
  const isTeam = update.scores.some(e => e.team && e.team !== 'SOLO' && e.team !== '');
  const W = 62;
  const line = '═'.repeat(W);
  const dash = '─'.repeat(W);

  // Header
  console.log('\n' + c(CYAN + BOLD, `╔${line}╗`));
  const title = `  ⚔  LIVE SCOREBOARD   T+${update.time_elapsed}s`;
  console.log(c(CYAN + BOLD, '║') + c(YELLOW + BOLD, padEnd(title, W)) + c(CYAN + BOLD, '║'));
  console.log(c(CYAN + BOLD, `╠${line}╣`));

  // Column headers
  const colHeader = isTeam
    ? padEnd('  # NAME            TEAM     RANK   STATUS       SCORE  KLL', W)
    : padEnd('  # NAME                     RANK   STATUS       SCORE  KLL', W);
  console.log(c(CYAN + BOLD, '║') + c(DIM, colHeader) + c(CYAN + BOLD, '║'));
  console.log(c(CYAN + BOLD, '║') + c(DIM, dash) + c(CYAN + BOLD, '║'));

  sorted.forEach((e, i) => {
    const alive      = e.status === 'ALIVE';
    const isBot      = e.username.startsWith('[BOT]');
    const nameRaw    = e.username.slice(0, 14);
    const namePart   = isBot
      ? c(DIM + YELLOW, padEnd(nameRaw, 15))
      : c(BOLD + WHITE,  padEnd(nameRaw, 15));
    const teamPart   = isTeam
      ? c(teamColor(e.team), padEnd(e.team || 'SOLO', 8))
      : '';
    const rankPart   = rankBadge(e.rank);
    const statusPart = alive
      ? c(GREEN + BOLD, ' ALIVE  ')
      : c(RED,          ' ELIM   ');
    const scorePart  = c(YELLOW + BOLD, padStart(String(e.score), 5));
    const killPart   = c(RED, padStart(String(e.kills), 3));
    const equipPart  = (e.equipment && e.equipment !== 'NONE')
      ? c(DIM, ` [${e.equipment}]`)
      : '';

    const row = `  ${medal(i)} ${namePart}${teamPart}${rankPart} ${statusPart} ${scorePart}  ${killPart}${equipPart}`;
    console.log(c(CYAN + BOLD, '║') + padEnd(row, W) + c(CYAN + BOLD, '║'));

    // HP bar row
    const hpLine = alive
      ? `       ${hpBar(e.hp, e.max_hp)}`
      : `       ${c(RED + DIM, '✖ eliminated')}`;
    console.log(c(CYAN + BOLD, '║') + padEnd(hpLine, W) + c(CYAN + BOLD, '║'));

    // Separator between players
    if (i < sorted.length - 1) {
      console.log(c(CYAN + BOLD, '║') + c(DIM, '·'.repeat(W)) + c(CYAN + BOLD, '║'));
    }
  });

  // Power-ups section
  const availablePU = (update.active_powerups || []).filter(p => p.available);
  if (availablePU.length > 0) {
    console.log(c(CYAN + BOLD, `╠${line}╣`));
    console.log(c(CYAN + BOLD, '║') + c(YELLOW + BOLD, padEnd('  ⚡ POWER-UPS DI ARENA:', W)) + c(CYAN + BOLD, '║'));
    availablePU.forEach(p => {
      const puLine = `    [${p.powerup_id}]  ${padEnd(p.type, 14)} ${p.description}`;
      console.log(c(CYAN + BOLD, '║') + padEnd(c(DIM, `    [${p.powerup_id}] `) + c(YELLOW + BOLD, padEnd(p.type, 14)) + c(WHITE, p.description), W) + c(CYAN + BOLD, '║'));
    });
  }

  // Team winner banner
  if (update.winner_team && update.winner_team !== '') {
    console.log(c(CYAN + BOLD, `╠${line}╣`));
    const wt = `  🏆 PEMENANG TIM: ${update.winner_team}`;
    console.log(c(CYAN + BOLD, '║') + c(YELLOW + BOLD, padEnd(wt, W)) + c(CYAN + BOLD, '║'));
  }

  // Status footer
  console.log(c(CYAN + BOLD, `╠${line}╣`));
  const gameStatus = update.game_status === 'FINISHED'
    ? c(RED + BOLD,  '  ● FINISHED')
    : c(GREEN + BOLD,'  ● ONGOING ');
  console.log(c(CYAN + BOLD, '║') + padEnd(`  Status: ${gameStatus}`, W) + c(CYAN + BOLD, '║'));
  console.log(c(CYAN + BOLD, `╚${line}╝`));
}

function printGameOver(scores, winnerTeam) {
  const alive  = scores.filter(e => e.status === 'ALIVE').sort((a, b) => b.score - a.score);
  const winner = alive[0];

  console.log('\n' + c(YELLOW + BOLD, `
╔══════════════════════════════════════════════════════════════╗
║                                                              ║
║              ⚔  B A T T L E   E N D E D  ⚔                  ║
╚══════════════════════════════════════════════════════════════╝`));

  if (winnerTeam && winnerTeam !== '') {
    const tc = winnerTeam === 'TEAM_A' ? CYAN : MAGENTA;
    console.log(c(tc + BOLD, `\n  🏆 PEMENANG TIM : ${winnerTeam}\n`));
  } else if (winner) {
    console.log(c(YELLOW + BOLD, `
  🏆 CHAMPION      : ${winner.username}
     Rank Sekarang  : ${winner.rank || '-'}
     Final Score    : ${winner.score}
     Total Kills    : ${winner.kills}
`));
  } else {
    console.log(c(RED + BOLD, '\n  ⚔  ALL WARRIORS HAVE FALLEN — DRAW!\n'));
  }
}

function printChat(username, content, isSelf = false) {
  const time = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  if (isSelf) {
    console.log(c(DIM, `[${time}]`) + ' ' + c(GREEN + BOLD, '[YOU]    ') + ' ' + c(GREEN, content));
  } else {
    const tag = `[${username}]`.padEnd(12);
    console.log(c(DIM, `[${time}]`) + ' ' + c(CYAN + BOLD, tag) + ' ' + c(WHITE, content));
  }
}

function printSystem(content) {
  const time = new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  console.log(c(DIM, `[${time}]`) + ' ' + c(YELLOW + BOLD, '[SYSTEM] ') + ' ' + c(YELLOW, content));
}

function printLobbyEvent(event) {
  const icons = {
    PLAYER_JOINED: c(GREEN  + BOLD, '→ JOINED  '),
    PLAYER_LEFT:   c(RED    + BOLD, '← LEFT    '),
    GAME_STARTED:  c(YELLOW + BOLD, '⚔ BATTLE  '),
    CONNECTED:     c(CYAN   + BOLD, '✓ CONNECT '),
  };
  const icon = icons[event.event_type] || c(WHITE, '•         ');
  console.log(c(MAGENTA + BOLD, '[LOBBY] ') + icon + c(WHITE, event.message));
}

// ── Leaderboard table ─────────────────────────────────
function printLeaderboard(entries) {
  const T   = c(CYAN + BOLD, '║');
  const top = c(CYAN + BOLD, '╔════════╦══════════════════╦════════════╦════════╦═════════╦═══════════╗');
  const mid = c(CYAN + BOLD, '╠════════╬══════════════════╬════════════╬════════╬═════════╬═══════════╣');
  const bot = c(CYAN + BOLD, '╚════════╩══════════════════╩════════════╩════════╩═════════╩═══════════╝');

  console.log(top);
  console.log(
    T + c(BOLD + WHITE, '  Rank  ') +
    T + c(BOLD + WHITE, ' Hero             ') +
    T + c(BOLD + WHITE, ' Class      ') +
    T + c(BOLD + WHITE, '  Wins  ') +
    T + c(BOLD + WHITE, '  Games  ') +
    T + c(BOLD + WHITE, '  WinRate  ') + T
  );
  console.log(mid);

  entries.forEach((e) => {
    const medals  = ['🥇', '🥈', '🥉'];
    const badge   = medals[e.rank - 1] || `  #${e.rank}`;
    const winPct  = (e.win_rate * 100).toFixed(0) + '%';
    const wrColor = e.win_rate >= 0.5 ? GREEN : RED;
    const rc      = rankColor(e.player_rank);

    const rankCol  = padEnd(` ${badge}`, 8);
    const heroCol  = padEnd(` ${e.username}`, 18);
    const classCol = padEnd(` ${e.player_rank}`, 12);
    const winsCol  = padStart(`${e.total_wins}`, 6) + '  ';
    const gamesCol = padStart(`${e.total_games}`, 7) + '  ';
    const wrCol    = padStart(`${winPct}`, 9) + '  ';

    console.log(
      T + rankCol +
      T + c(BOLD + WHITE, heroCol) +
      T + c(rc, classCol) +
      T + c(YELLOW, winsCol) +
      T + gamesCol +
      T + c(wrColor, wrCol) + T
    );
  });

  console.log(bot);
}

module.exports = {
  banner, divider, c, medal,
  rankColor, rankBadge, teamColor, statusColor,
  hpBar, padEnd, padStart, rawLen,
  printScoreboard, printGameOver,
  printChat, printSystem, printLobbyEvent,
  printLeaderboard,
  RESET, BOLD, DIM, RED, GREEN, YELLOW,
  BLUE, MAGENTA, CYAN, WHITE,
  BG_RED, BG_GREEN, BG_BLUE, BG_YELLOW,
};