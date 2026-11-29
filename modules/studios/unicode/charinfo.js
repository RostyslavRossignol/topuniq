// Unicode Studio — компактна довідка про символи: назви (для поширених діапазонів), загальна категорія, писемність.
// Повна база назв Unicode важить мегабайти, тому назви будуються алгоритмічно для відомих блоків
// і доповнюються невеликою таблицею поширених символів. Категорія й писемність — через \p{…} регулярні вирази.
import { scriptOf, SCRIPT_LABELS, invisibleInfo, INVISIBLE_KINDS } from './core.js';

const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIGIT_NAMES = ['ZERO', 'ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX', 'SEVEN', 'EIGHT', 'NINE'];

const ASCII_NAMES = {
  0x20: 'SPACE', 0x21: 'EXCLAMATION MARK', 0x22: 'QUOTATION MARK', 0x23: 'NUMBER SIGN', 0x24: 'DOLLAR SIGN', 0x25: 'PERCENT SIGN',
  0x26: 'AMPERSAND', 0x27: 'APOSTROPHE', 0x28: 'LEFT PARENTHESIS', 0x29: 'RIGHT PARENTHESIS', 0x2A: 'ASTERISK', 0x2B: 'PLUS SIGN',
  0x2C: 'COMMA', 0x2D: 'HYPHEN-MINUS', 0x2E: 'FULL STOP', 0x2F: 'SOLIDUS', 0x3A: 'COLON', 0x3B: 'SEMICOLON', 0x3C: 'LESS-THAN SIGN',
  0x3D: 'EQUALS SIGN', 0x3E: 'GREATER-THAN SIGN', 0x3F: 'QUESTION MARK', 0x40: 'COMMERCIAL AT', 0x5B: 'LEFT SQUARE BRACKET',
  0x5C: 'REVERSE SOLIDUS', 0x5D: 'RIGHT SQUARE BRACKET', 0x5E: 'CIRCUMFLEX ACCENT', 0x5F: 'LOW LINE', 0x60: 'GRAVE ACCENT',
  0x7B: 'LEFT CURLY BRACKET', 0x7C: 'VERTICAL LINE', 0x7D: 'RIGHT CURLY BRACKET', 0x7E: 'TILDE',
};

const CONTROL_NAMES = {
  0x00: 'NULL', 0x07: 'BELL', 0x08: 'BACKSPACE', 0x09: 'CHARACTER TABULATION', 0x0A: 'LINE FEED (LF)', 0x0B: 'LINE TABULATION',
  0x0C: 'FORM FEED (FF)', 0x0D: 'CARRIAGE RETURN (CR)', 0x1B: 'ESCAPE', 0x7F: 'DELETE', 0x85: 'NEXT LINE (NEL)',
};

