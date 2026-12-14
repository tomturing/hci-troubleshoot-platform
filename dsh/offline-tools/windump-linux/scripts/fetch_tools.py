#!/usr/bin/env python3
"""Connected build preparation. Fixed URLs + hashes; never runs remote installers."""
import hashlib,json,pathlib,time,urllib.request
root=pathlib.Path(__file__).resolve().parents[1]
(root/'vendor').mkdir(exist_ok=True)
for item in json.loads((root/'tools.lock.json').read_text()):
    p=root/'vendor'/item['name']
    for attempt in range(4):
        if p.exists() and hashlib.sha256(p.read_bytes()).hexdigest()==item['sha256']: break
        try:
            data=urllib.request.urlopen(item['url'],timeout=120).read()
            if hashlib.sha256(data).hexdigest()!=item['sha256']:raise ValueError('SHA256 mismatch')
            tmp=p.with_suffix(p.suffix+'.tmp');tmp.write_bytes(data);tmp.replace(p)
        except Exception:
            if attempt==3:raise
            time.sleep(2)
    print('verified',p.name)
