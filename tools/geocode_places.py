"""One-time, rate-limited coordinate preparation for the supplied trip.

Uses the public Nominatim service only while preparing data, never in the app.
See https://operations.osmfoundation.org/policies/nominatim/ before rerunning.
Responses are cached locally so repeated runs make no duplicate requests.
"""

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = json.loads((ROOT / 'data/amsterdam-trip-2026.json').read_text())
CACHE_FILE = ROOT / 'tools/cache/geocode-results.json'
CACHE_FILE.parent.mkdir(parents=True, exist_ok=True)
cache = json.loads(CACHE_FILE.read_text()) if CACHE_FILE.exists() else {}
last_request = 0.0


def lookup(query):
    global last_request
    params = urllib.parse.urlencode({'q': query, 'format': 'jsonv2', 'limit': 5, 'countrycodes': 'nl'})
    url = 'https://nominatim.openstreetmap.org/search?' + params
    time.sleep(max(0, 1.2 - (time.monotonic() - last_request)))
    request = urllib.request.Request(url, headers={
        'User-Agent': 'AmsterdamTravelGuideOfflinePreparation/1.0 (one-time, no runtime calls)',
        'Accept-Language': 'nl,en'
    })
    with urllib.request.urlopen(request, timeout=25) as response:
        results = json.load(response)
    last_request = time.monotonic()
    return results

for place in CATALOG['places'] + CATALOG['restaurants']:
    if not place.get('address') or cache.get(place['id'], {}).get('results'):
        continue
    query = f"{place['name']}, {place['address'].replace('Paesi Bassi', 'Nederland')}"
    results = lookup(query)
    if not results:
        results = lookup(place['address'].replace('Paesi Bassi', 'Nederland'))
    cache[place['id']] = {'query': query, 'results': results}
    CACHE_FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + '\n')
    print(place['id'], '->', results[0]['display_name'] if results else 'NO MATCH', flush=True)

print(f'Cached {len(cache)} geocoding lookups in {CACHE_FILE}')
