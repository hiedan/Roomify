// Isolated E2E backend: validated Supabase test project, coordinated with Jest.
const { pool } = require('./testDatabase.cjs');
const setup = require('../../backend/tests/globalSetup');
const teardown = require('../../backend/tests/globalTeardown');
const { createApp } = require('../../backend/src/app');
// UC-19 4a: an Overpass outage cannot be produced on demand, so this latitude simulates one.
const realFetch = global.fetch;
global.fetch = (url, options) => String(url).includes('.supabase.co/storage/') ? Promise.resolve({ ok: true })
  : String(url).includes('overpass-api.de') && String(options?.body).includes('10.999999')
  ? Promise.reject(new Error('Simulated Overpass outage')) : realFetch(url, options);
setup().then(() => {
  const server = createApp().listen(4310, '127.0.0.1');
  const stop = () => server.close(() => pool.end().then(teardown).then(() => process.exit(0)));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}).catch(async () => {
  console.error('Isolated browser-test backend setup failed');
  await pool.end();
  await teardown();
  process.exitCode = 1;
});
