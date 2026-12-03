const CODES: Record<string, string> = { English: 'en', Spanish: 'es', German: 'de', Hindi: 'hi', French: 'fr', Italian: 'it', Japanese: 'ja' };
export class ProviderError extends Error {
  constructor(message: string, public status = 503) { super(message); }
}
async function googleRequest(url: string, body: unknown, request: typeof fetch = fetch) {
  const key = process.env.GOOGLE_CLOUD_API_KEY;
  if (!key) throw new ProviderError('Live scanning requires Google Cloud Vision and Translation to be configured. Sample previews remain available.');
  try {
    const response = await request(url, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new ProviderError('The scanning provider is unavailable. Please try again later.');
    return await response.json() as any;
  } catch (error) {
    if (error instanceof ProviderError) throw error;
    throw new ProviderError('The scanning provider could not be reached. Please try again.');
  }
}
export async function detectText(imageBase64: string, request?: typeof fetch): Promise<string> {
  const result = await googleRequest('https://vision.googleapis.com/v1/images:annotate', { requests: [{ image: { content: imageBase64 }, features: [{ type: 'TEXT_DETECTION', maxResults: 1 }] }] }, request);
  if (result.responses?.[0]?.error) throw new ProviderError('The image could not be read. Please try another photo.', 422);
  const text = String(result.responses?.[0]?.fullTextAnnotation?.text ?? result.responses?.[0]?.textAnnotations?.[0]?.description ?? '').trim();
  if (!text) throw new ProviderError('No readable text was found. Try a clearer photo.', 422);
  if (text.length > 5000) throw new ProviderError('Please photograph a smaller section of text.', 422);
  return text;
}
export async function translateLive(text: string, source: string, target: string, request?: typeof fetch) {
  if (!CODES[source] || !CODES[target] || source === target) throw new ProviderError('Choose two different supported languages.', 400);
  const parts = [...new Set(text.split(/[\n/;]+/).map((part) => part.trim()).filter(Boolean))].slice(0, 30);
  const result = await googleRequest('https://translation.googleapis.com/language/translate/v2', { q: [text, ...parts], source: CODES[source], target: CODES[target], format: 'text' }, request);
  const translations = result.data?.translations;
  if (!Array.isArray(translations) || translations.length !== parts.length + 1) throw new ProviderError('The translation provider returned an incomplete result.');
  const decode = (value: string) => value.replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n))).replace(/&#x([0-9a-f]+);/gi, (_m, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  return { detectedText: text, translatedText: decode(translations[0].translatedText), words: parts.map((part, i) => ({ sourceWord: part, translatedWord: decode(translations[i + 1].translatedText), phonetic: '', category: 'Scanned words' })) };
}
