import express from 'express';
import cookieParser from 'cookie-parser';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config();

import { openDb } from './db.js';
import { createApiRouter } from './routes/api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);
const DB_PATH = process.env.DB_PATH || './data/trae_cost.db';

const db = openDb(DB_PATH);

const app = express();
app.use(express.json());
app.use(cookieParser());

// 静态前端(若 web/ 存在)—— 同源,无需 CORS
const webDir = path.join(__dirname, '..', 'web');
if (fs.existsSync(webDir)) {
  app.use(express.static(webDir));
}

// API 路由
app.use('/api', createApiRouter({ db }));

// SPA fallback:非 /api 路径回退到 index.html(若存在)
const indexFile = path.join(webDir, 'index.html');
if (fs.existsSync(indexFile)) {
  app.get(/^\/(?!api).*/, (req, res) => {
    res.sendFile(indexFile);
  });
}

app.listen(PORT, () => {
  console.log(`[cost_ctl] server listening on http://localhost:${PORT}`);
});

export { app, db };
