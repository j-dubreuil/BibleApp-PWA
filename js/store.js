// État et logique de l'app (portage de BibleStore.swift / BibleViewModel.kt).
import {
  SearchQuery, passage, numbers, toHebrew, overlaps, psalmNote, TORAH_BOOKS, DEUTEROCANON,
} from './text-tools.js';

const SCHEMA_VERSION = 4;

/** Au-delà, le nombre de résultats s'affiche « plus de 5 000 ». */
export const COUNT_CAP = 5000;

const LANGUAGE_BADGES = { fr: 'FR', en: 'ENG', la: 'LAT', he: 'HÉB', ar: 'AR' };

/** Versets du jour : passages connus, d'un seul verset, numérotés de la même façon dans les trois traductions
 *  (Psaumes en numérotation hébraïque, convertie pour la Vulgate). */
const VERSES_OF_THE_DAY = [
  ['GEN', 1, 1], ['JHN', 1, 1], ['PSA', 23, 1], ['MAT', 5, 9], ['ISA', 41, 10], ['1CO', 13, 4],
  ['MIC', 6, 8], ['JHN', 13, 34], ['PRO', 3, 5], ['ROM', 12, 21], ['GEN', 1, 27], ['MAT', 11, 28],
  ['PSA', 119, 105], ['1JN', 4, 8], ['DEU', 6, 4], ['LUK', 6, 31], ['ECC', 3, 1], ['JHN', 8, 32],
  ['JOS', 1, 9], ['PHP', 4, 13], ['LEV', 19, 18], ['MAT', 7, 7], ['PSA', 121, 1], ['GAL', 5, 22],
  ['1SA', 16, 7], ['JHN', 14, 6], ['ISA', 40, 31], ['EPH', 4, 32], ['EXO', 3, 14], ['LUK', 6, 36],
  ['PSA', 27, 1], ['ROM', 8, 28], ['JER', 29, 11], ['MAT', 6, 34], ['PRO', 17, 17], ['1CO', 13, 13],
  ['LAM', 3, 22], ['JHN', 15, 13], ['HEB', 11, 1], ['GEN', 12, 2], ['MAT', 5, 14], ['COL', 3, 14],
  ['PSA', 136, 1], ['ACT', 20, 35], ['JAS', 1, 19], ['EXO', 20, 12], ['1PE', 5, 7], ['1JN', 4, 18],
  ['DEU', 31, 6], ['MAT', 22, 39], ['1TH', 5, 16], ['JHN', 3, 16], ['REV', 21, 4],
];

/** Psaume en numérotation hébraïque → numéro grec et latin (pour les psaumes de la liste ci-dessus). */
function greekPsalm(n) {
  return (n >= 11 && n <= 113) || (n >= 117 && n <= 146) ? n - 1 : n;
}
const prefs = {
  get(key, fallback) {
    try {
      const value = localStorage.getItem('bible.' + key);
      return value === null ? fallback : JSON.parse(value);
    } catch {
      return fallback;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem('bible.' + key, JSON.stringify(value));
    } catch {
      // Stockage indisponible : la préférence ne sera pas retenue.
    }
  },
};

export class Store {
  constructor(db) {
    this.db = db;
    this.translations = [];
    this.books = [];
    this.verses = [];
    this.parallels = [];
    this.translationId = '';
    this.position = { book: 'GEN', chapter: 1 };
    this.selected = new Set();
    this.highlightedVerse = null;
    this.fontSize = prefs.get('fontSize', 19);
    this.introSeen = prefs.get('introSeen', false);
    this.frenchBookNames = {};
    this.suraNames = {};
    this.names = {};
    this.traditions = null;
  }

