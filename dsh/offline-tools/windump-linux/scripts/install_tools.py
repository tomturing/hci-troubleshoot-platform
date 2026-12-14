import hashlib,json,pathlib,tarfile,shutil
root=pathlib.Path('/app')
for item in json.loads((root/'tools.lock.json').read_text()):
    path=root/'vendor'/item['name']
    if hashlib.sha256(path.read_bytes()).hexdigest()!=item['sha256']:raise ValueError('SHA mismatch '+path.name)
    if path.name.endswith('.tar.xz'):
        name=item['name'].split('-x86_64')[0]
        with tarfile.open(path) as t:
            member=next(m for m in t.getmembers() if m.isfile() and pathlib.PurePosixPath(m.name).name==name)
            with t.extractfile(member) as src, open('/usr/local/bin/'+name,'wb') as dst:shutil.copyfileobj(src,dst)
            pathlib.Path('/usr/local/bin/'+name).chmod(0o755)
            for m in t.getmembers():
                if m.isfile() and any(k in pathlib.PurePosixPath(m.name).name.upper() for k in ('LICENSE','COPYRIGHT','NOTICE')):
                    dest=pathlib.Path('/licenses')/name/pathlib.PurePosixPath(m.name).name;dest.parent.mkdir(parents=True,exist_ok=True)
                    with t.extractfile(m) as src,open(dest,'wb') as dst:shutil.copyfileobj(src,dst)
