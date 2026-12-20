# Consignes pour Claude

- Dépôt de référence : https://github.com/j-dubreuil/BibleApp-PWA (branche `main`). C'est la version web installable (PWA) de l'app du dépôt https://github.com/j-dubreuil/BibleApp-iOS (iPhone), à côté de https://github.com/j-dubreuil/BibleApp-Android.
- Chaque modification du projet doit être commitée et poussée sur ce dépôt, sans attendre de demande explicite.
- Après chaque envoi, vérifier que la construction et la publication GitHub Actions passent ; corriger sinon.
- Messages de commit en français, décrivant ce qui change.
- Ne jamais commiter la base générée (`*.sqlite`), `node_modules/`, `dist/` ni `vendor/` : voir `.gitignore`.
- `traditions.json` est une copie de `ios/Bible/traditions.json` du dépôt BibleApp-iOS : garder les deux identiques.
- Garder les fonctionnalités alignées avec l'app iPhone ; signaler à l'utilisateur toute différence.
- Le README.md est à tenir à jour quand une fonctionnalité ou une étape d'installation change.

## Skills de développement (à utiliser pour chaque développement)

Les plugins sont déclarés dans `.claude/settings.json` ; `find-skills` est dans `.claude/skills/`.

1. **grill-me** : avant d'écrire du code pour une fonctionnalité ou un changement non trivial, utiliser le skill `grilling` (plugin `mattpocock-skills` ; l'utilisateur peut aussi taper `/grill-me`) pour interroger l'utilisateur jusqu'à ce que le plan soit clair et partagé.
2. **ponytail** : pendant toute l'implémentation, appliquer le skill `ponytail` (niveau `full`) : la plus petite modification complète, YAGNI, bibliothèque standard d'abord, pas d'abstraction non demandée. Relire avec `/ponytail-review`.
3. **find-skills** : quand aucun skill installé ne couvre un besoin, utiliser `find-skills` pour en chercher un.
4. **Superpowers** (`superpowers`) : pour un travail en plusieurs étapes, rédiger un plan (`writing-plans`) puis l'exécuter (`executing-plans`, `subagent-driven-development`) ; vérifier avant d'annoncer qu'une tâche est finie (`verification-before-completion`).
5. **Everything Claude Code** (`ecc`) : agents et skills spécialisés (revue de code, sécurité, tests) à utiliser selon la tâche.
6. **UI UX Pro Max** (`ui-ux-pro-max`) : pour toute création ou modification d'interface (pages, composants, couleurs, typographie, accessibilité).
7. **Claude Mem** (`claude-mem`) : mémoire entre sessions ; consulter ce qui a été mémorisé avant de reprendre un travail.

En cas de conflit entre skills, ponytail prime : la plus petite modification complète.
