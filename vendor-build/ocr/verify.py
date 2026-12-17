"""Read-only offline audit of shipped OCR bytes and model payloads."""
from pathlib import Path
import json,hashlib,base64
root=Path(__file__).resolve().parents[2]
pins=json.loads((root/'vendor/integrity.json').read_text())
for name,pin in pins.items():
    if name.startswith('ocr/'):
        assert hashlib.sha256((root/'vendor'/name).read_bytes()).hexdigest()==pin['sha256'],name
text=(root/'vendor/ocr/models.js').read_text(encoding='utf-8')
models=json.loads(text.split('self.VulpeditOCRModels=',1)[1].strip().rstrip(';'))
for row in json.loads((root/'vendor-build/ocr/model-sources.json').read_text())['files']:
    if row['name'].endswith('.traineddata'):
        data=base64.b64decode(models[row['name'].split('.')[0]],validate=True)
        assert len(data)==row['bytes'] and hashlib.sha256(data).hexdigest()==row['sha256']
for component in json.loads((root/'src/licenses/ocr-runtime.json').read_text())['components']:
    for row in component['files']:
        assert hashlib.sha256((root/'src'/row['path']).read_bytes()).hexdigest()==row['sha256']
print('PASS fixed OCR runtime, decoded models and license archives')
