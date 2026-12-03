#!/usr/bin/env python3
"""Prepare real walking/cycling geometry once, online, for offline viewing.

Uses the FOSSGIS OSRM routing service at at most one request per second.
Results are cached; this script never runs in the PWA.
"""
import json
import time
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
catalog = json.loads((ROOT / 'data/amsterdam-trip-2026.json').read_text())
points = {p['id']: p['coordinates'] for p in catalog['places'] + catalog['restaurants'] if 'coordinates' in p}
cache_path = ROOT / 'tools/cache/routes.json'
cache = json.loads(cache_path.read_text()) if cache_path.exists() else {}
segments = [
    ('2026-12-04', 'damrak', 'dam', 'foot'), ('2026-12-04', 'dam', 'begijnhof', 'foot'),
    ('2026-12-04', 'begijnhof', 'flowers', 'foot'), ('2026-12-04', 'flowers', 'nine', 'foot'),
    ('2026-12-05', 'vangogh', 'albert', 'foot'), ('2026-12-05', 'vondel', 'christmas', 'bike'),
    ('2026-12-06', 'zaanse', 'dekat', 'foot'),
    ('2026-12-07', 'rijks', 'nine', 'foot'), ('2026-12-07', 'nine', 'anne', 'foot'),
    ('2026-12-07', 'anne', 'winkel', 'foot'), ('2026-12-07', 'winkel', 'jordaan', 'foot'),
    ('2026-12-08', 'nemo', 'hannekes', 'foot'), ('2026-12-08', 'hannekes', 'oosterdok', 'foot'),
]
features = []
for date, start, end, mode in segments:
    key = f'{date}:{start}:{end}:{mode}'
    if key not in cache:
        a, b = points[start], points[end]
        base = 'https://routing.openstreetmap.de/routed-' + mode + '/route/v1/driving/'
        url = base + f'{a[0]},{a[1]};{b[0]},{b[1]}?overview=full&geometries=geojson'
        request = urllib.request.Request(url, headers={'User-Agent': 'AmsterdamTravelGuide/1.0 (personal offline map preparation)'})
        with urllib.request.urlopen(request, timeout=30) as response:
            result = json.load(response)
        if result.get('code') != 'Ok' or not result.get('routes'):
            raise RuntimeError(f'No route for {key}: {result.get("code")}')
        cache[key] = result['routes'][0]
        cache_path.write_text(json.dumps(cache, ensure_ascii=False))
        time.sleep(1.2)
    route = cache[key]
    features.append({'type': 'Feature', 'id': key, 'geometry': route['geometry'], 'properties': {
        'date': date, 'from': start, 'to': end, 'mode': mode,
        'distanceMeters': round(route['distance']), 'source': 'FOSSGIS OSRM / OpenStreetMap',
        'sourceUrl': 'https://routing.openstreetmap.de/about.html'}})
(ROOT / 'maps/routes.geojson').write_text(json.dumps({'type': 'FeatureCollection', 'features': features}, ensure_ascii=False, indent=2) + '\n')
print(f'{len(features)} percorsi reali salvati in maps/routes.geojson')