  async init() {
    const [[version]] = await this.db.query('PRAGMA user_version');
    if (version < SCHEMA_VERSION) {
      throw new Error("bible.sqlite date d'une version précédente : reconstruisez-la avec build_bible_db.py.");
    }

    this.translations = (await this.db.query(
      'SELECT id, corpus, name, language, direction, versification, psalms, tradition, license FROM translations ORDER BY sort',
    )).map(([id, corpus, name, language, direction, versification, psalms, tradition, license]) => ({
      id, corpus, name, language, rtl: direction === 'rtl', hebrewVersification: versification === 'hebrew',
      greekPsalms: psalms === 'greek', tradition, license,
    }));

    for (const [code, name] of await this.db.query("SELECT code, name FROM book_names WHERE lang = 'fr'")) {
      this.frenchBookNames[code] = name;
    }
    for (const [number, name] of await this.db.query('SELECT number, name FROM sura_names')) {
      this.suraNames[number] = name;
    }
    for (const [key, lang, form] of await this.db.query('SELECT key, lang, form FROM names')) {
      ((this.names[key] ??= {})[lang] ??= []).push(form);
    }
    await this.loadParallels();

    try {
      const response = await fetch('traditions.json');
      this.traditions = response.ok ? await response.json() : null;
    } catch {
      this.traditions = null;
    }

    const bibles = this.bibleTranslations;
    const saved = prefs.get('translationId', null);
    this.translationId = (bibles.find((t) => t.id === saved) ?? bibles[0])?.id ?? '';
    this.position = prefs.get('position', this.position);
    await this.reloadBooks();
    await this.loadChapter();
  }

  async loadParallels() {
    const rows = await this.db.query('SELECT id, kind, theme_fr, note_fr, period_fr FROM parallels ORDER BY ord');
    const refs = await this.db.query(
      'SELECT parallel_id, corpus, book_code, c1, v1, c2, v2 FROM parallel_refs ORDER BY parallel_id, corpus, ord',
    );
    const byId = new Map(rows.map(([id, kind, theme, note, period]) => [id, {
      id, kind, theme, note, period, bible: [], torah: [], quran: [],
    }]));
    for (const [pid, corpus, book, c1, v1, c2, v2] of refs) {
      byId.get(pid)?.[corpus]?.push(passage(book, c1, v1, c2, v2));
    }
    this.parallels = [...byId.values()];
  }

  // --- Lecture ---

  /** Abréviation de la langue d'une traduction (FR, ENG, LAT), affichée dans le sélecteur.
   *  Si deux traductions bibliques ont la même langue, on ajoute leur sigle pour les distinguer. */
  languageBadge(t) {
    const code = LANGUAGE_BADGES[t.language] ?? t.language.toUpperCase();
    const same = this.bibleTranslations.filter((x) => x.language === t.language).length > 1;
    return same ? `${code} ${t.id}` : code;
  }

  get bibleTranslations() { return this.translations.filter((t) => t.corpus === 'bible'); }
  translationsOf(corpus) { return this.translations.filter((t) => t.corpus === corpus); }
  get currentTranslation() { return this.translations.find((t) => t.id === this.translationId); }
  book(code) { return this.books.find((b) => b.code === code); }
  get currentBook() { return this.book(this.position.book); }
  get title() {
    const book = this.currentBook;
    return book ? `${book.name} ${this.position.chapter}` : '';
  }

  async selectTranslation(id) {
    if (id === this.translationId) return;
    this.translationId = id;
    prefs.set('translationId', id);
    await this.reloadBooks();
    await this.loadChapter();
  }

  async goTo(book, chapter, verse = null) {
    this.position = { book, chapter };
    this.highlightedVerse = verse;
    prefs.set('position', this.position);
    await this.loadChapter();
  }

  get previousPosition() {
    if (this.position.chapter > 1) return { book: this.position.book, chapter: this.position.chapter - 1 };
    const index = this.books.findIndex((b) => b.code === this.position.book);
    if (index <= 0) return null;
    const previous = this.books[index - 1];
    return { book: previous.code, chapter: previous.chapters };
  }

  get nextPosition() {
    const index = this.books.findIndex((b) => b.code === this.position.book);
    if (index < 0) return null;
    if (this.position.chapter < this.books[index].chapters) return { book: this.position.book, chapter: this.position.chapter + 1 };
    if (index + 1 >= this.books.length) return null;
    return { book: this.books[index + 1].code, chapter: 1 };
  }

  setFontSize(size) {
    this.fontSize = Math.min(34, Math.max(13, size));
    prefs.set('fontSize', this.fontSize);
  }

  markIntroSeen() {
    this.introSeen = true;
    prefs.set('introSeen', true);
  }

  get psalmNote() {
    if (this.position.book !== 'PSA') return null;
    const t = this.currentTranslation;
    return t ? psalmNote(this.position.chapter, t.greekPsalms) : null;
  }

  // --- Sélection ---

  toggleSelection(verse) {
    if (this.selected.has(verse)) this.selected.delete(verse);
    else this.selected.add(verse);
  }

  get selection() {
    if (!this.selected.size) return null;
    const list = [...this.selected];
    return passage(this.position.book, this.position.chapter, Math.min(...list), this.position.chapter, Math.max(...list));
  }

