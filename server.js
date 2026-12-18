// Server entry.
//   node server.js         production: serves the pages built into app/public/dist
//   node server.js --dev   development: pages load from the Vite dev server
//                          (run `npm run dev:web` alongside)

// This server can read files on this machine and run commands, so by default
// it listens on this machine only (sdd/part1-mvp/spec.md §7). Set the IP
// environment variable to serve other machines.
process.env.IP = process.env.IP || '127.0.0.1';
// 8084 unless PORT says otherwise (elpis itself would take 8080).
process.env.PORT = process.env.PORT || '8084';
process.env._ENV = process.env._ENV || (process.argv.includes('--dev') ? 'local' : 'production');

const { serverStart } = require('@fsiaonma/elpis');

const HOME_PAGE = '/view/dashboard/schema?proj_key=workspace&key=analyses';

serverStart({
  name: 'Elpis Context',
  homePage: HOME_PAGE,
  // The interface is English; elpis switches its built-in texts and the
  // Element Plus language pack with this option.
  locale: 'en',
}).then(() => {
  const port = process.env.PORT;
  console.log(`\nElpis Context is ready: http://${process.env.IP}:${port}${HOME_PAGE}\n`);
}).catch((error) => {
  console.error(error);
  process.exit(1);
});
