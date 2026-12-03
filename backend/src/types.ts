export type MasteryStatus = 'new' | 'learning' | 'mastered';
export type StepStatus = 'completed' | 'in_progress' | 'pending';
export type LearningMode = 'vocabulary' | 'pronunciation' | 'grammar';

export interface User {
  id: number;
  email: string;
  name: string;
  avatarKey: string;
  nativeLanguage: string;
  targetLanguage: string;
  currentCity: string;
  dailyLessonGoal: number;
  dailyWordGoal: number;
  contextNotificationsEnabled: boolean;
  speechRate: number;
  streakDays: number;
  longestStreak: number;
  lastStudyDate: string | null;
  createdAt: string;
}

export interface LessonStep {
  id: string;
  lessonId: string;
  type: 'warm_up' | 'vocabulary' | 'grammar' | 'practice' | 'summary';
  title: string;
  sortOrder: number;
  status: StepStatus;
  content: Record<string, unknown>;
}

export interface Lesson {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  locationCity: string;
  locationTag: string;
  contextType: 'restaurant' | 'airport' | 'grocery' | 'transit' | 'hotel' | 'cafe';
  imageKey: string;
  heroImageKey: string;
  category: string;
  level: 'Beginner' | 'Intermediate' | 'Travel';
  estimatedMinutes: number;
  progressPercent: number;
  steps?: LessonStep[];
}

export interface WordItem {
  id: number;
  userId: number;
  sourceWord: string;
  translatedWord: string;
  phonetic: string;
  sourceLang: string;
  targetLang: string;
  category: string;
  categoryIcon: string;
  exampleSentence: string;
  masteryStatus: MasteryStatus;
  masteryProgress: number; // 0..100
  timesReviewed: number;
  timesCorrect: number;
  createdAt: string;
}

export interface QuizQuestion {
  id: string;
  prompt: string;
  type: 'photo' | 'translation' | 'audio' | 'context' | 'match' | 'build';
  matchBoard?: { left: { id: string; text: string }[]; right: { id: string; text: string }[] };
  tiles?: { id: string; text: string }[];
  wordCount?: number;
  imageKey?: string;
  wordId?: number;
  audioText?: string;
  phonetic?: string;
  options: {
    label: 'A' | 'B' | 'C' | 'D';
    text: string;
    color: 'green' | 'pink' | 'orange' | 'teal';
  }[];
  matchAnswer?: { left: string; right: string }[];
  buildAnswer?: string[];
  correctLabel?: 'A' | 'B' | 'C' | 'D';
  explanation: string;
}

export interface BadgeItem {
  id: string;
  title: string;
  description: string;
  icon: string;
  color: 'gray' | 'blue' | 'green' | 'orange' | 'pink';
  unlocked: boolean;
  unlockedAt: string | null;
  requirementText: string;
}

export interface ContextNotification {
  id: string;
  title: string;
  subtitle: string;
  lessonId: string;
  locationTag: string;
  contextType: string;
  isRead: boolean;
  createdAt: string;
}
