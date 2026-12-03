import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { initDatabase, closeDatabase } from '../src/db/database.js';
import { validateEnvironment } from '../src/config.js';

test('libSQL retains committed data across connections and rolls back failed work', () => {
  const original = { ...process.env };
  const directory = mkdtempSync(path.join(tmpdir(), 'promptly-libsql-'));
  try {
    process.env.DATABASE_DRIVER = 'libsql';
    const file = path.join(directory, 'test.db');
    let db = initDatabase(file);
    db.exec('CREATE TABLE durability_test (value TEXT NOT NULL)');
    db.exec('BEGIN IMMEDIATE');
    db.prepare('INSERT INTO durability_test VALUES (?)').run('committed');
    db.exec('COMMIT');
    db.exec('BEGIN IMMEDIATE');
    db.prepare('INSERT INTO durability_test VALUES (?)').run('rolled back');
    db.exec('ROLLBACK');
    closeDatabase();
    db = initDatabase(file);
    assert.deepEqual(db.prepare('SELECT value FROM durability_test').all(), [{ value: 'committed' }]);
  } finally { closeDatabase(); process.env = original; rmSync(directory, { recursive: true, force: true }); }
});

test('production remote database requires a secure origin and a server-side token', () => {
  const original = { ...process.env };
  try {
    process.env.NODE_ENV = 'production';
    process.env.JWT_SECRET = 'test-only-secret-with-at-least-thirty-two-characters';
    process.env.CORS_ORIGINS = '';
    delete process.env.DATABASE_PATH;
    delete process.env.TURSO_AUTH_TOKEN;
    process.env.TURSO_DATABASE_URL = 'libsql://test-db.example';
    assert.throws(validateEnvironment, /TURSO_AUTH_TOKEN/);
    process.env.TURSO_AUTH_TOKEN = 'test-only-token';
    assert.doesNotThrow(validateEnvironment);
    for (const url of ['http://test-db.example', 'file:/tmp/test.db', 'libsql://name:secret@test-db.example', 'https://test-db.example/path']) {
      process.env.TURSO_DATABASE_URL = url;
      assert.throws(validateEnvironment, /secure database origin/);
    }
  } finally { process.env = original; }
});
