const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');
const readline = require('readline');

const PROTO_PATH = path.join(__dirname, '../proto/gamehub.proto');
const packageDef = protoLoader.loadSync(PROTO_PATH, { keepCase: true, longs: String, enums: String, defaults: true, oneofs: true });
const proto      = grpc.loadPackageDefinition(packageDef).gamehub;
const gameClient = new proto.GameService('localhost:50051', grpc.credentials.createInsecure());

function clearScreen() { process.stdout.write('\x1Bc'); }

function hpBar(hp, maxHp) {
  const pct   = Math.max(0, Math.min(1, hp / maxHp));
  const filled = Math.round(pct * 10);
  const bar    = '█'.repeat(filled) + '░'.repeat(10 - filled);
  const color  = pct > 0.5 ? '\x1b[32m' : pct > 0.25 ? '\x1b[33m' : '\x1b[31m';
  return `${color}[${bar}]\x1b[0m ${hp}/${maxHp}`;
}

function teamColor(team) {
  if (team === 'TEAM_A') return '\x1b[36m';
  if (team === 'TEAM_B') return '\x1b[35m';
  return '\x1b[37m';
}

function renderScoreboard(update) {
  clearScreen();
  console.log('\x1b[33m╔══════════════════════════════════════════════════╗\x1b[0m');
  console.log('\x1b[33m║          GAMEH ARENA — SPECTATOR MODE            ║\x1b[0m');
  console.log('\x1b[33m╚══════════════════════════════════════════════════╝\x1b[0m');
  console.log(`\n  Game ID : ${update.game_id ? update.game_id.slice(0, 16) + '...' : '-'}`);
  console.log(`  Waktu   : T+${update.time_elapsed}s`);

  const statusColor = update.game_status === 'ONGOING' ? '\x1b[32m' : '\x1b[31m';
  console.log(`  Status  : ${statusColor}${update.game_status}\x1b[0m\n`);

  console.log('  ' + '─'.repeat(60));
  console.log('  Pemain           Rank      Tim     Status        HP');
  console.log('  ' + '─'.repeat(60));

  const sorted = [...update.scores].sort((a, b) => b.score - a.score);
  sorted.forEach(e => {
    const tc     = teamColor(e.team);
    const alive  = e.status === 'ALIVE';
    const sColor = alive ? '\x1b[32m' : '\x1b[31m';
    const equip  = e.equipment && e.equipment !== 'NONE' ? ` [${e.equipment}]` : '';
    console.log(
      `  ${e.username.padEnd(16)} ${e.rank.padEnd(9)} ${tc}${(e.team || 'SOLO').padEnd(7)}\x1b[0m ` +
      `${sColor}${e.status.padEnd(13)}\x1b[0m ${alive ? hpBar(e.hp, e.max_hp) : '\x1b[31m✗ ELIMINATED\x1b[0m'}${equip}`
    );
    console.log(`  ${''.padEnd(16)} Score: \x1b[33m${e.score}\x1b[0m  Kills: ${e.kills}`);
  });

  if (update.active_powerups && update.active_powerups.length > 0) {
    console.log('\n  \x1b[36m[ POWER-UPS DI ARENA ]\x1b[0m');
    update.active_powerups.forEach(p => {
      if (p.available) console.log(`    ⚡ [${p.powerup_id}] ${p.type} — ${p.description}`);
    });
  }

  if (update.game_status === 'FINISHED') {
    console.log('\n\x1b[31m  ════════════════ BATTLE HAS ENDED ════════════════\x1b[0m');
    if (update.winner_team && update.winner_team !== '') {
      console.log(`\n  \x1b[33m  PEMENANG TIM: ${update.winner_team}\x1b[0m`);
    } else {
      const champion = sorted[0];
      if (champion) {
        console.log(`\n  \x1b[33m  CHAMPION: ${champion.username}\x1b[0m`);
        console.log(`  Final Score : ${champion.score}`);
        console.log(`  Total Kills : ${champion.kills}`);
        console.log(`  Rank Sekarang: ${champion.rank}`);
      }
    }
    console.log('\n\x1b[90m  Spectator mode selesai.\x1b[0m\n');
  }
}

function startSpectate(gameId) {
  console.log('\x1b[33m[Spectator] Menghubungkan ke arena...\x1b[0m');
  const stream = gameClient.SpectateGame({ game_id: gameId || '' });

  stream.on('data', (update) => { renderScoreboard(update); });
  stream.on('error', (err)   => { console.log('\x1b[31m[ERROR]\x1b[0m', err.message); process.exit(1); });
  stream.on('end',   ()      => { console.log('\x1b[33m[Spectator] Stream selesai.\x1b[0m'); process.exit(0); });
}

function main() {
  clearScreen();
  console.log('\x1b[33m╔══════════════════════════════════════════════════╗\x1b[0m');
  console.log('\x1b[33m║          GAMEH ARENA — SPECTATOR MODE            ║\x1b[0m');
  console.log('\x1b[33m╚══════════════════════════════════════════════════╝\x1b[0m');
  console.log('\n  Tontonlah pertarungan tanpa ikut bermain!\n');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question('  Masukkan Game ID (kosongkan untuk auto-join game aktif): ', (gameId) => {
    rl.close();
    startSpectate(gameId.trim());
  });
}

main();