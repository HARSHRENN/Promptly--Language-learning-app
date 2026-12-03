import path from 'node:path';

export function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function demoEnabled(): boolean {
  return !isProduction() && process.env.ENABLE_DEMO !== 'false';
}

export function validateEnvironment(): void {
  if (!isProduction()) return;
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
    throw new Error('Production requires JWT_SECRET with at least 32 characters.');
  }
  if (process.env.TURSO_DATABASE_URL) {
    let remote: URL;
    try { remote = new URL(process.env.TURSO_DATABASE_URL); }
    catch { throw new Error('TURSO_DATABASE_URL must be a secure database origin.'); }
    if (!remote.hostname || !['libsql:', 'https:'].includes(remote.protocol) || remote.username || remote.password || (remote.pathname !== '' && remote.pathname !== '/') || remote.search || remote.hash) {
      throw new Error('TURSO_DATABASE_URL must be a secure database origin.');
    }
    if (!process.env.TURSO_AUTH_TOKEN?.trim()) throw new Error('TURSO_AUTH_TOKEN is required for the remote database.');
  } else if (!process.env.DATABASE_PATH || !path.isAbsolute(process.env.DATABASE_PATH)) {
    throw new Error('Production requires an absolute DATABASE_PATH on persistent storage.');
  }
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origins.some((origin) => {
    try { const url = new URL(origin); return url.protocol !== 'https:' || url.origin !== origin; }
    catch { return true; }
  })) throw new Error('CORS_ORIGINS must contain HTTPS origins separated by commas.');
}
