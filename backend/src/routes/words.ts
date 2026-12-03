import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { evaluateAndUnlockBadges, recordStudyActivity } from '../services/progress.js';
import { getCourse } from '../services/course.js';

const router = Router();

const createWordSchema = z.object({
  sourceWord: z.string().min(1).max(120),
  translatedWord: z.string().min(1).max(120),
  phonetic: z.string().max(120).default(''),
  sourceLang: z.string().default('English'),
  targetLang: z.string().default('Spanish'),
  category: z.string().default('In the restaurant'),
  categoryIcon: z.string().default('restaurant'),
  exampleSentence: z.string().default(''),
});

const bulkWordsSchema = z.object({
  words: z.array(createWordSchema).min(1).max(50),
});

const reviewWordSchema = z.object({
  correct: z.boolean(),
});

function formatWord(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    sourceWord: String(row.source_word),
    translatedWord: String(row.translated_word),
    phonetic: String(row.phonetic),
    sourceLang: String(row.source_lang),
    targetLang: String(row.target_lang),
    category: String(row.category),
    categoryIcon: String(row.category_icon),
    exampleSentence: String(row.example_sentence),
    masteryStatus: String(row.mastery_status),
    masteryProgress: Number(row.mastery_progress),
    timesReviewed: Number(row.times_reviewed),
    timesCorrect: Number(row.times_correct),
    createdAt: String(row.created_at),
  };
}

router.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
  const status = typeof req.query.status === 'string' ? req.query.status.trim() : '';
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const course = getCourse(db, req.user!.userId);

  const rows = db
    .prepare('SELECT * FROM words WHERE user_id = ? AND source_lang = ? AND target_lang = ? ORDER BY id ASC')
    .all(req.user!.userId, course.target, course.native) as Array<Record<string, unknown>>;

  let words = rows.map(formatWord);
  const totalCount = words.length;

  if (search) {
    words = words.filter(
      (w) =>
        w.sourceWord.toLowerCase().includes(search) ||
        w.translatedWord.toLowerCase().includes(search) ||
        w.category.toLowerCase().includes(search)
    );
  }
  if (status && status !== 'all') {
    words = words.filter((w) => w.masteryStatus === status);
  }
  if (category && category !== 'all') {
    words = words.filter((w) => w.category === category);
  }

  // Group into collapsible categories just like Slide 3 ("In the restaurant (4)")
  const categoryMap = new Map<string, { name: string; icon: string; words: typeof words }>();
  for (const w of words) {
    const existing = categoryMap.get(w.category);
    if (existing) {
      existing.words.push(w);
    } else {
      categoryMap.set(w.category, { name: w.category, icon: w.categoryIcon, words: [w] });
    }
  }

  res.json({
    totalCount,
    filteredCount: words.length,
    categories: Array.from(categoryMap.values()),
    words,
  });
});

router.post('/', requireAuth, (req, res) => {
  const parsed = createWordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid word payload', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const w = parsed.data;
  const result = db
    .prepare(`
      INSERT INTO words (user_id, source_word, translated_word, phonetic, source_lang, target_lang, category, category_icon, example_sentence)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `)
    .run(
      req.user!.userId,
      w.sourceWord.trim(),
      w.translatedWord.trim(),
      w.phonetic,
      w.sourceLang,
      w.targetLang,
      w.category,
      w.categoryIcon,
      w.exampleSentence
    );

  const row = db.prepare('SELECT * FROM words WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<string, unknown>;
  const unlockedBadgeIds = evaluateAndUnlockBadges(db, req.user!.userId);
  res.status(201).json({ word: formatWord(row), unlockedBadgeIds });
});

router.post('/bulk', requireAuth, (req, res) => {
  const parsed = bulkWordsSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid bulk words payload', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const existingCheck = db.prepare('SELECT id FROM words WHERE user_id = ? AND lower(source_word) = lower(?) AND lower(target_lang) = lower(?)');
  const insertStmt = db.prepare(`
    INSERT INTO words (user_id, source_word, translated_word, phonetic, source_lang, target_lang, category, category_icon, example_sentence)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const added: ReturnType<typeof formatWord>[] = [];
  let skipped = 0;

  for (const w of parsed.data.words) {
    const dup = existingCheck.get(req.user!.userId, w.sourceWord.trim(), w.targetLang);
    if (dup) {
      skipped += 1;
      continue;
    }
    const result = insertStmt.run(
      req.user!.userId,
      w.sourceWord.trim(),
      w.translatedWord.trim(),
      w.phonetic,
      w.sourceLang,
      w.targetLang,
      w.category,
      w.categoryIcon,
      w.exampleSentence
    );
    const row = db.prepare('SELECT * FROM words WHERE id = ?').get(Number(result.lastInsertRowid)) as Record<string, unknown>;
    added.push(formatWord(row));
  }

  const activity = recordStudyActivity(db, req.user!.userId, { words: added.length, minutes: added.length > 0 ? 2 : 0 });
  res.status(201).json({ addedCount: added.length, skippedCount: skipped, words: added, activity });
});

router.post('/:id/review', requireAuth, (req, res) => {
  const parsed = reviewWordSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid review payload' });
    return;
  }

  const db = getDb();
  const row = db
    .prepare('SELECT * FROM words WHERE id = ? AND user_id = ?')
    .get(Number(req.params.id), req.user!.userId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Word not found' });
    return;
  }

  const currentProgress = Number(row.mastery_progress);
  const nextProgress = parsed.data.correct ? Math.min(100, currentProgress + 35) : Math.max(15, currentProgress - 15);
  const nextStatus = nextProgress >= 100 ? 'mastered' : nextProgress > 0 ? 'learning' : 'new';

  db.prepare(`
    UPDATE words
    SET mastery_progress = ?, mastery_status = ?, times_reviewed = times_reviewed + 1, times_correct = times_correct + ?
    WHERE id = ?
  `).run(nextProgress, nextStatus, parsed.data.correct ? 1 : 0, Number(req.params.id));

  const updated = db.prepare('SELECT * FROM words WHERE id = ?').get(Number(req.params.id)) as Record<string, unknown>;
  recordStudyActivity(db, req.user!.userId, { words: 1, minutes: 1 });
  res.json({ word: formatWord(updated) });
});

router.delete('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const result = db.prepare('DELETE FROM words WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.userId);
  if (result.changes === 0) {
    res.status(404).json({ error: 'Word not found' });
    return;
  }
  res.json({ deleted: true });
});

export default router;
