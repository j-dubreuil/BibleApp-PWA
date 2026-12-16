// Interface de la version web : onglets, navigation, écrans.
// Mêmes écrans que les apps iPhone (SwiftUI) et Android (Compose).
import { Database } from './db.js';
import { Store, COUNT_CAP } from './store.js';
import {
  esc, highlight, fold, SearchQuery, passage, overlaps, isInTorah, writing, TextContext,
} from './text-tools.js';

const app = document.getElementById('app');
let store = null;
let installPrompt = null;

// --- Icônes (SVG à trait) -----------------------------------------------------

const svg = (path, size = 22) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`;
const ICON = {
  home: 'M3 11l9-7 9 7M5 9.5V20h5v-6h4v6h5V9.5',
  read: 'M4 19V5a2 2 0 0 1 2-2h14v16H6a2 2 0 0 0-2 2zM20 19v2H6',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  shared: 'M7 7h13l-4-4M17 17H4l4 4',
  traditions: 'M2 10l10-6 10 6M4 21h16M6 10v11M10 10v11M14 10v11M18 10v11',
  back: 'M15 18l-6-6 6-6',
  list: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  info: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 16v-5M12 8h.01',
  copy: 'M9 9h12v12H9zM5 15V5a2 2 0 0 1 2-2h10',
  share: 'M4 12v8h16v-8M12 3v13M7 8l5-5 5 5',
  close: 'M18 6L6 18M6 6l12 12',
  chevron: 'M9 6l6 6-6 6',
  quote: 'M4 15V9a4 4 0 0 1 4-4M14 15V9a4 4 0 0 1 4-4M4 15h4v4H4zM14 15h4v4h-4z',
  split: 'M6 3v6a6 6 0 0 0 6 6M18 3v6a6 6 0 0 1-6 6v6',
  merge: 'M6 21v-6a6 6 0 0 1 6-6M18 21v-6a6 6 0 0 0-6-6V3',
  clock: 'M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 7v5l3 2',
  hourglass: 'M6 3h12M6 21h12M7 3c0 5 10 6 10 9s-10 4-10 9M17 3c0 5-10 6-10 9',
  books: 'M4 4h4v16H4zM10 4h4v16h-4zM16 5l4 1-3 15-4-1z',
  calendar: 'M3 5h18v16H3zM3 10h18M8 3v4M16 3v4',
  download: 'M12 3v12M7 10l5 5 5-5M4 21h16',
  hash: 'M4 9h16M4 15h16M10 3L8 21M16 3l-2 18',
};
const KIND = {
  parallel: { label: 'Récit commun', icon: ICON.shared, cls: 'kind-parallel' },
  quote: { label: 'Citation', icon: ICON.quote, cls: 'kind-quote' },
  divergence: { label: 'Divergence', icon: ICON.split, cls: 'kind-divergence' },
};

// --- Navigation : une pile d'écrans par onglet ------------------------------------

const TABS = [
  { id: 'home', label: 'Accueil', root: { name: 'home' } },
  { id: 'read', label: 'Lire', root: { name: 'reader' } },
  { id: 'search', label: 'Rechercher', root: { name: 'search', query: '' } },
  { id: 'shared', label: 'Récits', root: { name: 'parallels' } },
  { id: 'traditions', label: 'Traditions', root: { name: 'traditions' } },
];
let tab = 'home';
const stacks = Object.fromEntries(TABS.map((t) => [t.id, [t.root]]));
const current = () => stacks[tab].at(-1);
let scrollAfterRender = null;

function push(route) {
  stacks[tab].push(route);
  history.pushState({ bible: true }, '');
  scrollAfterRender = 'top';
  render();
}

function pop() {
  if (stacks[tab].length > 1) {
    stacks[tab].pop();
    render();
  }
}

window.addEventListener('popstate', () => pop());

function openReader(verse = null) {
  stacks.read = [{ name: 'reader' }];
  tab = 'read';
  scrollAfterRender = verse ? { verse } : 'top';
  render();
}

// --- Rendu --------------------------------------------------------------------

let renderToken = 0;
let lastReaderKey = null;

async function render() {
  const token = ++renderToken;
  const route = current();
  const screen = await SCREENS[route.name](route);
  if (token !== renderToken) return;

  const canGoBack = stacks[tab].length > 1;
  app.innerHTML = `
    <header class="bar">
      <div class="bar-side">${canGoBack
        ? `<button class="icon-btn" data-action="back" aria-label="Retour">${svg(ICON.back)}</button>`
        : (screen.leading ?? '')}</div>
      <h1 class="bar-title">${esc(screen.title)}</h1>
      <div class="bar-side end">${screen.actions ?? ''}</div>
    </header>
    <main class="content ${screen.contentClass ?? ''}">${screen.body}</main>
    ${screen.bottom ? `<div class="bottom-extra">${screen.bottom}</div>` : ''}
    <nav class="tabs">${TABS.map((t) => `
      <button class="tab ${t.id === tab ? 'active' : ''}" data-action="tab" data-tab="${t.id}" aria-current="${t.id === tab ? 'page' : 'false'}">
        ${svg(ICON[t.id], 24)}<span>${t.label}</span>
      </button>`).join('')}
    </nav>`;

  screen.after?.();
  if (scrollAfterRender === 'top') window.scrollTo(0, 0);
  else if (scrollAfterRender?.verse) document.getElementById(`v${scrollAfterRender.verse}`)?.scrollIntoView({ block: 'center' });
  scrollAfterRender = null;
}

// --- Composants -----------------------------------------------------------------

function verseHtml(verses, { rtl = false } = {}) {
  let previous = null;
  return verses.map((v) => {
    const label = previous === null || previous === v.chapter ? v.number : `${v.chapter}:${v.number}`;
    previous = v.chapter;
    return `<sup>${label}</sup>${esc(v.text)} `;
  }).join('') + (rtl ? '' : '');
}

async function passageCard(p, corpus, translations, collapseAfter = 8) {
  const blocks = await Promise.all(translations.map(async (t) => [t, await store.textOf(p, t)]));
  const isLong = blocks.some(([, verses]) => verses.length > collapseAfter);
  return `
    <section class="card passage ${isLong ? 'collapsed' : ''}">
      <h3 class="ref">${esc(store.reference(p, corpus))}</h3>
      ${blocks.map(([t, verses]) => `
        <div class="block">
          ${translations.length > 1 ? `<div class="caption">${esc(t.name)}</div>` : ''}
          ${verses.length
            ? `<p class="${t.rtl ? 'rtl' : 'serif'}" dir="${t.rtl ? 'rtl' : 'ltr'}" lang="${esc(t.language)}">
                 <span class="first">${verseHtml(verses.slice(0, 3))}</span><span class="rest">${verseHtml(verses.slice(3))}</span>
               </p>`
            : '<p class="muted">Texte non disponible dans cette traduction.</p>'}
        </div>`).join('')}
      ${isLong ? '<button class="link" data-action="expand">Afficher tout le passage</button>' : ''}
    </section>`;
}

function parallelHeader(p) {
  const kind = KIND[p.kind] ?? KIND.parallel;
  return `
    <div class="parallel-header">
      <h2>${esc(p.theme)}</h2>
      <span class="badge ${kind.cls}">${svg(kind.icon, 14)} ${kind.label}</span>
      ${p.note ? `<p class="muted">${esc(p.note)}</p>` : ''}
      ${p.period ? `<p class="period">${svg(ICON.hourglass, 15)} ${esc(p.period)}</p>` : ''}
    </div>`;
}

function contextBox(writings) {
  const unique = [...new Set(writings)];
  if (!unique.length) return '';
  return `
    <aside class="context">
      <div class="context-title">${svg(ICON.clock, 15)} Contexte · Mise par écrit</div>
      ${unique.map((w) => `<p>${esc(w)}</p>`).join('')}
    </aside>`;
}

function infoButton() {
  return `<button class="icon-btn" data-action="intro" aria-label="À propos des récits en commun">${svg(ICON.info)}</button>`;
}

function row({ action, data = {}, title, subtitle = '', icon = '', badge = '' }) {
  const attrs = Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');
  return `
    <button class="row" data-action="${action}" ${attrs}>
      ${icon ? `<span class="row-icon">${svg(icon, 20)}</span>` : ''}
      <span class="row-text"><span class="row-title">${esc(title)}${badge}</span>${subtitle ? `<span class="row-sub">${esc(subtitle)}</span>` : ''}</span>
      <span class="chev">${svg(ICON.chevron, 16)}</span>
    </button>`;
}

/** Premier verset du chapitre : sa première lettre devient une lettrine. */
function withInitial(text) {
  const m = text.match(/^([^\p{L}]*)(\p{L})([\s\S]*)$/u);
  return m ? `${esc(m[1])}<span class="initial" aria-hidden="true">${esc(m[2])}</span><span class="sr-only">${esc(m[2])}</span>${esc(m[3])}` : esc(text);
}

function chapterLink(position, action, label) {
  if (!position) return '<span></span>';
  return `
    <button class="chapter-link ${action === 'nextChapter' ? 'next' : ''}" data-action="${action}">
      <span class="small muted">${label}</span>
      <span class="chapter-link-title">${esc(store.bookName(position.book))} ${position.chapter}</span>
    </button>`;
}

const isStandalone = () => window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;

// --- Écrans ------------------------------------------------------------------------

const SCREENS = {
  // Accueil
  async home() {
    const [verse, parallel] = await Promise.all([store.verseOfDay(), Promise.resolve(store.parallelOfDay())]);
    const today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
    const t = store.currentTranslation;
    const showInstall = !isStandalone() && !localStorage.getItem('bible.installDismissed');
    const kind = parallel ? (KIND[parallel.kind] ?? KIND.parallel) : null;
    const sources = parallel ? [
      ['Bible', parallel.bible.length > 0], ['Torah', store.torahPassages(parallel).length > 0], ['Coran', parallel.quran.length > 0],
    ].filter(([, present]) => present).map(([label]) => `<span class="source-mark">${label}</span>`).join('') : '';
    const traditionCount = store.traditions?.traditions.length ?? 0;

    return {
      title: 'Bible',
      body: `
        <section class="daily" aria-labelledby="daily-title">
          <p class="daily-date">${esc(today.charAt(0).toUpperCase() + today.slice(1))}</p>
          <h2 id="daily-title" class="sr-only">Verset du jour</h2>
          ${verse ? `
            <blockquote class="daily-verse">
              <p>${withInitial(verse.text)}</p>
              <footer>${esc(verse.reference)} <span class="daily-edition">${esc(t?.name ?? '')}</span></footer>
            </blockquote>
            <div class="daily-actions">
              <button class="btn gold" data-action="readAt" data-book="${esc(verse.book)}" data-chapter="${verse.chapter}" data-verse="${verse.verse}">Lire le chapitre</button>
              <button class="icon-btn" data-action="copyDaily" aria-label="Copier le verset">${svg(ICON.copy, 20)}</button>
              ${navigator.share ? `<button class="icon-btn" data-action="shareDaily" aria-label="Partager le verset">${svg(ICON.share, 20)}</button>` : ''}
            </div>` : '<p>Aucun verset disponible dans cette traduction.</p>'}
        </section>

        <button class="resume" data-action="resume">
          <span class="resume-icon">${svg(ICON.read, 22)}</span>
          <span class="row-text">
            <span class="small muted">Reprendre la lecture</span>
            <span class="resume-title">${esc(store.title)}</span>
            <span class="small muted">${esc(t?.name ?? '')}</span>
          </span>
          <span class="chev">${svg(ICON.chevron, 18)}</span>
        </button>

        <form class="home-search" data-submit="homeSearch" role="search">
          <label for="home-q" class="home-label">Chercher dans la Bible</label>
          <div class="home-search-row">
            <input id="home-q" class="field" type="search" name="q" placeholder="Un mot, ou &quot;une expression&quot;" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
            <button class="icon-btn search-go" type="submit" aria-label="Rechercher">${svg(ICON.search, 20)}</button>
          </div>
        </form>

        ${parallel ? `
          <h3 class="section">Récit commun du jour</h3>
          <button class="feature ${kind.cls}" data-action="openSharedOfDay" data-id="${esc(parallel.id)}">
            <span class="feature-title">${esc(parallel.theme)}</span>
            ${parallel.period ? `<span class="feature-text">${esc(parallel.period)}</span>` : ''}
            <span class="theme-meta"><span class="theme-kind">${kind.label}</span>${sources}</span>
          </button>
          <button class="link" data-action="tab" data-tab="shared">Voir les ${store.parallels.length} récits communs</button>` : ''}

        <h3 class="section">Découvrir</h3>
        <div class="discover">
          <button class="discover-card" data-action="tab" data-tab="traditions">
            <span class="discover-icon">${svg(ICON.traditions, 24)}</span>
            <span class="discover-title">Traditions chrétiennes</span>
            <span class="small muted">${traditionCount} courants présentés de la même façon</span>
          </button>
          <button class="discover-card" data-action="homeTimeline">
            <span class="discover-icon">${svg(ICON.calendar, 24)}</span>
            <span class="discover-title">Frise chronologique</span>
            <span class="small muted">Christianisme, judaïsme et islam : textes et séparations</span>
          </button>
          <button class="discover-card" data-action="homeCanon">
            <span class="discover-icon">${svg(ICON.books, 24)}</span>
            <span class="discover-title">66, 73 ou 81 livres ?</span>
            <span class="small muted">Pourquoi les Bibles diffèrent</span>
          </button>
          <button class="discover-card" data-action="homeIntro">
            <span class="discover-icon">${svg(ICON.info, 24)}</span>
            <span class="discover-title">Bible, Torah et Coran</span>
            <span class="small muted">Ce que l'app rapproche, et ce qu'elle ne prétend pas faire</span>
          </button>
        </div>

        ${showInstall ? `
          <div class="install-banner">
            <button class="install-open" data-action="install">${svg(ICON.download, 18)} Installer l'app sur votre téléphone</button>
            <button class="icon-btn small" data-action="dismissInstall" aria-label="Masquer">${svg(ICON.close, 16)}</button>
          </div>` : ''}
        <button class="link footer-link" data-action="sources">Sources et licences des textes</button>`,
    };
  },

  // Lecture
  async reader() {
    const t = store.currentTranslation;
    const sel = store.selection;
    const chips = store.parallelsInCurrentChapter.map((p) =>
      `<button class="chip" data-action="openParallel" data-id="${esc(p.id)}">${svg((KIND[p.kind] ?? KIND.parallel).icon, 15)} ${esc(p.theme)}</button>`).join('');
    const note = store.psalmNote;
    const key = `${store.translationId}/${store.position.book}/${store.position.chapter}`;
    const enter = key !== lastReaderKey;
    lastReaderKey = key;

    return {
      title: store.title,
      leading: `<button class="icon-btn" data-action="books" aria-label="Livres">${svg(ICON.list)}</button>`,
      actions: `
        <label class="select-wrap"><span class="sr-only">Traduction</span>
          <select data-change="translation">${store.bibleTranslations.map((x) =>
            `<option value="${esc(x.id)}" title="${esc(x.name)}" ${x.id === store.translationId ? 'selected' : ''}>${esc(store.languageBadge(x))}</option>`).join('')}
          </select>
        </label>`,
      body: `
        <header class="chapter-head">
          <button class="book-name" data-action="chapters" data-book="${esc(store.position.book)}">${esc(store.currentBook?.name ?? '')}</button>
          <p class="chapter-num" aria-label="Chapitre ${store.position.chapter}">${store.position.chapter}</p>
          <p class="edition">${esc(t?.name ?? '')}</p>
        </header>
        <article class="page ${enter ? 'enter' : ''}">
          ${chips ? `<div class="chips">${chips}</div>` : ''}
          ${note ? `<button class="note" data-action="canon">${svg(ICON.hash, 15)} ${esc(note)}</button>` : ''}
          <div class="verses" style="font-size:${store.fontSize}px">
            ${store.verses.map((v, i) => `
              <p id="v${v.number}" class="verse ${store.selected.has(v.number) ? 'selected' : ''} ${v.number === store.highlightedVerse ? 'highlighted' : ''}"
                 data-action="toggleVerse" data-n="${v.number}" role="button" tabindex="0" aria-pressed="${store.selected.has(v.number)}">
                <span class="vn">${v.number}</span><span class="vt">${i === 0 ? withInitial(v.text) : esc(v.text)}</span>
              </p>`).join('')}
          </div>
          ${sel ? '' : '<p class="hint">Touchez des versets pour les sélectionner : vous verrez les récits que la Torah et le Coran partagent avec eux.</p>'}
          <div class="font-size" role="group" aria-label="Taille du texte">
            <button class="btn small" data-action="fontSmaller" aria-label="Réduire le texte">A−</button>
            <button class="btn small" data-action="fontBigger" aria-label="Agrandir le texte">A+</button>
          </div>
        </article>
        <nav class="chapter-nav" aria-label="Chapitres">
          ${chapterLink(store.previousPosition, 'prevChapter', 'Chapitre précédent')}
          ${chapterLink(store.nextPosition, 'nextChapter', 'Chapitre suivant')}
        </nav>`,
      bottom: sel ? `
        <div class="selection-bar">
          <span class="selection-ref">${esc(store.reference(sel, 'bible'))}</span>
          <button class="icon-btn" data-action="copySelection" aria-label="Copier">${svg(ICON.copy, 20)}</button>
          ${navigator.share ? `<button class="icon-btn" data-action="shareSelection" aria-label="Partager">${svg(ICON.share, 20)}</button>` : ''}
          <button class="btn primary" data-action="compare">Récits communs</button>
          <button class="icon-btn" data-action="clearSelection" aria-label="Annuler la sélection">${svg(ICON.close, 20)}</button>
        </div>` : '',
    };
  },

  async books() {
    const groups = { OT: 'Ancien Testament', NT: 'Nouveau Testament', AP: 'Appendice' };
    return {
      title: 'Livres',
      body: `
        <input class="field" type="search" placeholder="Filtrer les livres" data-input="filterRows" aria-label="Filtrer les livres">
        <div class="list">${row({ action: 'canon', title: 'Pourquoi certaines Bibles ont plus de livres ?', icon: ICON.books })}</div>
        ${Object.entries(groups).map(([code, label]) => {
          const books = store.books.filter((b) => b.testament === code);
          if (!books.length) return '';
          return `<h3 class="section">${label}</h3>
            <div class="list">${books.map((b) => `<div class="filterable" data-name="${esc(fold(b.name))}">${row({
              action: 'chapters', data: { book: b.code }, title: b.name,
              badge: b.deutero ? ' <span class="tag">Deutérocanonique</span>' : '',
            })}</div>`).join('')}</div>`;
        }).join('')}`,
    };
  },

  async chapters(route) {
    const book = store.book(route.book);
    const count = Math.max(book?.chapters ?? 1, 1);
    return {
      title: book?.name ?? route.book,
      body: `<div class="grid">${Array.from({ length: count }, (_, i) => i + 1).map((c) => {
        const isCurrent = route.book === store.position.book && c === store.position.chapter;
        return `<button class="btn ${isCurrent ? 'primary' : ''}" data-action="goChapter" data-book="${esc(route.book)}" data-chapter="${c}">${c}</button>`;
      }).join('')}</div>`,
    };
  },

  // Recherche
  async search(route) {
    return {
      title: 'Rechercher',
      body: `
        <form class="search-form" data-submit="search" role="search">
          <input class="field" type="search" name="q" placeholder="Mot, ou &quot;expression exacte&quot;" value="${esc(route.query)}" data-input="search" aria-label="Rechercher dans la Bible" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search">
          <button class="btn primary" type="submit">Rechercher</button>
        </form>
        <div id="search-results"></div>`,
      after: () => runSearch(route),
    };
  },

  // Récits en commun à partir d'une sélection
  async compare(route) {
    if (!route.corpus) {
      route.corpus = isInTorah(route.passage) ? 'torah' : 'quran';
      route.kw = { torah: null, quran: null };
    }
    const current = store.currentTranslation;
    const matching = store.parallelsMatching(route.passage);
    const corpus = route.corpus;
    const translations = store.translationsOf(corpus);
    let content = '';

    if (!translations.length) {
      content = `<p class="muted">Aucun texte ${corpus === 'torah' ? 'de la Torah' : 'du Coran'} n'est installé dans la base.</p>`;
    } else if (corpus === 'torah') {
      if (isInTorah(route.passage)) {
        content += `<h3 class="section">Même passage dans la Torah</h3>${await passageCard(route.passage, 'torah', translations)}`;
      }
      const linked = matching.filter((p) => store.torahPassages(p).length);
      for (const p of linked) {
        const passages = store.torahPassages(p).filter((x) => !overlaps(x, route.passage));
        if (passages.length) {
          content += parallelHeader(p);
          for (const x of passages) content += await passageCard(x, 'torah', translations);
        }
      }
      if (!isInTorah(route.passage) && !linked.length) {
        content += '<p class="muted">Aucun passage de la Torah n\'est répertorié pour cette sélection.</p>';
      }
    } else {
      const linked = matching.filter((p) => p.quran.length);
      if (!linked.length) content += '<p class="muted">Aucun passage n\'est répertorié pour cette sélection. Vous pouvez chercher des mots ci-dessous.</p>';
      for (const p of linked) {
        content += parallelHeader(p);
        for (const x of p.quran) content += await passageCard(x, 'quran', translations);
      }
    }

    if (!store.introSeen) {
      store.markIntroSeen();
      setTimeout(() => push({ name: 'intro' }), 0);
    }

    return {
      title: 'Récits en commun',
      actions: infoButton(),
      body: `
        ${current ? await passageCard(route.passage, 'bible', [current]) : ''}
        <div class="segmented" role="tablist">
          <button role="tab" class="${corpus === 'torah' ? 'active' : ''}" aria-selected="${corpus === 'torah'}" data-action="setCorpus" data-corpus="torah">Torah</button>
          <button role="tab" class="${corpus === 'quran' ? 'active' : ''}" aria-selected="${corpus === 'quran'}" data-action="setCorpus" data-corpus="quran">Coran</button>
        </div>
        ${contextBox([writing('bible', route.passage.book), corpus === 'torah' ? TextContext.TORAH : TextContext.QURAN])}
        ${content}
        ${translations.length ? '<div id="keyword"></div>' : ''}`,
      after: () => translations.length && renderKeyword(route),
    };
  },

  async parallels() {
    return {
      title: 'Récits communs',
      actions: infoButton(),
      body: `
        <p class="muted">Des textes d'époques différentes qui partagent des personnages et des récits.</p>
        <input class="field" type="search" placeholder="Filtrer les thèmes" data-input="filterRows" aria-label="Filtrer les thèmes">
        <div class="list themes">${store.parallels.map((p) => {
          const kind = KIND[p.kind] ?? KIND.parallel;
          const sources = [
            ['Bible', p.bible.length > 0],
            ['Torah', store.torahPassages(p).length > 0],
            ['Coran', p.quran.length > 0],
          ].filter(([, present]) => present).map(([label]) => `<span class="source-mark">${label}</span>`).join('');
          return `<div class="filterable" data-name="${esc(fold(p.theme))}">
            <button class="row theme ${kind.cls}" data-action="openParallel" data-id="${esc(p.id)}">
              <span class="row-text">
                <span class="row-title">${esc(p.theme)}</span>
                <span class="theme-meta"><span class="theme-kind">${kind.label}</span>${sources}</span>
              </span>
              <span class="chev">${svg(ICON.chevron, 16)}</span>
            </button></div>`;
        }).join('')}</div>
        <p class="muted small">Rapprochements proposés à titre d'étude. Chaque tradition lit et interprète ces textes à sa manière.</p>
        <div class="list">${row({ action: 'sources', title: 'Sources et licences des textes' })}${row({ action: 'install', title: "Installer l'app sur votre téléphone", icon: ICON.download })}</div>`,
    };
  },

  async parallel(route) {
    const p = store.parallels.find((x) => x.id === route.id);
    if (!p) return { title: 'Thème introuvable', body: '' };
    const torah = store.translationsOf('torah');
    const quran = store.translationsOf('quran');
    const torahPassages = store.torahPassages(p);
    const writings = [
      ...p.bible.map((b) => writing('bible', b.book)),
      ...(torah.length && torahPassages.length ? [TextContext.TORAH] : []),
      ...(quran.length && p.quran.length ? [TextContext.QURAN] : []),
    ];
    let body = parallelHeader(p) + contextBox(writings);
    const current = store.currentTranslation;
    if (current) {
      body += '<h3 class="section">Bible</h3>';
      for (const b of p.bible) {
        body += await passageCard(b, 'bible', [current]);
        body += `<button class="link" data-action="readAt" data-book="${esc(b.book)}" data-chapter="${b.c1}" data-verse="${b.v1}">Lire dans la Bible</button>`;
      }
    }
    if (torah.length && torahPassages.length) {
      body += '<h3 class="section">Torah</h3>';
      for (const x of torahPassages) body += await passageCard(x, 'torah', torah);
    }
    if (quran.length && p.quran.length) {
      body += '<h3 class="section">Coran</h3>';
      for (const x of p.quran) body += await passageCard(x, 'quran', quran);
    }
    return { title: p.theme, body };
  },

  async intro() {
    const point = (ok, text) => `<li class="${ok ? 'ok' : 'no'}">${svg(ok ? 'M20 6L9 17l-5-5' : ICON.close, 18)}<span>${esc(text)}</span></li>`;
    return {
      title: 'Récits en commun',
      body: `
        <p>La Bible, la Torah et le Coran sont des textes d'origines et d'époques différentes. Ils partagent pourtant de nombreux personnages et récits : Adam, Noé, Abraham, Joseph, Moïse, Marie, Jésus…</p>
        <h3 class="section">Ce que fait l'app</h3>
        <ul class="points">
          ${point(true, 'Elle rapproche des passages qui parlent du même personnage ou du même récit.')}
          ${point(true, "La Torah correspond aux cinq premiers livres de la Bible (Genèse à Deutéronome) : pour ces livres, l'app montre le même passage en hébreu et dans sa traduction anglaise de référence pour les lecteurs juifs (JPS 1917).")}
          ${point(true, "Chaque thème indique l'époque racontée et l'époque où chaque texte a été mis par écrit.")}
        </ul>
        <h3 class="section">Ce qu'elle ne prétend pas faire</h3>
        <ul class="points">
          ${point(false, "Affirmer que ces textes disent la même chose : les récits diffèrent souvent, et l'app le signale (« Divergence »).")}
          ${point(false, "Établir une chronologie commune : le Coran ne suit pas l'ordre des récits bibliques, et les textes ont été écrits à des siècles d'écart.")}
          ${point(false, 'Trancher entre les traditions : chacune lit et interprète ces textes à sa manière.')}
        </ul>
        <p class="muted small">Les dates de rédaction sont des estimations d'historiens ; la tradition de chaque religion est indiquée quand elle diffère.</p>`,
      bottom: '<div class="bottom-button"><button class="btn primary wide" data-action="back">J\'ai compris</button></div>',
    };
  },

  async sources() {
    const corpora = [['bible', 'Bible'], ['torah', 'Torah'], ['quran', 'Coran']];
    return {
      title: 'Sources et licences',
      body: corpora.map(([c, label]) => {
        const list = store.translationsOf(c);
        if (!list.length) return '';
        return `<h3 class="section">${label}</h3><div class="card">${list.map((t) => `
          <div class="source"><strong>${esc(t.name)}</strong>
            ${t.tradition ? `<span>${esc(t.tradition)}</span>` : ''}
            <span class="muted small">${esc(t.license)}</span></div>`).join('')}</div>`;
      }).join('') + `
        <h3 class="section">Liens</h3>
        <div class="card"><a href="https://ebible.org" target="_blank" rel="noopener">eBible.org</a><br>
        <a href="https://tanzil.net" target="_blank" rel="noopener">Tanzil Project — tanzil.net</a></div>`,
    };
  },

  // Traditions
  async traditions() {
    const data = store.traditions;
    if (!data) return { title: 'Traditions chrétiennes', body: '<p class="muted">Le fichier traditions.json est absent.</p>' };
    return {
      title: 'Traditions chrétiennes',
      body: `
        <h3 class="section">Repères</h3>
        <div class="list">
          ${row({ action: 'timeline', title: 'Frise chronologique', icon: ICON.calendar })}
          ${row({ action: 'canon', title: 'Pourquoi certaines Bibles ont plus de livres ?', icon: ICON.books })}
        </div>
        ${data.categories.map((cat) => `
          <h3 class="section">${esc(cat.title)}</h3>
          <div class="list">${data.traditions.filter((t) => t.category === cat.id).map((t) =>
            row({ action: 'tradition', data: { id: t.id }, title: t.name, subtitle: t.presence.figure })).join('')}</div>
          <p class="muted small">${esc(cat.intro)}</p>`).join('')}
        <p class="muted small">Chaque courant est décrit comme il se présente lui-même, sur le même modèle et sans classement. Les chiffres sont ceux des sources indiquées, à la date indiquée.</p>`,
    };
  },

  async tradition(route) {
    const t = store.traditions?.traditions.find((x) => x.id === route.id);
    if (!t) return { title: 'Fiche introuvable', body: '' };
    const bullets = (items) => `<ul class="bullets">${items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>`;
    const block = (title, html) => `<section class="info"><h3>${esc(title)}</h3>${html}</section>`;
    const linked = (t.translation_ids ?? []).map((id) => store.bibleTranslations.find((x) => x.id === id)).filter(Boolean);
    return {
      title: t.name,
      body: `
        <p class="lead">${esc(t.short)}</p>
        ${t.debate ? `
          <aside class="debate">
            <h3>Appartenance au christianisme débattue</h3>
            <h4>Comment ils se présentent</h4><p>${esc(t.debate.self)}</p>
            <h4>Pourquoi la plupart des Églises ne les reconnaissent pas comme chrétiens</h4><p>${esc(t.debate.others)}</p>
          </aside>` : ''}
        ${block('Origine', `<p>${esc(t.origin)}</p>`)}
        ${block('Organisation', `<p>${esc(t.organization)}</p>`)}
        ${block('La Bible', `<p><strong>${esc(t.bible.books)}</strong></p><p>${esc(t.bible.canon)}</p>${bullets(t.bible.translations)}`)}
        ${block('Pratiques', bullets(t.practices))}
        ${block('Points distinctifs', bullets(t.distinctives))}
        ${t.in_app || linked.length ? block("Dans l'app", `${t.in_app ? `<p>${esc(t.in_app)}</p>` : ''}${linked.map((x) =>
          `<button class="link" data-action="readTranslation" data-id="${esc(x.id)}">Lire dans : ${esc(x.name)}</button>`).join('')}`) : ''}
        ${block("Présence aujourd'hui", `<p>${esc(t.presence.figure)}</p><p class="muted small">Source : ${esc(t.presence.source)} (${esc(t.presence.year)})</p>`)}`,
    };
  },

  async timeline(route) {
    const data = store.traditions;
    const icon = {
      separation: ICON.split,
      concile: 'M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM2 20a6 6 0 0 1 12 0M10 20a6 6 0 0 1 12 0',
      rapprochement: ICON.merge,
      texte: ICON.read,
      evenement: 'M4 22V4M4 4h13l-2 4 2 4H4',
    };
    const filter = route.filter ?? 'tout';
    const corpusOf = (e) => e.corpus ?? 'christianisme';
    const label = { christianisme: 'Christianisme', torah: 'Judaïsme', coran: 'Islam' };
    const events = (data?.timeline ?? []).filter((e) => filter === 'tout' || corpusOf(e) === filter);
    return {
      title: 'Frise chronologique',
      body: `
        <div class="segmented four" role="tablist" aria-label="Afficher">
          ${[['tout', 'Tout'], ['christianisme', 'Christianisme'], ['torah', 'Judaïsme'], ['coran', 'Islam']].map(([id, text]) => `
            <button role="tab" class="${filter === id ? 'active' : ''}" aria-selected="${filter === id}" data-action="timelineFilter" data-filter="${id}">${text}</button>`).join('')}
        </div>
        <ol class="timeline">${events.map((e) => `
        <li>
          <span class="year">${esc(e.label.replaceAll('J.-C.', 'J.\u2011C.'))}</span>
          <span class="dot">${svg(icon[e.kind] ?? 'M12 3l2 6h6l-5 4 2 7-5-4-5 4 2-7-5-4h6z', 14)}</span>
          <div>
            ${e.corpus ? `<span class="source-mark corpus">${esc(label[e.corpus] ?? e.corpus)}</span>` : ''}
            <strong>${esc(e.title)}</strong>
            <p class="muted">${esc(e.detail)}</p>
            <div class="chips">${e.traditions.map((id) => {
              const t = data.traditions.find((x) => x.id === id);
              return t ? `<button class="chip small" data-action="tradition" data-id="${esc(id)}">${esc(t.name)}</button>` : '';
            }).join('')}</div>
          </div>
        </li>`).join('')}</ol>`,
    };
  },

  async canon() {
    const item = (title, text) => `<section class="info"><h3>${esc(title)}</h3><p>${esc(text)}</p></section>`;
    return {
      title: 'Les canons de la Bible',
      body: `
        <p>Les chrétiens s'accordent sur les 27 livres du Nouveau Testament. Ils diffèrent sur l'Ancien Testament, selon qu'ils suivent la Bible hébraïque ou la Bible grecque (la Septante), qui contient quelques livres de plus.</p>
        <h3 class="section">Le nombre de livres</h3>
        ${item('Protestants : 66 livres', "L'Ancien Testament reprend le contenu de la Bible hébraïque. Les livres en plus de la Bible grecque sont appelés « apocryphes » : Luther les plaçait à part, et les anglicans les lisent pour l'exemple de vie, sans en tirer de doctrine.")}
        ${item('Catholiques : 73 livres', "S'y ajoutent les livres « deutérocanoniques » : Tobie, Judith, 1 et 2 Maccabées, Sagesse, Siracide, Baruch, et des passages grecs d'Esther et de Daniel. Liste fixée au concile de Trente en 1546.")}
        ${item('Orthodoxes : un peu plus', 'En plus des livres catholiques : 3 Esdras, 3 Maccabées, la Prière de Manassé et le Psaume 151, selon les Églises.')}
        ${item('Église éthiopienne : 81 livres', "Le canon le plus large, avec notamment le Livre d'Hénoch et le Livre des Jubilés.")}
        <h3 class="section">Dans l'app</h3>
        <p>La Vulgate contient les livres deutérocanoniques, et en appendice la Prière de Manassé et deux livres d'Esdras. La Louis Segond n'en contient aucun. Selon l'édition, la World English Bible peut les inclure. Dans la liste des livres, ils portent l'étiquette « Deutérocanonique ».</p>
        <h3 class="section">La numérotation des Psaumes</h3>
        <p>La Bible grecque, la Vulgate et la liturgie orthodoxe regroupent certains psaumes autrement que la Bible hébraïque. Du Psaume 10 au Psaume 147, le numéro grec est en général inférieur d'un au numéro hébreu.</p>
        ${item('Exemple', '« Le Seigneur est mon berger » : Psaume 22 dans la Vulgate, Psaume 23 dans la Louis Segond.')}
        ${item('Regroupements', 'Le Psaume 9 grec réunit les Psaumes 9 et 10 hébreux, et le Psaume 113 grec les Psaumes 114 et 115. À l\'inverse, le Psaume 116 hébreu est partagé en deux (114 et 115 grecs), comme le Psaume 147 (146 et 147 grecs).')}`,
    };
  },

  // Installation sur l'écran d'accueil
  async install() {
    const ua = navigator.userAgent;
    const iOS = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    const android = /Android/.test(ua);
    return {
      title: "Installer l'app",
      body: `
        ${isStandalone() ? '<p class="card">L\'app est déjà installée sur cet appareil.</p>' : ''}
        <p>Une fois installée, l'app s'ouvre depuis l'écran d'accueil, en plein écran, et fonctionne sans connexion. Ses données sont aussi mieux protégées, surtout sur iPhone.</p>
        ${installPrompt ? '<button class="btn primary wide" data-action="promptInstall">Installer maintenant</button>' : ''}
        <section class="info ${iOS ? 'highlight' : ''}"><h3>Sur iPhone ou iPad (Safari)</h3>
          <ol class="steps">
            <li>Ouvrez cette page dans <strong>Safari</strong>.</li>
            <li>Touchez le bouton <strong>Partager</strong> (carré avec une flèche vers le haut).</li>
            <li>Choisissez <strong>Sur l'écran d'accueil</strong>, puis <strong>Ajouter</strong>.</li>
          </ol></section>
        <section class="info ${android ? 'highlight' : ''}"><h3>Sur Android (Chrome)</h3>
          <ol class="steps">
            <li>Ouvrez cette page dans <strong>Chrome</strong>.</li>
            <li>Touchez le menu <strong>⋮</strong> en haut à droite.</li>
            <li>Choisissez <strong>Installer l'application</strong> (ou <strong>Ajouter à l'écran d'accueil</strong>).</li>
          </ol></section>
        <p class="muted small">La première ouverture télécharge la Bible (quelques dizaines de Mo) : faites-la de préférence en Wi-Fi.</p>`,
    };
  },
};