  get selectionText() {
    const sel = this.selection;
    if (!sel) return '';
    return this.verses.filter((v) => v.number >= sel.v1 && v.number <= sel.v2).map((v) => v.text).join(' ');
  }

  // --- Références et textes ---

  bookName(code) { return this.book(code)?.name ?? this.frenchBookNames[code] ?? code; }

  /** « Genèse 6:5-9:17 », « Coran 12:4-22 (Yusuf) » */
  reference(p, corpus) {
    if (corpus === 'quran') {
      const sura = this.suraNames[p.c1];
      return `Coran ${numbers(p)}${sura ? ` (${sura})` : ''}`;
    }
    return `${this.bookName(p.book)} ${numbers(p)}`;
  }

  /** Versets d'un passage, convertis en numérotation hébraïque si la traduction l'utilise. */
  async textOf(p, translation) {
    const target = translation.hebrewVersification && !this.currentTranslation?.hebrewVersification ? toHebrew(p) : p;
    return this.versesIn(translation.id, target);
  }

  async versesIn(translationId, p) {
    const rows = await this.db.query(
      `SELECT id, chapter, verse, text FROM verses
       WHERE translation_id = ? AND book_code = ? AND chapter * 1000 + verse BETWEEN ? AND ?
       ORDER BY chapter, verse`,
      [translationId, p.book, p.c1 * 1000 + p.v1, p.c2 * 1000 + p.v2],
    );
    return rows.map(([id, chapter, number, text]) => ({ id, chapter, number, text }));
  }

  // --- Récits communs ---

  parallelsMatching(p) { return this.parallels.filter((x) => x.bible.some((b) => overlaps(b, p))); }

  get parallelsInCurrentChapter() {
    const { book, chapter } = this.position;
    return this.parallels.filter((x) => x.bible.some((b) => b.book === book && chapter >= b.c1 && chapter <= b.c2));
  }

  torahPassages(parallel) {
    const list = [...parallel.torah];
    for (const b of parallel.bible) {
      if (TORAH_BOOKS.has(b.book) && !list.some((t) => t.book === b.book && t.c1 === b.c1 && t.v1 === b.v1 && t.c2 === b.c2 && t.v2 === b.v2)) {
        list.push(b);
      }
    }
    return list;
  }

  // --- Noms propres ---

  static foldKeepCase(text) {
    return SearchQuery.normalize(text).normalize('NFD').replace(/\p{Mn}+/gu, '');
  }

  /** Clés des noms propres présents dans un texte (majuscule initiale requise). */
  detectNames(text) {
    const lang = this.currentTranslation?.language ?? 'fr';
    const words = Store.foldKeepCase(text).split(/[^\p{L}]+/u).filter((w) => w && w[0] === w[0].toUpperCase() && w[0] !== w[0].toLowerCase());
    const found = [];
    for (const word of words) {
      for (const [key, forms] of Object.entries(this.names)) {
        if (found.includes(key)) continue;
        if ((forms[lang] ?? []).some((f) => word.startsWith(Store.foldKeepCase(f)))) found.push(key);
      }
    }
    return found;
  }

  nameLabel(key) { return this.names[key]?.fr?.[0] ?? key; }

  nameForms(key, translation) {
    const lang = translation.corpus === 'quran' ? 'q' + translation.language : translation.language;
    return this.names[key]?.[lang] ?? [];
  }

  // --- Page d'accueil ---

  /** Jour local, pour changer de verset et de récit chaque jour (le même pour tous ce jour-là). */
  static dayNumber(date = new Date()) {
    return Math.floor((date.getTime() - date.getTimezoneOffset() * 60000) / 86400000);
  }

  /** Verset du jour dans la traduction choisie (numérotation des Psaumes adaptée). */
  async verseOfDay(date = new Date()) {
    const t = this.currentTranslation;
    if (!t) return null;
    const start = Store.dayNumber(date) % VERSES_OF_THE_DAY.length;
    for (let k = 0; k < VERSES_OF_THE_DAY.length; k++) {
      const [book, c, v] = VERSES_OF_THE_DAY[(start + k) % VERSES_OF_THE_DAY.length];
      const chapter = book === 'PSA' && t.greekPsalms ? greekPsalm(c) : c;
      const [verse] = await this.versesIn(t.id, passage(book, chapter, v));
      if (verse) {
        return { book, chapter, verse: v, text: verse.text, reference: `${this.bookName(book)} ${chapter}:${v}` };
      }
    }
    return null;
  }

