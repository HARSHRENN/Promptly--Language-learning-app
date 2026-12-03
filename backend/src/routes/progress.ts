import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { buildProgressSummary, recordStudyActivity } from '../services/progress.js';

const router = Router();

router.get('/summary', requireAuth, (req, res) => {
  const db = getDb();
  const summary = buildProgressSummary(db, req.user!.userId);
  res.json(summary);
});

const studySessionSchema = z.object({
  lessons: z.number().int().min(0).max(5).default(0),
  words: z.number().int().min(0).max(50).default(0),
  minutes: z.number().int().min(1).max(120).default(5),
});

router.post('/study-session', requireAuth, (req, res) => {
  const parsed = studySessionSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid study session payload' });
    return;
  }

  const db = getDb();
  const result = recordStudyActivity(db, req.user!.userId, { minutes: parsed.data.minutes, words: Math.min(1, parsed.data.words), lessons: 0 });
  const summary = buildProgressSummary(db, req.user!.userId);
  res.json({ ...result, summary });
});

export default router;
