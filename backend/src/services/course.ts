import type { AppDatabase } from '../db/types.js';

export const LANGUAGES = ['English', 'Spanish', 'German', 'Hindi'] as const;
export type CourseLanguage = typeof LANGUAGES[number];
// English key, Spanish, German, Hindi. Course content is curated, never generated at runtime.
const VOCABULARY = [
  ['Fresh produce', 'Productos frescos', 'Frisches Obst und Gemüse', 'ताज़ी फल-सब्ज़ियाँ'],
  ['Shopping basket', 'Cesta de la compra', 'Einkaufskorb', 'खरीदारी की टोकरी'],
  ['Checkout', 'Caja', 'Kasse', 'भुगतान काउंटर'],
  ['Organic', 'Orgánico', 'Bio', 'जैविक'],
  ['Receipt', 'Recibo', 'Kassenbon', 'रसीद'],
  ['Discount', 'Descuento', 'Rabatt', 'छूट'],
  ['Reusable bag', 'Bolsa reutilizable', 'Wiederverwendbare Tasche', 'दोबारा इस्तेमाल होने वाला थैला'],
  ['Boarding pass', 'Tarjeta de embarque', 'Bordkarte', 'बोर्डिंग पास'],
  ['Departure gate', 'Puerta de embarque', 'Abfluggate', 'प्रस्थान द्वार'],
  ['Carry-on', 'Equipaje de mano', 'Handgepäck', 'हाथ में ले जाने वाला सामान'],
  ['Baggage claim', 'Recogida de equipaje', 'Gepäckausgabe', 'सामान लेने की जगह'],
  ['Window seat', 'Asiento de ventanilla', 'Fensterplatz', 'खिड़की वाली सीट'],
  ['Flight delay', 'Retraso de vuelo', 'Flugverspätung', 'उड़ान में देरी'],
  ['Customs', 'Aduana', 'Zoll', 'सीमा शुल्क'],
  ['Reservation', 'Reserva', 'Reservierung', 'आरक्षण'],
  ['Allergy', 'Alergia', 'Allergie', 'एलर्जी'],
  ['Beverage', 'Bebida', 'Getränk', 'पेय'],
  ['Complimentary', 'De cortesía', 'Kostenlos', 'मुफ़्त'],
  ['Table for two', 'Mesa para dos', 'Tisch für zwei', 'दो लोगों के लिए मेज़'],
  ['Waitress', 'Camarera', 'Kellnerin', 'महिला वेटर'],
  ['Tip', 'Propina', 'Trinkgeld', 'बख्शीश'],
  ['Order', 'Pedido', 'Bestellung', 'ऑर्डर'],
  ['Bill', 'La cuenta', 'Rechnung', 'बिल'],
  ['Oat milk latte', 'Café con leche de avena', 'Latte mit Hafermilch', 'ओट मिल्क वाली लाटे कॉफ़ी'],
  ['Croissant', 'Cruasán', 'Croissant', 'क्रोइसाँ'],
  ['To go', 'Para llevar', 'Zum Mitnehmen', 'पैक करके ले जाने के लिए'],
  ['Wi-Fi password', 'Contraseña del Wi-Fi', 'WLAN-Passwort', 'वाई-फ़ाई का पासवर्ड'],
  ['Transfer line', 'Línea de transbordo', 'Umsteigelinie', 'बदलने वाली लाइन'],
  ['Day pass', 'Bono diario', 'Tageskarte', 'एक दिन का पास'],
  ['Platform', 'Andén', 'Bahnsteig', 'प्लेटफ़ॉर्म'],
  ['Next stop', 'Próxima parada', 'Nächste Haltestelle', 'अगला पड़ाव'],
] as const;

