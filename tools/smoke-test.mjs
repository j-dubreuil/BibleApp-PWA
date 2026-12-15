// Test rapide de dist/ dans Chromium (Playwright) : ouverture, lecture, recherche,
// récits communs, traditions, puis relance hors ligne.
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
const tab = (name) => page.locator('.tab', { hasText: name }).click();

try {
  await step('ouverture et téléchargement de la base', async () => {
    await page.goto(`http://localhost:${PORT}/`);
    await page.locator('.verse').first().waitFor({ timeout: 120_000 });
  });

  await step('lecture : Genèse 1 en Louis Segond', async () => {
    const text = await page.locator('.verses').innerText();
    if (!/commencement/i.test(text)) throw new Error('Genèse 1:1 introuvable');
  });

  await step('changement de traduction (Vulgate) et Psaume 22', async () => {
    await page.selectOption('select[data-change="translation"]', 'VUC');
    await page.locator('[data-action="books"]').click();
    await page.locator('[data-action="chapters"][data-book="PSA"]').click();
    await page.locator('[data-action="goChapter"][data-chapter="22"]').click();
    await page.locator('.note', { hasText: '23' }).waitFor();
    await page.selectOption('select[data-change="translation"]', 'LSG');
  });

  await step('recherche plein texte (accents ignorés)', async () => {
    await tab('Rechercher');
    await page.fill('input[data-input="search"]', 'lumiere');
    await page.locator('.hit').first().waitFor();
    const marked = await page.locator('.hit mark').first().innerText();
    if (!/lumi/i.test(marked)) throw new Error('surlignage absent');
  });

  await step('sélection de versets et récits en commun', async () => {
    await page.locator('.hit').first().click();
    await tab('Lire');
    await page.locator('[data-action="books"]').click();
    await page.locator('[data-action="chapters"][data-book="GEN"]').click();
    await page.locator('[data-action="goChapter"][data-chapter="6"]').click();
    await page.locator('#v13').click();
    await page.locator('#v14').click();
    await page.locator('[data-action="compare"]').click();
    await page.getByText("J'ai compris").click();
    await page.locator('.segmented').waitFor();
    await page.locator('[data-corpus="quran"]').click();
    await page.locator('.passage .ref', { hasText: 'Coran' }).first().waitFor();
  });

  await step('liste des récits communs', async () => {
    await tab('Récits communs');
    await page.locator('[data-action="openParallel"]').first().click();
    await page.locator('.parallel-header').waitFor();
  });

  await step('traditions et frise', async () => {
    await tab('Traditions');
    await page.locator('[data-action="tradition"]').first().click();
    await page.locator('.info').first().waitFor();
    await tab('Traditions');
    await page.locator('[data-action="timeline"]').click();
    await page.locator('.timeline li').first().waitFor();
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
    await page.locator('.verse').first().waitFor({ timeout: 60_000 });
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
