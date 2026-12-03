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
  if (!process.env.DATABASE_PATH || !path.isAbsolute(process.env.DATABASE_PATH)) {
    throw new Error('Production requires an absolute DATABASE_PATH on persistent storage.');
  }
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  if (origins.some((origin) => {
    try { const url = new URL(origin); return url.protocol !== 'https:' || url.origin !== origin; }
    catch { return true; }
  })) throw new Error('CORS_ORIGINS must contain HTTPS origins separated by commas.');
}
