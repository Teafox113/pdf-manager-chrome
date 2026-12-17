"""Build a deterministic, network-free MV3 package from reviewed local inputs."""
from pathlib import Path
from html.parser import HTMLParser
import hashlib, json, shutil, zipfile, sys
ROOT=Path(__file__).resolve().parent
sys.path.insert(0,str(ROOT/'src'))
from license_bundle import load_manifest
SOURCE_FILES=['source_merge.js','image_headers.js','ocr.js','ocr_worker.js','original_text_tc.js','original_text_flow.js','original_text_cid.js','original_text_layout.js','original_text_inline.js','original_text.js','page_tools.js','page_navigation.js','jpeg_export.js','winter.js','winter_physics.js','winter.css','page_clipboard.js','color_palette.js','docx_worker.js','docx_client.js','image_inspector.js','object_tools.js','shapes.js','about_patch.js','batch_size.js','compact_export.js','builtin_fonts.js','font_manager.js','i18n.js','theme.js','layout.js','layout.css','batch_stamp.js','batch_stamp.css','app.js','events.js','pdf_engine.mjs','pdf_security.js','pdf_worker_resources.js','page_editor.js','page_geometry.js','pdf_resource_cleaner.js']
class Audit(HTMLParser):
    def handle_starttag(self,tag,attrs):
        a=dict(attrs)
        if any(k.lower().startswith('on') for k in a): raise ValueError('Inline event handler remains')
        if tag=='script' and (not a.get('src') or ':' in a['src']): raise ValueError('Non-local/inline script')

def approved_assets(root):
    # Enumerate for rejection only. New files can never opt themselves into a release.
    pins=json.loads((root/'extension/asset-integrity.json').read_text(encoding='utf-8'))
    bases={'icons':root/'extension','licenses':root/'src','assets':root/'src','fonts':root/'src'}
    found=set()
    for folder,base in bases.items():
        directory=base/folder
        if directory.resolve()!=directory.absolute():
            raise ValueError('Linked asset directory: '+folder)
        for path in directory.rglob('*'):
            if path.is_symlink() or path.resolve()!=path.absolute():
                raise ValueError('Linked asset path in '+folder)
            if path.is_file():
                found.add(path.relative_to(base).as_posix())
    if found!=set(pins):
        raise ValueError('Review package assets before building. Extra: '+str(len(found-set(pins)))+
                         ', missing: '+str(len(set(pins)-found)))
    sources={}
    for name,digest in pins.items():
        path=bases[name.split('/',1)[0]]/name
        if hashlib.sha256(path.read_bytes()).hexdigest()!=digest:
            raise ValueError('Changed asset: '+name)
        sources[name]=path
    return sources

def build():
    load_manifest()
    pins=json.loads((ROOT/'vendor/integrity.json').read_text(encoding='utf-8'))
    for name,pin in pins.items():
        if hashlib.sha256((ROOT/'vendor'/name).read_bytes()).hexdigest()!=pin['sha256']: raise ValueError('Changed vendor: '+name)
    manifest=json.loads((ROOT/'extension/manifest.json').read_text(encoding='utf-8'))
    csp=manifest['content_security_policy']['extension_pages']
    assert manifest['manifest_version']==3 and "script-src 'self' 'wasm-unsafe-eval';" in csp
    assert "connect-src 'none'" in csp and "'unsafe-eval'" not in csp
    assert not manifest.get('host_permissions') and not manifest.get('permissions')
    document=(ROOT/'src/pdf_editor.html').read_text(encoding='utf-8')
    Audit().feed(document)
    inputs={'editor.html':ROOT/'src/pdf_editor.html','manifest.json':ROOT/'extension/manifest.json','background.js':ROOT/'extension/background.js','THIRD_PARTY_NOTICES.txt':ROOT/'src/THIRD_PARTY_NOTICES.txt','CHROME_MODIFICATIONS.txt':ROOT/'extension/CHROME_MODIFICATIONS.txt','PROJECT_LICENSE_STATUS.md':ROOT/'src/PROJECT_LICENSE_STATUS.md'}
    inputs.update({'LICENSE.txt':ROOT/'LICENSE.txt','terms.html':ROOT/'extension/terms.html'})
    inputs.update({n:ROOT/'src'/n for n in SOURCE_FILES})
    inputs.update({'vendor/'+n:ROOT/'vendor'/n for n in pins})
    inputs.update(approved_assets(ROOT))
    # Web Store detects nested manifest.json files as additional extensions.
    inputs['licenses/dependency-inventory.json']=inputs.pop('licenses/manifest.json')
    assert [n for n in inputs if Path(n).name.lower()=='manifest.json']==['manifest.json']
    out=ROOT/'dist/unpacked';out.mkdir(parents=True,exist_ok=True)
    # Migrate only the known, unchanged previous generated license inventory.
    legacy=out/'licenses/manifest.json'
    if legacy.exists():
        if legacy.read_bytes()!=(ROOT/'src/licenses/manifest.json').read_bytes():
            raise ValueError('Unexpected legacy license inventory; review before removing')
        legacy.unlink()
    extras={p.relative_to(out).as_posix() for p in out.rglob('*') if p.is_file()}-set(inputs)
    if extras: raise ValueError('Unexpected output files; review before building: '+repr(extras))
    for name,p in inputs.items():
        dest=out/name;dest.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(p,dest)
    archive=ROOT/('dist/pdf-manager-chrome-'+manifest['version']+'.zip')
    with zipfile.ZipFile(archive,'w',zipfile.ZIP_DEFLATED,compresslevel=9) as z:
        for name in sorted(inputs):
            info=zipfile.ZipInfo(name,date_time=(2026,11,6,0,0,0));info.compress_type=zipfile.ZIP_DEFLATED;info.external_attr=0o644<<16
            z.writestr(info,(out/name).read_bytes())
    report={'version':manifest['version'],'upstream':'2.14.0-F','files':{n:hashlib.sha256((out/n).read_bytes()).hexdigest() for n in sorted(inputs)},'zip_sha256':hashlib.sha256(archive.read_bytes()).hexdigest(),'zip_bytes':archive.stat().st_size}
    (ROOT/'dist/build-manifest.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf-8')
    (ROOT/'dist/SHA256SUMS.txt').write_text(report['zip_sha256']+'  '+archive.name+'\n',encoding='utf-8')
    print(json.dumps({'package':str(archive),'files':len(inputs),'bytes':archive.stat().st_size,'sha256':report['zip_sha256']}))
if __name__=='__main__':build()
