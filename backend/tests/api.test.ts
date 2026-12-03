import { describe, it, before, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createApp } from '../src/app.js';
import { closeDatabase, getDb, initDatabase } from '../src/db/database.js';
import { seedLessonsAndBadges } from '../src/db/seed.js';
import { validateEnvironment } from '../src/config.js';
import { detectText, translateLive } from '../src/services/cloudTranslation.js';

process.env.NODE_ENV = 'test';
process.env.ENABLE_DEMO = 'false';

describe('Production learning and account flows', () => {
  const app = createApp();
  let token = '';
  let otherToken = '';
  let userId = 0;
  let completedQuiz = '';
  before(async () => {
    seedLessonsAndBadges(initDatabase(':memory:'));
    const registration = await request(app).post('/api/auth/register').send({ email: 'learner@example.com', password: 'A-long-test-password', name: 'Learner', nativeLanguage: 'Hindi', targetLanguage: 'English', currentCity: 'All' });
    assert.equal(registration.status, 201);
    token = registration.body.token; userId = registration.body.user.id;
    const other = await request(app).post('/api/auth/register').send({ email: 'other@example.com', password: 'A-long-test-password', name: 'Other', nativeLanguage: 'English', targetLanguage: 'German' });
    assert.equal(other.status, 201); otherToken = other.body.token;
  });
  after(closeDatabase);

  it('reports health and database readiness', async () => {
    assert.equal((await request(app).get('/health')).body.status, 'ok');
    assert.equal((await request(app).get('/ready')).body.status, 'ready');
  });
  it('serves a compiled website without swallowing unknown API or asset routes', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'promptly-web-test-'));
    try {
      writeFileSync(path.join(dir, 'index.html'), '<!doctype html><h1>Promptly website test</h1>');
      writeFileSync(path.join(dir, 'bundle.js'), 'console.log("test");');
      const web = createApp({ webRoot: dir });
      assert.match((await request(web).get('/')).text, /Promptly website test/);
      assert.equal((await request(web).get('/bundle.js')).status, 200);
      assert.equal((await request(web).get('/missing.js')).status, 404);
      const unknown = await request(web).get('/api/missing').set('Accept', 'text/html');
      assert.equal(unknown.status, 404); assert.equal(unknown.body.error, 'Endpoint not found');
      assert.match((await request(web).get('/welcome').set('Accept', 'text/html')).text, /Promptly website test/);
    } finally { rmSync(dir, { recursive: true, force: true }); }
  });
  it('requires real authentication and disables the shared demo', async () => {
    assert.equal((await request(app).get('/api/lessons')).status, 401);
    assert.equal((await request(app).post('/api/auth/demo')).status, 404);
    assert.equal((await request(app).post('/api/auth/login').send({ email: 'learner@example.com', password: 'wrong' })).status, 401);
    const login = await request(app).post('/api/auth/login').send({ email: 'learner@example.com', password: 'A-long-test-password' });
    assert.equal(login.status, 200);
  });
  it('new accounts have no invented XP, streak, mastery or lesson completion', async () => {
    const p = await request(app).get('/api/progress/summary').auth(token, { type: 'bearer' });
    assert.equal(p.body.totalXp, 0); assert.equal(p.body.streak.currentDays, 0);
    assert.equal(p.body.dailyGoals.lessonsCompleted, 0);
    const lessons = await request(app).get('/api/lessons?city=All').auth(token, { type: 'bearer' });
    assert.equal(lessons.body.lessons.length, 5);
    assert.ok(lessons.body.lessons.every((lesson: any) => lesson.progressPercent === 0));
    const words = await request(app).get('/api/words').auth(token, { type: 'bearer' });
    assert.ok(words.body.words.every((word: any) => word.masteryProgress === 0 && word.sourceLang === 'English' && word.targetLang === 'Hindi'));
  });
  it('rejects unsupported or identical course languages', async () => {
    const res = await request(app).patch('/api/auth/preferences').auth(token, { type: 'bearer' }).send({ targetLanguage: 'Hindi' });
    assert.equal(res.status, 400);
    assert.equal((await request(app).patch('/api/auth/preferences').auth(token, { type: 'bearer' }).send({ targetLanguage: 'Klingon' })).status, 400);
  });
  it('all four languages serve real vocabulary and localized lesson content', async () => {
    for (const target of ['Spanish', 'German', 'Hindi', 'English']) {
      const native = target === 'Hindi' ? 'English' : 'Hindi';
      const update = await request(app).patch('/api/auth/preferences').auth(token, { type: 'bearer' }).send({ nativeLanguage: native, targetLanguage: target });
      assert.equal(update.status, 200);
      const words = await request(app).get('/api/words').auth(token, { type: 'bearer' });
      assert.ok(words.body.words.length >= 16);
      assert.ok(words.body.words.every((word: any) => word.sourceLang === target && word.targetLang === native));
      const lesson = await request(app).get('/api/lessons/lesson-restaurant').auth(token, { type: 'bearer' });
      const reservation = lesson.body.lesson.steps[0].content.phrases[0];
      assert.equal(reservation.word, ({ English: 'Reservation', Spanish: 'Reserva', German: 'Reservierung', Hindi: 'आरक्षण' } as any)[target]);
    }
  });
  it('locks later steps and does not count repeated completion twice', async () => {
    const url = '/api/lessons/lesson-grocery/steps/';
    assert.equal((await request(app).post(`${url}grocery-vocab/complete`).auth(token, { type: 'bearer' }).send({})).status, 409);
    const first = await request(app).post(`${url}grocery-warmup/complete`).auth(token, { type: 'bearer' }).send({});
    assert.equal(first.status, 200); assert.equal(first.body.lesson.progressPercent, 20);
    const p1 = await request(app).get('/api/progress/summary').auth(token, { type: 'bearer' });
    const repeat = await request(app).post(`${url}grocery-warmup/complete`).auth(token, { type: 'bearer' }).send({});
    assert.equal(repeat.body.alreadyCompleted, true);
    const p2 = await request(app).get('/api/progress/summary').auth(token, { type: 'bearer' });
    assert.deepEqual(p2.body.dailyGoals, p1.body.dailyGoals);
    assert.deepEqual(p2.body.activityStats, p1.body.activityStats);
  });
  it('keeps course progress separate and restores it when switching back', async () => {
    await request(app).patch('/api/auth/preferences').auth(token, { type: 'bearer' }).send({ targetLanguage: 'German' });
    const german = await request(app).get('/api/lessons/lesson-grocery').auth(token, { type: 'bearer' });
    assert.equal(german.body.lesson.progressPercent, 0);
    await request(app).patch('/api/auth/preferences').auth(token, { type: 'bearer' }).send({ targetLanguage: 'English' });
    const english = await request(app).get('/api/lessons/lesson-grocery').auth(token, { type: 'bearer' });
    assert.equal(english.body.lesson.progressPercent, 20);
  });
  it('grades answers on the server, hides solutions, and awards persisted XP once', async () => {
    const gen = await request(app).get('/api/quizzes/generate?category=Grocery%20shopping&count=6').auth(token, { type: 'bearer' });
    assert.equal(gen.status, 200); assert.equal(gen.body.questions.length, 6);
    assert.ok(gen.body.questions.every((q: any) => !('correctLabel' in q) && !('explanation' in q) && !('matchAnswer' in q) && !('buildAnswer' in q)));
    completedQuiz = gen.body.quizId;
    assert.equal((await request(app).post(`/api/quizzes/${completedQuiz}/answers`).auth(otherToken, { type: 'bearer' }).send({ questionId: gen.body.questions[0].id, label: 'A' })).status, 404);
    assert.equal((await request(app).post('/api/quizzes/submit').auth(token, { type: 'bearer' }).send({ quizId: completedQuiz, correctCount: 999 })).status, 400);
    const stored = getDb().prepare('SELECT questions_json FROM quiz_sessions WHERE id = ?').get(completedQuiz) as { questions_json: string };
    const questions = JSON.parse(stored.questions_json);
    for (const question of questions) {
      const answer = await request(app).post(`/api/quizzes/${completedQuiz}/answers`).auth(token, { type: 'bearer' }).send({ questionId: question.id, ...(question.type === 'match' ? { pairs: question.matchAnswer } : question.type === 'build' ? { tileIds: question.buildAnswer } : { label: question.correctLabel }) });
      assert.equal(answer.status, 200); assert.equal(answer.body.correct, true);
    }
    const submit = await request(app).post('/api/quizzes/submit').auth(token, { type: 'bearer' }).send({ quizId: completedQuiz, correctCount: 0 });
    assert.equal(submit.status, 200); assert.equal(submit.body.accuracy, 100);
    assert.equal(submit.body.stars, 3); assert.equal(submit.body.maxCombo, 6); assert.equal(submit.body.comboBonus, 30);
    const repeat = await request(app).post('/api/quizzes/submit').auth(token, { type: 'bearer' }).send({ quizId: completedQuiz });
    assert.deepEqual(repeat.body, submit.body);
    const progress = await request(app).get('/api/progress/summary').auth(token, { type: 'bearer' });
    assert.equal(progress.body.totalXp, submit.body.xpEarned);
  });
  it('rejects forged puzzle pieces, preserves first answers, and accepts reordered pair retries', async () => {
    const gen = await request(app).get('/api/quizzes/generate?count=4').auth(token, { type: 'bearer' });
    const id = gen.body.quizId;
    const stored = getDb().prepare('SELECT questions_json FROM quiz_sessions WHERE id = ?').get(id) as { questions_json: string };
    const questions = JSON.parse(stored.questions_json);
    const send = (body: any) => request(app).post(`/api/quizzes/${id}/answers`).auth(token, { type: 'bearer' }).send(body);
    for (const q of questions.slice(0, 2)) assert.equal((await send({ questionId: q.id, label: q.correctLabel })).status, 200);
    const match = questions[2], build = questions[3];
    assert.equal((await send({ questionId: match.id, label: 'A' })).status, 400);
    assert.equal((await send({ questionId: match.id, pairs: Array(3).fill(match.matchAnswer[0]) })).status, 400);
    assert.equal((await send({ questionId: match.id, pairs: match.matchAnswer.map((p: any) => ({ ...p, right: '00000000-0000-4000-8000-000000000000' })) })).status, 400);
    assert.equal((await send({ questionId: match.id, pairs: match.matchAnswer })).body.correct, true);
    assert.equal((await send({ questionId: match.id, pairs: [...match.matchAnswer].reverse() })).body.correct, true);
    const changed = match.matchAnswer.map((p: any, i: number) => ({ ...p, right: match.matchAnswer[(i + 1) % 3].right }));
    assert.equal((await send({ questionId: match.id, pairs: changed })).status, 409);
    assert.equal((await send({ questionId: build.id, tileIds: Array(build.wordCount).fill(build.tiles[0].id) })).status, 400);
    assert.equal((await send({ questionId: build.id, tileIds: build.buildAnswer })).body.correct, true);
    const progress = await request(app).get('/api/progress/summary').auth(token, { type: 'bearer' });
    assert.equal(progress.body.game.level, 1); assert.equal(progress.body.game.missionsToday, 1);
  });
  it('completes an entire lesson and counts it once', async () => {
    for (const step of ['grocery-vocab', 'grocery-grammar', 'grocery-practice', 'grocery-summary']) {
      const result = await request(app).post(`/api/lessons/lesson-grocery/steps/${step}/complete`).auth(token, { type: 'bearer' }).send({});
      assert.equal(result.status, 200, JSON.stringify(result.body));
    }
    const summary = await request(app).get('/api/progress/summary').auth(token, { type: 'bearer' });
    assert.equal(summary.body.dailyGoals.lessonsCompleted, 1);
    await request(app).post('/api/lessons/lesson-grocery/steps/grocery-summary/complete').auth(token, { type: 'bearer' }).send({});
    const again = await request(app).get('/api/progress/summary').auth(token, { type: 'bearer' });
    assert.equal(again.body.dailyGoals.lessonsCompleted, 1);
  });
  it('returns JSON errors and request IDs without leaking internals', async () => {
    const malformed = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{broken');
    assert.equal(malformed.status, 400); assert.equal(malformed.body.error, 'Invalid JSON payload');
    assert.ok(malformed.headers['x-request-id']);
  });
  it('keeps sample scanning honest and rejects live requests when unconfigured', async () => {
    const sample = await request(app).post('/api/scanner/scan').auth(token, { type: 'bearer' }).send({ preset: 'cafe_menu', sourceLang: 'English', targetLang: 'Hindi' });
    assert.equal(sample.status, 200); assert.equal(sample.body.mode, 'sample');
    delete process.env.GOOGLE_CLOUD_API_KEY;
    const live = await request(app).post('/api/scanner/scan').auth(token, { type: 'bearer' }).send({ text: 'Hello', sourceLang: 'English', targetLang: 'Hindi' });
    assert.equal(live.status, 503);
  });
  it('saves ages, derives age groups, and preserves learning progress', async () => {
    const endpoint = () => request(app).post('/api/auth/onboarding').auth(token, { type: 'bearer' });
    const before = (getDb().prepare('SELECT total_xp FROM user_learning_stats WHERE user_id = ?').get(userId) as any).total_xp;
    for (const age of [0, 121, 12.5, '12']) assert.equal((await endpoint().send({ age, ageGroup: '18_plus', learningReason: 'fun', experience: 'new', dailyLessonGoal: 1 })).status, 400);
    for (const [age, group] of [[12, 'under_13'], [16, '13_17'], [35, '18_plus']] as const) {
      const result = await endpoint().send({ age, ageGroup: '18_plus', learningReason: 'fun', experience: 'new', dailyLessonGoal: 1 });
      assert.equal(result.status, 200); assert.equal(result.body.user.onboarding.age, age); assert.equal(result.body.user.onboarding.ageGroup, group);
    }
    assert.equal((await endpoint().send({ ageGroup: '18_plus', learningReason: 'invalid', experience: 'new', dailyLessonGoal: 1 })).status, 400);
    const setup = await endpoint().send({ age: 35, ageGroup: '18_plus', learningReason: 'travel', experience: 'new', dailyLessonGoal: 3 });
    assert.equal(setup.status, 200); assert.equal(setup.body.user.dailyLessonGoal, 3); assert.equal(setup.body.user.dailyWordGoal, 30);
    assert.deepEqual(setup.body.user.onboarding, { age: 35, ageGroup: '18_plus', learningReason: 'travel', experience: 'new', tourStep: 0 });
    const me = await request(app).get('/api/auth/me').auth(token, { type: 'bearer' });
    assert.deepEqual(me.body.user.onboarding, setup.body.user.onboarding);
    assert.equal((getDb().prepare('SELECT total_xp FROM user_learning_stats WHERE user_id = ?').get(userId) as any).total_xp, before);
  });
  it('updates profile age with validation and account isolation', async () => {
    const update = (age: unknown) => request(app).patch('/api/auth/age').auth(token, { type: 'bearer' }).send({ age });
    assert.equal((await update(0)).status, 400); assert.equal((await update(121)).status, 400);
    const result = await update(12);
    assert.equal(result.status, 200); assert.equal(result.body.user.onboarding.age, 12); assert.equal(result.body.user.onboarding.ageGroup, 'under_13');
    const other = await request(app).patch('/api/auth/age').auth(otherToken, { type: 'bearer' }).send({ age: 22 });
    assert.equal(other.status, 409);
    const me = await request(app).get('/api/auth/me').auth(token, { type: 'bearer' });
    assert.equal(me.body.user.onboarding.age, 12);
    const exported = await request(app).get('/api/auth/export').auth(token, { type: 'bearer' });
    assert.equal(exported.body.user.onboarding.age, 12);
  });
  it('resumes ordered robot-guide steps and permits replay without affecting XP', async () => {
    const advance = (step: number, replay = false) => request(app).post('/api/auth/tour').auth(token, { type: 'bearer' }).send({ step, replay });
    assert.equal((await advance(3)).status, 409);
    assert.equal((await advance(1)).body.user.onboarding.tourStep, 1);
    assert.equal((await advance(1)).status, 200);
    assert.equal((await advance(0)).status, 409);
    for (let step = 2; step <= 6; step++) assert.equal((await advance(step)).status, 200);
    assert.equal((await request(app).get('/api/auth/me').auth(token, { type: 'bearer' })).body.user.onboarding.tourStep, 6);
    assert.equal((await advance(0, true)).body.user.onboarding.tourStep, 0);
    assert.equal((await request(app).post('/api/auth/tour').auth(otherToken, { type: 'bearer' }).send({ step: 1 })).status, 409);
  });
  it('exports personal learning data without secrets', async () => {
    const exportData = await request(app).get('/api/auth/export').auth(token, { type: 'bearer' });
    assert.equal(exportData.status, 200); assert.equal(exportData.body.user.id, userId);
    assert.ok(!JSON.stringify(exportData.body).includes('password_hash'));
    assert.ok(!('auth_sessions' in exportData.body));
  });
  it('preserves valid sessions when the hosted database is unavailable', async () => {
    const db = getDb();
    const prepare = db.prepare;
    try {
      db.prepare = () => { throw new Error('simulated database outage'); };
      const response = await request(app).get('/api/auth/me').auth(token, { type: 'bearer' });
      assert.equal(response.status, 503);
      assert.doesNotMatch(JSON.stringify(response.body), /simulated/);
    } finally { db.prepare = prepare; }
    assert.equal((await request(app).get('/api/auth/me').auth(token, { type: 'bearer' })).status, 200);
  });
  it('sign-out revokes only that session', async () => {
    const loggedIn = await request(app).post('/api/auth/login').send({ email: 'learner@example.com', password: 'A-long-test-password' });
    const session = loggedIn.body.token;
    assert.equal((await request(app).post('/api/auth/logout').auth(session, { type: 'bearer' })).status, 200);
    assert.equal((await request(app).get('/api/auth/me').auth(session, { type: 'bearer' })).status, 401);
    assert.equal((await request(app).get('/api/auth/me').auth(token, { type: 'bearer' })).status, 200);
  });
  it('keeps exercises usable when a learner removes saved vocabulary', async () => {
    const other = await request(app).get('/api/auth/me').auth(otherToken, { type: 'bearer' });
    getDb().prepare('DELETE FROM words WHERE user_id = ?').run(other.body.user.id);
    const quiz = await request(app).get('/api/quizzes/generate?count=6').auth(otherToken, { type: 'bearer' });
    assert.equal(quiz.status, 200); assert.equal(quiz.body.questions.length, 6);
    assert.equal(new Set(quiz.body.questions.map((q: any) => q.id)).size, 6);
    assert.ok(quiz.body.questions.every((q: any) => q.type === 'match' ? q.matchBoard.left.length === 3 && q.matchBoard.right.length === 3 : q.type === 'build' ? q.tiles.length === q.wordCount : q.options.length === 4 && q.options.every((o: any) => typeof o.text === 'string' && o.text.length > 0)));
    assert.equal((getDb().prepare('SELECT count(*) AS count FROM words WHERE user_id = ?').get(other.body.user.id) as any).count, 0);
  });
  it('deletion requires the password and removes related data and sessions', async () => {
    assert.equal((await request(app).delete('/api/auth/account').auth(otherToken, { type: 'bearer' }).send({ password: 'wrong' })).status, 401);
    const deletion = await request(app).delete('/api/auth/account').auth(otherToken, { type: 'bearer' }).send({ password: 'A-long-test-password' });
    assert.equal(deletion.status, 200);
    assert.equal((await request(app).get('/api/auth/me').auth(otherToken, { type: 'bearer' })).status, 401);
    assert.equal((getDb().prepare('SELECT count(*) AS count FROM users').get() as any).count, 1);
  });
  it('fails closed on invalid production configuration', () => {
    const original = { ...process.env };
    try {
      process.env.NODE_ENV = 'production'; delete process.env.JWT_SECRET;
      assert.throws(validateEnvironment, /JWT_SECRET/);
      process.env.JWT_SECRET = 'test-only-secret-with-at-least-thirty-two-characters';
      delete process.env.DATABASE_PATH; assert.throws(validateEnvironment, /DATABASE_PATH/);
      process.env.DATABASE_PATH = '/data/test.db'; process.env.CORS_ORIGINS = 'http://unsafe.example';
      assert.throws(validateEnvironment, /HTTPS/);
      process.env.CORS_ORIGINS = 'https://app.example.com'; assert.doesNotThrow(validateEnvironment);
    } finally { process.env = original; }
  });
  it('cloud adapters handle a mocked provider without sending photos externally', async () => {
    process.env.GOOGLE_CLOUD_API_KEY = 'test-key';
    try {
      const fake = (async (url: string | URL | Request) => new Response(JSON.stringify(String(url).includes('vision') ? { responses: [{ fullTextAnnotation: { text: 'Hello' } }] } : { data: { translations: [{ translatedText: 'नमस्ते' }, { translatedText: 'नमस्ते' }] } }), { status: 200, headers: { 'Content-Type': 'application/json' } })) as typeof fetch;
      assert.equal(await detectText('dGVzdA==', fake), 'Hello');
      assert.equal((await translateLive('Hello', 'English', 'Hindi', fake)).translatedText, 'नमस्ते');
    } finally { delete process.env.GOOGLE_CLOUD_API_KEY; }
  });
});