const NAMED = {
  0x00A0: 'NO-BREAK SPACE', 0x00A7: 'SECTION SIGN', 0x00A9: 'COPYRIGHT SIGN', 0x00AB: 'LEFT-POINTING DOUBLE ANGLE QUOTATION MARK',
  0x00AD: 'SOFT HYPHEN', 0x00AE: 'REGISTERED SIGN', 0x00B0: 'DEGREE SIGN', 0x00B6: 'PILCROW SIGN', 0x00B7: 'MIDDLE DOT',
  0x00BB: 'RIGHT-POINTING DOUBLE ANGLE QUOTATION MARK', 0x00D7: 'MULTIPLICATION SIGN', 0x00F7: 'DIVISION SIGN', 0x00A3: 'POUND SIGN',
  0x00A5: 'YEN SIGN', 0x00A2: 'CENT SIGN', 0x02BC: 'MODIFIER LETTER APOSTROPHE', 0x034F: 'COMBINING GRAPHEME JOINER',
  0x061C: 'ARABIC LETTER MARK', 0x115F: 'HANGUL CHOSEONG FILLER', 0x1160: 'HANGUL JUNGSEONG FILLER', 0x1680: 'OGHAM SPACE MARK',
  0x180E: 'MONGOLIAN VOWEL SEPARATOR',
  0x2000: 'EN QUAD', 0x2001: 'EM QUAD', 0x2002: 'EN SPACE', 0x2003: 'EM SPACE', 0x2004: 'THREE-PER-EM SPACE', 0x2005: 'FOUR-PER-EM SPACE',
  0x2006: 'SIX-PER-EM SPACE', 0x2007: 'FIGURE SPACE', 0x2008: 'PUNCTUATION SPACE', 0x2009: 'THIN SPACE', 0x200A: 'HAIR SPACE',
  0x200B: 'ZERO WIDTH SPACE', 0x200C: 'ZERO WIDTH NON-JOINER', 0x200D: 'ZERO WIDTH JOINER', 0x200E: 'LEFT-TO-RIGHT MARK',
  0x200F: 'RIGHT-TO-LEFT MARK', 0x2010: 'HYPHEN', 0x2011: 'NON-BREAKING HYPHEN', 0x2012: 'FIGURE DASH', 0x2013: 'EN DASH',
  0x2014: 'EM DASH', 0x2015: 'HORIZONTAL BAR', 0x2018: 'LEFT SINGLE QUOTATION MARK', 0x2019: 'RIGHT SINGLE QUOTATION MARK',
  0x201A: 'SINGLE LOW-9 QUOTATION MARK', 0x201C: 'LEFT DOUBLE QUOTATION MARK', 0x201D: 'RIGHT DOUBLE QUOTATION MARK',
  0x201E: 'DOUBLE LOW-9 QUOTATION MARK', 0x2020: 'DAGGER', 0x2021: 'DOUBLE DAGGER', 0x2022: 'BULLET', 0x2026: 'HORIZONTAL ELLIPSIS',
  0x2028: 'LINE SEPARATOR', 0x2029: 'PARAGRAPH SEPARATOR', 0x202A: 'LEFT-TO-RIGHT EMBEDDING', 0x202B: 'RIGHT-TO-LEFT EMBEDDING',
  0x202C: 'POP DIRECTIONAL FORMATTING', 0x202D: 'LEFT-TO-RIGHT OVERRIDE', 0x202E: 'RIGHT-TO-LEFT OVERRIDE',
  0x202F: 'NARROW NO-BREAK SPACE', 0x2030: 'PER MILLE SIGN', 0x2032: 'PRIME', 0x2039: 'SINGLE LEFT-POINTING ANGLE QUOTATION MARK',
  0x203A: 'SINGLE RIGHT-POINTING ANGLE QUOTATION MARK', 0x205F: 'MEDIUM MATHEMATICAL SPACE', 0x2060: 'WORD JOINER',
  0x2061: 'FUNCTION APPLICATION', 0x2062: 'INVISIBLE TIMES', 0x2063: 'INVISIBLE SEPARATOR', 0x2064: 'INVISIBLE PLUS',
  0x2066: 'LEFT-TO-RIGHT ISOLATE', 0x2067: 'RIGHT-TO-LEFT ISOLATE', 0x2068: 'FIRST STRONG ISOLATE', 0x2069: 'POP DIRECTIONAL ISOLATE',
  0x20AC: 'EURO SIGN', 0x20B4: 'HRYVNIA SIGN', 0x20E3: 'COMBINING ENCLOSING KEYCAP', 0x2116: 'NUMERO SIGN', 0x2122: 'TRADE MARK SIGN',
  0x2192: 'RIGHTWARDS ARROW', 0x2190: 'LEFTWARDS ARROW', 0x2191: 'UPWARDS ARROW', 0x2193: 'DOWNWARDS ARROW',
  0x2605: 'BLACK STAR', 0x2606: 'WHITE STAR', 0x2713: 'CHECK MARK', 0x2714: 'HEAVY CHECK MARK', 0x2705: 'WHITE HEAVY CHECK MARK',
  0x2728: 'SPARKLES', 0x2764: 'HEAVY BLACK HEART', 0x2B50: 'WHITE MEDIUM STAR', 0x27A4: 'BLACK RIGHTWARDS ARROWHEAD',
  0x25AA: 'BLACK SMALL SQUARE', 0x25CF: 'BLACK CIRCLE', 0x25CC: 'DOTTED CIRCLE', 0x26A1: 'HIGH VOLTAGE SIGN', 0x23F0: 'ALARM CLOCK',
  0x23F3: 'HOURGLASS WITH FLOWING SAND', 0x2800: 'BRAILLE PATTERN BLANK', 0x3000: 'IDEOGRAPHIC SPACE', 0x3164: 'HANGUL FILLER',
  0xFEFF: 'ZERO WIDTH NO-BREAK SPACE', 0xFFA0: 'HALFWIDTH HANGUL FILLER', 0xFFF9: 'INTERLINEAR ANNOTATION ANCHOR',
  0xFFFA: 'INTERLINEAR ANNOTATION SEPARATOR', 0xFFFB: 'INTERLINEAR ANNOTATION TERMINATOR', 0xFFFC: 'OBJECT REPLACEMENT CHARACTER',
  0xFFFD: 'REPLACEMENT CHARACTER',
  // Поширені емодзі в рекламних текстах
  0x1F525: 'FIRE', 0x1F680: 'ROCKET', 0x1F449: 'WHITE RIGHT POINTING BACKHAND INDEX', 0x1F381: 'WRAPPED PRESENT',
  0x1F389: 'PARTY POPPER', 0x1F4C5: 'CALENDAR', 0x1F4CD: 'ROUND PUSHPIN', 0x1F4BC: 'BRIEFCASE', 0x1F4A5: 'COLLISION SYMBOL',
  0x1F4B8: 'MONEY WITH WINGS', 0x1F69A: 'DELIVERY TRUCK', 0x1F4E6: 'PACKAGE', 0x1F4A1: 'ELECTRIC LIGHT BULB', 0x1F468: 'MAN',
  0x1F469: 'WOMAN', 0x1F467: 'GIRL', 0x1F466: 'BOY', 0x1F44D: 'THUMBS UP SIGN', 0x1F31F: 'GLOWING STAR', 0x1F4AC: 'SPEECH BALLOON',
  0x1F3F7: 'LABEL', 0x1F195: 'SQUARED NEW', 0x1F539: 'SMALL BLUE DIAMOND', 0x1F538: 'SMALL ORANGE DIAMOND', 0x1F3F4: 'WAVING BLACK FLAG',
  0x1F600: 'GRINNING FACE', 0x1F642: 'SLIGHTLY SMILING FACE', 0x1F60D: 'SMILING FACE WITH HEART-SHAPED EYES', 0x1F44F: 'CLAPPING HANDS SIGN',
  0x1F91D: 'HANDSHAKE', 0x1F4AA: 'FLEXED BICEPS', 0x1F4E2: 'PUBLIC ADDRESS LOUDSPEAKER', 0x1F4E3: 'CHEERING MEGAPHONE',
  0x1F3AF: 'DIRECT HIT', 0x1F4AF: 'HUNDRED POINTS SYMBOL', 0x1F6D2: 'SHOPPING TROLLEY', 0x1F48E: 'GEM STONE', 0x1F4B0: 'MONEY BAG',
  0x1F3C6: 'TROPHY', 0x1F4F1: 'MOBILE PHONE', 0x1F4BB: 'PERSONAL COMPUTER', 0x1F64C: 'PERSON RAISING BOTH HANDS IN CELEBRATION',
  0x1F60A: 'SMILING FACE WITH SMILING EYES', 0x1F602: 'FACE WITH TEARS OF JOY', 0x1F914: 'THINKING FACE', 0x1F440: 'EYES',
  0x1F6A8: 'POLICE CARS REVOLVING LIGHT', 0x1F193: 'SQUARED FREE', 0x1F4E9: 'ENVELOPE WITH DOWNWARDS ARROW ABOVE',
};

