import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { migrate } from './db/migrate.js';
import { closePool, getPool } from './db/pool.js';
import { smtpMailer } from './mail/mailer.js';

const env = loadEnv();
const db = getPool(env.DATABASE_URL);
await migrate(db);

const { app, library } = createApp({ env, db, mailer: smtpMailer(env) });
library.start();
const server = app.listen(env.PORT, () => {
  console.log(`API listening on :${env.PORT}`);
});

function shutdown() {
  library.stop();
  server.close(() => void closePool());
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
