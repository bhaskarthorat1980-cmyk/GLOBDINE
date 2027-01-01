/**
 * English-only storage guard + Devanagari (Marathi/Hindi) phonetic transliteration helper.
 * The app supports regional UI languages while guaranteeing all saved Firestore text is pure English ASCII.
 */

export const ENGLISH_ASCII_PATTERN = /^[\x20-\x7E]*$/;
export const CODE_PATTERN = /^[A-Z0-9_-]+$/;

export function hasNonEnglishChars(value: string): boolean {
  return /[^\x20-\x7E]/.test(value);
}

export function sanitizeCode(value: string): string {
  return value.toUpperCase().replace(/[^A-Z0-9_-]/g, '');
}

const CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'ng',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'ny',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
  'क़': 'q', 'ख़': 'kh', 'ग़': 'g', 'ज़': 'z', 'ड़': 'd', 'ढ़': 'dh', 'फ़': 'f',
  'क्ष': 'ksh', 'ज्ञ': 'dny',
};

const VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo',
  'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ॲ': 'a',
};

const MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'ee', 'ु': 'u', 'ू': 'oo',
  'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au',
  'ॉ': 'o', 'ॅ': 'e',
};

const DIGITS: Record<string, string> = {
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4',
  '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
};

/**
 * Deterministic phonetic transliteration of Devanagari (Marathi/Hindi) input into readable English ASCII.
 */
export function transliterateToEnglish(input: string): string {
  if (!input) return '';
  let out = '';
  const chars = Array.from(input);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const next = chars[i + 1];

    if (DIGITS[ch] !== undefined) {
      out += DIGITS[ch];
      continue;
    }
    if (ch === '्') {
      continue;
    }
    if (ch === 'ं' || ch === 'ँ') {
      out += 'n';
      continue;
    }
    if (ch === 'ः') {
      out += 'h';
      continue;
    }
    if (VOWELS[ch]) {
      out += VOWELS[ch];
      continue;
    }
    if (MATRAS[ch]) {
      out += MATRAS[ch];
      continue;
    }
    if (CONSONANTS[ch]) {
      const base = CONSONANTS[ch];
      if (next === '्') {
        out += base;
      } else if (next && MATRAS[next]) {
        out += base;
      } else if (i === chars.length - 1 || next === ' ' || next === '-' || next === ',' || next === '.') {
        out += base;
      } else {
        out += base + 'a';
      }
      continue;
    }
    if (/^[\x20-\x7E]$/.test(ch)) {
      out += ch;
    } else if (ch === '।' || ch === '॥') {
      out += '.';
    }
  }
  return out
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\b([a-z])/g, (m) => m.toUpperCase());
}

export function ensureEnglishText(value: string, fieldLabel: string): string {
  const trimmed = value.trim();
  if (hasNonEnglishChars(trimmed)) {
    throw new Error(`${fieldLabel} must be entered in English only so database records stay standardized.`);
  }
  return trimmed;
}
