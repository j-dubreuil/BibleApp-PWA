// Assemble le site dans dist/ :
//   - copie les fichiers de l'app,
//   - copie SQLite WebAssembly (sqlite3.mjs, sqlite3.wasm) depuis node_modules,
//   - copie bible.sqlite (chemin en argument, ou ./bible.sqlite),
//   - inscrit dans sw.js les empreintes de l'app et de la base, pour renouveler les caches.
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const dist = join(root, 'dist');
const dbPath = resolve(process.argv[2] ?? join(root, 'bible.sqlite'));

function findFile(dir, name, skip = []) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) {
      if (skip.includes(entry)) continue;
      const found = findFile(path, name, skip);
      if (found) return found;
    } else if (entry === name) {
      return path;
    }
  }
  return null;
}

if (!existsSync(dbPath)) {
  console.error(`Base introuvable : ${dbPath} (construisez-la avec build_bible_db.py)`);
  process.exit(1);
}

const sqliteDir = join(root, 'node_modules', '@sqlite.org', 'sqlite-wasm');
// La version « jswasm » (pas celle pour les bundlers) charge sqlite3.wasm à côté d'elle.
const mjs = findFile(sqliteDir, 'sqlite3.mjs', ['node_modules']);
const wasm = mjs && join(mjs, '..', 'sqlite3.wasm');
if (!mjs || !existsSync(wasm)) {
  console.error('SQLite WebAssembly introuvable : lancez « npm install ».');
  process.exit(1);
}

rmSync(dist, { recursive: true, force: true });
mkdirSync(join(dist, 'vendor'), { recursive: true });

const shell = ['index.html', 'manifest.webmanifest', 'sw.js', 'worker.js', 'traditions.json', 'css', 'js', 'icons'];
for (const item of shell) cpSync(join(root, item), join(dist, item), { recursive: true });
cpSync(mjs, join(dist, 'vendor', 'sqlite3.mjs'));
cpSync(wasm, join(dist, 'vendor', 'sqlite3.wasm'));
cpSync(dbPath, join(dist, 'bible.sqlite'));
writeFileSync(join(dist, '.nojekyll'), '');

// Polices (Fontsource, licence OFL), servies par le site pour fonctionner hors ligne.
const FONTS = [
  ['eb-garamond', 'eb-garamond-latin-400-normal.woff2'],
  ['eb-garamond', 'eb-garamond-latin-400-italic.woff2'],
  ['eb-garamond', 'eb-garamond-latin-600-normal.woff2'],
  ['amiri', 'amiri-arabic-400-normal.woff2'],
  ['frank-ruhl-libre', 'frank-ruhl-libre-hebrew-400-normal.woff2'],
];
mkdirSync(join(dist, 'fonts'));
for (const [pkg, file] of FONTS) {
  const source = join(root, 'node_modules', '@fontsource', pkg, 'files', file);
  if (!existsSync(source)) {
    console.error(`Police introuvable : ${source}`);
    process.exit(1);
  }
  cpSync(source, join(dist, 'fonts', file));
}

// Empreintes : toute modification de l'app ou de la base crée de nouveaux caches.
const hashOf = (paths) => {
  const hash = createHash('sha256');
  for (const p of paths) hash.update(readFileSync(p));
  return hash.digest('hex').slice(0, 12);
};
const files = (dir) => readdirSync(dir, { recursive: true }).map((f) => join(dir, f)).filter((p) => statSync(p).isFile()).sort();
const shellFiles = files(dist).filter((p) => !p.endsWith('bible.sqlite'));
const build = hashOf(shellFiles);
const dbHash = hashOf([join(dist, 'bible.sqlite')]);

const swPath = join(dist, 'sw.js');
writeFileSync(swPath, readFileSync(swPath, 'utf8').replaceAll('__BUILD__', build).replaceAll('__DBHASH__', dbHash));

const mb = (statSync(join(dist, 'bible.sqlite')).size / 1048576).toFixed(1);
console.log(`dist/ prêt — app ${build}, base ${dbHash} (${mb} Mo), SQLite depuis ${mjs}`);
