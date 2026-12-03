export interface ExtractedWordPair {
  sourceWord: string;
  translatedWord: string;
  phonetic: string;
  category: string;
}

interface DictionaryEntry {
  hi: string;
  es: string;
  fr: string;
  de: string;
  it: string;
  ja: string;
  phonetic: string;
  category: string;
}

const PHRASE_DICTIONARY: Record<string, DictionaryEntry> = {
  croissant: { hi: 'क्रोइसाँ', es: 'Croissant', fr: 'Croissant', de: 'Croissant', it: 'Cornetto', ja: 'クロワッサン', phonetic: '/ˈkwæs.ɒ̃/', category: 'Café & Bakery' },
  muffin: { hi: 'मफ़िन', es: 'Mollete', fr: 'Muffin', de: 'Muffin', it: 'Muffin', ja: 'マフィン', phonetic: '/ˈmʌf.ɪn/', category: 'Café & Bakery' },
  brownie: { hi: 'ब्राउनी', es: 'Brownie', fr: 'Brownie', de: 'Brownie', it: 'Brownie', ja: 'ブラウニー', phonetic: '/ˈbraʊ.ni/', category: 'Café & Bakery' },
  'egg salad': { hi: 'अंडे का सलाद', es: 'Ensalada de huevo', fr: 'Salade aux œufs', de: 'Eiersalat', it: 'Insalata di uova', ja: 'たまごサラダ', phonetic: '/eɡ ˈsæl.əd/', category: 'Café & Bakery' },
  'turkey sandwich': { hi: 'टर्की सैंडविच', es: 'Sándwich de pavo', fr: 'Sandwich à la dinde', de: 'Putensandwich', it: 'Panino al tacchino', ja: 'ターキーサンド', phonetic: '/ˈtɜː.ki ˈsæn.wɪdʒ/', category: 'Café & Bakery' },
  veggie: { hi: 'शाकाहारी', es: 'Vegetariano', fr: 'Végétarien', de: 'Vegetarisch', it: 'Vegetariano', ja: 'ベジタリアン', phonetic: '/ˈvedʒ.i/', category: 'Café & Bakery' },
  'maple syrup': { hi: 'मेपल सिरप', es: 'Jarabe de arce', fr: "Sirop d'érable", de: 'Ahornsirup', it: "Sciroppo d'acero", ja: 'メープルシロップ', phonetic: '/ˈmeɪ.pəl ˈsɪr.əp/', category: 'Café & Bakery' },
  blueberry: { hi: 'ब्लूबेरी', es: 'Arándano azul', fr: 'Myrtille', de: 'Blaubeere', it: 'Mirtillo', ja: 'ブルーベリー', phonetic: '/ˈbluː.ber.i/', category: 'Café & Bakery' },
  'chocolate chips': { hi: 'चॉकलेट के टुकड़े', es: 'Chispas de chocolate', fr: 'Pépites de chocolat', de: 'Schokostückchen', it: 'Gocce di cioccolato', ja: 'チョコチップ', phonetic: '/ˈtʃɒk.lət tʃɪps/', category: 'Café & Bakery' },
  coffee: { hi: 'कॉफ़ी', es: 'Café', fr: 'Café', de: 'Kaffee', it: 'Caffè', ja: 'コーヒー', phonetic: '/ˈkɒf.i/', category: 'Café & Bakery' },
  espresso: { hi: 'एस्प्रेसो', es: 'Expreso', fr: 'Expresso', de: 'Espresso', it: 'Espresso', ja: 'エスプレッソ', phonetic: '/esˈpres.əʊ/', category: 'Café & Bakery' },
  breakfast: { hi: 'नाश्ता', es: 'Desayuno', fr: 'Petit-déjeuner', de: 'Frühstück', it: 'Colazione', ja: '朝食', phonetic: '/ˈbrek.fəst/', category: 'Café & Bakery' },
  pastries: { hi: 'पेस्ट्री', es: 'Pastelería', fr: 'Viennoiseries', de: 'Gebäck', it: 'Pasticceria', ja: 'ペストリー', phonetic: '/ˈpeɪ.striz/', category: 'Café & Bakery' },
  reservation: { hi: 'आरक्षण', es: 'Reserva', fr: 'Réservation', de: 'Reservierung', it: 'Prenotazione', ja: '予約', phonetic: '/ˌrez.əˈveɪ.ʃən/', category: 'In the restaurant' },
  allergy: { hi: 'एलर्जी', es: 'Alergia', fr: 'Allergie', de: 'Allergie', it: 'Allergia', ja: 'アレルギー', phonetic: '/ˈæl.ə.dʒi/', category: 'In the restaurant' },
  beverage: { hi: 'पेय', es: 'Bebida', fr: 'Boisson', de: 'Getränk', it: 'Bevanda', ja: '飲み物', phonetic: '/ˈbev.ər.ɪdʒ/', category: 'In the restaurant' },
  complimentary: { hi: 'मुफ़्त', es: 'De cortesía', fr: 'Offert', de: 'Kostenlos', it: 'Omaggio', ja: '無料サービス', phonetic: '/ˌkɑːm.pləˈmen.tə.ri/', category: 'In the restaurant' },
  waitress: { hi: 'महिला वेटर', es: 'Camarera', fr: 'Serveuse', de: 'Kellnerin', it: 'Cameriera', ja: 'ウェイトレス', phonetic: '/ˈweɪ.trəs/', category: 'In the restaurant' },
  tip: { hi: 'बख्शीश', es: 'Propina', fr: 'Pourboire', de: 'Trinkgeld', it: 'Mancia', ja: 'チップ', phonetic: '/tɪp/', category: 'In the restaurant' },
  bill: { hi: 'बिल', es: 'La cuenta', fr: "L'addition", de: 'Die Rechnung', it: 'Il conto', ja: 'お会計', phonetic: '/bɪl/', category: 'In the restaurant' },
  'boarding pass': { hi: 'बोर्डिंग पास', es: 'Tarjeta de embarque', fr: "Carte d'embarquement", de: 'Bordkarte', it: "Carta d'imbarco", ja: '搭乗券', phonetic: '/ˈbɔː.dɪŋ pɑːs/', category: 'At the airport' },
  'departure gate': { hi: 'प्रस्थान द्वार', es: 'Puerta de embarque', fr: "Porte d'embarquement", de: 'Abfluggate', it: "Gate d'imbarco", ja: '搭乗口', phonetic: '/dɪˈpɑː.tʃər ɡeɪt/', category: 'At the airport' },
  'baggage claim': { hi: 'सामान लेने की जगह', es: 'Recogida de equipaje', fr: 'Retrait des bagages', de: 'Gepäckausgabe', it: 'Ritiro bagagli', ja: '手荷物受取所', phonetic: '/ˈbæɡ.ɪdʒ kleɪm/', category: 'At the airport' },
  'passport control': { hi: 'पासपोर्ट जाँच', es: 'Control de pasaportes', fr: 'Contrôle des passeports', de: 'Passkontrolle', it: 'Controllo passaporti', ja: '出入国審査', phonetic: '/ˈpɑːs.pɔːt kənˈtrəʊl/', category: 'At the airport' },
  'duty free': { hi: 'शुल्क मुक्त', es: 'Libre de impuestos', fr: 'Hors taxes', de: 'Zollfrei', it: 'Duty free', ja: '免税店', phonetic: '/ˌdjuː.ti ˈfriː/', category: 'At the airport' },
  'sparkling water': { hi: 'सोडा पानी', es: 'Agua con gas', fr: 'Eau pétillante', de: 'Sprudelwasser', it: 'Acqua frizzante', ja: '炭酸水', phonetic: '/ˈspɑː.klɪŋ ˈwɔː.tər/', category: 'In the restaurant' },
  'fresh juice': { hi: 'ताज़ा जूस', es: 'Zumo natural', fr: 'Jus frais', de: 'Frischer Saft', it: 'Succo fresco', ja: 'フレッシュジュース', phonetic: '/freʃ dʒuːs/', category: 'Café & Bakery' },
};

