import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { recordStudyActivity } from '../services/progress.js';
import type { QuizQuestion } from '../types.js';
import { randomInt, randomUUID } from 'node:crypto';
import { courseVocabulary, courseSentences, getCourse } from '../services/course.js';

const router = Router();

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) { const j = randomInt(i + 1); [result[i], result[j]] = [result[j], result[i]]; }
  return result;
}
type GameAnswer = string | { pairs: { left: string; right: string }[] } | { tileIds: string[] };
function isCorrect(question: QuizQuestion, answer: GameAnswer | undefined): boolean {
  if (question.type === 'match') return typeof answer === 'object' && 'pairs' in answer && question.matchAnswer!.every((pair) => answer.pairs.some((p) => p.left === pair.left && p.right === pair.right));
  if (question.type === 'build') {
    if (!answer || typeof answer !== 'object' || !('tileIds' in answer)) return false;
    // Identical repeated words are interchangeable even when their tile IDs differ.
    const text = (ids: string[]) => ids.map((id) => question.tiles!.find((tile) => tile.id === id)?.text).join(' ');
    return text(answer.tileIds) === text(question.buildAnswer!);
  }
  return answer === question.correctLabel;
}
const OPTION_LABELS: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];
const OPTION_COLORS: Array<'green' | 'pink' | 'orange' | 'teal'> = ['green', 'pink', 'orange', 'teal'];

