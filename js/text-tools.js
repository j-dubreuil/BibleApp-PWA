// Outils de texte : recherche, numérotations, époques de rédaction.
// Portage de SearchQuery.swift, Versification.swift, PsalmNumbering.swift et TextContext.swift.

export const TORAH_BOOKS = new Set(['GEN', 'EXO', 'LEV', 'NUM', 'DEU']);

/** Livres reconnus par les catholiques et les orthodoxes, absents des Bibles protestantes. */
export const DEUTEROCANON = new Set([
  'TOB', 'JDT', 'ESG', 'WIS', 'SIR', 'BAR', 'LJE', 'DAG', '1MA', '2MA', 'PS2', 'MAN', '1ES', '2ES',
]);

// --- Recherche --------------------------------------------------------------

const LIGATURES = { 'æ': 'ae', 'Æ': 'Ae', 'œ': 'oe', 'Œ': 'Oe' };
const ARABIC_LETTERS = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ى': 'ي', 'ة': 'ه', 'ؤ': 'و', 'ئ': 'ي' };
const HEBREW_MARKS = new Set([0x05BF, 0x05C1, 0x05C2, 0x05C4, 0x05C5, 0x05C7]);

/** Voyelles et accents de cantillation hébreux, voyelles (harakat) arabes. */
function isVowelMark(cp) {
  return (cp >= 0x0591 && cp <= 0x05BD) || HEBREW_MARKS.has(cp)
    || (cp >= 0x0610 && cp <= 0x061A) || (cp >= 0x064B && cp <= 0x065F) || cp === 0x0670
    || (cp >= 0x06D6 && cp <= 0x06ED) || cp === 0x0640;
}

export const SearchQuery = {
  /** Même normalisation que normalize_for_search dans build_bible_db.py. */
  normalize(text) {
    let out = '';
    for (const ch of text) {
      if (isVowelMark(ch.codePointAt(0))) continue;
      out += LIGATURES[ch] ?? ARABIC_LETTERS[ch] ?? ch;
    }
    return out;
  },

  /** Mots significatifs de la saisie (sert aussi au surlignage). */
  terms(input) {
    return SearchQuery.normalize(input).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  },

  /** `amour dieu` → tous les mots (débuts compris) ; `"dieu a tant"` → expression exacte. */
  fts(input) {
    const trimmed = input.trim();
    const words = SearchQuery.terms(trimmed);
    if (!words.length) return null;
    if (trimmed.length > 2 && trimmed.startsWith('"') && trimmed.endsWith('"')) {
      return `"${words.join(' ')}"`;
    }
    return words.map((w) => `"${w}"*`).join(' ');
  },

  /** « L'un OU l'autre » : sert à chercher des noms propres. */
  anyOf(words) {
    const all = words.flatMap((w) => SearchQuery.terms(w));
    return all.length ? all.map((w) => `"${w}"*`).join(' OR ') : null;
  },

  /** Minuscules sans accents, de MÊME longueur que l'original (pour situer les mots à surligner). */
  fold(text) {
    let out = '';
    for (let i = 0; i < text.length; i++) {
      const base = text[i].normalize('NFD')[0] ?? text[i];
      out += base.toLowerCase().length === 1 ? base.toLowerCase() : base;
    }
    return out;
  },
};

/** Minuscules sans accents (pour filtrer les listes). */
export function fold(text) {
  return text.normalize('NFD').replace(/\p{Mn}+/gu, '').toLowerCase();
}

// --- Versification (Torah en numérotation hébraïque) ---------------------------

const TO_HEBREW = [
  ['GEN', 31, 55, 55, 32, -54], ['GEN', 32, 1, 32, 32, 1],
  ['EXO', 8, 1, 4, 7, 25], ['EXO', 8, 5, 32, 8, -4],
  ['EXO', 22, 1, 1, 21, 36], ['EXO', 22, 2, 31, 22, -1],
  ['LEV', 6, 1, 7, 5, 19], ['LEV', 6, 8, 30, 6, -7],
  ['NUM', 16, 36, 50, 17, -35], ['NUM', 17, 1, 13, 17, 15],
  ['NUM', 29, 40, 40, 30, -39], ['NUM', 30, 1, 16, 30, 1],
  ['DEU', 12, 32, 32, 13, -31], ['DEU', 13, 1, 18, 13, 1],
  ['DEU', 22, 30, 30, 23, -29], ['DEU', 23, 1, 25, 23, 1],
  ['DEU', 29, 1, 1, 28, 68], ['DEU', 29, 2, 29, 29, -1],
];

function toHebrewVerse(book, chapter, verse) {
  const rule = TO_HEBREW.find(([b, c, from, to]) => b === book && c === chapter && verse >= from && verse <= to);
  return rule ? [rule[4], verse + rule[5]] : [chapter, verse];
}

export function toHebrew(p) {
  const [c1, v1] = toHebrewVerse(p.book, p.c1, p.v1);
  const [c2, v2] = toHebrewVerse(p.book, p.c2, p.v2);
  return { book: p.book, c1, v1, c2, v2 };
}

// --- Passages ---------------------------------------------------------------

export const passage = (book, c1, v1, c2 = c1, v2 = v1) => ({ book, c1, v1, c2, v2 });
export const startKey = (p) => p.c1 * 1000 + p.v1;
export const endKey = (p) => p.c2 * 1000 + p.v2;
export const overlaps = (a, b) => a.book === b.book && startKey(a) <= endKey(b) && startKey(b) <= endKey(a);
export const isInTorah = (p) => TORAH_BOOKS.has(p.book);
export const samePassage = (a, b) => a.book === b.book && a.c1 === b.c1 && a.v1 === b.v1 && a.c2 === b.c2 && a.v2 === b.v2;

