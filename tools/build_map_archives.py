"""Build reusable PMTiles area extracts and a SHA-256 manifest.

Example:
  python3 tools/build_map_archives.py --config maps/areas.json --pmtiles pmtiles

The source must be a PMTiles archive licensed for offline extraction. This
script never accesses public OSM tile servers. Existing files are kept only
with --reuse-existing; run the CLI's verify command on each output.
"""

import argparse
import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path


parser = argparse.ArgumentParser()
parser.add_argument('--config', type=Path, required=True)
parser.add_argument('--output', type=Path, default=Path('maps'))
parser.add_argument('--pmtiles', default='pmtiles')
parser.add_argument('--reuse-existing', action='store_true')
args = parser.parse_args()

config = json.loads(args.config.read_text())
args.output.mkdir(parents=True, exist_ok=True)
areas = []
for area in config['areas']:
    archive = args.output / f"{area['id']}.pmtiles"
    if not (args.reuse_existing and archive.exists()):
        bbox = ','.join(str(value) for value in area['bbox'])
        subprocess.run([
            args.pmtiles, 'extract', config['source'], str(archive),
            f'--bbox={bbox}', f'--maxzoom={config["maxZoom"]}', '--quiet'
        ], check=True)
    subprocess.run([args.pmtiles, 'verify', str(archive)], check=True)
    header = json.loads(subprocess.check_output([args.pmtiles, 'show', str(archive), '--header-json']))
    digest = hashlib.sha256()
    with archive.open('rb') as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b''):
            digest.update(chunk)
    areas.append({
        **area, 'file': f"/maps/{archive.name}", 'bytes': archive.stat().st_size,
        'sha256': digest.hexdigest(), 'minZoom': header['minzoom'],
        'maxZoom': header['maxzoom'], 'sourceDate': config['sourceDate'],
        'tileVersion': config['tileVersion']
    })
    print(f"{area['name']}: {archive.stat().st_size / 1024 / 1024:.1f} MiB")

manifest = {
    'version': config['sourceDate'] + '-z' + str(config['maxZoom']),
    'generatedAt': datetime.now(timezone.utc).isoformat(),
    'source': config['source'],
    'attribution': '© OpenStreetMap contributors · Protomaps',
    'license': 'ODbL Produced Work; OpenStreetMap attribution required',
    'totalBytes': sum(area['bytes'] for area in areas),
    'areas': areas
}
(args.output / 'manifest.json').write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
print(f"Total: {manifest['totalBytes'] / 1024 / 1024:.1f} MiB")
