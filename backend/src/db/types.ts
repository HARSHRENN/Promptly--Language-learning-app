import type { SQLInputValue } from 'node:sqlite';

// The subset shared by Node SQLite and the remote libSQL driver.
export interface AppDatabase {
  exec(sql: string): void;
  close(): void;
  prepare(sql: string): {
    get(...values: SQLInputValue[]): unknown;
    all(...values: SQLInputValue[]): unknown[];
    run(...values: SQLInputValue[]): { changes: number | bigint; lastInsertRowid: number | bigint };
  };
}