router.get('/generate', requireAuth, (req, res) => {
  const db = getDb();
  const course = getCourse(db, req.user!.userId);
  const category = typeof req.query.category === 'string' ? req.query.category.trim() : '';
  const count = Math.min(10, Math.max(4, Number(req.query.count) || 10));

  const savedWords = db
    .prepare('SELECT * FROM words WHERE user_id = ? AND source_lang = ? AND target_lang = ? ORDER BY mastery_progress ASC, id ASC')
    .all(req.user!.userId, course.target, course.native) as Array<Record<string, unknown>>;

  // Deleting saved words must not remove curriculum exercises or produce empty choices.
  const userWords = [...savedWords];
  const seen = new Set(savedWords.map((word) => String(word.source_word).toLowerCase()));
  for (const word of courseVocabulary(course.native, course.target)) {
    const key = String(word.source_word).toLowerCase();
    if (!seen.has(key)) { userWords.push(word); seen.add(key); }
  }

  const filteredWords = category
    ? userWords.filter((w) => String(w.category).toLowerCase() === category.toLowerCase())
    : userWords;
  const pool = filteredWords.length >= 4 ? filteredWords : userWords;

  const questions: QuizQuestion[] = [];
  const distractorsPool = userWords.map((w) => String(w.source_word));

  for (let i = 0; i < pool.length && questions.length < count; i++) {
    const target = pool[i];
    if (i % 4 === 2) {
      const words = Array.from({ length: 3 }, (_, j) => pool[(i + j) % pool.length]);
      const left = words.map((w) => ({ id: randomUUID(), text: String(w.source_word) }));
      const right = words.map((w) => ({ id: randomUUID(), text: String(w.translated_word) }));
      questions.push({ id: randomUUID(), type: 'match', prompt: 'Connect the word pairs', options: [],
        matchBoard: { left: shuffle(left), right: shuffle(right) },
        matchAnswer: left.map((item, j) => ({ left: item.id, right: right[j].id })),
        explanation: words.map((w) => `${w.source_word} = ${w.translated_word}`).join(' • ') });
      continue;
    }
    if (i % 4 === 3) {
      const sentences = courseSentences(course.native, course.target, category);
      const sentence = (sentences.length ? sentences : courseSentences(course.native, course.target, ''))[Math.floor(i / 4) % (sentences.length || 8)];
      const tiles = sentence.source.split(/\s+/).map((text) => ({ id: randomUUID(), text }));
      questions.push({ id: randomUUID(), type: 'build', prompt: `Build this in ${course.target}: “${sentence.meaning}”`, options: [],
        tiles: shuffle(tiles), wordCount: tiles.length, buildAnswer: tiles.map((tile) => tile.id),
        explanation: `${sentence.source} — ${sentence.meaning}` });
      continue;
    }
    const listening = i % 4 === 1;
    const targetSource = String(listening ? target.translated_word : target.source_word);
    const targetTranslation = String(target.translated_word);

    // Pick 3 unique distractors
    const wrongOptions: string[] = [];
    const distractors = listening ? userWords.map((word) => String(word.translated_word)) : distractorsPool;
    for (const candidate of distractors) {
      if (candidate.toLowerCase() !== targetSource.toLowerCase() && !wrongOptions.includes(candidate)) {
        wrongOptions.push(candidate);
      }
      if (wrongOptions.length === 3) break;
    }

    const correctIdx = randomInt(4);
    const rawChoices = [...wrongOptions];
    rawChoices.splice(correctIdx, 0, targetSource);

    questions.push({
      id: `q-word-${target.id ?? `course-${i}`}`,
      prompt: listening ? 'What did you hear?' : `How do you say “${targetTranslation}” in ${course.target}?`,
      type: listening ? 'audio' : 'translation',
      wordId: target.id === undefined ? undefined : Number(target.id),
      audioText: String(target.source_word),
      phonetic: String(target.phonetic),
      options: OPTION_LABELS.map((label, idx) => ({
        label,
        text: rawChoices[idx],
        color: OPTION_COLORS[idx],
      })),
      correctLabel: OPTION_LABELS[correctIdx],
      explanation: `“${String(target.source_word)}” means “${targetTranslation}”.`,
    });
  }


  const quizId = randomUUID();
  const createdAt = Date.now();
  db.prepare('DELETE FROM quiz_sessions WHERE expires_at < ?').run(createdAt - 86400000);
  db.prepare('INSERT INTO quiz_sessions (id, user_id, category, course_key, questions_json, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
    .run(quizId, req.user!.userId, category || 'Mixed Practice', `${course.native}:${course.target}`, JSON.stringify(questions), createdAt, createdAt + 30 * 60_000);
  res.json({
    quizId,
    category: category || 'Mixed Practice',
    totalQuestions: questions.length,
    questions: questions.map(({ correctLabel, explanation, matchAnswer, buildAnswer, ...question }) => question),
  });
});

const submitSchema = z.object({
  quizId: z.string().uuid(),
});

interface QuizSession {
  id: string;
  questions_json: string;
  answers_json: string;
  result_json: string | null;
  created_at: number;
  expires_at: number;
}

const answerSchema = z.object({ questionId: z.string().max(100), label: z.enum(['A', 'B', 'C', 'D']).optional(),
  pairs: z.array(z.object({ left: z.string().uuid(), right: z.string().uuid() }).strict()).length(3).optional(),
  tileIds: z.array(z.string().uuid()).min(1).max(30).optional(),
}).strict().refine((value) => [value.label, value.pairs, value.tileIds].filter((v) => v !== undefined).length === 1);
router.post('/:quizId/answers', requireAuth, (req, res) => {
  const parsed = answerSchema.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: 'Invalid answer' }); return; }
  const db = getDb();
  const session = db.prepare('SELECT * FROM quiz_sessions WHERE id = ? AND user_id = ?').get(String(req.params.quizId), req.user!.userId) as QuizSession | undefined;
  if (!session) { res.status(404).json({ error: 'Quiz not found' }); return; }
  if (session.expires_at < Date.now()) { res.status(410).json({ error: 'This quiz expired. Start a new practice session.' }); return; }
  if (session.result_json) { res.status(409).json({ error: 'This quiz is already complete.' }); return; }
  const questions = JSON.parse(session.questions_json) as QuizQuestion[];
  const answers = JSON.parse(session.answers_json) as Record<string, GameAnswer>;
  const question = questions.find((q) => q.id === parsed.data.questionId);
  if (!question) { res.status(400).json({ error: 'Question does not belong to this quiz' }); return; }
  const { pairs, tileIds, label } = parsed.data;
  if (question.type === 'match' ? !pairs || new Set(pairs.map((p) => p.left)).size !== 3 || new Set(pairs.map((p) => p.right)).size !== 3 || pairs.some((p) => !question.matchBoard!.left.some((w) => w.id === p.left) || !question.matchBoard!.right.some((w) => w.id === p.right))
    : question.type === 'build' ? !tileIds || tileIds.length !== question.wordCount || new Set(tileIds).size !== tileIds.length || tileIds.some((id) => !question.tiles!.some((tile) => tile.id === id)) : !label) {
    res.status(400).json({ error: 'Choose a complete answer using the pieces in this round.' }); return;
  }
  const value: GameAnswer = pairs ? { pairs: [...pairs].sort((a, b) => a.left.localeCompare(b.left)) } : tileIds ? { tileIds } : label!;
  if (answers[question.id] && JSON.stringify(answers[question.id]) !== JSON.stringify(value)) { res.status(409).json({ error: 'This question has already been answered.' }); return; }
  const nextQuestion = questions.find((q) => !answers[q.id]);
  if (!answers[question.id] && nextQuestion?.id !== question.id) { res.status(409).json({ error: 'Answer the current question first.' }); return; }
  answers[question.id] = value;
  db.prepare('UPDATE quiz_sessions SET answers_json = ? WHERE id = ?').run(JSON.stringify(answers), session.id);
  res.json({ correct: isCorrect(question, value), correctLabel: question.correctLabel, explanation: question.explanation,
    score: questions.filter((q) => isCorrect(q, answers[q.id])).length });
});

