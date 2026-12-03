import 'dotenv/config';
import { createApp } from './app.js';
import { closeDatabase, initDatabase } from './db/database.js';
import { demoEnabled, validateEnvironment } from './config.js';
import { seedDemoUserIfNeeded, seedLessonsAndBadges } from './db/seed.js';

const PORT = Number(process.env.PORT || 4100);
validateEnvironment();

const db = initDatabase();
seedLessonsAndBadges(db);
if (demoEnabled()) seedDemoUserIfNeeded(db);

const app = createApp();
const server = app.listen(PORT, '0.0.0.0', () => {
  console.log(`Promptly backend API running on http://localhost:${PORT}`);
});
server.requestTimeout = 30_000;
server.headersTimeout = 35_000;
let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  const timeout = setTimeout(() => process.exit(1), 10_000).unref();
  server.close(() => { clearTimeout(timeout); closeDatabase(); process.exit(0); });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
