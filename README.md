# Bible — version web installable (PWA)

Version web de l'app [BibleApp](https://github.com/j-dubreuil/BibleApp-iOS) (iPhone) et [BibleApp-Android](https://github.com/j-dubreuil/BibleApp-Android). Elle s'ouvre dans le navigateur, s'installe sur l'écran d'accueil d'un téléphone et fonctionne ensuite **sans connexion**.

**Adresse :** https://j-dubreuil.github.io/BibleApp-PWA/

## Fonctionnalités

Les mêmes que les apps iPhone et Android, avec en plus une page d'accueil :

- **Accueil** : verset du jour (le même pour tous ce jour-là, dans la traduction choisie), reprise de la lecture, recherche directe, récit commun du jour, accès aux traditions, à la frise et aux canons.
- **Lire** : Louis Segond 1910 (français), World English Bible (anglais), Vulgate clémentine (latin) ; liste des livres avec l'étiquette « Deutérocanonique », taille du texte réglable, numérotation des Psaumes expliquée.
- **Rechercher** : recherche plein texte (FTS5), sans tenir compte des accents ni des majuscules ; `"expression exacte"` entre guillemets.
- **Récits communs** : sélectionnez des versets, puis comparez avec la Torah (hébreu, JPS 1917) et le Coran (arabe, Pickthall) ; 40 thèmes, époques racontées et dates de rédaction ; recherche par noms propres.
- **Traditions** : fiches des courants chrétiens, catégorie à part pour les groupes dont l'appartenance au christianisme est débattue, frise chronologique (christianisme, judaïsme et islam : textes et séparations, filtrable), explication des canons.

## Utiliser l'app sur un téléphone

1. Ouvrez l'adresse ci-dessus.
2. Installez-la sur l'écran d'accueil :
   - **iPhone / iPad** : dans **Safari**, touchez **Partager** (carré avec une flèche), puis **Sur l'écran d'accueil** → **Ajouter**.
   - **Android** : dans **Chrome**, touchez **⋮** → **Installer l'application** (ou le bouton « Installer maintenant » dans l'app).
3. Ouvrez-la depuis l'icône **Bible**. La première ouverture télécharge les textes (quelques dizaines de Mo) : faites-la en Wi-Fi. Ensuite, tout fonctionne hors ligne.

Les mises à jour s'installent d'elles-mêmes à l'ouverture suivante quand le téléphone est connecté.

> Sur iPhone, installez l'app sur l'écran d'accueil plutôt que de la garder dans un onglet Safari : Safari peut effacer les données d'un site non installé après quelques semaines sans visite.

## Fonctionnement technique

- HTML, CSS et JavaScript sans framework ni étape de compilation (`index.html`, `css/`, `js/`).
- La base `bible.sqlite` est la même que celle des apps (schéma v4, construite par `data-tools/build_bible_db.py` du dépôt BibleApp-iOS).
- [SQLite WebAssembly](https://sqlite.org/wasm) (version officielle, FTS5 compris) tourne dans un Web Worker (`worker.js`) ; la base est chargée en mémoire.
- Le service worker (`sw.js`) garde l'app et la base en cache ; leurs empreintes, inscrites au déploiement, renouvellent le cache à chaque changement.
- Apparence inspirée des manuscrits enluminés : bandeaux bleu lapis, lettrine dorée en tête de chapitre, numéros de verset en rouge. Polices EB Garamond (lecture), Amiri (arabe) et Frank Ruhl Libre (hébreu), sous licence OFL, installées depuis Fontsource et servies par le site pour fonctionner hors ligne. Mode sombre automatique.
- `traditions.json` est une copie de `ios/Bible/traditions.json` du dépôt BibleApp-iOS : les deux doivent rester identiques.

## Publication

À chaque envoi sur `main`, GitHub Actions (`.github/workflows/deploy.yml`) :

1. télécharge les textes sources (eBible.org, Tanzil) et construit `bible.sqlite` ;
2. installe SQLite WebAssembly et assemble le site dans `dist/` (`tools/assemble.mjs`) ;
3. teste le site dans Chromium avec Playwright (`tools/smoke-test.mjs`), y compris hors ligne et avec une recherche tapée lettre par lettre sur un processeur ralenti (comme un téléphone), et garde des captures d'écran des principaux écrans (artefact « captures » de l'exécution) ;
4. publie sur GitHub Pages.

**Réglage à faire une fois :** *Settings → Pages → Build and deployment → Source : GitHub Actions*.

## Essayer en local

```sh
npm install
# bible.sqlite construite avec build_bible_db.py (dépôt BibleApp-iOS), placée à la racine
node tools/assemble.mjs bible.sqlite
node tools/serve.mjs dist 8080      # puis http://localhost:8080/
node tools/smoke-test.mjs           # test (après « npx playwright install chromium »)
```

## Sources et licences

| Texte | Source | Licence |
|---|---|---|
| Louis Segond 1910, World English Bible, Vulgate clémentine | eBible.org | Domaine public |
| Torah : Codex de Leningrad (hébreu), JPS 1917 | eBible.org | Domaine public |
| Coran (arabe, texte « Simple ») | tanzil.net | CC BY 3.0 : citer Tanzil, lien vers tanzil.net, texte non modifié |
| Coran, Pickthall 1930 (anglais) | tanzil.net | Traduction du domaine public ; fichier Tanzil réservé à un usage non commercial |

Les textes ne sont pas stockés dans ce dépôt : ils sont téléchargés à chaque construction.