const LANG_KEY_MAP: Record<string, keyof Pick<DictionaryEntry, 'es' | 'fr' | 'de' | 'it' | 'ja' | 'hi'>> = {
  hindi: 'hi',
  spanish: 'es',
  es: 'es',
  french: 'fr',
  fr: 'fr',
  german: 'de',
  de: 'de',
  italian: 'it',
  it: 'it',
  japanese: 'ja',
  ja: 'ja',
};

export const SCAN_PRESETS: Record<string, { label: string; items: string[] }> = {
  cafe_menu: {
    label: 'Café Breakfast Menu',
    items: [
      'Croissant',
      'Muffin',
      'Brownie',
      'Egg Salad',
      'Turkey Sandwich',
      'Veggie',
      'Maple Syrup',
      'Blueberry',
      'Chocolate Chips',
    ],
  },
  airport_sign: {
    label: 'Airport Terminal Sign',
    items: ['Boarding Pass', 'Departure Gate', 'Baggage Claim', 'Passport Control', 'Duty Free'],
  },
  restaurant_menu: {
    label: 'Bistro Dinner Card',
    items: ['Reservation', 'Sparkling Water', 'Allergy', 'Beverage', 'Complimentary', 'Bill'],
  },
};

function translateSingleToken(term: string, sourceLang: string, targetLang: string): ExtractedWordPair {
  const clean = term.trim();
  const lower = clean.toLowerCase();
  const srcIsEnglish = sourceLang.toLowerCase().startsWith('en');
  const tgtIsEnglish = targetLang.toLowerCase().startsWith('en');

  if (srcIsEnglish) {
    const targetKey = LANG_KEY_MAP[targetLang.toLowerCase()] ?? 'es';
    const entry = PHRASE_DICTIONARY[lower];
    if (entry) {
      return {
        sourceWord: clean,
        translatedWord: entry[targetKey],
        phonetic: entry.phonetic,
        category: entry.category,
      };
    }
    return {
      sourceWord: clean,
      translatedWord: targetLang === 'English' ? clean : `${clean} (${targetKey.toUpperCase()})`,
      phonetic: `/${lower.replace(/\s+/g, ' ')}/`,
      category: 'Scanned Words',
    };
  }

  // Reverse lookup (e.g. Spanish -> English)
  const srcKey = LANG_KEY_MAP[sourceLang.toLowerCase()] ?? 'es';
  for (const [enKey, entry] of Object.entries(PHRASE_DICTIONARY)) {
    if (entry[srcKey].toLowerCase() === lower) {
      const englishTitle = enKey
        .split(' ')
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(' ');
      if (tgtIsEnglish) {
        return {
          sourceWord: clean,
          translatedWord: englishTitle,
          phonetic: entry.phonetic,
          category: entry.category,
        };
      }
      const targetKey = LANG_KEY_MAP[targetLang.toLowerCase()] ?? 'es';
      return {
        sourceWord: clean,
        translatedWord: entry[targetKey],
        phonetic: entry.phonetic,
        category: entry.category,
      };
    }
  }

  return {
    sourceWord: clean,
    translatedWord: clean,
    phonetic: `/${lower}/`,
    category: 'Scanned Words',
  };
}

export function translatePhraseList(
  rawText: string,
  sourceLang = 'English',
  targetLang = 'Spanish'
): {
  detectedText: string;
  translatedText: string;
  words: ExtractedWordPair[];
} {
  const tokens = rawText
    .split(/[/\n,;]+/)
    .map((t) => t.trim())
    .filter(Boolean);

  const effectiveTokens = tokens.length > 0 ? tokens : SCAN_PRESETS.cafe_menu.items;
  const words = effectiveTokens.map((tok) => translateSingleToken(tok, sourceLang, targetLang));

  return {
    detectedText: words.map((w) => w.sourceWord).join(' / '),
    translatedText: words.map((w) => w.translatedWord).join(' / '),
    words,
  };
}