// --- Recherche ---------------------------------------------------------------------

let searchTimer = null;

/** Une recherche a du sens à partir de 2 lettres (ou d'une expression entre guillemets). */
function tooShort(query) {
  const trimmed = query.trim();
  if (trimmed.startsWith('"')) return false;
  const terms = SearchQuery.terms(trimmed);
  return terms.length > 0 && terms.every((t) => [...t].length < 2);
}

const searching = '<p class="muted small searching">Recherche…</p>';

function resultsCount(result, name) {
  const total = result.capped ? `plus de ${COUNT_CAP.toLocaleString('fr-FR')}` : result.total;
  const label = result.total > result.hits.length
    ? `${result.hits.length} premiers résultats sur ${total}`
    : `${result.total} résultat${result.total > 1 ? 's' : ''}`;
  return name ? `${label} — ${name}` : label;
}

async function runSearch(route) {
  const box = document.getElementById('search-results');
  if (!box) return;
  const query = route.query;
  if (!query.trim()) {
    box.innerHTML = '<p class="muted small">Les accents et majuscules sont ignorés. Mettez des guillemets pour une expression exacte.</p>';
    return;
  }
  if (tooShort(query)) {
    box.innerHTML = '<p class="muted small">Tapez au moins 2 lettres.</p>';
    return;
  }
  if (!box.querySelector('.hit')) box.innerHTML = searching;
  else box.classList.add('stale');
  const result = await store.searchLatest(SearchQuery.fts(query), store.translationId);
  if (!result || current() !== route || route.query !== query) return;
  box.classList.remove('stale');
  if (result.error) {
    box.innerHTML = `<p class="muted">La recherche a échoué : ${esc(result.error)}</p>`;
    return;
  }
  const terms = SearchQuery.terms(query);
  box.innerHTML = result.hits.length ? `
    <p class="muted small">${esc(resultsCount(result, store.currentTranslation?.name ?? ''))}</p>
    ${result.hits.map((h) => `
      <button class="hit" data-action="readAt" data-book="${esc(h.book)}" data-chapter="${h.chapter}" data-verse="${h.verse}">
        <span class="ref">${esc(h.bookName)} ${h.chapter}:${h.verse}</span>
        <span class="serif">${highlight(h.text, terms)}</span>
      </button>`).join('')}` : '<p class="muted">Aucun résultat.</p>';
}

