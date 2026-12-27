const grpc = require('@grpc/grpc-js');
const protoLoader = require('@grpc/proto-loader');
const path = require('path');
const readline = require('readline');

const PROTO_PATH = path.join(__dirname, '../proto/gamehub.proto');
const packageDef = protoLoader.loadSync(PROTO_PATH, { keepCase: true, longs: String, enums: String, defaults: true, oneofs: true });
const proto      = grpc.loadPackageDefinition(packageDef).gamehub;

const authClient  = new proto.AuthService('localhost:50051',  grpc.credentials.createInsecure());
const gameClient  = new proto.GameService('localhost:50051',  grpc.credentials.createInsecure());
const adminClient = new proto.AdminService('localhost:50051', grpc.credentials.createInsecure());

const ADMIN_TOKEN = 'gamehub-admin-2024';

function clearScreen() {
  process.stdout.write('\x1Bc');
}

function printBanner() {
  console.log('\x1b[35m╔══════════════════════════════════════════════╗\x1b[0m');
  console.log('\x1b[35m║      GAMEH ARENA — ADMIN DASHBOARD           ║\x1b[0m');
  console.log('\x1b[35m╚══════════════════════════════════════════════╝\x1b[0m');
}

function getServerStats() {
  adminClient.GetServerStats({}, (err, res) => {
    if (err) { console.log('\x1b[31m[ERROR]\x1b[0m', err.message); return; }
    console.log('\n\x1b[36m[ SERVER STATS ]\x1b[0m');
    console.log(`  Total Pemain Terdaftar : \x1b[33m${res.total_players}\x1b[0m`);
    console.log(`  Pemain Online          : \x1b[32m${res.online_players}\x1b[0m`);
    console.log(`  Game Aktif             : \x1b[32m${res.active_games}\x1b[0m`);
    console.log(`  Total Game Selesai     : \x1b[37m${res.total_games}\x1b[0m`);
    console.log(`  Total Lobby            : \x1b[37m${res.total_lobbies}\x1b[0m`);
  });
}

function watchAllGames() {
  console.log('\n\x1b[36m[ WATCHING ALL GAMES — Ctrl+C untuk berhenti ]\x1b[0m\n');
  const stream = adminClient.WatchAllGames({});

  stream.on('data', (update) => {
    process.stdout.write('\x1b[2J\x1b[H');
    printBanner();
    console.log('\x1b[36m[ LIVE GAME MONITOR ]\x1b[0m');

    if (update.games.length === 0) {
      console.log('  Tidak ada game aktif saat ini.');
    } else {
      update.games.forEach((g, i) => {
        const statusColor = g.status === 'ONGOING' ? '\x1b[32m' : '\x1b[31m';
        console.log(`\n  \x1b[33m[${i + 1}]\x1b[0m Game ID: ${g.game_id.slice(0, 8)}...`);
        console.log(`       Lobby   : ${g.lobby_name}  [${g.mode}]`);
        console.log(`       Pemain  : ${g.player_count}`);
        console.log(`       Status  : ${statusColor}${g.status}\x1b[0m`);
        console.log(`       Waktu   : ${g.time_elapsed}s`);
      });
    }
    console.log(`\n  \x1b[90mLast update: ${new Date().toLocaleTimeString()}\x1b[0m`);
  });

  stream.on('error', (err) => console.log('\x1b[31m[ERROR]\x1b[0m', err.message));
  stream.on('end',   () => console.log('\x1b[33m[Admin] Stream selesai\x1b[0m'));
}

function kickPlayer(rl) {
  rl.question('\n  Masukkan Player ID yang akan di-kick: ', (player_id) => {
    rl.question('  Alasan kick: ', (reason) => {
      adminClient.KickPlayer({ admin_token: ADMIN_TOKEN, player_id: player_id.trim(), reason }, (err, res) => {
        if (err) { console.log('\x1b[31m[ERROR]\x1b[0m', err.message); }
        else     { console.log(res.success ? `\x1b[32m[OK]\x1b[0m ${res.message}` : `\x1b[31m[GAGAL]\x1b[0m ${res.message}`); }
        showMenu(rl);
      });
    });
  });
}

function getLeaderboard() {
  authClient.GetLeaderboard({ top_n: 10 }, (err, res) => {
    if (err) { console.log('\x1b[31m[ERROR]\x1b[0m', err.message); return; }
    console.log('\n\x1b[36m[ HALL OF FAME — TOP 10 ]\x1b[0m');
    if (res.entries.length === 0) { console.log('  Belum ada data.'); return; }
    console.log('  Rank  Username         Class      Wins  Games  WinRate');
    console.log('  ' + '─'.repeat(55));
    res.entries.forEach(e => {
      const wr = (e.win_rate * 100).toFixed(0);
      const color = parseFloat(wr) >= 50 ? '\x1b[32m' : '\x1b[31m';
      console.log(`  #${String(e.rank).padEnd(4)} ${e.username.padEnd(16)} ${e.player_rank.padEnd(10)} ${String(e.total_wins).padEnd(5)} ${String(e.total_games).padEnd(6)} ${color}${wr}%\x1b[0m`);
    });
  });
}

function showMenu(rl) {
  console.log('\n\x1b[35m[ ADMIN MENU ]\x1b[0m');
  console.log('  [1] Server Stats');
  console.log('  [2] Watch All Games (live)');
  console.log('  [3] Kick Player');
  console.log('  [4] Leaderboard');
  console.log('  [Q] Quit');
  rl.question('\n  Pilih: ', (choice) => {
    switch (choice.trim().toUpperCase()) {
      case '1': getServerStats(); setTimeout(() => showMenu(rl), 1500); break;
      case '2': watchAllGames(); break;
      case '3': kickPlayer(rl); break;
      case '4': getLeaderboard(); setTimeout(() => showMenu(rl), 1500); break;
      case 'Q': console.log('\x1b[33m[Admin] Keluar.\x1b[0m'); rl.close(); process.exit(0); break;
      default: console.log('Pilihan tidak valid.'); showMenu(rl); break;
    }
  });
}

function main() {
  clearScreen();
  printBanner();
  console.log('\x1b[33m  Admin Token: gamehub-admin-2024\x1b[0m');

  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  showMenu(rl);
}

main();