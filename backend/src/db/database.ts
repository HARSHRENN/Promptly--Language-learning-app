import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import LibsqlDatabase from 'libsql';
import type { AppDatabase } from './types.js';
import fs from 'node:fs';
import path from 'node:path';

let dbInstance: AppDatabase | null = null;

export function initDatabase(dbPath?: string): AppDatabase {
  const remoteUrl = dbPath === undefined ? process.env.TURSO_DATABASE_URL : undefined;
  const useLibsql = Boolean(remoteUrl) || process.env.DATABASE_DRIVER === 'libsql';
  const targetPath = (dbPath ?? process.env.DATABASE_PATH) || path.resolve(process.cwd(), 'data/promptly.db');

  if (!remoteUrl && targetPath !== ':memory:') {
    const dir = path.dirname(targetPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  // Remote mode writes directly to Turso. Never fall back to an ephemeral local file.
  const remoteOptions = { authToken: process.env.TURSO_AUTH_TOKEN, timeout: 10 };
  const libsql = useLibsql ? new LibsqlDatabase(remoteUrl ?? targetPath, remoteOptions) : null;
  const db: AppDatabase = libsql ? {
    prepare: (sql) => libsql.prepare<SQLInputValue[]>(sql),
    exec: (sql) => { libsql.exec(sql); },
    close: () => { libsql.close(); },
  } : new DatabaseSync(targetPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (!remoteUrl) db.exec('PRAGMA busy_timeout = 5000;');
  if (!remoteUrl && targetPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      avatar_key TEXT NOT NULL DEFAULT 'avatar',
      native_language TEXT NOT NULL DEFAULT 'English',
      target_language TEXT NOT NULL DEFAULT 'Spanish',
      current_city TEXT NOT NULL DEFAULT 'London',
      daily_lesson_goal INTEGER NOT NULL DEFAULT 2,
      daily_word_goal INTEGER NOT NULL DEFAULT 20,
      context_notifications_enabled INTEGER NOT NULL DEFAULT 1,
      speech_rate REAL NOT NULL DEFAULT 0.92,
      streak_days INTEGER NOT NULL DEFAULT 2,
      longest_streak INTEGER NOT NULL DEFAULT 5,
      last_study_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS lessons (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      location_city TEXT NOT NULL,
      location_tag TEXT NOT NULL,
      context_type TEXT NOT NULL,
      image_key TEXT NOT NULL,
      hero_image_key TEXT NOT NULL,
      category TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'Travel',
      estimated_minutes INTEGER NOT NULL DEFAULT 5,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS lesson_steps (
      id TEXT PRIMARY KEY,
      lesson_id TEXT NOT NULL,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      sort_order INTEGER NOT NULL,
      content_json TEXT NOT NULL,
      FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_lesson_steps (
      user_id INTEGER NOT NULL,
      lesson_id TEXT NOT NULL,
      step_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      score INTEGER DEFAULT 0,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, step_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (lesson_id) REFERENCES lessons(id) ON DELETE CASCADE,
      FOREIGN KEY (step_id) REFERENCES lesson_steps(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS words (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      source_word TEXT NOT NULL,
      translated_word TEXT NOT NULL,
      phonetic TEXT NOT NULL DEFAULT '',
      source_lang TEXT NOT NULL DEFAULT 'English',
      target_lang TEXT NOT NULL DEFAULT 'Spanish',
      category TEXT NOT NULL DEFAULT 'In the restaurant',
      category_icon TEXT NOT NULL DEFAULT 'restaurant',
      example_sentence TEXT NOT NULL DEFAULT '',
      mastery_status TEXT NOT NULL DEFAULT 'new',
      mastery_progress INTEGER NOT NULL DEFAULT 0,
      times_reviewed INTEGER NOT NULL DEFAULT 0,
      times_correct INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS study_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      study_date TEXT NOT NULL,
      lessons_completed INTEGER NOT NULL DEFAULT 0,
      words_practiced INTEGER NOT NULL DEFAULT 0,
      minutes_studied INTEGER NOT NULL DEFAULT 0,
      UNIQUE(user_id, study_date),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS badges (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      icon TEXT NOT NULL,
      color TEXT NOT NULL,
      requirement_type TEXT NOT NULL,
      requirement_value INTEGER NOT NULL,
      requirement_text TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS user_badges (
      user_id INTEGER NOT NULL,
      badge_id TEXT NOT NULL,
      unlocked_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (user_id, badge_id),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (badge_id) REFERENCES badges(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      subtitle TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      location_tag TEXT NOT NULL,
      context_type TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS scan_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      source_lang TEXT NOT NULL,
      target_lang TEXT NOT NULL,
      detected_text TEXT NOT NULL,
      translated_text TEXT NOT NULL,
      feedback TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS auth_sessions_user ON auth_sessions(user_id);
    CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions(expires_at);

    CREATE TABLE IF NOT EXISTS quiz_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      course_key TEXT NOT NULL DEFAULT '',
      questions_json TEXT NOT NULL,
      answers_json TEXT NOT NULL DEFAULT '{}',
      result_json TEXT,
      created_at INTEGER NOT NULL,
      expires_at INTEGER NOT NULL
    );
    CREATE INDEX IF NOT EXISTS quiz_sessions_user ON quiz_sessions(user_id);
    CREATE TABLE IF NOT EXISTS user_learning_stats (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      total_xp INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS course_step_progress (
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      native_language TEXT NOT NULL,
      target_language TEXT NOT NULL,
      lesson_id TEXT NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
      step_id TEXT NOT NULL REFERENCES lesson_steps(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending',
      score INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY(user_id, native_language, target_language, step_id)
    );
    CREATE TABLE IF NOT EXISTS learner_onboarding (
      user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      age_group TEXT NOT NULL,
      age INTEGER CHECK(age BETWEEN 1 AND 120),
      learning_reason TEXT NOT NULL,
      experience TEXT NOT NULL,
      tour_step INTEGER NOT NULL DEFAULT 0,
      completed_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS words_user ON words(user_id);
    CREATE INDEX IF NOT EXISTS notifications_user ON notifications(user_id);
  `);

  const profileColumns = db.prepare('PRAGMA table_info(learner_onboarding)').all() as { name: string }[];
  if (!profileColumns.some((column) => column.name === 'age')) db.exec('ALTER TABLE learner_onboarding ADD COLUMN age INTEGER CHECK(age BETWEEN 1 AND 120)');
  const quizColumns = db.prepare('PRAGMA table_info(quiz_sessions)').all() as { name: string }[];
  if (!quizColumns.some((column) => column.name === 'course_key')) db.exec("ALTER TABLE quiz_sessions ADD COLUMN course_key TEXT NOT NULL DEFAULT ''");
  dbInstance = db;
  return db;
}

export function getDb(): AppDatabase {
  if (!dbInstance) {
    return initDatabase();
  }
  return dbInstance;
}

export function closeDatabase(): void {
  if (dbInstance) {
    dbInstance.close();
    dbInstance = null;
  }
}
