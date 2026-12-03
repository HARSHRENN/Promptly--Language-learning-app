import express from 'express';
import path from 'node:path';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import { randomUUID } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { isProduction, validateEnvironment } from './config.js';
import { getDb } from './db/database.js';
import authRoutes from './routes/auth.js';
import lessonsRoutes from './routes/lessons.js';
import wordsRoutes from './routes/words.js';
import quizzesRoutes from './routes/quizzes.js';
import scannerRoutes from './routes/scanner.js';
import progressRoutes from './routes/progress.js';
import notificationsRoutes from './routes/notifications.js';

export function createApp({ webRoot }: { webRoot?: string } = {}) {
  validateEnvironment();
  const app = express();
  app.disable('x-powered-by');
  const proxyHops = Number(process.env.TRUST_PROXY_HOPS ?? 0);
  if (Number.isInteger(proxyHops) && proxyHops > 0) app.set('trust proxy', proxyHops);
  app.use((_req, res, next) => {
    res.setHeader('X-Request-Id', randomUUID());
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  app.use(helmet({ crossOriginResourcePolicy: false }));
  const origins = (process.env.CORS_ORIGINS ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  app.use(cors({ origin: (origin, callback) => callback(null, !origin || (!isProduction() && origins.length === 0) || origins.includes(origin)) }));
  app.use('/api', rateLimit({ windowMs: 60_000, limit: 180, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many requests. Please try again shortly.' } }));
  const authLimiter = rateLimit({ windowMs: 15 * 60_000, limit: 15, skipSuccessfulRequests: true, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many sign-in attempts. Try again in 15 minutes.' } });
  app.use(['/api/auth/login', '/api/auth/register', '/api/auth/demo'], authLimiter);
  app.use('/api/scanner/scan', rateLimit({ windowMs: 60_000, limit: 12, standardHeaders: 'draft-8', legacyHeaders: false, message: { error: 'Too many scans. Please wait a minute before trying again.' } }));
  app.use(express.json({ limit: '5mb' }));
  if (process.env.NODE_ENV !== 'test') {
    app.use(morgan(isProduction() ? ':method :url :status :response-time ms' : 'dev'));
  }

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'promptly-backend', timestamp: new Date().toISOString() });
  });
  app.get('/ready', (_req, res) => {
    try { getDb().prepare('SELECT 1').get(); res.json({ status: 'ready' }); }
    catch { res.status(503).json({ error: 'Database unavailable' }); }
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/lessons', lessonsRoutes);
  app.use('/api/words', wordsRoutes);
  app.use('/api/quizzes', quizzesRoutes);
  app.use('/api/scanner', scannerRoutes);
  app.use('/api/progress', progressRoutes);
  app.use('/api/notifications', notificationsRoutes);

  // Serve only an explicit compiled web export, never source or runtime data.
  if (webRoot) {
    const root = path.resolve(webRoot);
    app.use(express.static(root, { dotfiles: 'deny', index: 'index.html' }));
    app.get('/{*path}', (req, res, next) => {
      if (req.path.startsWith('/api/') || !req.accepts('html') || path.extname(req.path)) { next(); return; }
      res.sendFile(path.join(root, 'index.html'));
    });
  }

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found' });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const error = err as { status?: number; type?: string; code?: string };
    if (error.type === 'entity.parse.failed') { res.status(400).json({ error: 'Invalid JSON payload' }); return; }
    if (error.status === 413 || error.code === 'LIMIT_FILE_SIZE') { res.status(413).json({ error: 'Request is too large' }); return; }
    console.error('Request failed', res.getHeader('X-Request-Id'), err instanceof Error ? err.message : 'Unknown error');
    res.status(500).json({ error: 'An unexpected error occurred', requestId: res.getHeader('X-Request-Id') });
  });

  return app;
}