// --- Recherche par mots (écran Récits en commun) ----------------------------------------

function keywordState(route) {
  const corpus = route.corpus;
  if (!route.kw[corpus]) {
    const translations = store.translationsOf(corpus);
    const detected = store.detectNames(route.text);
    route.kw[corpus] = {
      detected,
      active: new Set(detected),
      free: '',
      target: (translations.find((t) => t.language === 'en') ?? translations[0])?.id,
    };
  }
  return route.kw[corpus];
}

function renderKeyword(route) {
  const box = document.getElementById('keyword');
  if (!box) return;
  const state = keywordState(route);
  const translations = store.translationsOf(route.corpus);
  const target = translations.find((t) => t.id === state.target);
  const supportsNames = target && state.detected.some((k) => store.nameForms(k, target).length);
  const placeholder = target?.language === 'ar' ? 'Mots en arabe…' : target?.language === 'he' ? 'Mots en hébreu…' : 'Autres mots (en anglais)…';

  box.innerHTML = `
    <h3 class="section">Recherche par mots</h3>
    ${translations.length > 1 ? `<div class="chips">${translations.map((t) =>
      `<button class="chip ${t.id === state.target ? 'on' : ''}" data-action="kwTarget" data-id="${esc(t.id)}">${esc(t.name)}</button>`).join('')}</div>` : ''}
    ${state.detected.length ? (supportsNames ? `
      <p class="muted small">Noms repérés dans la sélection :</p>
      <div class="chips">${state.detected.map((k) =>
        `<button class="chip ${state.active.has(k) ? 'on' : ''}" data-action="kwName" data-key="${esc(k)}" aria-pressed="${state.active.has(k)}">${esc(store.nameLabel(k))}</button>`).join('')}</div>`
      : '<p class="muted small">Les noms propres sont cherchés dans la traduction anglaise.</p>') : ''}
    <input class="field" type="search" placeholder="${placeholder}" value="${esc(state.free)}" data-input="keyword" dir="${target?.rtl ? 'rtl' : 'ltr'}" autocomplete="off" autocapitalize="off" spellcheck="false">
    <div id="keyword-results"></div>`;
  runKeyword(route);
}

