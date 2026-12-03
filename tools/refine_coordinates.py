"""One-time name-only queries for ambiguous places. See Nominatim policy."""

import json
import time
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILE = ROOT / 'tools/cache/geocode-refinements.json'
FILE.parent.mkdir(parents=True, exist_ok=True)
cache = json.loads(FILE.read_text()) if FILE.exists() else {}
queries = {
    'noorderpark': 'Noorderpark metro station Amsterdam',
    'ijplein': 'IJplein ferry terminal Amsterdam',
    'buiksloterweg': 'Buiksloterweg ferry terminal Amsterdam',
    'flowers': 'Bloemenmarkt Amsterdam',
    'jordaan': 'Jordaan Amsterdam',
    'nine': 'De 9 Straatjes Amsterdam',
    'vangogh': 'Van Gogh Museum Amsterdam',
    'rijks': 'Rijksmuseum Amsterdam',
    'anne': 'Anne Frank Huis Amsterdam',
    'zaanse': 'Zaanse Schans Zaandam',
    'vondel': 'Vondelpark Amsterdam',
    'oosterdok': 'Oosterdok Amsterdam',
    'heem': 'Heemelrijck Van Woustraat Amsterdam'
}
last = 0.0
for key, query in queries.items():
    if key in cache:
        continue
    time.sleep(max(0, 1.2 - (time.monotonic() - last)))
    url = 'https://nominatim.openstreetmap.org/search?' + urllib.parse.urlencode({
        'q': query, 'format': 'jsonv2', 'limit': 5, 'countrycodes': 'nl'
    })
    request = urllib.request.Request(url, headers={
        'User-Agent': 'AmsterdamTravelGuideOfflinePreparation/1.0 (one-time, no runtime calls)',
        'Accept-Language': 'nl,en'
    })
    with urllib.request.urlopen(request, timeout=25) as response:
        results = json.load(response)
    last = time.monotonic()
    cache[key] = {'query': query, 'results': results}
    FILE.write_text(json.dumps(cache, ensure_ascii=False, indent=2) + '\n')
    print(key, '->', results[0]['display_name'] if results else 'NO MATCH', flush=True)
