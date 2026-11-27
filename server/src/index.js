import fs from 'node:fs';
import { createApp } from './app.js';
import { openDb, DB_PATH } from './db.js';
import { seed } from './seed.js';

const db = fs.existsSync(DB_PATH) ? openDb() : seed();
const port = Number(process.env.PORT) || 4000;
createApp(db).listen(port, () => console.log(`FuelMitra API on http://localhost:${port}`));
