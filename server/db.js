import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

// 初始化 SQLite 数据库。dbPath 为空时使用内存库(供 selfcheck 使用)。
export function openDb(dbPath) {
  if (dbPath && dbPath !== ':memory:') {
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  }
  const db = new Database(dbPath || ':memory:');
  db.pragma('journal_mode = WAL');
  db.pragma('foreign_keys = ON');
  migrate(db);
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS departments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active',
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      deleted_at INTEGER
    );
    CREATE TABLE IF NOT EXISTS department_members (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      department_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      user_id_str TEXT,
      user_name TEXT,
      created_at INTEGER NOT NULL,
      deleted_at INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_members_dept ON department_members(department_id);
    CREATE INDEX IF NOT EXISTS idx_members_email ON department_members(email);
    CREATE INDEX IF NOT EXISTS idx_members_uid ON department_members(user_id_str);
  `);
}