// Кирилиця U+0400–U+045F, укр. Ґ
const CYR_BASE = ['A', 'BE', 'VE', 'GHE', 'DE', 'IE', 'ZHE', 'ZE', 'I', 'SHORT I', 'KA', 'EL', 'EM', 'EN', 'O', 'PE', 'ER', 'ES', 'TE', 'U',
  'EF', 'HA', 'TSE', 'CHE', 'SHA', 'SHCHA', 'HARD SIGN', 'YERU', 'SOFT SIGN', 'E', 'YU', 'YA'];
const CYR_EXT = ['IE WITH GRAVE', 'IO', 'DJE', 'GJE', 'UKRAINIAN IE', 'DZE', 'BYELORUSSIAN-UKRAINIAN I', 'YI', 'JE', 'LJE', 'NJE', 'TSHE',
  'KJE', 'I WITH GRAVE', 'SHORT U', 'DZHE'];
const CYR_OTHER = { 0x0490: 'GHE WITH UPTURN', 0x04AE: 'STRAIGHT U', 0x04BA: 'SHHA', 0x0500: 'KOMI DE', 0x051A: 'QA', 0x051C: 'WE' };

const COMBINING = {
  0x0300: 'GRAVE ACCENT', 0x0301: 'ACUTE ACCENT', 0x0302: 'CIRCUMFLEX ACCENT', 0x0303: 'TILDE', 0x0304: 'MACRON', 0x0305: 'OVERLINE',
  0x0306: 'BREVE', 0x0307: 'DOT ABOVE', 0x0308: 'DIAERESIS', 0x0309: 'HOOK ABOVE', 0x030A: 'RING ABOVE', 0x030B: 'DOUBLE ACUTE ACCENT',
  0x030C: 'CARON', 0x0323: 'DOT BELOW', 0x0327: 'CEDILLA', 0x0328: 'OGONEK', 0x0332: 'LOW LINE', 0x0333: 'DOUBLE LOW LINE',
  0x0334: 'TILDE OVERLAY', 0x0335: 'SHORT STROKE OVERLAY', 0x0336: 'LONG STROKE OVERLAY', 0x0337: 'SHORT SOLIDUS OVERLAY',
  0x0338: 'LONG SOLIDUS OVERLAY', 0x20E5: 'REVERSE SOLIDUS OVERLAY',
};