async function runKeyword(route) {
  const box = document.getElementById('keyword-results');
  if (!box) return;
  const state = keywordState(route);
  const translations = store.translationsOf(route.corpus);
  const target = translations.find((t) => t.id === state.target);
  if (!target) return;
  const companion = translations.find((t) => t.id !== state.target);

  let fts;
  let terms;
  if (state.free.trim()) {
    fts = SearchQuery.fts(state.free);
    terms = SearchQuery.terms(state.free);
  } else {
    const forms = state.detected.filter((k) => state.active.has(k)).flatMap((k) => store.nameForms(k, target));
    fts = SearchQuery.anyOf(forms);
    terms = forms;
  }
  if (state.free.trim() && tooShort(state.free)) {
    box.innerHTML = '<p class="muted small">Tapez au moins 2 lettres.</p>';
    return;
  }
  const key = `${route.corpus}|${state.target}|${state.free}|${[...state.active].join(',')}`;
  box.dataset.key = key;
  if (fts && !box.querySelector('.hit')) box.innerHTML = searching;
  const result = await store.searchLatest(fts, target.id, 50);
  if (!result || box.dataset.key !== key) return;
  if (result.error) {
    box.innerHTML = `<p class="muted">La recherche a échoué : ${esc(result.error)}</p>`;
    return;
  }

  if (!result.hits.length) {
    const hasQuery = state.free.trim() || state.active.size;
    box.innerHTML = `<p class="muted small">${hasQuery ? 'Aucun résultat.' : state.detected.length
      ? 'Activez un nom ou saisissez des mots à chercher.' : 'Aucun nom propre reconnu dans la sélection. Saisissez des mots à chercher.'}</p>`;
    return;
  }
  const rows = await Promise.all(result.hits.map(async (h) => {
    const p = passage(h.book, h.chapter, h.verse);
    const other = companion ? (await store.versesIn(companion.id, p))[0] : null;
    return `
      <div class="hit static">
        <span class="ref">${esc(store.reference(p, route.corpus))}</span>
        <span class="${target.rtl ? 'rtl' : 'serif'}" dir="${target.rtl ? 'rtl' : 'ltr'}">${highlight(h.text, terms)}</span>
        ${other ? `<span class="muted ${companion.rtl ? 'rtl' : ''}" dir="${companion.rtl ? 'rtl' : 'ltr'}">${esc(other.text)}</span>` : ''}
      </div>`;
  }));
  box.innerHTML = `<p class="muted small">${esc(resultsCount(result, ''))}</p>${rows.join('')}`;
}

