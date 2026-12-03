import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { recordStudyActivity } from '../services/progress.js';
import { getCourse, localizeContent } from '../services/course.js';

const router = Router();

function computeLessonProgress(steps: Array<{ status: string }>): number {
  return steps.length ? Math.round(steps.filter((step) => step.status === 'completed').length / steps.length * 100) : 0;
}

function hydrateLesson(lessonRow: Record<string, unknown>, userId: number) {
  const db = getDb();
  const course = getCourse(db, userId);
  const stepRows = db
    .prepare(`
      SELECT ls.id, ls.lesson_id, ls.type, ls.title, ls.sort_order, ls.content_json,
             COALESCE(uls.status, 'pending') as status
      FROM lesson_steps ls
      LEFT JOIN course_step_progress uls ON uls.step_id = ls.id AND uls.user_id = ? AND uls.native_language = ? AND uls.target_language = ?
      WHERE ls.lesson_id = ?
      ORDER BY ls.sort_order ASC
    `)
    .all(userId, course.native, course.target, String(lessonRow.id)) as Array<Record<string, unknown>>;

  const steps = stepRows.map((s) => ({
    id: String(s.id),
    lessonId: String(s.lesson_id),
    type: String(s.type),
    title: String(s.title),
    sortOrder: Number(s.sort_order),
    status: String(s.status),
    content: localizeContent(JSON.parse(String(s.content_json)), course.native, course.target),
  }));

  return {
    id: String(lessonRow.id),
    slug: String(lessonRow.slug),
    title: String(lessonRow.title),
    subtitle: String(lessonRow.subtitle),
    locationCity: String(lessonRow.location_city),
    locationTag: String(lessonRow.location_tag),
    contextType: String(lessonRow.context_type),
    imageKey: String(lessonRow.image_key),
    heroImageKey: String(lessonRow.hero_image_key),
    category: String(lessonRow.category),
    level: String(lessonRow.level),
    estimatedMinutes: Number(lessonRow.estimated_minutes),
    progressPercent: computeLessonProgress(steps),
    steps,
  };
}

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const city = typeof req.query.city === 'string' ? req.query.city.trim() : '';
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const level = typeof req.query.level === 'string' ? req.query.level.trim() : '';

  const rows = db.prepare('SELECT * FROM lessons ORDER BY sort_order ASC').all() as Array<Record<string, unknown>>;
  let lessons = rows.map((r) => hydrateLesson(r, req.user!.userId));

  if (city && city !== 'All') {
    const cityMatches = lessons.filter((l) => l.locationCity.toLowerCase() === city.toLowerCase());
    lessons = cityMatches;
  }
  if (search) {
    lessons = lessons.filter(
      (l) =>
        l.title.toLowerCase().includes(search) ||
        l.subtitle.toLowerCase().includes(search) ||
        l.locationTag.toLowerCase().includes(search) ||
        l.category.toLowerCase().includes(search)
    );
  }
  if (level && level !== 'All') {
    lessons = lessons.filter((l) => l.level.toLowerCase() === level.toLowerCase());
  }

  const cities = ['London', 'Paris', 'Madrid', 'All'];
  res.json({ lessons, cities });
});

router.get('/context-prompt', requireAuth, (req, res) => {
  const context = typeof req.query.context === 'string' ? req.query.context : 'restaurant';
  const prompts: Record<string, { title: string; subtitle: string; lessonId: string; ctaLabel: string; contextType: string }> = {
    restaurant: {
      title: "At a restaurant? It's time to practice a little!",
      subtitle: "Here's a quick set of phrases to practice now.",
      lessonId: 'lesson-restaurant',
      ctaLabel: "Let's train",
      contextType: 'restaurant',
    },
    airport: {
      title: "At the airport? It's time to practice a little!",
      subtitle: "Here's a quick set of phrases to practice now.",
      lessonId: 'lesson-airport',
      ctaLabel: "Let's train",
      contextType: 'airport',
    },
    grocery: {
      title: "Grocery shopping? It's time to practice a little!",
      subtitle: 'Quick checkout and fresh produce phrases ready for you.',
      lessonId: 'lesson-grocery',
      ctaLabel: "Let's train",
      contextType: 'grocery',
    },
  };

  res.json({ prompt: prompts[context] ?? prompts.restaurant });
});

