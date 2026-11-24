import 'dotenv/config';
import { createApp } from './app';
import { loadConfig } from './config/env';
import { createPool } from './db/pool';

const config = loadConfig();
const pool = createPool(config.databaseUrl);
const app = createApp(pool, { config });

const server = app.listen(config.port, () => {
  console.log(`GlobalNews listening on http://localhost:${config.port} (${config.nodeEnv})`);
});

function shutdown(): void {
  server.close(() => {
    void pool.end().then(() => process.exit(0));
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
