import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { seedDemoUserIfNeeded } from '../db/seed.js';
import { requireAuth, signToken } from '../middleware/auth.js';
import { demoEnabled } from '../config.js';
import { LANGUAGES, seedCourseVocabulary } from '../services/course.js';

const router = Router();

const registerSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(10).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes'),
  name: z.string().trim().min(1).max(80),
  nativeLanguage: z.enum(LANGUAGES).default('Hindi'),
  targetLanguage: z.enum(LANGUAGES).default('English'),
  currentCity: z.string().default('London'),
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(200),
});

const preferencesSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  nativeLanguage: z.enum(LANGUAGES).optional(),
  targetLanguage: z.enum(LANGUAGES).optional(),
  currentCity: z.string().min(2).max(60).optional(),
  dailyLessonGoal: z.number().int().min(1).max(10).optional(),
  dailyWordGoal: z.number().int().min(5).max(100).optional(),
  contextNotificationsEnabled: z.boolean().optional(),
  speechRate: z.number().min(0.5).max(1.5).optional(),
});

function formatUser(row: Record<string, unknown>) {
  const profile = getDb().prepare('SELECT * FROM learner_onboarding WHERE user_id = ?').get(Number(row.id)) as Record<string, unknown> | undefined;
  return {
    onboarding: profile ? { age: profile.age ?? null, ageGroup: profile.age_group, learningReason: profile.learning_reason, experience: profile.experience, tourStep: profile.tour_step } : null,
    id: row.id,
    email: row.email,
    name: row.name,
    avatarKey: row.avatar_key,
    nativeLanguage: row.native_language,
    targetLanguage: row.target_language,
    currentCity: row.current_city,
    dailyLessonGoal: row.daily_lesson_goal,
    dailyWordGoal: row.daily_word_goal,
    contextNotificationsEnabled: Boolean(row.context_notifications_enabled),
    speechRate: row.speech_rate,
    streakDays: row.streak_days,
    longestStreak: row.longest_streak,
    lastStudyDate: row.last_study_date,
    createdAt: row.created_at,
  };
}

const onboardingSchema = z.object({
  ageGroup: z.enum(['under_13', '13_17', '18_plus']),
  age: z.number().int().min(1).max(120).optional(),
  learningReason: z.enum(['fun', 'school', 'travel', 'work', 'friends']),
  experience: z.enum(['new', 'some']),
  dailyLessonGoal: z.number().int().min(1).max(3),
}).strict();
router.post('/onboarding', requireAuth, (req, res) => {
  const parsed = onboardingSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Choose your age, a goal, and your experience level.' }); return; }
  const p = parsed.data;
  const ageGroup = p.age === undefined ? p.ageGroup : p.age < 13 ? 'under_13' : p.age < 18 ? '13_17' : '18_plus';
  const db = getDb();
  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare(`INSERT INTO learner_onboarding (user_id, age_group, age, learning_reason, experience) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(user_id) DO UPDATE SET age_group = CASE WHEN excluded.age IS NULL AND learner_onboarding.age IS NOT NULL THEN learner_onboarding.age_group ELSE excluded.age_group END, age = COALESCE(excluded.age, learner_onboarding.age), learning_reason = excluded.learning_reason, experience = excluded.experience`)
      .run(req.user!.userId, ageGroup, p.age ?? null, p.learningReason, p.experience);
    db.prepare('UPDATE users SET daily_lesson_goal = ?, daily_word_goal = ? WHERE id = ?').run(p.dailyLessonGoal, p.dailyLessonGoal * 10, req.user!.userId);
    db.exec('COMMIT');
  } catch (error) { db.exec('ROLLBACK'); throw error; }
  res.json({ user: formatUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as Record<string, unknown>) });
});
router.patch('/age', requireAuth, (req, res) => {
  const parsed = z.object({ age: z.number().int().min(1).max(120) }).strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Choose an age from 1 to 120.' }); return; }
  const age = parsed.data.age;
  const db = getDb();
  const result = db.prepare('UPDATE learner_onboarding SET age = ?, age_group = ? WHERE user_id = ?').run(age, age < 13 ? 'under_13' : age < 18 ? '13_17' : '18_plus', req.user!.userId);
  if (!result.changes) { res.status(409).json({ error: 'Finish player setup first.' }); return; }
  res.json({ user: formatUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as Record<string, unknown>) });
});
router.post('/tour', requireAuth, (req, res) => {
  const parsed = z.object({ step: z.number().int().min(0).max(6), replay: z.boolean().optional() }).strict().safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid guide step.' }); return; }
  const db = getDb();
  const profile = db.prepare('SELECT tour_step FROM learner_onboarding WHERE user_id = ?').get(req.user!.userId) as { tour_step: number } | undefined;
  if (!profile) { res.status(409).json({ error: 'Finish your player setup first.' }); return; }
  const step = parsed.data.step;
  if (parsed.data.replay ? step !== 0 : step < profile.tour_step || step > profile.tour_step + 1) { res.status(409).json({ error: 'Follow the current guide step first.' }); return; }
  db.prepare('UPDATE learner_onboarding SET tour_step = ? WHERE user_id = ?').run(step, req.user!.userId);
  res.json({ user: formatUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as Record<string, unknown>) });
});

router.post('/demo', (_req, res) => {
  if (!demoEnabled()) { res.status(404).json({ error: 'Endpoint not found' }); return; }
  const db = getDb();
  const userId = seedDemoUserIfNeeded(db);
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  const token = signToken({ userId: Number(row.id), email: String(row.email) });
  res.json({ token, user: formatUser(row) });
});

