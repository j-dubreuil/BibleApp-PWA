// Test rapide de dist/ dans Chromium (Playwright) : ouverture, lecture, recherche,
// récits communs, traditions, puis relance hors ligne.
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright';
import { serve } from './serve.mjs';

const PORT = 8765;
const server = await serve('dist', PORT);
const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR' });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));

const step = async (label, fn) => {
  await fn();
  console.log(`✓ ${label}`);
};
mkdirSync('captures', { recursive: true });
const shot = (name) => page.screenshot({ path: `captures/${name}.png` });
const tab = (name) => page.locator('.tab', { hasText: name }).click();

try {
  await step('ouverture et téléchargement de la base', async () => {
    await page.goto(`http://localhost:${PORT}/`);
    await page.locator('.daily, .verse').first().waitFor({ timeout: 120_000 });
  });

  await step("page d'accueil : verset du jour, récit du jour", async () => {
    await page.locator('.daily-verse').waitFor();
    await page.locator('.feature').waitFor();
    await page.waitForTimeout(500);
    await shot('0-accueil');
    await page.locator('[data-action="resume"]').click();
    await page.locator('.verse').first().waitFor();
  });

  await step('lecture : Genèse 1 en Louis Segond', async () => {
    const text = await page.locator('.verses').innerText();
    if (!/commencement/i.test(text)) throw new Error('Genèse 1:1 introuvable');
    await page.waitForTimeout(600);
    await shot('1-lecture');
  });

  await step('changement de traduction (Vulgate) et Psaume 22', async () => {
    await page.selectOption('select[data-change="translation"]', 'VUC');
    await page.locator('[data-action="books"]').click();
    await page.locator('[data-action="chapters"][data-book="PSA"]').click();
    await page.locator('[data-action="goChapter"][data-chapter="22"]').click();
    await page.locator('.note', { hasText: '23' }).waitFor();
    await page.waitForTimeout(500);
    await shot('2-psaume-vulgate');
    await page.selectOption('select[data-change="translation"]', 'LSG');
  });

  await step('recherche plein texte (accents ignorés)', async () => {
    await tab('Accueil');
    await page.fill('#home-q', 'lumiere');
    await page.press('#home-q', 'Enter');
    await page.locator('.hit').first().waitFor();
    const marked = await page.locator('.hit mark').first().innerText();
    if (!/lumi/i.test(marked)) throw new Error('surlignage absent');
    await shot('3-recherche');
  });

  await step('recherche lettre par lettre sur un téléphone lent (processeur ralenti 6 fois)', async () => {
    const field = 'input[data-input="search"]';
    const cdp = await context.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    await page.fill(field, '');
    await page.type(field, 'dieu', { delay: 350 });
    const t0 = Date.now();
    await page.locator('#search-results .searching, #search-results .hit').first().waitFor({ timeout: 2000 });
    try {
      await page.waitForFunction(
        () => !document.querySelector('#search-results.stale') && /^dieu$/i.test(document.querySelector('#search-results mark')?.textContent ?? ''),
        null, { timeout: 15_000 },
      );
    } finally {
      const times = await page.evaluate(() => globalThis.__bibleQueryTimes ?? []);
      for (const t of times.slice(-8)) console.log(`  requête ${t.ms} ms : ${t.sql} ${JSON.stringify(t.bind)}`);
    }
    console.log(`  résultats affichés ${Date.now() - t0} ms après la dernière lettre`);
    // Bouton « Rechercher »
    await page.fill(field, 'lumiere');
    await page.locator('.search-form button[type="submit"]').click();
    await page.locator('.hit mark').first().waitFor({ timeout: 15_000 });
    await page.fill(field, 'd');
    await page.getByText('Tapez au moins 2 lettres.').waitFor({ timeout: 5000 });
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
    await page.fill(field, 'lumiere');
    await page.press(field, 'Enter');
    await page.locator('.hit mark').first().waitFor({ timeout: 15_000 });
  });

  await step('sélection de versets et récits en commun', async () => {
    await page.locator('.hit').first().click();
    await page.locator('[data-action="books"]').click();
    await page.locator('[data-action="chapters"][data-book="GEN"]').click();
    await page.locator('[data-action="goChapter"][data-chapter="6"]').click();
    await page.locator('#v13').click();
    await page.locator('#v14').click();
    await shot('4-selection');
    await page.locator('[data-action="compare"]').click();
    await page.getByText("J'ai compris").click();
    await page.locator('.segmented').waitFor();
    await page.locator('[data-corpus="quran"]').click();
    await page.locator('.passage .ref', { hasText: 'Coran' }).first().waitFor();
    await shot('5-recits-coran');
  });

  await step('liste des récits communs', async () => {
    await tab('Récits');
    await shot('6-liste-recits');
    await page.locator('[data-action="openParallel"]').first().click();
    await page.locator('.parallel-header').waitFor();
    await shot('7-recit');
  });

  await step('traditions et frise', async () => {
    await tab('Traditions');
    await shot('8-traditions');
    await page.locator('[data-action="tradition"]').first().click();
    await page.locator('.info').first().waitFor();
    await tab('Traditions');
    await page.locator('[data-action="timeline"]').click();
    await page.locator('.timeline li').first().waitFor();
    await page.locator('[data-action="timelineFilter"][data-filter="coran"]').click();
    await page.getByText("L'Hégire").waitFor();
    await page.getByText('Kerbala', { exact: true }).waitFor();
    if (await page.getByText('Concile de Nicée').count()) throw new Error('filtre Coran sans effet');
    await page.locator('[data-action="timelineFilter"][data-filter="tout"]').click();
    await page.getByText('Concile de Nicée').waitFor();
    await shot('9-frise');
    await page.emulateMedia({ colorScheme: 'dark' });
    await tab('Lire');
    await page.waitForTimeout(400);
    await shot('10-lecture-sombre');
    await page.emulateMedia({ colorScheme: 'light' });
  });

  await step('relance hors ligne (service worker)', async () => {
    await page.waitForFunction(async () => (await caches.keys()).some((k) => k.startsWith('data-')), null, { timeout: 60_000 });
    await page.waitForFunction(async () => {
      const keys = await caches.keys();
      for (const k of keys.filter((x) => x.startsWith('data-'))) {
        if ((await (await caches.open(k)).keys()).length) return true;
      }
      return false;
    }, null, { timeout: 60_000 });
    await context.setOffline(true);
    await page.reload();
    await page.locator('.daily-verse').first().waitFor({ timeout: 60_000 });
    await context.setOffline(false);
  });

  const real = errors.filter((e) => !/favicon/.test(e));
  if (real.length) throw new Error('Erreurs dans la console :\n' + real.join('\n'));
  console.log('Tous les tests sont passés.');
} catch (error) {
  console.error('✗', error.message);
  await page.screenshot({ path: 'smoke-failure.png', fullPage: true }).catch(() => {});
  process.exitCode = 1;
} finally {
  await browser.close();
  server.close();
}