  parallelOfDay(date = new Date()) {
    if (!this.parallels.length) return null;
    // Décalage pour ne pas suivre le même rythme que le verset du jour.
    return this.parallels[(Store.dayNumber(date) * 7 + 3) % this.parallels.length];
  }

  // --- Recherche ---

  /**
   * Recherche plein texte. isStale() permet d'abandonner le comptage si une recherche plus récente attend.
   * Renvoie null si la recherche a été abandonnée, { error } si elle a échoué.
   */
  async search(fts, translationId, limit = 300, isStale = () => false) {
    if (!fts) return { hits: [], total: 0 };
    try {
      const rows = await this.db.query(
        `SELECT v.id, v.book_code, COALESCE(n.name, f.name, v.book_code), v.chapter, v.verse, v.text
         FROM verses_fts
         CROSS JOIN verses v ON v.id = verses_fts.rowid
         JOIN translations t ON t.id = v.translation_id
         LEFT JOIN book_names n ON n.code = v.book_code AND n.lang = t.language
         LEFT JOIN book_names f ON f.code = v.book_code AND f.lang = 'fr'
         WHERE verses_fts MATCH ? AND v.translation_id = ?
         ORDER BY verses_fts.rowid LIMIT ?`,
        [fts, translationId, limit],
      );
      if (isStale()) return null;
      let total = rows.length;
      if (rows.length === limit) {
        // Comptage plafonné : compter des dizaines de milliers de versets est lent sur un téléphone.
        const [[count]] = await this.db.query(
          `SELECT count(*) FROM (
             SELECT 1 FROM verses_fts CROSS JOIN verses v ON v.id = verses_fts.rowid
             WHERE verses_fts MATCH ? AND v.translation_id = ? LIMIT ?)`,
          [fts, translationId, COUNT_CAP + 1],
        );
        total = count;
      }
      return {
        hits: rows.map(([id, book, bookName, chapter, verse, text]) => ({ id, book, bookName, chapter, verse, text })),
        total,
        capped: total > COUNT_CAP,
      };
    } catch (error) {
      return { hits: [], total: 0, error: error.message };
    }
  }

  /**
   * Une seule recherche à la fois : pendant qu'elle tourne, seule la dernière demandée attend son tour,
   * les précédentes sont abandonnées (leur promesse renvoie null). Sans cela, sur un téléphone,
   * les recherches lancées à chaque lettre tapée s'empilent et le résultat se fait attendre.
   */
  searchLatest(fts, translationId, limit = 300) {
    return new Promise((resolve) => {
      this.pendingSearch?.resolve(null);
      this.pendingSearch = { fts, translationId, limit, resolve };
      if (!this.searchRunning) this.runSearchQueue();
    });
  }

  async runSearchQueue() {
    this.searchRunning = true;
    while (this.pendingSearch) {
      const job = this.pendingSearch;
      this.pendingSearch = null;
      const result = await this.search(job.fts, job.translationId, job.limit, () => this.pendingSearch !== null);
      job.resolve(this.pendingSearch ? null : result);
    }
    this.searchRunning = false;
  }

  // --- Interne ---

  async reloadBooks() {
    const rows = await this.db.query(
      `SELECT b.code, COALESCE(n.name, f.name, b.code), b.testament, tb.chapter_count
       FROM translation_books tb
       JOIN books b ON b.code = tb.book_code
       JOIN translations t ON t.id = tb.translation_id
       LEFT JOIN book_names n ON n.code = b.code AND n.lang = t.language
       LEFT JOIN book_names f ON f.code = b.code AND f.lang = 'fr'
       WHERE tb.translation_id = ? ORDER BY b.ord`,
      [this.translationId],
    );
    this.books = rows.map(([code, name, testament, chapters]) => ({
      code, name, testament, chapters, deutero: DEUTEROCANON.has(code),
    }));
    const book = this.currentBook;
    if (book) {
      this.position = { book: book.code, chapter: Math.min(Math.max(this.position.chapter, 1), Math.max(book.chapters, 1)) };
    } else if (this.books.length) {
      this.position = { book: this.books[0].code, chapter: 1 };
    }
  }

  async loadChapter() {
    this.selected = new Set();
    const { book, chapter } = this.position;
    this.verses = await this.versesIn(this.translationId, passage(book, chapter, 0, chapter, 999));
  }
}