router.post('/submit', requireAuth, (req, res) => {
  const parsed = submitSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid quiz submission', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const session = db.prepare('SELECT * FROM quiz_sessions WHERE id = ? AND user_id = ?').get(parsed.data.quizId, req.user!.userId) as QuizSession | undefined;
  if (!session) { res.status(404).json({ error: 'Quiz not found' }); return; }
  if (session.result_json) { res.json(JSON.parse(session.result_json)); return; }
  if (session.expires_at < Date.now()) { res.status(410).json({ error: 'This quiz expired. Start a new practice session.' }); return; }
  const questions = JSON.parse(session.questions_json) as QuizQuestion[];
  const answers = JSON.parse(session.answers_json) as Record<string, GameAnswer>;
  if (questions.some((q) => !answers[q.id])) { res.status(400).json({ error: 'Answer every question before finishing.' }); return; }
  const totalQuestions = questions.length;
  const correctCount = questions.filter((q) => isCorrect(q, answers[q.id])).length;
  const durationMinutes = Math.max(1, Math.min(60, Math.ceil((Date.now() - session.created_at) / 60_000)));
  const wordResults = questions.filter((q) => q.wordId).map((q) => ({ wordId: q.wordId!, correct: isCorrect(q, answers[q.id]) }));
  const accuracy = Math.round((correctCount / totalQuestions) * 100);

  db.exec('BEGIN IMMEDIATE');
  try {

  for (const wr of wordResults) {
    const row = db
      .prepare('SELECT mastery_progress FROM words WHERE id = ? AND user_id = ?')
      .get(wr.wordId, req.user!.userId) as { mastery_progress: number } | undefined;
    if (!row) continue;

    const nextProgress = wr.correct ? Math.min(100, row.mastery_progress + 35) : Math.max(15, row.mastery_progress - 10);
    const nextStatus = nextProgress >= 100 ? 'mastered' : nextProgress > 0 ? 'learning' : 'new';
    db.prepare(
      'UPDATE words SET mastery_progress = ?, mastery_status = ?, times_reviewed = times_reviewed + 1, times_correct = times_correct + ? WHERE id = ?'
    ).run(nextProgress, nextStatus, wr.correct ? 1 : 0, wr.wordId);
  }

  if (accuracy >= 80) {
    db.prepare('INSERT OR IGNORE INTO user_badges (user_id, badge_id) VALUES (?, ?)').run(req.user!.userId, 'badge-fast-learner');
  }
  if (accuracy === 100 && totalQuestions >= 5) {
    db.prepare('INSERT OR IGNORE INTO user_badges (user_id, badge_id) VALUES (?, ?)').run(req.user!.userId, 'badge-perfect-quiz');
  }

  const activity = recordStudyActivity(db, req.user!.userId, {
    lessons: 0,
    words: Math.max(wordResults.length, correctCount),
    minutes: durationMinutes,
  });

  let combo = 0, maxCombo = 0;
  for (const question of questions) { combo = isCorrect(question, answers[question.id]) ? combo + 1 : 0; maxCombo = Math.max(maxCombo, combo); }
  const comboBonus = maxCombo >= 3 ? Math.min(50, maxCombo * 5) : 0;
  const result = {
    stars: accuracy === 100 ? 3 : accuracy >= 80 ? 2 : accuracy >= 60 ? 1 : 0,
    maxCombo, comboBonus,
    accuracy,
    correctCount,
    totalQuestions,
    xpEarned: correctCount * 15 + 20 + comboBonus,
    activity,
  };
  db.prepare(`INSERT INTO user_learning_stats (user_id, total_xp) VALUES (?, ?)
    ON CONFLICT(user_id) DO UPDATE SET total_xp = total_xp + excluded.total_xp`).run(req.user!.userId, result.xpEarned);
  db.prepare('UPDATE quiz_sessions SET result_json = ? WHERE id = ?').run(JSON.stringify(result), session.id);
  db.exec('COMMIT');
  res.json(result);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
});

export default router;