const SENTENCES = [
  ['Could I have half a kilo of tomatoes?', '¿Me podría dar medio kilo de tomates?', 'Könnte ich ein halbes Kilo Tomaten haben?', 'क्या मुझे आधा किलो टमाटर मिल सकते हैं?'],
  ['How much does this loaf cost?', '¿Cuánto cuesta esta barra de pan?', 'Wie viel kostet dieses Brot?', 'इस ब्रेड की कीमत कितनी है?'],
  ['What time does boarding begin?', '¿A qué hora empieza el embarque?', 'Wann beginnt das Boarding?', 'बोर्डिंग कितने बजे शुरू होती है?'],
  ['Where is the luggage drop-off?', '¿Dónde está la entrega de equipaje?', 'Wo ist die Gepäckabgabe?', 'सामान कहाँ जमा करना है?'],
  ['Could we get the bill, please?', '¿Nos puede traer la cuenta, por favor?', 'Könnten wir bitte die Rechnung bekommen?', 'क्या हमें बिल मिल सकता है?'],
  ['I would like a table for two.', 'Me gustaría una mesa para dos.', 'Ich hätte gern einen Tisch für zwei.', 'मुझे दो लोगों के लिए एक मेज़ चाहिए।'],
  ['A cappuccino to go, please.', 'Un capuchino para llevar, por favor.', 'Einen Cappuccino zum Mitnehmen, bitte.', 'एक कैपुचीनो पैक कर दीजिए।'],
  ['Does this train stop at Central?', '¿Este tren para en Central?', 'Hält dieser Zug am Hauptbahnhof?', 'क्या यह ट्रेन सेंट्रल पर रुकती है?'],
] as const;

const languageIndex = (language: string) => LANGUAGES.indexOf(language as CourseLanguage);
function translate(rows: readonly (readonly string[])[], text: string, language: string): string {
  const row = rows.find((entry) => entry[0].toLowerCase() === text.toLowerCase());
  const index = languageIndex(language);
  return row && index >= 0 ? row[index] : text;
}
export function translateCourseWord(text: string, language: string): string {
  return translate(VOCABULARY, text, language);
}
export function localizeContent(content: Record<string, any>, native: string, target: string) {
  const result = { ...content };
  if (content.phrases) result.phrases = content.phrases.map((phrase: Record<string, string>) => ({
    ...phrase, word: translateCourseWord(phrase.word, target), translation: translateCourseWord(phrase.word, native),
    phonetic: target === 'English' ? phrase.phonetic : '',
    // Examples remain explicitly labelled English reference sentences until reviewed translations exist.
    example: `English reference: ${phrase.example}`,
  }));
  if (content.examples) result.examples = content.examples.map((example: Record<string, string>) => ({
    source: translate(SENTENCES, example.source, target), target: translate(SENTENCES, example.source, native), highlight: '',
  }));
  if (content.rule) result.rule = 'Read the example in your learning language, then compare it with the meaning in your language. Listen and repeat each sentence.';
  if (content.takeaways) result.takeaways = content.takeaways.map((item: string) => item.replace('Scan café menus with the camera', 'Review café vocabulary'));
  return result;
}
export function getCourse(db: AppDatabase, userId: number): { native: string; target: string } {
  const row = db.prepare('SELECT native_language, target_language FROM users WHERE id = ?').get(userId) as { native_language: string; target_language: string };
  return { native: row.native_language, target: row.target_language };
}
export function seedCourseVocabulary(db: AppDatabase, userId: number, native: string, target: string) {
  if (db.prepare('SELECT id FROM words WHERE user_id = ? AND source_lang = ? AND target_lang = ? LIMIT 1').get(userId, target, native)) return;
  const insert = db.prepare(`INSERT INTO words (user_id, source_word, translated_word, source_lang, target_lang, category, category_icon)
    VALUES (?, ?, ?, ?, ?, ?, ?)`);
  VOCABULARY.forEach((entry, index) => {
    const category = index < 7 ? 'Grocery shopping' : index < 14 ? 'At the airport' : index < 23 ? 'In the restaurant' : index < 27 ? 'Morning café' : 'City transit';
    insert.run(userId, translateCourseWord(entry[0], target), translateCourseWord(entry[0], native), target, native, category, index < 7 ? 'cart' : index < 14 ? 'airplane' : 'restaurant');
  });
}

export function courseVocabulary(native: string, target: string): Record<string, unknown>[] {
  return VOCABULARY.map((entry, index) => ({
    source_word: translateCourseWord(entry[0], target), translated_word: translateCourseWord(entry[0], native), phonetic: '',
    category: index < 7 ? 'Grocery shopping' : index < 14 ? 'At the airport' : index < 23 ? 'In the restaurant' : index < 27 ? 'Morning café' : 'City transit',
  }));
}

export function courseSentences(native: string, target: string, category: string) {
  return SENTENCES.map((entry, i) => ({
    source: entry[languageIndex(target)], meaning: entry[languageIndex(native)],
    category: i < 2 ? 'Grocery shopping' : i < 4 ? 'At the airport' : i < 6 ? 'In the restaurant' : i === 6 ? 'Morning café' : 'City transit',
  })).filter((entry) => !category || entry.category.toLowerCase() === category.toLowerCase());
}
