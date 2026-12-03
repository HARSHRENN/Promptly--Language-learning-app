import { Router } from 'express';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user!.userId) as Array<Record<string, unknown>>;

  const notifications = rows.map((r) => ({
    id: String(r.id),
    title: String(r.title),
    subtitle: String(r.subtitle),
    lessonId: String(r.lesson_id),
    locationTag: String(r.location_tag),
    contextType: String(r.context_type),
    isRead: Boolean(r.is_read),
    createdAt: String(r.created_at),
  }));

  res.json({
    unreadCount: notifications.filter((n) => !n.isRead).length,
    notifications,
  });
});

router.post('/:id/read', requireAuth, (req, res) => {
  const db = getDb();
  db.prepare('UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(String(req.params.id), req.user!.userId);
  res.json({ ok: true });
});

export default router;
