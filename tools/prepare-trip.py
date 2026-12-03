"""Import the supplied trip JSON and add persistent IDs to itinerary entries.

Usage: python3 tools/prepare-trip.py /path/to/amsterdam-trip-2026.json
Keep generated entry IDs when revising an already imported trip.
"""

import hashlib
import json
import sys
from collections import Counter
from pathlib import Path


source = Path(sys.argv[1])
target = Path(__file__).resolve().parents[1] / 'data' / 'amsterdam-trip-2026.json'
trip = json.loads(source.read_text(encoding='utf-8'))
seen = Counter()
for day in trip['days']:
    for entry in day['entries']:
        key = (day['date'], entry['title'], tuple(entry.get('placeIds', [])))
        seen[key] += 1
        fingerprint = json.dumps([*key[:2], list(key[2]), seen[key]], ensure_ascii=False)
        entry.setdefault('id', 'activity-' + hashlib.sha256(fingerprint.encode()).hexdigest()[:12])

target.write_text(json.dumps(trip, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
print(f'Imported {len(trip["days"])} days and {sum(len(day["entries"]) for day in trip["days"])} activities into {target}')
