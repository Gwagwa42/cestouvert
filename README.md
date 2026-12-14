# Qui est ouvert ?

Commerces de France et leurs horaires, tirés d'OpenStreetMap ; l'état ouvert/fermé est calculé dans le navigateur par
[opening_hours.js](https://github.com/opening-hours/opening_hours.js). Site statique : les commerces sont découpés en
tuiles JSON (`tiles/14/x/y.json`, zoom 14) que l'app charge pour la zone affichée.

```sh
python3 -m http.server 8000   # puis ouvrir http://localhost:8000
node --test                   # décisions de state.js : lien partageable, filtres, moment choisi, état et compte à rebours, favoris
```

Le lien de la page porte la vue : `#map=zoom/lat/lon` (écrit par MapLibre), puis `r` (rayon), `o=1` (ouverts), `f=1`
(favoris), `t=jour-HH:MM` (moment choisi, 0 = dimanche), `s` (commerce ouvert, ex. `node/123`) et `p=full` (panneau mobile agrandi ;
sans `p`, il reste en aperçu). Les favoris restent dans le navigateur (`localStorage`, clé `favoris`).

## Rafraîchir les données

Il faut [osmium-tool](https://osmcode.org/osmium-tool/) (`brew install osmium-tool`), pyosmium dans `cache/venv`
(`python3 -m venv cache/venv && cache/venv/bin/pip install osmium`) et environ 11 Go de disque libre. L'extrait France
(métropole et Corse, sans l'outre-mer) se télécharge une fois (5,1 Go) ; ensuite `pyosmium-up-to-date` ne télécharge que
les différentiels quotidiens de Geofabrik (environ 5 Mo par jour), mais réécrit l'extrait entier dans un fichier
temporaire avant de remplacer l'ancien.

```sh
curl -L -o cache/france-latest.osm.pbf https://download.geofabrik.de/europe/france-latest.osm.pbf   # première fois
cache/venv/bin/pyosmium-up-to-date cache/france-latest.osm.pbf                                         # ensuite
python3 scripts/build-tiles.py cache/france-latest.osm.pbf tiles                                       # 45 s
```

## Mise en ligne

Le workflow `.github/workflows/pages.yml` régénère les tuiles et publie le site sur GitHub Pages à chaque push sur `main`
(hors README et `docs/`), chaque lundi à 03:17 UTC, ou depuis l'onglet Actions (« Run workflow »). Les tuiles ne sont
jamais committées. Il télécharge l'extrait France du [miroir d'OpenStreetMap France](https://download.openstreetmap.fr/extracts/europe/)
(5,5 Gio en 4 min depuis GitHub ; run complet en 7 min), plus rapide que Geofabrik pour les runners.
Réglage à faire une fois : Settings > Pages > Source « GitHub Actions ».
GitHub suspend le lancement du lundi après 60 jours sans commit : le réactiver depuis l'onglet Actions.

## Services tiers

- Carte : [MapLibre GL JS](https://maplibre.org/) 6.22.0 (jsDelivr) et fond [OpenFreeMap](https://openfreemap.org/)
  Liberty, sans clé, recoloré par `map.js` aux couleurs de l'interface (clair et sombre) ; attribution OpenFreeMap, OpenMapTiles et OpenStreetMap affichée par la carte.
- Police : [Geist](https://vercel.com/font) (licence OFL), servie depuis `fonts/`.
- Recherche de ville : [API Adresse](https://adresse.data.gouv.fr/outils/api-doc/adresse) de l'État.
- Itinéraire : serveur OSRM de [FOSSGIS](https://routing.openstreetmap.de/about.html), une requête par seconde au plus,
  attribution obligatoire.
