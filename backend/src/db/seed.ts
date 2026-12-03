import bcrypt from 'bcryptjs';
import type { AppDatabase } from '../db/types.js';
import { translateCourseWord } from '../services/course.js';

function formatDateOffset(daysOffset: number): string {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysOffset);
  return d.toISOString().slice(0, 10);
}

/**
 * Returns ISO date strings for the current Monday..Sunday week.
 */
export function getCurrentWeekDates(): { dayLabel: string; date: string; isToday: boolean; isFuture: boolean }[] {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const jsDay = now.getUTCDay(); // Study dates use UTC consistently.
  const diffToMonday = jsDay === 0 ? -6 : 1 - jsDay;
  const monday = new Date(now);
  monday.setUTCDate(now.getUTCDate() + diffToMonday);

  const labels = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  return labels.map((dayLabel, idx) => {
    const d = new Date(monday);
    d.setUTCDate(monday.getUTCDate() + idx);
    const date = d.toISOString().slice(0, 10);
    return {
      dayLabel,
      date,
      isToday: date === todayStr,
      isFuture: date > todayStr,
    };
  });
}

export function seedLessonsAndBadges(db: AppDatabase): void {
  const existingLessons = db.prepare('SELECT COUNT(*) as count FROM lessons').get() as { count: number };
  if (existingLessons.count === 0) {
    const lessonsData = [
      {
        id: 'lesson-grocery',
        slug: 'grocery-shopping',
        title: 'Grocery shopping',
        subtitle: 'Phrases for buying groceries',
        locationCity: 'London',
        locationTag: '#Shop near home',
        contextType: 'grocery',
        imageKey: 'grocery-card',
        heroImageKey: 'grocery-card',
        category: 'Daily life',
        level: 'Beginner',
        estimatedMinutes: 5,
        sortOrder: 1,
        steps: [
          {
            id: 'grocery-warmup',
            type: 'warm_up',
            title: 'Warm-up',
            content: {
              intro: 'Quick situational check before entering a local market or supermarket.',
              phrases: [
                { word: 'Fresh produce', translation: 'Productos frescos', phonetic: '/freʃ ˈprɒd.juːs/', example: 'Where can I find the fresh produce?' },
                { word: 'Shopping basket', translation: 'Cesta de la compra', phonetic: '/ˈʃɒp.ɪŋ ˈbɑː.skɪt/', example: 'Could I grab a shopping basket?' },
                { word: 'Checkout', translation: 'Caja', phonetic: '/ˈtʃek.aʊt/', example: 'Which checkout accepts contactless?' },
              ],
            },
          },
          {
            id: 'grocery-vocab',
            type: 'vocabulary',
            title: 'Vocabulary',
            content: {
              phrases: [
                { word: 'Organic', translation: 'Orgánico', phonetic: '/ɔːˈɡæn.ɪk/', example: 'Do you carry organic apples?' },
                { word: 'Receipt', translation: 'Recibo', phonetic: '/rɪˈsiːt/', example: 'May I have a receipt, please?' },
                { word: 'Discount', translation: 'Descuento', phonetic: '/ˈdɪs.kaʊnt/', example: 'Is there a discount on bakery items?' },
                { word: 'Reusable bag', translation: 'Bolsa reutilizable', phonetic: '/ˌriːˈjuː.zə.bəl bæɡ/', example: 'I brought my own reusable bag.' },
              ],
            },
          },
          {
            id: 'grocery-grammar',
            type: 'grammar',
            title: 'Grammar',
            content: {
              topic: 'Polite quantity requests',
              rule: 'Use "Could I have..." or "Quisiera..." when asking for weighed items at the counter.',
              examples: [
                { source: 'Could I have half a kilo of tomatoes?', target: '¿Me podría dar medio kilo de tomates?', highlight: 'Could I have' },
                { source: 'How much does this loaf cost?', target: '¿Cuánto cuesta esta barra de pan?', highlight: 'How much' },
              ],
            },
          },
          {
            id: 'grocery-practice',
            type: 'practice',
            title: 'Practice',
            content: {
              quizCategory: 'Grocery shopping',
              questionCount: 5,
            },
          },
          {
            id: 'grocery-summary',
            type: 'summary',
            title: 'Summary',
            content: {
              takeaways: [
                'Ask for aisles and fresh items politely',
                'Handle weights, prices, and discounts',
                'Navigate checkout and receipts effortlessly',
              ],
            },
          },
        ],
      },
      {
        id: 'lesson-airport',
        slug: 'at-the-airport',
        title: 'At the airport',
        subtitle: 'Essential phrases for your flight',
        locationCity: 'London',
        locationTag: '#Hartmann Rd, London',
        contextType: 'airport',
        imageKey: 'airport-card',
        heroImageKey: 'airplane',
        category: 'Travel',
        level: 'Travel',
        estimatedMinutes: 6,
        sortOrder: 2,
        steps: [
          {
            id: 'airport-warmup',
            type: 'warm_up',
            title: 'Warm-up',
            content: {
              intro: 'Get ready for check-in, security, and boarding announcements.',
              phrases: [
                { word: 'Boarding pass', translation: 'Tarjeta de embarque', phonetic: '/ˈbɔː.dɪŋ pɑːs/', example: 'Please show your passport and boarding pass.' },
                { word: 'Departure gate', translation: 'Puerta de embarque', phonetic: '/dɪˈpɑː.tʃər ɡeɪt/', example: 'Our departure gate changed to B14.' },
                { word: 'Carry-on', translation: 'Equipaje de mano', phonetic: '/ˈkær.i.ɒn/', example: 'Does this bag fit as a carry-on?' },
              ],
            },
          },
          {
            id: 'airport-vocab',
            type: 'vocabulary',
            title: 'Vocabulary',
            content: {
              phrases: [
                { word: 'Baggage claim', translation: 'Recogida de equipaje', phonetic: '/ˈbæɡ.ɪdʒ kleɪm/', example: 'Follow the signs to baggage claim.' },
                { word: 'Window seat', translation: 'Asiento de ventanilla', phonetic: '/ˈwɪn.dəʊ siːt/', example: 'I prefer a window seat if available.' },
                { word: 'Flight delay', translation: 'Retraso de vuelo', phonetic: '/flaɪt dɪˈleɪ/', example: 'Is there an update on the flight delay?' },
                { word: 'Customs', translation: 'Aduana', phonetic: '/ˈkʌs.təmz/', example: 'Nothing to declare at customs.' },
              ],
            },
          },
          {
            id: 'airport-grammar',
            type: 'grammar',
            title: 'Grammar',
            content: {
              topic: 'Asking for directions & schedules',
              rule: 'Combine "Where is..." / "What time does..." with clear airport nouns to get instant help.',
              examples: [
                { source: 'What time does boarding begin?', target: '¿A qué hora empieza el embarque?', highlight: 'What time does' },
                { source: 'Where is the luggage drop-off?', target: '¿Dónde está la entrega de equipaje?', highlight: 'Where is' },
              ],
            },
          },
          {
            id: 'airport-practice',
            type: 'practice',
            title: 'Practice',
            content: {
              quizCategory: 'At the airport',
              questionCount: 5,
            },
          },
          {
            id: 'airport-summary',
            type: 'summary',
            title: 'Summary',
            content: {
              takeaways: [
                'Check in and select seats with confidence',
                'Understand gate changes and boarding calls',
                'Clear security, customs, and baggage claim smoothly',
              ],
            },
          },
        ],
      },
      {
        id: 'lesson-restaurant',
        slug: 'at-a-restaurant',
        title: 'At a restaurant',
        subtitle: 'Order meals & chat with staff',
        locationCity: 'London',
        locationTag: '#Soho Bistro',
        contextType: 'restaurant',
        imageKey: 'restaurant-card',
        heroImageKey: 'restaurant-card',
        category: 'Dining',
        level: 'Beginner',
        estimatedMinutes: 5,
        sortOrder: 3,
        steps: [
          {
            id: 'restaurant-warmup',
            type: 'warm_up',
            title: 'Warm-up',
            content: {
              intro: 'Essential dining phrases right when you sit down at a table.',
              phrases: [
                { word: 'Reservation', translation: 'Reserva', phonetic: '/ˌrez.əˈveɪ.ʃən/', example: 'We have a reservation under Alex.' },
                { word: 'Allergy', translation: 'Alergia', phonetic: '/ˈæl.ə.dʒi/', example: 'I have a peanut allergy.' },
                { word: 'Beverage', translation: 'Bebida', phonetic: '/ˈbev.ər.ɪdʒ/', example: 'What complimentary beverage would you like?' },
                { word: 'Complimentary', translation: 'De cortesía', phonetic: '/ˌkɑːm.pləˈmen.tə.ri/', example: 'Sparkling water is complimentary.' },
              ],
            },
          },
          {
            id: 'restaurant-vocab',
            type: 'vocabulary',
            title: 'Vocabulary',
            content: {
              phrases: [
                { word: 'Reservation', translation: 'Reserva', phonetic: '/ˌrez.əˈveɪ.ʃən/', example: 'I made a reservation for 7 PM.' },
                { word: 'Table for two', translation: 'Mesa para dos', phonetic: '/ˈteɪ.bəl fɔː tuː/', example: 'A table for two by the window, please.' },
                { word: 'Waitress', translation: 'Camarera', phonetic: '/ˈweɪ.trəs/', example: 'The waitress recommended the seafood pasta.' },
                { word: 'Tip', translation: 'Propina', phonetic: '/tɪp/', example: 'Is the tip included in the bill?' },
              ],
            },
          },
          {
            id: 'restaurant-grammar',
            type: 'grammar',
            title: 'Grammar',
            content: {
              topic: 'Ordering naturally & dietary notes',
              rule: 'Use "I would like..." (Me gustaría...) and "Does this contain..." (¿Esto contiene...) for polite ordering.',
              examples: [
                { source: 'Could we get the bill, please?', target: '¿Nos puede traer la cuenta, por favor?', highlight: 'Could we get' },
                { source: 'I would like a table for two.', target: 'Me gustaría una mesa para dos.', highlight: 'would like' },
              ],
            },
          },
          {
            id: 'restaurant-practice',
            type: 'practice',
            title: 'Practice',
            content: {
              quizCategory: 'In the restaurant',
              questionCount: 10,
            },
          },
          {
            id: 'restaurant-summary',
            type: 'summary',
            title: 'Summary',
            content: {
              takeaways: [
                'Confirm reservations and request seating',
                'Communicate allergies and beverage choices',
                'Ask for the bill and handle tipping gracefully',
              ],
            },
          },
        ],
      },
      {
        id: 'lesson-cafe',
        slug: 'morning-cafe',
        title: 'Morning café',
        subtitle: 'Coffee, pastries & quick chats',
        locationCity: 'Madrid',
        locationTag: '#Gran Vía Café',
        contextType: 'cafe',
        imageKey: 'restaurant-card',
        heroImageKey: 'restaurant-card',
        category: 'Dining',
        level: 'Beginner',
        estimatedMinutes: 4,
        sortOrder: 4,
        steps: [
          {
            id: 'cafe-warmup',
            type: 'warm_up',
            title: 'Warm-up',
            content: {
              intro: 'Order espresso, pastries, and breakfast like a local.',
              phrases: [
                { word: 'Oat milk latte', translation: 'Café con leche de avena', phonetic: '/əʊt mɪlk ˈlɑː.teɪ/', example: 'One iced oat milk latte to go.' },
                { word: 'Croissant', translation: 'Cruasán', phonetic: '/ˈkwæs.ɒ̃/', example: 'Is the almond croissant warm?' },
              ],
            },
          },
          {
            id: 'cafe-vocab',
            type: 'vocabulary',
            title: 'Vocabulary',
            content: {
              phrases: [
                { word: 'To go', translation: 'Para llevar', phonetic: '/tə ɡəʊ/', example: 'Can I have that to go?' },
                { word: 'Wi-Fi password', translation: 'Contraseña del Wi-Fi', phonetic: '/ˈwaɪ.faɪ ˈpɑːs.wɜːd/', example: 'What is the Wi-Fi password?' },
              ],
            },
          },
          {
            id: 'cafe-grammar',
            type: 'grammar',
            title: 'Grammar',
            content: {
              topic: 'Here vs. To Go',
              rule: 'End your coffee order with "para tomar aquí" (for here) or "para llevar" (to go).',
              examples: [
                { source: 'A cappuccino to go, please.', target: 'Un capuchino para llevar, por favor.', highlight: 'to go' },
              ],
            },
          },
          {
            id: 'cafe-practice',
            type: 'practice',
            title: 'Practice',
            content: { quizCategory: 'In the restaurant', questionCount: 5 },
          },
          {
            id: 'cafe-summary',
            type: 'summary',
            title: 'Summary',
            content: { takeaways: ['Order specialty drinks', 'Ask for takeaway or dine-in', 'Scan café menus with the camera'] },
          },
        ],
      },
      {
        id: 'lesson-transit',
        slug: 'city-transit',
        title: 'City transit',
        subtitle: 'Metro tickets & directions',
        locationCity: 'Paris',
        locationTag: '#Châtelet Metro',
        contextType: 'transit',
        imageKey: 'airport-card',
        heroImageKey: 'airplane',
        category: 'Travel',
        level: 'Intermediate',
        estimatedMinutes: 5,
        sortOrder: 5,
        steps: [
          {
            id: 'transit-warmup',
            type: 'warm_up',
            title: 'Warm-up',
            content: {
              intro: 'Buy passes and navigate transfers in any city.',
              phrases: [
                { word: 'Transfer line', translation: 'Transbordo', phonetic: '/ˈtræns.fɜː laɪn/', example: 'Where do I transfer to line 4?' },
                { word: 'Day pass', translation: 'Bono diario', phonetic: '/deɪ pɑːs/', example: 'I would like a 24-hour day pass.' },
              ],
            },
          },
          {
            id: 'transit-vocab',
            type: 'vocabulary',
            title: 'Vocabulary',
            content: {
              phrases: [
                { word: 'Platform', translation: 'Andén', phonetic: '/ˈplæt.fɔːm/', example: 'Which platform goes downtown?' },
                { word: 'Next stop', translation: 'Próxima parada', phonetic: '/nekst stɒp/', example: 'Is the museum the next stop?' },
              ],
            },
          },
          {
            id: 'transit-grammar',
            type: 'grammar',
            title: 'Grammar',
            content: {
              topic: 'Confirming directions',
              rule: 'Use "Does this train go to..." to verify before boarding.',
              examples: [
                { source: 'Does this train stop at Central?', target: '¿Este tren para en Central?', highlight: 'Does this train' },
              ],
            },
          },
          {
            id: 'transit-practice',
            type: 'practice',
            title: 'Practice',
            content: { quizCategory: 'At the airport', questionCount: 5 },
          },
          {
            id: 'transit-summary',
            type: 'summary',
            title: 'Summary',
            content: { takeaways: ['Purchase metro passes', 'Confirm platforms and transfers'] },
          },
        ],
      },
    ];

    const insertLesson = db.prepare(`
      INSERT INTO lessons (id, slug, title, subtitle, location_city, location_tag, context_type, image_key, hero_image_key, category, level, estimated_minutes, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const insertStep = db.prepare(`
      INSERT INTO lesson_steps (id, lesson_id, type, title, sort_order, content_json)
      VALUES (?, ?, ?, ?, ?, ?)
    `);

    for (const l of lessonsData) {
      insertLesson.run(
        l.id,
        l.slug,
        l.title,
        l.subtitle,
        l.locationCity,
        l.locationTag,
        l.contextType,
        l.imageKey,
        l.heroImageKey,
        l.category,
        l.level,
        l.estimatedMinutes,
        l.sortOrder
      );
      l.steps.forEach((step, idx) => {
        insertStep.run(step.id, l.id, step.type, step.title, idx + 1, JSON.stringify(step.content));
      });
    }
  }

  const existingBadges = db.prepare('SELECT COUNT(*) as count FROM badges').get() as { count: number };
  if (existingBadges.count === 0) {
    const badgesData: Array<[string, string, string, string, string, string, number, string, number]> = [
      ['badge-word-collector', 'Word collector', 'Save 50 useful words to your personal word bank', 'book-open', 'gray', 'words_saved', 50, 'Save 50 words', 1],
      ['badge-explorer', 'Explorer', 'Practice lessons across real-world locations', 'globe', 'blue', 'lessons_started', 2, 'Start 2 location lessons', 2],
      ['badge-fast-learner', 'Fast learner', 'Complete a vocabulary quiz with 80%+ accuracy', 'zap', 'green', 'quiz_accuracy', 80, 'Score 80%+ on a quiz', 3],
      ['badge-streak-2', 'Spark starter', 'Keep your daily learning streak alive for 2 days', 'flame', 'orange', 'streak_days', 2, 'Reach a 2-day streak', 4],
      ['badge-menu-scanner', 'Menu scanner', 'Scan real-world text with the Promptly camera', 'camera', 'blue', 'scans_completed', 1, 'Complete 1 camera scan', 5],
      ['badge-foodie', 'Local foodie', 'Master restaurant dining phrases', 'utensils', 'green', 'category_restaurant', 1, 'Master restaurant words', 6],
      ['badge-jetsetter', 'Jetsetter', 'Practice airport & flight phrases', 'plane', 'blue', 'lesson_airport', 1, 'Practice airport lesson', 7],
      ['badge-pronunciation-pro', 'Clear speaker', 'Train with the Pronunciation Coach', 'mic', 'pink', 'pronunciation_sessions', 1, 'Complete 1 voice session', 8],
      ['badge-grammar-guru', 'Grammar builder', 'Review real-life grammar cards', 'layers', 'orange', 'grammar_steps', 1, 'Complete 1 grammar step', 9],
      ['badge-early-bird', 'Morning spark', 'Study before noon to kick off your day', 'sun', 'orange', 'study_minutes', 15, 'Study 15 minutes', 10],
      ['badge-polyglot-seed', 'Bilingual bridge', 'Translate phrases between two languages', 'repeat', 'blue', 'translations', 1, 'Translate 1 menu or sign', 11],
      ['badge-focused-60', 'Deep focus', 'Accumulate 60 minutes of study time', 'clock', 'green', 'study_minutes', 60, 'Study 60 minutes total', 12],
      ['badge-focused-120', 'Weekly champion', 'Accumulate 120 minutes of study time in a week', 'award', 'green', 'study_minutes', 120, 'Study 120 minutes', 13],
      // Remaining 16 badges to match "Badges (12/29)" total = 29
      ['badge-streak-7', 'Week warrior', 'Maintain a 7-day learning streak', 'flame', 'orange', 'streak_days', 7, 'Reach a 7-day streak', 14],
      ['badge-streak-30', 'Unstoppable', 'Maintain a 30-day learning streak', 'flame', 'orange', 'streak_days', 30, 'Reach a 30-day streak', 15],
      ['badge-words-100', 'Lexicon builder', 'Save 100 words in your Word Bank', 'book', 'blue', 'words_saved', 100, 'Save 100 words', 16],
      ['badge-words-250', 'Phrase vault', 'Save 250 words in your Word Bank', 'book', 'blue', 'words_saved', 250, 'Save 250 words', 17],
      ['badge-words-500', 'Dictionary hero', 'Save 500 words in your Word Bank', 'book', 'green', 'words_saved', 500, 'Save 500 words', 18],
      ['badge-mastered-25', 'Memory lock', 'Master 25 vocabulary words', 'check-circle', 'green', 'words_mastered', 25, 'Master 25 words', 19],
      ['badge-mastered-100', 'Fluent mind', 'Master 100 vocabulary words', 'check-circle', 'green', 'words_mastered', 100, 'Master 100 words', 20],
      ['badge-perfect-quiz', 'Flawless run', 'Score 10/10 on a vocabulary quiz', 'star', 'orange', 'perfect_quiz', 1, 'Get 100% on a quiz', 21],
      ['badge-globetrotter', 'Globetrotter', 'Explore lessons in 3 different cities', 'map', 'blue', 'cities_explored', 3, 'Explore 3 cities', 22],
      ['badge-grocery-pro', 'Market pro', 'Complete the Grocery Shopping lesson', 'shopping-bag', 'green', 'lesson_grocery', 1, 'Complete grocery lesson', 23],
      ['badge-transit-ace', 'Metro navigator', 'Complete the City Transit lesson', 'navigation', 'blue', 'lesson_transit', 1, 'Complete transit lesson', 24],
      ['badge-cafe-regular', 'Café regular', 'Complete the Morning Café lesson', 'coffee', 'orange', 'lesson_cafe', 1, 'Complete café lesson', 25],
      ['badge-night-owl', 'Night scholar', 'Complete a quick study set after 9 PM', 'moon', 'gray', 'night_study', 1, 'Study in the evening', 26],
      ['badge-camera-10', 'Visual learner', 'Scan 10 real-world menus or signs', 'camera', 'blue', 'scans_completed', 10, 'Complete 10 scans', 27],
      ['badge-helper', 'Feedback friend', 'Rate 5 camera translations', 'thumbs-up', 'green', 'feedback_count', 5, 'Rate 5 translations', 28],
      ['badge-master-all', 'Promptly legend', 'Complete every location lesson', 'trophy', 'orange', 'lessons_completed', 5, 'Complete all 5 lessons', 29],
    ];

    const stmt = db.prepare(`
      INSERT INTO badges (id, title, description, icon, color, requirement_type, requirement_value, requirement_text, sort_order)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const b of badgesData) {
      stmt.run(...b);
    }
  }
}

