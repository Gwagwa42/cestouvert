#!/usr/bin/env python3
"""Produit tiles/14/<x>/<y>.json : commerces de l'extrait OSM France de Geofabrik, en tuiles web au zoom 14 (environ 2 km de côté).

Le zoom 14 garde une tuile du centre de Paris sous quelques milliers de commerces, ce que le navigateur affiche sans ralentir.
Une ligne par commerce : [lat, lon, id OSM, nom, type, horaires, téléphone, site, rue, ville].
Prérequis : osmium-tool (brew install osmium-tool).
Usage :
  curl -L -C - -o cache/france-latest.osm.pbf https://download.geofabrik.de/europe/france-latest.osm.pbf
  python3 scripts/build-tiles.py cache/france-latest.osm.pbf tiles
"""
import json
import math
import shutil
import subprocess
import sys
from collections import defaultdict
from pathlib import Path

ZOOM = 14
AMENITIES = {"pharmacy", "bank", "post_office"}


def tile(lat, lon):
    n = 2**ZOOM
    y = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n
    return int((lon + 180) / 360 * n), int(y)


def center(geometry):
    if geometry["type"] == "Point":
        return geometry["coordinates"]
    points = {"LineString": lambda c: c, "Polygon": lambda c: c[0], "MultiPolygon": lambda c: c[0][0]}[geometry["type"]](
        geometry["coordinates"])
    return [sum(p[i] for p in points) / len(points) for i in (0, 1)]


def rows(pbf):
    filtered = pbf.with_name("shops.osm.pbf")
    subprocess.run(["osmium", "tags-filter", "--overwrite", "-o", filtered, pbf,
                    "nwr/shop", f"nwr/amenity={','.join(sorted(AMENITIES))}"], check=True)
    export = subprocess.Popen(["osmium", "export", "-f", "geojsonseq", "-a", "type,id", filtered], stdout=subprocess.PIPE, text=True)
    for line in export.stdout:
        feature = json.loads(line.lstrip("\x1e"))
        t = feature["properties"]
        if "name" not in t or (t.get("shop", "vacant") == "vacant" and t.get("amenity") not in AMENITIES):
            continue
        lon, lat = center(feature["geometry"])
        yield lat, lon, [round(lat, 6), round(lon, 6), f"{t['@type']}/{t['@id']}", t["name"], t.get("shop") or t["amenity"],
                         t.get("opening_hours"), t.get("phone") or t.get("contact:phone"), t.get("website") or t.get("contact:website"),
                         " ".join(filter(None, (t.get("addr:housenumber"), t.get("addr:street")))), t.get("addr:city")]
    if export.wait():
        raise SystemExit(f"osmium export a échoué (code {export.returncode})")


def main(pbf, out):
    tiles = defaultdict(list)
    for lat, lon, row in rows(pbf):
        tiles[tile(lat, lon)].append(row)
    # Construction à côté puis remplacement : un serveur qui sert déjà tiles/ ne voit jamais un jeu à moitié écrit.
    staging = out.with_name(out.name + ".new")
    shutil.rmtree(staging, ignore_errors=True)
    for (x, y), items in tiles.items():
        path = staging / str(ZOOM) / str(x) / f"{y}.json"
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(items, ensure_ascii=False, separators=(",", ":")))
    shutil.rmtree(out, ignore_errors=True)
    staging.rename(out)
    print(f"{sum(map(len, tiles.values()))} commerces dans {len(tiles)} tuiles", file=sys.stderr)


main(Path(sys.argv[1]), Path(sys.argv[2]))