// --- Actions -----------------------------------------------------------------------------

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copié');
  } catch {
    toast('Copie impossible');
  }
}

function toast(message) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = message;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 1600);
}

const ACTIONS = {
  back: () => history.back(),
  tab: (el) => {
    if (tab === el.dataset.tab) {
      stacks[tab] = [stacks[tab][0]];
    }
    tab = el.dataset.tab;
    scrollAfterRender = 'top';
    render();
  },
  books: () => push({ name: 'books' }),
  chapters: (el) => push({ name: 'chapters', book: el.dataset.book }),
  goChapter: async (el) => {
    await store.goTo(el.dataset.book, Number(el.dataset.chapter));
    openReader();
  },
  readAt: async (el) => {
    await store.goTo(el.dataset.book, Number(el.dataset.chapter), Number(el.dataset.verse));
    openReader(Number(el.dataset.verse));
  },
  readTranslation: async (el) => {
    await store.selectTranslation(el.dataset.id);
    openReader();
  },
  toggleVerse: (el) => {
    store.toggleSelection(Number(el.dataset.n));
    const y = window.scrollY;
    render().then(() => window.scrollTo(0, y));
  },
  clearSelection: () => {
    store.selected.clear();
    const y = window.scrollY;
    render().then(() => window.scrollTo(0, y));
  },
  copySelection: () => {
    const sel = store.selection;
    copy(`« ${store.selectionText} » — ${store.reference(sel, 'bible')} (${store.translationId})`);
  },
  shareSelection: () => {
    const sel = store.selection;
    navigator.share?.({ text: `« ${store.selectionText} » — ${store.reference(sel, 'bible')} (${store.translationId})` }).catch(() => {});
  },
  compare: () => push({ name: 'compare', passage: store.selection, text: store.selectionText }),
  setCorpus: (el) => {
    current().corpus = el.dataset.corpus;
    render();
  },
  prevChapter: async () => {
    const p = store.previousPosition;
    if (p) { await store.goTo(p.book, p.chapter); scrollAfterRender = 'top'; render(); }
  },
  nextChapter: async () => {
    const p = store.nextPosition;
    if (p) { await store.goTo(p.book, p.chapter); scrollAfterRender = 'top'; render(); }
  },
  fontSmaller: () => { store.setFontSize(store.fontSize - 2); render(); },
  fontBigger: () => { store.setFontSize(store.fontSize + 2); render(); },
  openParallel: (el) => push({ name: 'parallel', id: el.dataset.id }),
  intro: () => push({ name: 'intro' }),
  sources: () => push({ name: 'sources' }),
  canon: () => push({ name: 'canon' }),
  timeline: () => push({ name: 'timeline' }),
  timelineFilter: (el) => {
    current().filter = el.dataset.filter;
    render();
  },
  tradition: (el) => push({ name: 'tradition', id: el.dataset.id }),
  install: () => push({ name: 'install' }),
  resume: () => {
    tab = 'read';
    scrollAfterRender = 'top';
    render();
  },
  openSharedOfDay: (el) => {
    tab = 'shared';
    stacks.shared = [TABS.find((t) => t.id === 'shared').root, { name: 'parallel', id: el.dataset.id }];
    history.pushState({ bible: true }, '');
    scrollAfterRender = 'top';
    render();
  },
  homeTimeline: () => push({ name: 'timeline' }),
  homeCanon: () => push({ name: 'canon' }),
  homeIntro: () => push({ name: 'intro' }),
  copyDaily: async () => {
    const v = await store.verseOfDay();
    if (v) copy(`« ${v.text} » — ${v.reference} (${store.translationId})`);
  },
  shareDaily: async () => {
    const v = await store.verseOfDay();
    if (v) navigator.share?.({ text: `« ${v.text} » — ${v.reference} (${store.translationId})` }).catch(() => {});
  },
  dismissInstall: () => {
    try { localStorage.setItem('bible.installDismissed', '1'); } catch { /* sans effet */ }
    render();
  },
  promptInstall: async () => {
    if (!installPrompt) return;
    installPrompt.prompt();
    await installPrompt.userChoice.catch(() => {});
    installPrompt = null;
    render();
  },
  expand: (el) => {
    const card = el.closest('.passage');
    card.classList.toggle('collapsed');
    el.textContent = card.classList.contains('collapsed') ? 'Afficher tout le passage' : 'Réduire';
  },
  kwTarget: (el) => {
    const route = current();
    keywordState(route).target = el.dataset.id;
    renderKeyword(route);
  },
  kwName: (el) => {
    const route = current();
    const state = keywordState(route);
    const key = el.dataset.key;
    if (state.active.has(key)) state.active.delete(key); else state.active.add(key);
    renderKeyword(route);
  },
};