// Блок Mathematical Alphanumeric Symbols: [початок великих, початок малих, назва стилю]
const MATH_RANGES = [
  [0x1D400, 0x1D41A, 'BOLD'], [0x1D434, 0x1D44E, 'ITALIC'], [0x1D468, 0x1D482, 'BOLD ITALIC'], [0x1D49C, 0x1D4B6, 'SCRIPT'],
  [0x1D4D0, 0x1D4EA, 'BOLD SCRIPT'], [0x1D504, 0x1D51E, 'FRAKTUR'], [0x1D538, 0x1D552, 'DOUBLE-STRUCK'], [0x1D56C, 0x1D586, 'BOLD FRAKTUR'],
  [0x1D5A0, 0x1D5BA, 'SANS-SERIF'], [0x1D5D4, 0x1D5EE, 'SANS-SERIF BOLD'], [0x1D608, 0x1D622, 'SANS-SERIF ITALIC'],
  [0x1D63C, 0x1D656, 'SANS-SERIF BOLD ITALIC'], [0x1D670, 0x1D68A, 'MONOSPACE'],
];
const MATH_DIGITS = [[0x1D7CE, 'BOLD'], [0x1D7D8, 'DOUBLE-STRUCK'], [0x1D7E2, 'SANS-SERIF'], [0x1D7EC, 'SANS-SERIF BOLD'], [0x1D7F6, 'MONOSPACE']];
const LETTERLIKE = {
  0x210E: 'PLANCK CONSTANT', 0x212C: 'SCRIPT CAPITAL B', 0x2130: 'SCRIPT CAPITAL E', 0x2131: 'SCRIPT CAPITAL F', 0x210B: 'SCRIPT CAPITAL H',
  0x2110: 'SCRIPT CAPITAL I', 0x2112: 'SCRIPT CAPITAL L', 0x2133: 'SCRIPT CAPITAL M', 0x211B: 'SCRIPT CAPITAL R', 0x212F: 'SCRIPT SMALL E',
  0x210A: 'SCRIPT SMALL G', 0x2134: 'SCRIPT SMALL O', 0x212D: 'BLACK-LETTER CAPITAL C', 0x210C: 'BLACK-LETTER CAPITAL H',
  0x2111: 'BLACK-LETTER CAPITAL I', 0x211C: 'BLACK-LETTER CAPITAL R', 0x2128: 'BLACK-LETTER CAPITAL Z', 0x2102: 'DOUBLE-STRUCK CAPITAL C',
  0x210D: 'DOUBLE-STRUCK CAPITAL H', 0x2115: 'DOUBLE-STRUCK CAPITAL N', 0x2119: 'DOUBLE-STRUCK CAPITAL P', 0x211A: 'DOUBLE-STRUCK CAPITAL Q',
  0x211D: 'DOUBLE-STRUCK CAPITAL R', 0x2124: 'DOUBLE-STRUCK CAPITAL Z',
};
const SMALL_CAPS_CP = {
  0x1D00: 'A', 0x0299: 'B', 0x1D04: 'C', 0x1D05: 'D', 0x1D07: 'E', 0xA730: 'F', 0x0262: 'G', 0x029C: 'H', 0x026A: 'I', 0x1D0A: 'J',
  0x1D0B: 'K', 0x029F: 'L', 0x1D0D: 'M', 0x0274: 'N', 0x1D0F: 'O', 0x1D18: 'P', 0xA7AF: 'Q', 0x0280: 'R', 0xA731: 'S', 0x1D1B: 'T',
  0x1D1C: 'U', 0x1D20: 'V', 0x1D21: 'W', 0x028F: 'Y', 0x1D22: 'Z',
};
const FITZPATRICK = ['TYPE-1-2', 'TYPE-3', 'TYPE-4', 'TYPE-5', 'TYPE-6'];

