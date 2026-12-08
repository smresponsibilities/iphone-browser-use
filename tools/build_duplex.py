#!/usr/bin/env python3
import pathlib, secrets, hashlib, re, uuid, zipfile, json
from urllib.parse import urlsplit
root=pathlib.Path(__file__).resolve().parents[1]
ref=input('Project reference: ').strip()
key=input('Publishable key: ').strip()
if not re.fullmatch(r'[a-z0-9]{20}',ref) or not re.fullmatch(r'sb_publishable_[A-Za-z0-9_-]+',key): raise SystemExit('Invalid public configuration')
urls=list(dict.fromkeys(s.strip() for s in input('Exact public HTTPS URLs: ').split(',') if s.strip()))
if not urls:raise SystemExit('At least one URL required')
for u in urls:
    p=urlsplit(u)
    if p.scheme!='https' or not re.fullmatch(r'[a-z0-9.-]+',p.netloc) or not re.fullmatch(r'/[-A-Za-z0-9/_]*',p.path) or p.query or p.fragment or '..' in p.path:raise SystemExit('Invalid exact URL')
dynamic=input('Allow additional individually approved sites [y/N]? ').strip().lower()=='y'
token=secrets.token_hex(32);digest=hashlib.sha256(token.encode()).hexdigest();device=str(uuid.uuid4());topic='iphone-v06-'+secrets.token_hex(16)
s=(root/'src/duplex.user.js').read_text().replace('PROJECT_REF',ref).replace('PUBLISHABLE_KEY',key).replace('PRIVATE_PAIRING_TOKEN',token).replace('DEVICE_UUID',device).replace('WAKE_TOPIC',topic).replace("['https://example.org/','https://example.org/about/']",json.dumps(urls)).replace('const DYNAMIC = false','const DYNAMIC = '+str(dynamic).lower()).replace('// @match https://example.org/*','// @match https://*/*' if dynamic else '\n'.join('// @match https://'+h+'/*' for h in sorted({urlsplit(u).netloc for u in urls})))
seed="insert into public.safari_allowed_v06(target) values "+','.join("('"+u+"')" for u in urls)+" on conflict do nothing;\ninsert into public.safari_devices_v06(id,pairing_hash,wake_topic) values ('"+device+"','"+digest+"','"+topic+"');\n"
out=root/'private-build-v06';out.mkdir(mode=0o700,exist_ok=True)
with zipfile.ZipFile(out/'installer.zip','w',zipfile.ZIP_DEFLATED) as z:z.writestr('iphone-browser-use-v06.user.js',s)
(out/'register-device.sql').write_text(seed)
for f in out.iterdir():f.chmod(0o600)
print('Install SQL schema once, apply register-device.sql, keep installer private.')