router.post('/register', async (req, res) => {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid registration data', details: parsed.error.flatten() });
    return;
  }

  const { email, password, name, nativeLanguage, targetLanguage, currentCity } = parsed.data;
  if (nativeLanguage === targetLanguage) {
    res.status(400).json({ error: 'Choose a learning language different from the language you speak.' }); return;
  }
  const db = getDb();
  const normalizedEmail = email.toLowerCase().trim();
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists' });
    return;
  }

  const hash = await bcrypt.hash(password, 12);
  // Check again after hashing because another registration can finish while awaiting.
  if (db.prepare('SELECT id FROM users WHERE email = ?').get(normalizedEmail)) {
    res.status(409).json({ error: 'An account with this email already exists' }); return;
  }
  const result = db
    .prepare(
      `INSERT INTO users (email, password_hash, name, native_language, target_language, current_city, streak_days, longest_streak)
       VALUES (?, ?, ?, ?, ?, ?, 0, 0)`
    )
    .run(normalizedEmail, hash, name.trim(), nativeLanguage, targetLanguage, currentCity);

  const userId = Number(result.lastInsertRowid);
  seedCourseVocabulary(db, userId, nativeLanguage, targetLanguage);

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  const token = signToken({ userId, email: normalizedEmail });
  res.status(201).json({ token, user: formatUser(row) });
});

router.post('/login', async (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid credentials payload' });
    return;
  }

  const db = getDb();
  const normalizedEmail = parsed.data.email.toLowerCase().trim();
  const row = db.prepare('SELECT * FROM users WHERE email = ?').get(normalizedEmail) as Record<string, unknown> | undefined;

  const valid = row ? await bcrypt.compare(parsed.data.password, String(row.password_hash)) : await bcrypt.compare(parsed.data.password, '$2b$12$R9h/cIPz0gi.URNNX3kh2OPST9/PgBkqquzi.Ss7KIUgO2t0jWMUW');
  if (!row || !valid || (!demoEnabled() && normalizedEmail === 'alex@promptly.app')) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const token = signToken({ userId: Number(row.id), email: String(row.email) });
  res.json({ token, user: formatUser(row) });
});

router.get('/me', requireAuth, (req, res) => {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'User not found' });
    return;
  }
  res.json({ user: formatUser(row) });
});

router.patch('/preferences', requireAuth, (req, res) => {
  const parsed = preferencesSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid preferences update', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const p = parsed.data;
  const current = db.prepare('SELECT native_language, target_language FROM users WHERE id = ?').get(req.user!.userId) as { native_language: string; target_language: string };
  const native = p.nativeLanguage ?? current.native_language;
  const target = p.targetLanguage ?? current.target_language;
  if (native === target) { res.status(400).json({ error: 'Choose two different languages.' }); return; }
  const updates: string[] = [];
  const params: (string | number)[] = [];

  if (p.name !== undefined) { updates.push('name = ?'); params.push(p.name); }
  if (p.nativeLanguage !== undefined) { updates.push('native_language = ?'); params.push(p.nativeLanguage); }
  if (p.targetLanguage !== undefined) { updates.push('target_language = ?'); params.push(p.targetLanguage); }
  if (p.currentCity !== undefined) { updates.push('current_city = ?'); params.push(p.currentCity); }
  if (p.dailyLessonGoal !== undefined) { updates.push('daily_lesson_goal = ?'); params.push(p.dailyLessonGoal); }
  if (p.dailyWordGoal !== undefined) { updates.push('daily_word_goal = ?'); params.push(p.dailyWordGoal); }
  if (p.contextNotificationsEnabled !== undefined) {
    updates.push('context_notifications_enabled = ?');
    params.push(p.contextNotificationsEnabled ? 1 : 0);
  }
  if (p.speechRate !== undefined) { updates.push('speech_rate = ?'); params.push(p.speechRate); }

  if (updates.length > 0) {
    params.push(req.user!.userId);
    db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);
    seedCourseVocabulary(db, req.user!.userId, native, target);
  }

  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(req.user!.userId) as Record<string, unknown>;
  res.json({ user: formatUser(row) });
});

router.post('/logout', requireAuth, (req, res) => {
  getDb().prepare('DELETE FROM auth_sessions WHERE id = ?').run(req.user!.sessionId);
  res.json({ signedOut: true });
});

router.get('/export', requireAuth, (req, res) => {
  const db = getDb();
  const userId = req.user!.userId;
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown>;
  const data: Record<string, unknown> = { exportedAt: new Date().toISOString(), user: formatUser(row) };
  for (const table of ['words', 'user_lesson_steps', 'course_step_progress', 'study_logs', 'user_badges', 'scan_history', 'notifications', 'user_learning_stats']) {
    data[table] = db.prepare(`SELECT * FROM ${table} WHERE user_id = ?`).all(userId);
  }
  res.setHeader('Content-Disposition', 'attachment; filename="promptly-data.json"');
  res.json(data);
});

router.delete('/account', requireAuth, async (req, res) => {
  const parsed = z.object({ password: z.string().min(1).max(200) }).safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Enter your current password to delete your account.' }); return; }
  const db = getDb();
  const user = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user!.userId) as { password_hash: string };
  if (!await bcrypt.compare(parsed.data.password, user.password_hash)) { res.status(401).json({ error: 'Incorrect password' }); return; }
  db.prepare('DELETE FROM users WHERE id = ?').run(req.user!.userId);
  res.json({ deleted: true });
});

export default router;