function asciiName(cp) {
  if (cp >= 0x41 && cp <= 0x5A) return `LATIN CAPITAL LETTER ${LETTERS[cp - 0x41]}`;
  if (cp >= 0x61 && cp <= 0x7A) return `LATIN SMALL LETTER ${LETTERS[cp - 0x61]}`;
  if (cp >= 0x30 && cp <= 0x39) return `DIGIT ${DIGIT_NAMES[cp - 0x30]}`;
  return ASCII_NAMES[cp] || '';
}

/** Офіційна назва Unicode (для поширених символів) або ''. */
export function charName(cp) {
  if (CONTROL_NAMES[cp]) return CONTROL_NAMES[cp];
  if (cp < 0x80) return asciiName(cp);
  if (NAMED[cp]) return NAMED[cp];
  if (cp >= 0x0410 && cp <= 0x042F) return `CYRILLIC CAPITAL LETTER ${CYR_BASE[cp - 0x0410]}`;
  if (cp >= 0x0430 && cp <= 0x044F) return `CYRILLIC SMALL LETTER ${CYR_BASE[cp - 0x0430]}`;
  if (cp >= 0x0400 && cp <= 0x040F) return `CYRILLIC CAPITAL LETTER ${CYR_EXT[cp - 0x0400]}`;
  if (cp >= 0x0450 && cp <= 0x045F) return `CYRILLIC SMALL LETTER ${CYR_EXT[cp - 0x0450]}`;
  if (CYR_OTHER[cp]) return `CYRILLIC CAPITAL LETTER ${CYR_OTHER[cp]}`;
  if (CYR_OTHER[cp - 1]) return `CYRILLIC SMALL LETTER ${CYR_OTHER[cp - 1]}`;
  if (cp === 0x0501) return 'CYRILLIC SMALL LETTER KOMI DE';
  if (COMBINING[cp]) return `COMBINING ${COMBINING[cp]}`;
  if (LETTERLIKE[cp]) return LETTERLIKE[cp];
  if (SMALL_CAPS_CP[cp]) return `LATIN LETTER SMALL CAPITAL ${SMALL_CAPS_CP[cp]}`;
  if (cp >= 0x1D400 && cp <= 0x1D6A3) {
    for (const [up, low, style] of MATH_RANGES) {
      if (cp >= up && cp < up + 26) return `MATHEMATICAL ${style} CAPITAL ${LETTERS[cp - up]}`;
      if (cp >= low && cp < low + 26) return `MATHEMATICAL ${style} SMALL ${LETTERS[cp - low]}`;
    }
  }
  for (const [start, style] of MATH_DIGITS) if (cp >= start && cp < start + 10) return `MATHEMATICAL ${style} DIGIT ${DIGIT_NAMES[cp - start]}`;
  if (cp >= 0xFF01 && cp <= 0xFF5E) return `FULLWIDTH ${asciiName(cp - 0xFEE0)}`;
  if (cp >= 0x24B6 && cp <= 0x24CF) return `CIRCLED LATIN CAPITAL LETTER ${LETTERS[cp - 0x24B6]}`;
  if (cp >= 0x24D0 && cp <= 0x24E9) return `CIRCLED LATIN SMALL LETTER ${LETTERS[cp - 0x24D0]}`;
  if (cp >= 0x2460 && cp <= 0x2468) return `CIRCLED DIGIT ${DIGIT_NAMES[cp - 0x2460 + 1]}`;
  if (cp === 0x24EA) return 'CIRCLED DIGIT ZERO';
  if (cp >= 0x2474 && cp <= 0x247C) return `PARENTHESIZED DIGIT ${DIGIT_NAMES[cp - 0x2474 + 1]}`;
  if (cp >= 0x249C && cp <= 0x24B5) return `PARENTHESIZED LATIN SMALL LETTER ${LETTERS[cp - 0x249C]}`;
  if (cp >= 0x1F110 && cp <= 0x1F129) return `PARENTHESIZED LATIN CAPITAL LETTER ${LETTERS[cp - 0x1F110]}`;
  if (cp >= 0x1F130 && cp <= 0x1F149) return `SQUARED LATIN CAPITAL LETTER ${LETTERS[cp - 0x1F130]}`;
  if (cp >= 0x1F150 && cp <= 0x1F169) return `NEGATIVE CIRCLED LATIN CAPITAL LETTER ${LETTERS[cp - 0x1F150]}`;
  if (cp >= 0x1F170 && cp <= 0x1F189) return `NEGATIVE SQUARED LATIN CAPITAL LETTER ${LETTERS[cp - 0x1F170]}`;
  if (cp >= 0x1F1E6 && cp <= 0x1F1FF) return `REGIONAL INDICATOR SYMBOL LETTER ${LETTERS[cp - 0x1F1E6]}`;
  if (cp >= 0x1F3FB && cp <= 0x1F3FF) return `EMOJI MODIFIER FITZPATRICK ${FITZPATRICK[cp - 0x1F3FB]}`;
  if (cp >= 0xFE00 && cp <= 0xFE0F) return `VARIATION SELECTOR-${cp - 0xFE00 + 1}`;
  if (cp >= 0xE0100 && cp <= 0xE01EF) return `VARIATION SELECTOR-${cp - 0xE0100 + 17}`;
  if (cp === 0xE0001) return 'LANGUAGE TAG';
  if (cp === 0xE007F) return 'CANCEL TAG';
  if (cp === 0xE0020) return 'TAG SPACE';
  if (cp > 0xE0020 && cp < 0xE007F) return `TAG ${asciiName(cp - 0xE0000)}`;
  // Літери з діакритикою: назва з канонічного розкладу (é → LATIN SMALL LETTER E WITH ACUTE)
  const parts = Array.from(String.fromCodePoint(cp).normalize('NFD'));
  if (parts.length > 1) {
    const baseName = charName(parts[0].codePointAt(0));
    const marks = parts.slice(1).map((m) => COMBINING[m.codePointAt(0)]);
    if (/ LETTER /.test(baseName) && marks.every(Boolean)) return `${baseName} WITH ${marks.map((m) => m.replace(/ ACCENT$/, '')).join(' AND ')}`;
  }
  return '';
}

