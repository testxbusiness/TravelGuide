#!/usr/bin/env python3
"""Enrich the trip catalog with reviewed, cached OSM coordinates; no network calls."""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data/amsterdam-trip-2026.json'
initial_file = ROOT / 'tools/cache/geocode-results.json'
refined_file = ROOT / 'tools/cache/geocode-refinements.json'
INITIAL = json.loads(initial_file.read_text()) if initial_file.exists() else {}
REFINED = json.loads(refined_file.read_text()) if refined_file.exists() else {}
PICKS = {
    'hotel': ('initial', 1), 'centraal': ('initial', 0),
    'ijplein': ('refined', 0), 'buiksloterweg': ('refined', 0),
    'schiphol': ('initial', 0), 'damrak': ('initial', 0),
    'dam': ('initial', 0), 'begijnhof': ('initial', 0),
    'flowers': ('refined', 0), 'jordaan': ('refined', 0),
    'nine': ('refined', 0), 'vangogh': ('refined', 0),
    'rijks': ('refined', 0), 'anne': ('refined', 0),
    'nemo': ('initial', 0), 'adam': ('initial', 0),
    'zaanse': ('refined', 0), 'dekat': ('initial', 0),
    'vondel': ('refined', 0), 'albert': ('initial', 0),
    'christmas': ('initial', 0), 'oosterdok': ('refined', 0),
    'moeders': ('initial', 0), 'winkel': ('initial', 0),
    'hannekes': ('initial', 0), 'sluisje': ('initial', 0),
    'heem': ('refined', 0),
}
NOORDERPARK = {'lat': '52.3889316', 'lon': '4.9187004', 'osm_type': 'node',
              'osm_id': 5737467960, 'display_name': 'Noorderpark, Nieuwe Leeuwarderweg, Amsterdam'}
AREA_PRECISION = {'jordaan', 'nine', 'zaanse', 'vondel', 'christmas', 'oosterdok', 'damrak'}

catalog = json.loads(DATA.read_text())
features = []
unlocated = []
for item in catalog['places'] + catalog['restaurants']:
    key = item['id']
    if key in {'light', 'bike'}:
        unlocated.append({'id': key, 'name': item['name'], 'reason': 'Indirizzo o punto di partenza non specificato nel viaggio.'})
        continue
    if 'coordinates' in item and 'coordinateSource' in item:
        point = item['coordinates']
        features.append({'type': 'Feature', 'id': key, 'geometry': {'type': 'Point', 'coordinates': point},
                         'properties': {'id': key, 'sourceId': key, 'sourceType': 'restaurant' if item in catalog['restaurants'] else 'place'}})
        continue
    if key == 'noorderpark':
        result = NOORDERPARK
    else:
        if key not in PICKS:
            raise ValueError(f'Coordinate non preparate per {key}: verificare la fonte OSM prima di generare i POI')
        source, index = PICKS[key]
        results = (REFINED if source == 'refined' else INITIAL)[key]['results']
        result = results[index]
    point = [float(result['lon']), float(result['lat'])]
    item['coordinates'] = point
    item['coordinatePrecision'] = 'area' if key in AREA_PRECISION else 'poi'
    item['coordinateSource'] = f"https://www.openstreetmap.org/{result['osm_type']}/{result['osm_id']}"
    features.append({'type': 'Feature', 'id': key, 'geometry': {'type': 'Point', 'coordinates': point},
                     'properties': {'id': key, 'sourceId': key, 'sourceType': 'restaurant' if item in catalog['restaurants'] else 'place'}})

DATA.write_text(json.dumps(catalog, ensure_ascii=False, indent=2) + '\n')
(ROOT / 'maps/pois.geojson').write_text(json.dumps({'type': 'FeatureCollection', 'features': features}, ensure_ascii=False, indent=2) + '\n')
(ROOT / 'maps/unlocated.json').write_text(json.dumps(unlocated, ensure_ascii=False, indent=2) + '\n')
print(f'{len(features)} coordinate verificate; {len(unlocated)} luoghi senza punto affidabile')
