import hashlib, pathlib, shutil, subprocess, tempfile, zipfile, re
root=pathlib.Path(__file__).resolve().parents[1]
with tempfile.TemporaryDirectory() as tmp:
    p=pathlib.Path(tmp)
    for name in ['src','sql','tools']:
        shutil.copytree(root/name,p/name)
    subprocess.run(['python3',str(p/'tools/build.py')],input='abcdefghijklmnopqrst\nsb_publishable_test\nhttps://example.org/,https://example.net/list/\nn\n',text=True,check=True)
    out=p/'private-build'
    with zipfile.ZipFile(out/'installer.zip') as z:
        assert z.testzip() is None
        s=z.read('safari-bridge.user.js').decode()
    token=re.search(r"const PAIR = '([0-9a-f]{64})'",s).group(1)
    assert hashlib.sha256(token.encode()).hexdigest()==(out/'pairing-hash.txt').read_text().strip()
    assert '// @match https://example.net/*' in s
    assert 'https://example.net/list/' in s and 'https://example.net/list/' in (out/'setup.sql').read_text()
    assert 'PROJECT_REF' not in s and 'PRIVATE_PAIRING_TOKEN' not in s
    assert token not in (out/'setup.sql').read_text()
    (p/'built.user.js').write_text(s)
    subprocess.run(['node','--check',str(p/'built.user.js')],check=True)
print('PASS installer generation, pairing hash, allowlist, syntax and ZIP integrity')
