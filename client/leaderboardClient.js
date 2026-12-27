const { createClients, call } = require('./clientHelper');
const ui = require('./ui');

async function main() {
  const { auth } = createClients();

  ui.banner();
  console.log(ui.c(ui.YELLOW + ui.BOLD, '\n  ⚔  HALL OF FAME — Arena Leaderboard\n'));

  try {
    const res = await call(auth, 'GetLeaderboard', { top_n: 10 });

    if (res.entries.length === 0) {
      ui.printSystem('No warriors have competed yet. Play a game first!');
      return;
    }

    ui.printLeaderboard(res.entries);

    console.log(ui.c(ui.DIM, `\n  Total warriors registered : ${res.entries.length}`));
    console.log(ui.c(ui.DIM,   '  Win rate >= 50% shown in green\n'));

  } catch (err) {
    console.error(ui.c(ui.RED, '  Error: ' + err.message));
  }
}

main();
