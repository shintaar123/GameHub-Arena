const { createClients, call, sleep } = require('./clientHelper');
const fs   = require('fs');
const path = require('path');
const ui   = require('./ui');

const ROOT_DIR  = path.join(__dirname, '..');
const GAME_FILE = path.join(ROOT_DIR, 'game_id.txt');

async function main() {
  const { game } = createClients();

  ui.banner();
  console.log(ui.c(ui.CYAN + ui.BOLD, '\n  ⚔  BATTLE OBSERVER — Live Scoreboard\n'));

  try { fs.unlinkSync(GAME_FILE); } catch (_) {}

  process.stdout.write(ui.c(ui.DIM, '  Waiting for battle to begin'));
  let gameId;
  while (true) {
    await sleep(2000);
    process.stdout.write(ui.c(ui.DIM, '.'));
    try {
      const gid = fs.readFileSync(GAME_FILE, 'utf8').trim();
      if (gid && gid.length > 10) { gameId = gid; break; }
    } catch (_) {}
  }

  console.log('\n');
  ui.printSystem(`Battle detected! Game ID: ${gameId}`);
  console.log(ui.c(ui.DIM, '  Scoreboard updates every 2 seconds...\n'));

  let connected = false;
  while (!connected) {
    try {
      await new Promise((resolve, reject) => {
        const sbStream = game.StreamScoreboard({ game_id: gameId });
        let hasData = false;

        sbStream.on('data', (update) => {
          hasData    = true;
          connected  = true;
          ui.printScoreboard(update);
          if (update.game_status === 'FINISHED') {
            ui.printGameOver(update.scores, update.winner_team);
          }
        });

        sbStream.on('end', () => {
          console.log('\n' + ui.c(ui.YELLOW, '  Battle has ended. Run leaderboardClient.js for final ranking!'));
          process.exit(0);
        });

        sbStream.on('error', (err) => { if (!hasData) reject(err); });
        setTimeout(() => { if (!hasData) reject(new Error('timeout')); }, 5000);
      });
    } catch (_) {
      process.stdout.write(ui.c(ui.DIM, '\n  Retrying connection...'));
      await sleep(2000);
    }
  }
}

main().catch(err => {
  console.error(ui.c(ui.RED, 'Fatal: ' + err.message));
  process.exit(1);
});