/** "3:16", "3:16-18", "6:5-9:17" */
export function numbers(p) {
  if (p.c1 === p.c2) return p.v1 === p.v2 ? `${p.c1}:${p.v1}` : `${p.c1}:${p.v1}-${p.v2}`;
  return `${p.c1}:${p.v1}-${p.c2}:${p.v2}`;
}

// --- Psaumes ----------------------------------------------------------------

function sentence(match, place) {
  if (match.isPart) return `Ce psaume fait partie du Psaume ${match.numbers[0]} ${place}.`;
  if (match.numbers.length === 2) return `Ce psaume correspond aux Psaumes ${match.numbers[0]} et ${match.numbers[1]} ${place}.`;
  return `Ce psaume porte le numéro ${match.numbers[0]} ${place}.`;
}

function hebrewFromGreek(n) {
  if (n === 9) return { numbers: [9, 10], isPart: false };
  if (n >= 10 && n <= 112) return { numbers: [n + 1], isPart: false };
  if (n === 113) return { numbers: [114, 115], isPart: false };
  if (n === 114 || n === 115) return { numbers: [116], isPart: true };
  if (n >= 116 && n <= 145) return { numbers: [n + 1], isPart: false };
  if (n === 146 || n === 147) return { numbers: [147], isPart: true };
  return null;
}

function greekFromHebrew(n) {
  if (n === 9 || n === 10) return { numbers: [9], isPart: true };
  if (n >= 11 && n <= 113) return { numbers: [n - 1], isPart: false };
  if (n === 114 || n === 115) return { numbers: [113], isPart: true };
  if (n === 116) return { numbers: [114, 115], isPart: false };
  if (n >= 117 && n <= 146) return { numbers: [n - 1], isPart: false };
  if (n === 147) return { numbers: [146, 147], isPart: false };
  return null;
}

/** Note sous le titre d'un psaume (ex. Ps 22 latin = Ps 23 hébreu). */
export function psalmNote(chapter, usesGreekPsalms) {
  if (usesGreekPsalms) {
    const m = hebrewFromGreek(chapter);
    return m ? 'Numérotation grecque et latine. ' + sentence(m, 'dans les Bibles hébraïques et protestantes') : null;
  }
  const m = greekFromHebrew(chapter);
  return m ? sentence(m, 'dans la Vulgate et la liturgie orthodoxe') : null;
}

// --- Époques de rédaction (estimations d'historiens) ---------------------------

export const TextContext = {
  TORAH: 'Torah : attribuée à Moïse par la tradition ; selon les historiens, mise par écrit progressivement, sous sa forme finale vers les VIe-Ve s. av. J.-C.',
  HEBREW_BIBLE: 'Bible hébraïque : livres mis par écrit entre le VIIIe et le IIe s. av. J.-C. environ, selon les historiens.',
  DEUTEROCANON: 'Livres deutérocanoniques : écrits entre le IIIe et le Ier s. av. J.-C. environ.',
  GOSPELS: 'Évangiles : rédigés entre 65 et 100 apr. J.-C. environ, selon les historiens.',
  NEW_TESTAMENT: 'Nouveau Testament : écrit entre 50 et 100 apr. J.-C. environ.',
  QURAN: 'Coran : révélé à Mahomet entre 610 et 632 apr. J.-C. selon la tradition musulmane ; rassemblé en un recueil vers 650.',
};

const GOSPELS = new Set(['MAT', 'MRK', 'LUK', 'JHN']);
const NEW_TESTAMENT = new Set(['MAT', 'MRK', 'LUK', 'JHN', 'ACT', 'ROM', '1CO', '2CO', 'GAL', 'EPH', 'PHP', 'COL',
  '1TH', '2TH', '1TI', '2TI', 'TIT', 'PHM', 'HEB', 'JAS', '1PE', '2PE', '1JN', '2JN', '3JN', 'JUD', 'REV']);

export function writing(corpus, book) {
  if (corpus === 'quran') return TextContext.QURAN;
  if (corpus === 'torah' || TORAH_BOOKS.has(book)) return TextContext.TORAH;
  if (GOSPELS.has(book)) return TextContext.GOSPELS;
  if (NEW_TESTAMENT.has(book)) return TextContext.NEW_TESTAMENT;
  if (DEUTEROCANON.has(book)) return TextContext.DEUTEROCANON;
  return TextContext.HEBREW_BIBLE;
}

// --- HTML -------------------------------------------------------------------

/** Échappe un texte avant de l'insérer dans du HTML. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** Texte échappé, mots recherchés en gras surligné (sans tenir compte des accents ni de la casse). */
export function highlight(text, terms) {
  const folded = SearchQuery.fold(text);
  const marks = new Array(text.length).fill(false);
  for (const term of terms) {
    const needle = SearchQuery.fold(term);
    if (!needle) continue;
    let i = folded.indexOf(needle);
    while (i >= 0) {
      for (let k = i; k < i + needle.length; k++) marks[k] = true;
      i = folded.indexOf(needle, i + needle.length);
    }
  }
  let out = '';
  let open = false;
  for (let i = 0; i < text.length; i++) {
    if (marks[i] && !open) { out += '<mark>'; open = true; }
    if (!marks[i] && open) { out += '</mark>'; open = false; }
    out += esc(text[i]);
  }
  return open ? out + '</mark>' : out;
}