const INPUTS = {
  search: (el) => {
    const route = current();
    route.query = el.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runSearch(route), 300);
  },
  keyword: (el) => {
    const route = current();
    keywordState(route).free = el.value;
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => runKeyword(route), 300);
  },
  filterRows: (el) => {
    const query = fold(el.value.trim());
    for (const item of document.querySelectorAll('.filterable')) {
      item.hidden = Boolean(query) && !item.dataset.name.includes(query);
    }
  },
};

app.addEventListener('click', (event) => {
  const el = event.target.closest('[data-action]');
  if (!el || el.disabled) return;
  ACTIONS[el.dataset.action]?.(el, event);
});
app.addEventListener('submit', (event) => {
  // Onglet Rechercher : bouton ou touche Entrée → recherche immédiate, clavier refermé pour voir les résultats.
  const searchForm = event.target.closest('[data-submit="search"]');
  if (searchForm) {
    event.preventDefault();
    const route = current();
    route.query = new FormData(searchForm).get('q')?.toString() ?? '';
    clearTimeout(searchTimer);
    searchForm.querySelector('input')?.blur();
    runSearch(route);
    return;
  }
  const form = event.target.closest('[data-submit="homeSearch"]');
  if (!form) return;
  event.preventDefault();
  const query = new FormData(form).get('q')?.toString() ?? '';
  if (!query.trim()) return;
  tab = 'search';
  stacks.search = [{ name: 'search', query }];
  scrollAfterRender = 'top';
  render();
});
app.addEventListener('keydown', (event) => {
  if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.verse')) {
    event.preventDefault();
    ACTIONS.toggleVerse(event.target);
  }
});
app.addEventListener('input', (event) => {
  const el = event.target.closest('[data-input]');
  if (el) INPUTS[el.dataset.input]?.(el);
});
app.addEventListener('change', async (event) => {
  if (event.target.matches('[data-change="translation"]')) {
    await store.selectTranslation(event.target.value);
    render();
  }
});

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
});

