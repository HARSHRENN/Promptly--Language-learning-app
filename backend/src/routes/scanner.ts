import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth } from '../middleware/auth.js';
import { SCAN_PRESETS, translatePhraseList } from '../services/translator.js';
import { evaluateAndUnlockBadges } from '../services/progress.js';
import { detectText, ProviderError, translateLive } from '../services/cloudTranslation.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

const translateSchema = z.object({
  text: z.string().trim().min(1).max(5000).optional(),
  imageBase64: z.string().max(4_500_000).regex(/^[A-Za-z0-9+/]+={0,2}$/).optional(),
  preset: z.enum(['cafe_menu', 'airport_sign', 'restaurant_menu']).optional(),
  sourceLang: z.enum(['English', 'Spanish', 'German', 'Hindi', 'French', 'Italian', 'Japanese']).default('English'),
  targetLang: z.enum(['English', 'Spanish', 'German', 'Hindi', 'French', 'Italian', 'Japanese']).default('Spanish'),
});

const feedbackSchema = z.object({
  scanId: z.number().int(),
  feedback: z.enum(['good', 'not_really']),
});

router.get('/presets', requireAuth, (_req, res) => {
  res.json({
    presets: Object.entries(SCAN_PRESETS).map(([key, value]) => ({
      id: key,
      label: value.label,
      sampleText: value.items.join(' / '),
    })),
    supportedLanguages: [
      { name: 'English', code: 'en', flag: '🇬🇧' },
      { name: 'Spanish', code: 'es', flag: '🇪🇸' },
      { name: 'French', code: 'fr', flag: '🇫🇷' },
      { name: 'German', code: 'de', flag: '🇩🇪' },
      { name: 'Italian', code: 'it', flag: '🇮🇹' },
      { name: 'Japanese', code: 'ja', flag: '🇯🇵' },
    ],
  });
});

router.post('/scan', requireAuth, upload.single('image'), async (req, res) => {
  const parsed = translateSchema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid scanner payload' });
    return;
  }

  const { text, preset, sourceLang, targetLang, imageBase64 } = parsed.data;
  if (sourceLang === targetLang) { res.status(400).json({ error: 'Choose two different languages.' }); return; }
  const presetItems = preset ? SCAN_PRESETS[preset].items.join(' / ') : SCAN_PRESETS.cafe_menu.items.join(' / ');
  let rawInput = text && text.trim().length > 0 ? text : presetItems;

  // If scanning a preset with a non-English source language (e.g. after swapping English <-> Spanish),
  // localize the simulated camera-detected source text into sourceLang before translating to targetLang.
  if ((!text || text.trim().length === 0) && !sourceLang.toLowerCase().startsWith('en')) {
    rawInput = translatePhraseList(presetItems, 'English', sourceLang).translatedText;
  }

  let translation;
  const live = Boolean(imageBase64 || req.file || text);
  try {
    if (live) {
      const image = imageBase64 ?? req.file?.buffer.toString('base64');
      const input = image ? await detectText(image) : text!;
      translation = await translateLive(input, sourceLang, targetLang);
    } else {
      translation = translatePhraseList(rawInput, sourceLang, targetLang);
    }
  } catch (error) {
    if (error instanceof ProviderError) { res.status(error.status).json({ error: error.message }); return; }
    throw error;
  }

  const db = getDb();
  const result = db
    .prepare(`
      INSERT INTO scan_history (user_id, source_lang, target_lang, detected_text, translated_text)
      VALUES (?, ?, ?, ?, ?)
    `)
    .run(req.user!.userId, sourceLang, targetLang, translation.detectedText, translation.translatedText);

  const unlockedBadgeIds = evaluateAndUnlockBadges(db, req.user!.userId);

  res.json({
    mode: live ? 'live' : 'sample',
    scanId: Number(result.lastInsertRowid),
    sourceLang,
    targetLang,
    detectedText: translation.detectedText,
    translatedText: translation.translatedText,
    words: translation.words,
    hasImageUpload: Boolean(req.file),
    unlockedBadgeIds,
  });
});

router.post('/feedback', requireAuth, (req, res) => {
  const parsed = feedbackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid feedback payload' });
    return;
  }

  const db = getDb();
  const result = db
    .prepare('UPDATE scan_history SET feedback = ? WHERE id = ? AND user_id = ?')
    .run(parsed.data.feedback, parsed.data.scanId, req.user!.userId);

  if (result.changes === 0) {
    res.status(404).json({ error: 'Scan record not found' });
    return;
  }

  res.json({ saved: true, scanId: parsed.data.scanId, feedback: parsed.data.feedback });
});

router.get('/history', requireAuth, (req, res) => {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM scan_history WHERE user_id = ? ORDER BY id DESC LIMIT 20')
    .all(req.user!.userId);
  res.json({ history: rows });
});

export default router;
