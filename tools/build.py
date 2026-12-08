#!/usr/bin/env python3
"""Build a PRIVATE installer and deployment SQL for your own project."""
import hashlib, json, pathlib, re, secrets, zipfile
from urllib.parse import urlsplit
root=pathlib.Path(__file__).resolve().parents[1]
ref=input('Supabase project reference: ').strip()
key=input('Supabase publishable key: ').strip()
if not re.fullmatch(r'[a-z0-9]{20}',ref) or not re.fullmatch(r'sb_publishable_[A-Za-z0-9_-]+',key): raise SystemExit('Use a valid project ref and publishable key only')
urls=input('Exact public HTTPS URLs, comma separated: ').split(',')
urls=list(dict.fromkeys(u.strip() for u in urls if u.strip()))
if not urls: raise SystemExit('At least one URL required')
dynamic=input('Enable optional per-page approval on additional HTTPS sites? [y/N]: ').strip().lower()=='y'
origins=set()
for url in urls:
    u=urlsplit(url)
    if u.scheme!='https' or not re.fullmatch(r'[A-Za-z0-9.-]+',u.netloc) or not u.path.startswith('/') or not re.fullmatch(r'/[A-Za-z0-9/_-]*',u.path) or u.query or u.fragment or '..' in u.path: raise SystemExit('Only exact simple public HTTPS URLs; no queries, fragments, ports or credentials')
    origins.add(f'https://{u.netloc}')
token=secrets.token_hex(32)
sha=hashlib.sha256(token.encode()).hexdigest()
s=(root/'src/safari-bridge.user.js').read_text().replace('PROJECT_REF',ref).replace('PUBLISHABLE_KEY',key).replace('PRIVATE_PAIRING_TOKEN',token).replace("['https://example.org/','https://example.org/about/']",json.dumps(urls)).replace('// @match https://example.org/*','// @match https://*/*' if dynamic else '\n'.join('// @match '+origin+'/*' for origin in sorted(origins))).replace('const DYNAMIC = false','const DYNAMIC = '+str(dynamic).lower())
sql=(root/'sql/setup.sql').read_text().replace("('https://example.org/'),('https://example.org/about/')",','.join("('"+u+"')" for u in urls))
out=root/'private-build';out.mkdir(mode=0o700,exist_ok=True)
with zipfile.ZipFile(out/'installer.zip','w',zipfile.ZIP_DEFLATED) as z:z.writestr('safari-bridge.user.js',s)
(out/'setup.sql').write_text(sql)
(out/'pairing-hash.txt').write_text(sha+'\n')
for f in out.iterdir(): f.chmod(0o600)
print('PRIVATE files generated under private-build/. Do not commit or share the installer. Apply setup.sql and use pairing-hash.txt for commands.')
