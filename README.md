# La Kaverne de Jynette

Inventaire du housing de Final Fantasy XIV : catalogue des meubles en français, quantités par maison / appartement / servant, projets importés depuis MakePlace ou Teamcraft.

- Site : https://nonomisu.github.io/kaverne/
- Données du jeu : XIVAPI (`data/`), stock et projets : Firebase (projet `kaverne-jynette`).
- Accès réservé aux comptes listés dans `config.js` et `firestore.rules`.

## Mettre à jour le catalogue à la main

```
cd outils
npm install
node import-meubles.mjs ../data
node planches-icones.mjs ../data ./cache-icones
```