export const CATEGORY_LABELS = {
  Lu: 'Велика літера', Ll: 'Мала літера', Lt: 'Титульна літера', Lm: 'Літера-модифікатор', Lo: 'Інша літера',
  Mn: 'Комбінуючий знак', Mc: 'Комбінуючий знак (з шириною)', Me: 'Охоплюючий знак',
  Nd: 'Цифра', Nl: 'Літерне число', No: 'Інше число',
  Pc: 'Сполучна пунктуація', Pd: 'Тире / дефіс', Ps: 'Відкривна дужка', Pe: 'Закривна дужка', Pi: 'Відкривні лапки', Pf: 'Закривні лапки', Po: 'Пунктуація',
  Sm: 'Математичний символ', Sc: 'Символ валюти', Sk: 'Символ-модифікатор', So: 'Символ',
  Zs: 'Пробіл', Zl: 'Розділювач рядків', Zp: 'Розділювач абзаців',
  Cc: 'Керуючий', Cf: 'Форматувальний', Cs: 'Сурогат', Co: 'Приватне використання', Cn: 'Не призначено',
};
const CATEGORY_RES = Object.keys(CATEGORY_LABELS).map((c) => [c, new RegExp(`^\\p{gc=${c}}$`, 'u')]);

export function generalCategory(ch) {
  for (const [c, re] of CATEGORY_RES) if (re.test(ch)) return c;
  return 'Cn';
}