router.get('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const lessonParam = String(req.params.id);
  const row = db
    .prepare('SELECT * FROM lessons WHERE id = ? OR slug = ?')
    .get(lessonParam, lessonParam) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Lesson not found' });
    return;
  }

  res.json({ lesson: hydrateLesson(row, req.user!.userId) });
});

const completeStepSchema = z.object({
  status: z.enum(['completed', 'in_progress', 'pending']).default('completed'),
  score: z.number().int().min(0).max(100).default(100),
  minutesSpent: z.number().int().min(1).max(60).default(4),
});

router.post('/:lessonId/steps/:stepId/complete', requireAuth, (req, res) => {
  const parsed = completeStepSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid step completion payload' });
    return;
  }

  const db = getDb();
  const lessonId = String(req.params.lessonId);
  const stepId = String(req.params.stepId);
  const lessonRow = db.prepare('SELECT * FROM lessons WHERE id = ?').get(lessonId) as Record<string, unknown> | undefined;
  if (!lessonRow) {
    res.status(404).json({ error: 'Lesson not found' });
    return;
  }

  const stepRow = db
    .prepare('SELECT * FROM lesson_steps WHERE id = ? AND lesson_id = ?')
    .get(stepId, lessonId) as Record<string, unknown> | undefined;
  if (!stepRow) {
    res.status(404).json({ error: 'Lesson step not found' });
    return;
  }

  const course = getCourse(db, req.user!.userId);
  const before = hydrateLesson(lessonRow, req.user!.userId);
  const stepIndex = before.steps.findIndex((step) => step.id === stepId);
  if (before.steps.slice(0, stepIndex).some((step) => step.status !== 'completed')) {
    res.status(409).json({ error: 'Complete the previous steps first.' }); return;
  }
  if (before.steps[stepIndex].status === 'completed') {
    res.json({ lesson: before, alreadyCompleted: true }); return;
  }
  if (parsed.data.status !== 'completed') { res.status(400).json({ error: 'Use this endpoint to complete a step.' }); return; }
  if (stepRow.type === 'practice') {
    const category = JSON.parse(String(stepRow.content_json)).quizCategory;
    const passed = db.prepare('SELECT result_json FROM quiz_sessions WHERE user_id = ? AND category = ? AND course_key = ? AND result_json IS NOT NULL')
      .all(req.user!.userId, category, `${course.native}:${course.target}`) as { result_json: string }[];
    if (!passed.some((quiz) => JSON.parse(quiz.result_json).accuracy >= 60)) {
      res.status(409).json({ error: 'Finish a practice quiz with at least 60% accuracy first.' }); return;
    }
  }
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`INSERT INTO course_step_progress (user_id, native_language, target_language, lesson_id, step_id, status, score)
      VALUES (?, ?, ?, ?, ?, 'completed', ?)
      ON CONFLICT(user_id, native_language, target_language, step_id) DO UPDATE SET status = 'completed', score = excluded.score`)
      .run(req.user!.userId, course.native, course.target, lessonId, stepId, parsed.data.score);
    const hydrated = hydrateLesson(lessonRow, req.user!.userId);
    const activity = recordStudyActivity(db, req.user!.userId, {
      lessons: before.progressPercent < 100 && hydrated.progressPercent === 100 ? 1 : 0,
      words: 0,
      minutes: parsed.data.minutesSpent,
    });
    db.exec('COMMIT');
    res.json({ lesson: hydrated, activity });
  } catch (error) { db.exec('ROLLBACK'); throw error; }

});

export default router;