// --- Démarrage -----------------------------------------------------------------------------

function showLoading(message, fraction = null) {
  app.innerHTML = `
    <div class="loading">
      <img class="loading-mark" src="icons/icon-192.png" alt="" width="88" height="88">
      <h1>Bible</h1>
      <p class="loading-sub">Bible, Torah et Coran : lire, chercher, rapprocher</p>
      <p>${esc(message)}</p>
      ${fraction === null ? '' : `<div class="progress"><span style="width:${Math.round(fraction * 100)}%"></span></div>`}
    </div>`;
}

async function waitForServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register('sw.js');
    if (navigator.serviceWorker.controller) return;
    // Attendre que le service worker contrôle la page, pour que la base téléchargée soit gardée en cache.
    await Promise.race([
      new Promise((resolve) => navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
  } catch {
    // Sans service worker, l'app fonctionne mais pas hors ligne.
  }
}

async function start() {
  showLoading('Préparation…');
  await waitForServiceWorker();
  navigator.storage?.persist?.().catch(() => {});

  const db = new Database((received, total) => {
    const mb = (n) => (n / 1048576).toFixed(1).replace('.', ',');
    const fraction = total ? Math.min(received / total, 0.99) : null;
    showLoading(total
      ? `Téléchargement de la Bible : ${mb(received)} / ${mb(total)} Mo (première ouverture seulement)`
      : `Téléchargement de la Bible : ${mb(received)} Mo (première ouverture seulement)`, fraction);
  });
  try {
    await db.open();
    store = new Store(db);
    await store.init();
  } catch (error) {
    app.innerHTML = `<div class="loading"><h1>Bible indisponible</h1><p>${esc(error.message)}</p>
      <button class="btn" onclick="location.reload()">Réessayer</button></div>`;
    return;
  }
  history.replaceState({ bible: true }, '');
  render();
}

start();