const EMOJI_PRES_RE = /^\p{Extended_Pictographic}$/u;

/**
 * Повна інформація про кодову точку для інспектора.
 * flag: 'invisible' | 'control' | 'combining' | 'space' | 'emoji' | 'decor' | null
 */
export function describeChar(ch, { legit } = {}) {
  const cp = ch.codePointAt(0);
  const gc = generalCategory(ch);
  const script = scriptOf(ch);
  const inv = invisibleInfo(cp);
  let flag = null;
  if (inv) flag = inv.kind === 'space' ? 'space' : inv.kind === 'control' ? 'control' : 'invisible';
  else if (gc === 'Cc') flag = cp === 0x0A || cp === 0x0D || cp === 0x09 ? 'whitespace' : 'control';
  else if (gc === 'Mn' || gc === 'Me' || gc === 'Mc') flag = 'combining';
  else if (EMOJI_PRES_RE.test(ch)) flag = 'emoji';
  else if ((cp >= 0x1D400 && cp <= 0x1D7FF) || LETTERLIKE[cp] || (cp >= 0xFF01 && cp <= 0xFF5E) || SMALL_CAPS_CP[cp]
    || (cp >= 0x2460 && cp <= 0x24FF) || (cp >= 0x1F110 && cp <= 0x1F189)) flag = 'decor';
  return {
    cp,
    hex: 'U+' + cp.toString(16).toUpperCase().padStart(4, '0'),
    name: charName(cp),
    gc,
    gcLabel: CATEGORY_LABELS[gc] || gc,
    script,
    scriptLabel: SCRIPT_LABELS[script] || script,
    invisible: inv ? { ...inv, kindLabel: INVISIBLE_KINDS[inv.kind] } : null,
    legit: !!legit,
    flag,
  };
}

/** Як показати символ у таблиці (невидимі — маркером, комбінуючі — на пунктирному колі). */
export function displayGlyph(ch, info) {
  const cp = info.cp;
  if (cp === 0x20) return { text: '␣', marker: true };
  if (cp === 0x0A) return { text: '↵', marker: true };
  if (cp === 0x09) return { text: '⇥', marker: true };
  if (cp === 0x0D) return { text: '␍', marker: true };
  if (info.invisible) return { text: info.invisible.code, marker: true, badge: true };
  if (info.gc === 'Cc' || info.gc === 'Cf' || info.gc === 'Cs' || info.gc === 'Cn') return { text: info.hex.slice(2), marker: true, badge: true };
  if (info.flag === 'combining') return { text: '◌' + ch, marker: false };
  return { text: ch, marker: false };
}
