import type { AppDatabase } from '../db/types.js';
import { getCurrentWeekDates } from '../db/seed.js';

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

export function recordStudyActivity(
  db: AppDatabase,
  userId: number,
  deltas: { lessons?: number; words?: number; minutes?: number }
): { streakDays: number; unlockedBadgeIds: string[] } {
  const today = todayIso();
  if ((deltas.lessons ?? 0) + (deltas.words ?? 0) + (deltas.minutes ?? 0) <= 0) {
    const current = db.prepare('SELECT streak_days FROM users WHERE id = ?').get(userId) as { streak_days: number };
    return { streakDays: current.streak_days, unlockedBadgeIds: [] };
  }
  const existing = db
    .prepare('SELECT id, lessons_completed, words_practiced, minutes_studied FROM study_logs WHERE user_id = ? AND study_date = ?')
    .get(userId, today) as
    | { id: number; lessons_completed: number; words_practiced: number; minutes_studied: number }
    | undefined;

  if (existing) {
    db.prepare(
      'UPDATE study_logs SET lessons_completed = lessons_completed + ?, words_practiced = words_practiced + ?, minutes_studied = minutes_studied + ? WHERE id = ?'
    ).run(deltas.lessons ?? 0, deltas.words ?? 0, deltas.minutes ?? 0, existing.id);
  } else {
    db.prepare(
      'INSERT INTO study_logs (user_id, study_date, lessons_completed, words_practiced, minutes_studied) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, today, deltas.lessons ?? 0, deltas.words ?? 0, deltas.minutes ?? 0);
  }

  // Update streak if user studied today and last_study_date wasn't today
  const user = db
    .prepare('SELECT streak_days, longest_streak, last_study_date FROM users WHERE id = ?')
    .get(userId) as { streak_days: number; longest_streak: number; last_study_date: string | null };

  let streakDays = user.streak_days;
  let longestStreak = user.longest_streak;

  if (user.last_study_date !== today) {
    const yesterdayDate = new Date();
    yesterdayDate.setUTCDate(yesterdayDate.getUTCDate() - 1);
    const yesterday = yesterdayDate.toISOString().slice(0, 10);

    if (user.last_study_date === yesterday) {
      streakDays = user.streak_days + 1;
    } else if (!user.last_study_date) {
      streakDays = 1;
    } else {
      streakDays = 1;
    }
    longestStreak = Math.max(longestStreak, streakDays);
    db.prepare('UPDATE users SET streak_days = ?, longest_streak = ?, last_study_date = ? WHERE id = ?').run(
      streakDays,
      longestStreak,
      today,
      userId
    );
  }

  const unlockedBadgeIds = evaluateAndUnlockBadges(db, userId);
  return { streakDays, unlockedBadgeIds };
}

export function evaluateAndUnlockBadges(db: AppDatabase, userId: number): string[] {
  const newlyUnlocked: string[] = [];

  const wordsSaved = (db.prepare('SELECT COUNT(*) as c FROM words WHERE user_id = ?').get(userId) as { c: number }).c;
  const wordsMastered = (
    db.prepare("SELECT COUNT(*) as c FROM words WHERE user_id = ? AND mastery_status = 'mastered'").get(userId) as { c: number }
  ).c;
  const totalMinutes = (
    db.prepare('SELECT COALESCE(SUM(minutes_studied), 0) as m FROM study_logs WHERE user_id = ?').get(userId) as { m: number }
  ).m;
  const scansCompleted = (
    db.prepare('SELECT COUNT(*) as c FROM scan_history WHERE user_id = ?').get(userId) as { c: number }
  ).c;
  const userRow = db.prepare('SELECT streak_days FROM users WHERE id = ?').get(userId) as { streak_days: number } | undefined;
  const streakDays = userRow?.streak_days ?? 0;

  const checks: Array<{ badgeId: string; condition: boolean }> = [
    { badgeId: 'badge-word-collector', condition: wordsSaved >= 50 },
    { badgeId: 'badge-words-100', condition: wordsSaved >= 100 },
    { badgeId: 'badge-mastered-25', condition: wordsMastered >= 25 },
    { badgeId: 'badge-streak-2', condition: streakDays >= 2 },
    { badgeId: 'badge-streak-7', condition: streakDays >= 7 },
    { badgeId: 'badge-menu-scanner', condition: scansCompleted >= 1 },
    { badgeId: 'badge-camera-10', condition: scansCompleted >= 10 },
    { badgeId: 'badge-focused-60', condition: totalMinutes >= 60 },
    { badgeId: 'badge-focused-120', condition: totalMinutes >= 120 },
  ];

  const hasBadgeStmt = db.prepare('SELECT 1 FROM user_badges WHERE user_id = ? AND badge_id = ?');
  const unlockStmt = db.prepare('INSERT OR IGNORE INTO user_badges (user_id, badge_id) VALUES (?, ?)');

  for (const check of checks) {
    if (check.condition) {
      const exists = hasBadgeStmt.get(userId, check.badgeId);
      if (!exists) {
        unlockStmt.run(userId, check.badgeId);
        newlyUnlocked.push(check.badgeId);
      }
    }
  }

  return newlyUnlocked;
}

export function buildProgressSummary(db: AppDatabase, userId: number) {
  const user = db
    .prepare(
      'SELECT id, name, daily_lesson_goal, daily_word_goal, streak_days, longest_streak, last_study_date FROM users WHERE id = ?'
    )
    .get(userId) as {
    id: number;
    name: string;
    daily_lesson_goal: number;
    daily_word_goal: number;
    streak_days: number;
    longest_streak: number;
    last_study_date: string | null;
  };

  const today = todayIso();
  const todayLog = db
    .prepare('SELECT lessons_completed, words_practiced, minutes_studied FROM study_logs WHERE user_id = ? AND study_date = ?')
    .get(userId, today) as { lessons_completed: number; words_practiced: number; minutes_studied: number } | undefined;

  const weekDates = getCurrentWeekDates();
  const logRows = db
    .prepare('SELECT study_date, lessons_completed, words_practiced, minutes_studied FROM study_logs WHERE user_id = ? AND study_date >= ? AND study_date <= ?')
    .all(userId, weekDates[0].date, weekDates[6].date) as Array<{
    study_date: string;
    lessons_completed: number;
    words_practiced: number;
    minutes_studied: number;
  }>;

  const logMap = new Map(logRows.map((r) => [r.study_date, r]));

  const weeklyProgress = weekDates.map((d) => {
    const entry = logMap.get(d.date);
    let status: 'completed' | 'missed' | 'today' | 'upcoming' = 'upcoming';
    if (d.isToday) {
      status = 'today';
    } else if (d.isFuture) {
      status = 'upcoming';
    } else if (entry && (entry.minutes_studied > 0 || entry.lessons_completed > 0)) {
      status = 'completed';
    } else {
      status = 'missed';
    }
    return {
      day: d.dayLabel,
      date: d.date,
      status,
      minutes: entry?.minutes_studied ?? 0,
      lessons: entry?.lessons_completed ?? 0,
      words: entry?.words_practiced ?? 0,
    };
  });

  const weeklyStudyMinutes = weeklyProgress.reduce((acc, item) => acc + item.minutes, 0);

  const badgeRows = db
    .prepare(`
      SELECT b.id, b.title, b.description, b.icon, b.color, b.requirement_text,
             ub.unlocked_at
      FROM badges b
      LEFT JOIN user_badges ub ON ub.badge_id = b.id AND ub.user_id = ?
      ORDER BY b.sort_order ASC
    `)
    .all(userId) as Array<{
    id: string;
    title: string;
    description: string;
    icon: string;
    color: string;
    requirement_text: string;
    unlocked_at: string | null;
  }>;

  const badges = badgeRows.map((b) => ({
    id: b.id,
    title: b.title,
    description: b.description,
    icon: b.icon,
    color: b.color,
    requirementText: b.requirement_text,
    unlocked: Boolean(b.unlocked_at),
    unlockedAt: b.unlocked_at,
  }));

  const unlockedCount = badges.filter((b) => b.unlocked).length;

  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const currentStreak = user.last_study_date === today || user.last_study_date === yesterday.toISOString().slice(0, 10) ? user.streak_days : 0;
  const totalXp = (db.prepare('SELECT total_xp FROM user_learning_stats WHERE user_id = ?').get(userId) as { total_xp: number } | undefined)?.total_xp ?? 0;
  const midnight = Date.parse(`${today}T00:00:00Z`);
  const missionsToday = (db.prepare('SELECT count(*) AS count FROM quiz_sessions WHERE user_id = ? AND result_json IS NOT NULL AND created_at >= ?').get(userId, midnight) as { count: number }).count;
  return {
    game: { level: Math.floor(totalXp / 250) + 1, levelXp: totalXp % 250, levelTarget: 250, missionsToday, dailyMissionTarget: 3 },
    totalXp: (db.prepare('SELECT total_xp FROM user_learning_stats WHERE user_id = ?').get(userId) as { total_xp: number } | undefined)?.total_xp ?? 0,
    dailyGoals: {
      lessonsCompleted: todayLog?.lessons_completed ?? 0,
      lessonsTarget: user.daily_lesson_goal,
      wordsPracticed: todayLog?.words_practiced ?? 0,
      wordsTarget: user.daily_word_goal,
    },
    streak: {
      currentDays: currentStreak,
      longestDays: user.longest_streak,
      weeklyFlames: weekDates.map((day) => { const log = logMap.get(day.date); return Boolean(log && (log.minutes_studied > 0 || log.lessons_completed > 0)); }),
    },
    weeklyProgress,
    activityStats: {
      studyTimeThisWeekMinutes: weeklyStudyMinutes,
      dailySeries: weeklyProgress.map((w) => w.minutes),
    },
    badgesSummary: {
      unlockedCount,
      totalCount: badges.length,
      badges,
    },
  };
}
