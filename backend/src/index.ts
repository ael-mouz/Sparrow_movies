import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { migrate } from './db/migrate.js';
import { closePool, getPool } from './db/pool.js';
import { createMailer } from './mail/mailer.js';

const env = loadEnv();
const db = getPool(env.DATABASE_URL);
await migrate(db);

const { app, library, downloads, hub, setPort } = createApp({ env, db, mailer: createMailer(env) });
setPort(env.PORT);
library.start();
downloads.startCleanup();
const server = app.listen(env.PORT, () => {
  console.log(`API listening on :${env.PORT}`);
});
hub.attach(server);

function shutdown() {
  hub.close();
  library.stop();
  void downloads.stopAll();
  server.close(() => void closePool());
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
