#!/usr/bin/env python3
"""Validate the static offline release without network access or dependencies."""

import hashlib
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
manifest = json.loads((ROOT / 'maps/manifest.json').read_text())
catalog = json.loads((ROOT / 'data/amsterdam-trip-2026.json').read_text())
pois = json.loads((ROOT / 'maps/pois.geojson').read_text())
routes = json.loads((ROOT / 'maps/routes.geojson').read_text())
sw = (ROOT / 'sw.js').read_text()
assert "const CACHE_VERSION = 'travelguide-" in sw

shell = sw.split('async function tellClients', 1)[0]
files = set(re.findall(r"'(/[^']+)'", shell))
files.update(f'/assets/map/fonts/Noto Sans Regular/{i * 256}-{i * 256 + 255}.pbf' for i in range(256))
for theme in ('light', 'dark'):
    for suffix in ('.json', '.png', '@2x.json', '@2x.png'):
        files.add(f'/assets/map/sprites/{theme}{suffix}')
missing = [file for file in files if file != '/' and not (ROOT / file.lstrip('/')).is_file()]
assert not missing, f'Risorse mancanti dalla cache: {missing}'
assert all('/maps/' not in file or not file.endswith('.pmtiles') for file in files), 'Gli archivi PMTiles vanno in IndexedDB'

total = 0
for area in manifest['areas']:
    archive = ROOT / area['file'].lstrip('/')
    assert archive.is_file(), f'Archivio mancante: {archive}'
    size = archive.stat().st_size
    assert size == area['bytes'], f'Dimensione errata: {archive}'
    assert size < 50 * 1024 * 1024, f'Archivio oltre 50 MiB: {archive}'
    digest = hashlib.sha256()
    with archive.open('rb') as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b''):
            digest.update(chunk)
    assert digest.hexdigest() == area['sha256'], f'SHA-256 errato: {archive}'
    total += size
assert total == manifest['totalBytes']

places = {item['id']: item for item in catalog['places'] + catalog['restaurants']}
assert {feature['properties']['id'] for feature in pois['features']} <= places.keys()
for feature in pois['features']:
    item = places[feature['properties']['id']]
    assert feature['geometry']['coordinates'] == item['coordinates']
    assert item['coordinateSource'].startswith('https://www.openstreetmap.org/')
assert all(feature['geometry']['type'] == 'LineString' and len(feature['geometry']['coordinates']) > 2 for feature in routes['features'])
assert all(feature['properties']['from'] in places and feature['properties']['to'] in places for feature in routes['features'])

deploy_files = [path for path in ROOT.rglob('*') if path.is_file() and not any(part in {'.playwright-mcp', '.git', 'tools', '.vercel'} for part in path.relative_to(ROOT).parts)]
deploy_size = sum(path.stat().st_size for path in deploy_files)
assert deploy_size < 100_000_000, f'Pubblicazione oltre 100 MB: {deploy_size}'
print(f'OK: {len(files)} risorse offline, {len(manifest["areas"])} archivi SHA-256, '
      f'{len(pois["features"])} POI, {len(routes["features"])} percorsi; '
      f'{deploy_size / 1_000_000:.1f} MB di file per il deploy.')