export function seedDemoUserIfNeeded(db: AppDatabase): number {
  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get('alex@promptly.app') as { id: number } | undefined;
  if (existing) {
    db.prepare("UPDATE users SET native_language = 'Hindi', target_language = 'English' WHERE id = ?").run(existing.id);
    return existing.id;
  }

  const hash = bcrypt.hashSync('promptly123', 10);
  const today = formatDateOffset(0);

  const result = db.prepare(`
    INSERT INTO users (email, password_hash, name, avatar_key, native_language, target_language, current_city, daily_lesson_goal, daily_word_goal, context_notifications_enabled, speech_rate, streak_days, longest_streak, last_study_date)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run('alex@promptly.app', hash, 'Alex Morgan', 'avatar', 'Hindi', 'English', 'London', 2, 20, 1, 0.92, 2, 5, today);

  const userId = Number(result.lastInsertRowid);
  seedUserStarterData(db, userId, true);
  return userId;
}

export function seedUserStarterData(db: AppDatabase, userId: number, isRichDemo = false): void {
  // Seed Airport lesson progress to 39% (Warm-up done, Vocabulary done, Grammar in_progress) matching Slide 2
  const upsertStep = db.prepare(`
    INSERT OR REPLACE INTO user_lesson_steps (user_id, lesson_id, step_id, status, score)
    VALUES (?, ?, ?, ?, ?)
  `);

  if (isRichDemo) {
  upsertStep.run(userId, 'lesson-airport', 'airport-warmup', 'completed', 100);
  upsertStep.run(userId, 'lesson-airport', 'airport-vocab', 'completed', 100);
  upsertStep.run(userId, 'lesson-airport', 'airport-grammar', 'in_progress', 45);
  upsertStep.run(userId, 'lesson-airport', 'airport-practice', 'pending', 0);
  upsertStep.run(userId, 'lesson-airport', 'airport-summary', 'pending', 0);

  upsertStep.run(userId, 'lesson-restaurant', 'restaurant-warmup', 'completed', 100);
  upsertStep.run(userId, 'lesson-restaurant', 'restaurant-vocab', 'in_progress', 60);

  upsertStep.run(userId, 'lesson-grocery', 'grocery-warmup', 'completed', 100);
  } else {
    for (const id of ['airport', 'restaurant', 'grocery']) {
      upsertStep.run(userId, `lesson-${id}`, `${id}-warmup`, 'in_progress', 0);
    }
  }

  // Seed Words matching Slide 3 ("In the restaurant (4)") + rich vocabulary categories
  const insertWord = db.prepare(`
    INSERT INTO words (user_id, source_word, translated_word, phonetic, source_lang, target_lang, category, category_icon, example_sentence, mastery_status, mastery_progress, times_reviewed, times_correct)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const starterWords: Array<[string, string, string, string, string, string, string, number, number, number]> = [
    // Exact 4 words shown in Slide 3 "In the restaurant (4)"
    ['Reservation', 'Reserva', '/ˌrez.əˈveɪ.ʃən/', 'In the restaurant', 'restaurant', 'We have a reservation for two at 8 PM.', 'new', 0, 0, 0],
    ['Table for two', 'Mesa para dos', '/ˈteɪ.bəl fɔː tuː/', 'In the restaurant', 'restaurant', 'Could we get a table for two, please?', 'learning', 55, 3, 2],
    ['Waitress', 'Camarera', '/ˈweɪ.trəs/', 'In the restaurant', 'restaurant', 'The waitress brought our sparkling water.', 'mastered', 100, 6, 6],
    ['Tip', 'Propina', '/tɪp/', 'In the restaurant', 'restaurant', 'Should we leave a tip on the table?', 'learning', 65, 4, 3],
    // Additional Slide 1 Restaurant & Dining words
    ['Allergy', 'Alergia', '/ˈæl.ə.dʒi/', 'Food & Drinks', 'cafe', 'I have a nut allergy.', 'learning', 45, 2, 1],
    ['Beverage', 'Bebida', '/ˈbev.ər.ɪdʒ/', 'Food & Drinks', 'cafe', 'Would you like a hot or cold beverage?', 'mastered', 100, 5, 5],
    ['Complimentary', 'De cortesía', '/ˌkɑːm.pləˈmen.tə.ri/', 'Food & Drinks', 'cafe', 'Bread and olive oil are complimentary.', 'new', 0, 0, 0],
    ['Order', 'Pedido', '/ˈɔː.dər/', 'Food & Drinks', 'cafe', 'Are you ready to place your order?', 'mastered', 100, 4, 4],
    ['Bill', 'La cuenta', '/bɪl/', 'Food & Drinks', 'cafe', 'Could we have the bill, please?', 'learning', 70, 3, 2],
    // Airport words
    ['Boarding pass', 'Tarjeta de embarque', '/ˈbɔː.dɪŋ pɑːs/', 'At the airport', 'airplane', 'Keep your boarding pass ready at the gate.', 'mastered', 100, 5, 5],
    ['Departure gate', 'Puerta de embarque', '/dɪˈpɑː.tʃər ɡeɪt/', 'At the airport', 'airplane', 'Walk ten minutes to departure gate B12.', 'learning', 60, 3, 2],
    ['Carry-on', 'Equipaje de mano', '/ˈkær.i.ɒn/', 'At the airport', 'airplane', 'Place your carry-on in the overhead bin.', 'learning', 40, 2, 1],
    ['Baggage claim', 'Recogida de equipaje', '/ˈbæɡ.ɪdʒ kleɪm/', 'At the airport', 'airplane', 'Wait for your suitcase at baggage claim 3.', 'new', 0, 0, 0],
    // Grocery shopping words
    ['Fresh produce', 'Productos frescos', '/freʃ ˈprɒd.juːs/', 'Grocery shopping', 'cart', 'The market is known for fresh produce.', 'mastered', 100, 4, 4],
    ['Receipt', 'Recibo', '/rɪˈsiːt/', 'Grocery shopping', 'cart', 'Do you need a paper receipt?', 'learning', 50, 2, 1],
    ['Reusable bag', 'Bolsa reutilizable', '/ˌriːˈjuː.zə.bəl bæɡ/', 'Grocery shopping', 'cart', 'I have my reusable bag with me.', 'new', 0, 0, 0],
  ];

  for (const w of starterWords) {
    insertWord.run(userId, w[0], translateCourseWord(w[0], 'Hindi'), w[2], 'English', 'Hindi', w[3], w[4], w[5], isRichDemo ? w[6] : 'new', isRichDemo ? w[7] : 0, isRichDemo ? w[8] : 0, isRichDemo ? w[9] : 0);
  }

  // Seed weekly study logs totaling 135 min & today's daily goals (1/2 lessons, 16/20 words) matching Slide 5!
  const upsertLog = db.prepare(`
    INSERT OR REPLACE INTO study_logs (user_id, study_date, lessons_completed, words_practiced, minutes_studied)
    VALUES (?, ?, ?, ?, ?)
  `);

  const week = getCurrentWeekDates();
  const demoMinutesByIdx = [22, 0, 34, 41, 38, 0, 0]; // sums to 135 min!
  const todayStr = formatDateOffset(0);

  if (isRichDemo) {
    week.forEach((day, idx) => {
      if (day.date === todayStr) {
        upsertLog.run(userId, day.date, 1, 16, Math.max(demoMinutesByIdx[idx], 28));
      } else if (!day.isFuture) {
        const mins = demoMinutesByIdx[idx];
        upsertLog.run(userId, day.date, mins > 0 ? 1 : 0, mins > 0 ? 14 : 0, mins);
      }
    });
    // Guarantee weekly total equals ~135 min even if today is Monday
    const weekSumRow = db
      .prepare('SELECT COALESCE(SUM(minutes_studied), 0) as total FROM study_logs WHERE user_id = ? AND study_date >= ? AND study_date <= ?')
      .get(userId, week[0].date, week[6].date) as { total: number };
    if (weekSumRow.total < 135) {
      const diff = 135 - weekSumRow.total;
      db.prepare('UPDATE study_logs SET minutes_studied = minutes_studied + ? WHERE user_id = ? AND study_date = ?').run(diff, userId, todayStr);
    }

    // Unlock 12 badges matching "Badges (12/29)" with Word collector locked, Explorer & Fast learner unlocked!
    const unlockedIds = [
      'badge-explorer',
      'badge-fast-learner',
      'badge-streak-2',
      'badge-menu-scanner',
      'badge-foodie',
      'badge-jetsetter',
      'badge-pronunciation-pro',
      'badge-grammar-guru',
      'badge-early-bird',
      'badge-polyglot-seed',
      'badge-focused-60',
      'badge-focused-120',
    ];
    const insertUserBadge = db.prepare('INSERT OR IGNORE INTO user_badges (user_id, badge_id) VALUES (?, ?)');
    for (const bid of unlockedIds) {
      insertUserBadge.run(userId, bid);
    }
  }

  // Seed context notifications
  const insertNotif = db.prepare(`
    INSERT OR IGNORE INTO notifications (id, user_id, title, subtitle, lesson_id, location_tag, context_type, is_read)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertNotif.run(
    `notif-rest-${userId}`,
    userId,
    "At a restaurant? It's time to practice a little!",
    "Here's a quick set of phrases to practice now.",
    'lesson-restaurant',
    '#Soho Bistro',
    'restaurant',
    0
  );
  insertNotif.run(
    `notif-air-${userId}`,
    userId,
    "At the airport? It's time to practice a little!",
    "Here's a quick set of phrases to practice now.",
    'lesson-airport',
    '#Hartmann Rd, London',
    'airport',
    0
  );
  insertNotif.run(
    `notif-groc-${userId}`,
    userId,
    'Grocery shopping nearby? Brush up on essentials!',
    'Practice checkout & fresh produce phrases in 3 minutes.',
    'lesson-grocery',
    '#Shop near home',
    'grocery',
    1
  );
}
