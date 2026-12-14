"""Identity-checked SymSrv store and targeted resource collection."""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from pathlib import Path
from .formats import FormatError, basename, inspect_pe, inspect_pdb, inspect_dump

# Microsoft's public symbol server is authoritative for Windows symbols. The
# second URL is a community HTTPS mirror; it is only a fallback and every file
# is still checked against the exact PE/PDB identity and SHA256 manifest.
DEFAULT_SYMBOL_SERVERS = (
    'https://msdl.microsoft.com/download/symbols',
    'https://msdl.saileaxh.com/download/symbols',
)

def _normalize_symbol_servers(server=None, servers=None):
    """Resolve --server/servers/env into an ordered, HTTPS-only server list."""
    if servers is None:
        if server is not None:
            values = [server] if isinstance(server, str) else list(server)
        else:
            env = os.environ.get('WINDUMP_SYMBOL_SERVERS', '').strip()
            values = re.split(r'[;,\s]+', env) if env else list(DEFAULT_SYMBOL_SERVERS)
    elif isinstance(servers, str):
        values = re.split(r'[;,\s]+', servers.strip())
    else:
        values = list(servers)
    result = []
    for value in values:
        value = str(value).strip().rstrip('/')
        if not value:
            continue
        if urllib.parse.urlsplit(value).scheme != 'https':
            raise FormatError('only HTTPS symbol servers are allowed')
        if value not in result:
            result.append(value)
    if not result:
        raise FormatError('at least one symbol server is required')
    return result

def digest(path):
    h=hashlib.sha256()
    with open(path,'rb') as f:
        for b in iter(lambda:f.read(1024*1024),b''): h.update(b)
    return h.hexdigest()

def atomic_json(path, data):
    path=Path(path);path.parent.mkdir(parents=True,exist_ok=True)
    fd,tmp=tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd,'w') as f: json.dump(data,f,indent=2,ensure_ascii=False);f.write('\n')
        os.replace(tmp,path)
    finally:
        if os.path.exists(tmp):os.unlink(tmp)

def _now():
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace('+00:00', 'Z')

def _ledger_path(root):
    return Path(root).resolve() / 'manifests' / 'missing-symbols.json'

def _failure_path(root):
    return Path(root).resolve() / 'manifests' / 'failures.json'

def _load_ledger(root):
    path = _ledger_path(root)
    if not path.exists():
        return {'schema_version': 1, 'updated_at': None, 'entries': []}
    try:
        data = json.loads(path.read_text())
        if data.get('schema_version') != 1 or not isinstance(data.get('entries'), list):
            raise ValueError('unsupported missing-symbol ledger schema')
        return data
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        raise FormatError(f'cannot read missing-symbol ledger: {exc}') from exc

def _symbol_available(root, entry):
    base = Path(root).resolve()
    kind, name, key = entry['kind'], entry['name'], entry['key']
    if kind == 'pdb':
        return (base / 'symstore' / name / key / name).is_file()
    if kind == 'breakpad':
        folder = base / 'breakpad' / name
        if not folder.is_dir():
            return False
        return any(p.is_file() for directory in folder.iterdir()
                   if directory.is_dir() and directory.name.casefold() == key.casefold()
                   for p in directory.iterdir() if p.suffix == '.sym')
    return False

def _refresh_ledger(root, ledger):
    changed = False
    for entry in ledger['entries']:
        desired = 'resolved' if _symbol_available(root, entry) else 'missing'
        if entry.get('status') != desired:
            entry['status'] = desired
            if desired == 'resolved':
                entry['resolved_at'] = _now()
            else:
                entry.pop('resolved_at', None)
            changed = True
    return changed

def record_missing_symbols(root, items, context=None):
    """Merge missing PDB/Breakpad observations into a durable iteration ledger."""
    context = context or {}
    ledger = _load_ledger(root)
    now = _now()
    for item in items:
        if item.get('kind') not in ('pdb', 'breakpad') or item.get('status') not in (None, 'missing'):
            continue
        name, key = item.get('name'), item.get('key')
        if not name or not key:
            continue
        identity = f"{item['kind']}|{name}|{key}"
        entry = next((e for e in ledger['entries'] if e.get('id') == identity), None)
        if entry is None:
            entry = {'id': identity, 'kind': item['kind'], 'name': name, 'key': key,
                     'first_seen': now, 'occurrences': 0, 'dump_refs': []}
            ledger['entries'].append(entry)
        entry['last_seen'] = now
        entry['occurrences'] = int(entry.get('occurrences', 0)) + 1
        entry['last_reason'] = item.get('reason', 'resource not found')
        if item.get('attempts'):
            entry['last_attempts'] = item['attempts']
        ref = {k: context[k] for k in ('dump_path', 'dump_size', 'architecture', 'dump_kind') if k in context}
        if context.get('os'):
            ref['os'] = context['os']
        if ref and ref not in entry['dump_refs']:
            entry['dump_refs'].append(ref)
    _refresh_ledger(root, ledger)
    ledger['updated_at'] = now
    atomic_json(_ledger_path(root), ledger)
    return ledger

def missing_symbols(root, status='all'):
    """Return the durable missing-symbol ledger, refreshing resolved statuses."""
    ledger = _load_ledger(root)
    if _refresh_ledger(root, ledger):
        ledger['updated_at'] = _now()
        atomic_json(_ledger_path(root), ledger)
    if status not in ('all', 'missing', 'resolved'):
        raise FormatError('status must be all, missing, or resolved')
    if status != 'all':
        ledger = dict(ledger, entries=[e for e in ledger['entries'] if e.get('status') == status])
    return ledger

def _load_failures(root):
    path = _failure_path(root)
    if not path.exists():
        return {'schema_version': 1, 'updated_at': None, 'entries': []}
    try:
        data = json.loads(path.read_text())
        if data.get('schema_version') != 1 or not isinstance(data.get('entries'), list):
            raise ValueError('unsupported failure ledger schema')
        return data
    except (OSError, ValueError, json.JSONDecodeError) as exc:
        raise FormatError(f'cannot read failure ledger: {exc}') from exc

def _failure_key(stage, operation, subject):
    raw = json.dumps({'stage': stage, 'operation': operation, 'subject': subject},
                     sort_keys=True, ensure_ascii=False).encode('utf-8')
    return hashlib.sha256(raw).hexdigest()[:32]

def record_failure(root, stage, operation, reason, subject=None, details=None, context=None):
    """Persist a repeatable failure without storing dump bytes or raw memory."""
    subject = subject or {}
    ledger = _load_failures(root)
    now = _now()
    identity = _failure_key(stage, operation, subject)
    entry = next((e for e in ledger['entries'] if e.get('id') == identity), None)
    if entry is None:
        entry = {'id': identity, 'stage': stage, 'operation': operation,
                 'subject': subject, 'first_seen': now, 'occurrences': 0}
        ledger['entries'].append(entry)
    entry.update(last_seen=now, status='open', occurrences=int(entry.get('occurrences', 0)) + 1,
                 last_reason=str(reason)[:4000])
    if details:
        entry['details'] = details
    if context:
        entry['context'] = context
    ledger['updated_at'] = now
    atomic_json(_failure_path(root), ledger)
    return entry

def resolve_failure(root, stage, operation, subject):
    """Mark matching failures resolved after a later successful retry."""
    ledger = _load_failures(root)
    identity = _failure_key(stage, operation, subject)
    changed = False
    def same_subject(entry_subject):
        if entry_subject == subject:
            return True
        if stage == 'engine' and entry_subject.get('engine') == subject.get('engine'):
            old_path = entry_subject.get('path', '')
            return Path(old_path).name == subject.get('dump') and entry_subject.get('size') in (None, subject.get('size'))
        return False
    for entry in ledger['entries']:
        if entry.get('id') == identity or (entry.get('stage') == stage and entry.get('operation') == operation and same_subject(entry.get('subject', {}))):
            if entry.get('status') != 'resolved':
                entry['status'] = 'resolved'
                entry['resolved_at'] = _now()
                changed = True
    if changed:
        ledger['updated_at'] = _now()
        atomic_json(_failure_path(root), ledger)
    return changed

def failures(root, status='all'):
    """Return the persistent failure ledger filtered by status."""
    if status not in ('all', 'open', 'resolved'):
        raise FormatError('status must be all, open, or resolved')
    ledger = _load_failures(root)
    if status != 'all':
        ledger = dict(ledger, entries=[e for e in ledger['entries'] if e.get('status') == status])
    return ledger

class Store:
    def __init__(self, root): self.root=Path(root).resolve()
    def path(self, name, key):
        if not key or any(c not in '0123456789abcdefABCDEF' for c in key): raise FormatError('invalid symbol key')
        return self.root/'symstore'/basename(name)/key/basename(name)
    def put(self, source, name, key, kind):
        dst=self.path(name,key); dst.parent.mkdir(parents=True,exist_ok=True)
        sha=digest(source)
        if dst.exists() and digest(dst)!=sha: raise FormatError('store identity collision; refusing overwrite')
        if not dst.exists():
            fd,tmp=tempfile.mkstemp(dir=dst.parent);os.close(fd)
            try: shutil.copyfile(source,tmp);os.replace(tmp,dst)
            finally:
                if os.path.exists(tmp):os.unlink(tmp)
        atomic_json(dst.with_name(dst.name+'.manifest.json'),{'kind':kind,'name':name,'key':key,'sha256':sha})
        return dst
    def import_pe(self, source):
        info=inspect_pe(source)
        return info,self.put(source,info['name'],info['pe_id'],'pe')
    def import_pdb(self, source, name, expected):
        info=inspect_pdb(source)
        expected_guid, expected_age = expected[:32].upper(), int(expected[32:], 16)
        if info['guid'] != expected_guid or info['age'] != expected_age:
            raise FormatError(f'PDB mismatch: expected {expected}, found {info["pdb_id"]}')
        return self.put(source,name,expected,'pdb')
    def verify(self):
        results=[]
        for m in sorted((self.root/'symstore').glob('*/*/*.manifest.json')):
            try:
                meta=json.loads(m.read_text());p=m.with_name(m.name.removesuffix('.manifest.json'))
                if digest(p)!=meta['sha256']: raise FormatError('SHA256 mismatch')
                info=inspect_pdb(p) if meta['kind']=='pdb' else inspect_pe(p)
                if info['pdb_id' if meta['kind']=='pdb' else 'pe_id']!=meta['key']: raise FormatError('identity mismatch')
                if p != self.path(meta['name'],meta['key']): raise FormatError('store path mismatch')
                results.append({'path':str(p.relative_to(self.root)),'status':'verified'})
            except (OSError,ValueError,KeyError) as e:results.append({'path':str(m),'status':'error','error':str(e)})
        for folder in ('breakpad','volatility'):
            for m in sorted((self.root/folder).rglob('*.manifest.json')):
                try:
                    meta=json.loads(m.read_text());p=m.with_name(m.name.removesuffix('.manifest.json'))
                    if digest(p)!=meta['sha256']:raise FormatError('derived SHA256 mismatch')
                    if folder=='breakpad':
                        with open(p) as f:header=f.readline().split()
                        if len(header)<5 or header[0]!='MODULE' or header[3].upper()!=meta['identity']['pdb_id']:raise FormatError('Breakpad identity mismatch')
                    else:
                        identity=json.loads(p.read_text())['metadata']['windows']['pdb']
                        if str(identity['GUID']).replace('-','').upper()!=meta['identity']['guid'] or int(identity['age'])!=meta['identity']['age']:raise FormatError('ISF identity mismatch')
                    results.append({'path':str(p.relative_to(self.root)),'status':'verified'})
                except (OSError,ValueError,KeyError) as e:results.append({'path':str(m),'status':'error','error':str(e)})
        return results

def fetch(url, target, max_bytes=512*1024*1024, attempts=3):
    if urllib.parse.urlsplit(url).scheme!='https': raise ValueError('only HTTPS download allowed')
    for attempt in range(attempts):
        try:
            req=urllib.request.Request(url,headers={'User-Agent':'windump-linux/0.1'})
            with urllib.request.urlopen(req,timeout=60) as response, open(target,'wb') as f:
                if urllib.parse.urlsplit(response.url).scheme!='https': raise ValueError('insecure redirect')
                expected=response.headers.get('Content-Length')
                total=0
                for chunk in iter(lambda:response.read(1024*1024),b''):
                    total+=len(chunk)
                    if total>max_bytes: raise ValueError('download size limit exceeded')
                    f.write(chunk)
                if expected and total!=int(expected): raise ValueError('short download')
            return
        except urllib.error.HTTPError as exc:
            if exc.code<500 or attempt==attempts-1: raise
        except ValueError as exc:
            if 'short download' not in str(exc) or attempt==attempts-1: raise
        except (OSError, TimeoutError) as exc:
            if attempt==attempts-1: raise

def collect(root, dump=None, pes=(), pdbs=(), download=False, server=None, servers=None):
    symbol_servers = _normalize_symbol_servers(server, servers)
    store=Store(root); modules=[]; items=[]
    dump_context = {}
    if dump:
        d=inspect_dump(dump);modules.extend(d['modules'])
        dump_context = {'dump_path': str(dump), 'dump_size': d['size'],
                        'architecture': d.get('architecture'), 'dump_kind': d.get('dump_kind'),
                        'os': d.get('os', {})}
        if d['format']=='kernel':
            if modules:
                items.append({'status':'discovered','kind':'kernel-module-inventory','count':len(modules)})
            else:
                items.append({'status':'missing','kind':'kernel-module-inventory','reason':'无法提取内核模块清单；请通过 --pe 提供与系统/驱动精确匹配的 PE 文件。'})
    for pe in pes:
        try:
            info,path=store.import_pe(pe);modules.append(info)
            items.append({'status':'stored','kind':'pe','path':str(path),'identity':info})
        except (ValueError,OSError) as e: items.append({'status':'error','input':str(pe),'reason':str(e)})
    local={}
    for pdb in pdbs:
        try: local.setdefault(inspect_pdb(pdb)['pdb_id'],[]).append(Path(pdb))
        except (ValueError,OSError) as e:items.append({'status':'error','input':str(pdb),'reason':str(e)})
    seen=set()
    for mod in modules:
        # PE timestamp and SizeOfImage identify symbol-server images; not cryptographic authenticity.
        requests=[('pe',mod['name'],mod['pe_id'])] if 'name' in mod else []
        if mod.get('pdb_id'):requests.append(('pdb',mod['pdb_name'],mod['pdb_id']))
        else: items.append({'status':'missing','kind':'pdb','module':mod.get('name'),'reason':mod.get('symbol_gap','无 RSDS；需要精确匹配的 PE')})
        for kind,name,key in requests:
            if (name,key) in seen:continue
            seen.add((name,key));dst=store.path(name,key)
            entry={'kind':kind,'name':name,'key':key}
            try:
                if dst.exists():
                    info=inspect_pdb(dst) if kind=='pdb' else inspect_pe(dst)
                    if info['pdb_id' if kind=='pdb' else 'pe_id']!=key: raise FormatError('cached identity mismatch')
                elif kind=='pdb' and key in local:
                    dst=store.import_pdb(local[key][0],name,key)
                elif download:
                    attempts=[];downloaded=False;last_error=None
                    for base in symbol_servers:
                        url=base+'/'+urllib.parse.quote(name)+'/'+key+'/'+urllib.parse.quote(name)
                        try:
                            with tempfile.TemporaryDirectory() as td:
                                tmp=Path(td)/name
                                fetch(url,tmp)
                                if kind=='pdb':dst=store.import_pdb(tmp,name,key)
                                else:
                                    info=inspect_pe(tmp)
                                    if info['pe_id']!=key: raise FormatError('downloaded PE identity mismatch')
                                    dst=store.put(tmp,name,key,'pe')
                            attempts.append({'server':base,'url':url,'status':'ok'})
                            entry['url']=url;downloaded=True
                            break
                        except (OSError,ValueError) as exc:
                            last_error=exc
                            attempts.append({'server':base,'url':url,'status':'error','reason':str(exc)})
                    entry['attempts']=attempts
                    if not downloaded:
                        raise last_error or FileNotFoundError('no symbol server provided')
                else: raise FileNotFoundError('not local; use --download on connected collector or import exact files')
                entry.update(status='verified',path=str(dst),sha256=digest(dst))
            except (OSError,ValueError) as e:entry.update(status='missing',reason=str(e))
            items.append(entry)
    report={'schema_version':1,'items':items,'symbol_servers':symbol_servers,'limitations':['No bulk OS catalog download. No CAB/compressed symbol or file.ptr support; such resources remain missing. PE timestamp/size and PDB GUID/age verify identity, not publisher authenticity. Kernel resource collection requires supplied PE inventory.']}
    ledger = record_missing_symbols(root, items, dump_context)
    failure_ids = []
    for item in items:
        if item.get('status') in ('missing', 'error'):
            entry = record_failure(root, 'resource', 'collect', item.get('reason', 'resource unavailable'),
                                   subject={'kind': item.get('kind'), 'name': item.get('name'), 'key': item.get('key'),
                                           'input': item.get('input')},
                                   details={'item': item}, context=dump_context)
            failure_ids.append(entry['id'])
    report['missing_symbols_ledger'] = 'manifests/missing-symbols.json'
    report['missing_symbol_ids'] = [e['id'] for e in ledger['entries'] if e.get('status') == 'missing']
    report['failures_ledger'] = 'manifests/failures.json'
    report['failure_ids'] = failure_ids
    atomic_json(Path(root)/'manifests'/'collection-latest.json',report)
    return report

def bundle_dumps(bundle):
    """Return *.dmp files shipped inside a Windows collector bundle."""
    dump_root = Path(bundle) / 'dumps'
    if not dump_root.is_dir():
        return []
    return sorted((p for p in dump_root.rglob('*')
                   if p.is_file() and p.suffix.lower() == '.dmp'), key=lambda p: str(p))

def import_bundle(bundle, root):
    """Copy a collector bundle's resources into root, verifying identity collisions.

    Returns (dump_paths, stats). Existing same-content files are reused; any
    same-path/different-content file is rejected instead of overwritten.
    """
    bundle = Path(bundle)
    root = Path(root).resolve()
    source = bundle / 'resources'
    if not source.is_dir():
        raise FormatError('bundle has no resources directory')
    stats = {'copied': 0, 'reused': 0, 'skipped': 0}
    for src in sorted(source.rglob('*')):
        if src.is_symlink() or not src.is_file():
            stats['skipped'] += 1
            continue
        rel = src.relative_to(source)
        dst = (root / rel).resolve()
        if dst == root or root not in dst.parents:
            raise FormatError(f'bundle resource path escapes resources root: {rel}')
        if dst.exists():
            if dst.is_dir() or digest(dst) != digest(src):
                raise FormatError(f'bundle resource collision: {rel}')
            stats['reused'] += 1
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=dst.parent)
        os.close(fd)
        try:
            shutil.copyfile(src, tmp)
            os.replace(tmp, dst)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)
        stats['copied'] += 1
    return bundle_dumps(bundle), stats

def convert(root, pdb, pe=None, isf=False, identity_key=None, timeout=600):
    store=Store(root);source_identity=inspect_pdb(pdb);identity=dict(source_identity);name=basename(Path(pdb).name)
    expected=identity_key
    if pe:
        pi=inspect_pe(pe)
        expected=pi.get('pdb_id')
        if expected[:32].upper()!=source_identity['guid']:raise FormatError('PE/PDB mismatch')
        name=pi['pdb_name']
    if expected:
        if expected[:32].upper()!=source_identity['guid']:raise FormatError('PDB identity mismatch')
        identity['guid']=expected[:32].upper();identity['age']=int(expected[32:],16);identity['pdb_id']=expected
    source=store.import_pdb(pdb,name,expected or source_identity['pdb_id'])
    with tempfile.TemporaryDirectory() as td:
        if isf:
            out=Path(td)/'isf.json'
            cmd=[sys.executable,'-m','volatility3.framework.symbols.windows.pdbconv','-f',str(source),'-o',str(out)]
            p=subprocess.run(cmd,capture_output=True,text=True,timeout=timeout)
            if p.returncode:raise FormatError(p.stderr[-4000:])
            data=json.loads(out.read_text());meta=data['metadata']['windows']['pdb']
            if str(meta['GUID']).replace('-','').upper()!=source_identity['guid']:raise FormatError('ISF identity mismatch')
            derived_id=source_identity['guid']+f'{int(meta["age"]):X}'
            if expected and derived_id!=expected:raise FormatError('ISF identity mismatch')
            identity.update(guid=source_identity['guid'], age=int(meta['age']), pdb_id=derived_id)
            # pdbconv file mode may omit the PDB's database name; set it for offline discovery.
            meta['database']=name
            dst=store.root/'volatility'/'windows'/name/(identity['guid']+'-'+str(identity['age'])+'.json')
            atomic_json(dst,data)
        else:
            cmd=['dump_syms',str(source)]
            out=Path(td)/'symbols.sym'
            with open(out,'w') as f:p=subprocess.run(cmd,stdout=f,stderr=subprocess.PIPE,text=True,timeout=timeout)
            if p.returncode:raise FormatError(p.stderr[-4000:])
            with open(out) as f:parts=f.readline().strip().split(' ',4)
            if len(parts)!=5 or parts[0]!='MODULE':raise FormatError('Breakpad identity mismatch')
            derived_id=parts[3].upper()
            if expected and derived_id!=expected:raise FormatError('Breakpad identity mismatch')
            if derived_id[:32]!=source_identity['guid']:raise FormatError('Breakpad identity mismatch')
            identity.update(guid=source_identity['guid'], age=int(derived_id[32:],16), pdb_id=derived_id)
            symname=basename(parts[4]);dst=store.root/'breakpad'/symname/parts[3]/(Path(symname).stem+'.sym')
            dst.parent.mkdir(parents=True,exist_ok=True);shutil.copyfile(out,dst)
        if identity['pdb_id'] != source_identity['pdb_id']:
            source=store.put(pdb,name,identity['pdb_id'],'pdb')
        atomic_json(dst.with_name(dst.name+'.manifest.json'),{'source_sha256':digest(source),'sha256':digest(dst),'identity':identity,'command':cmd})
        return {'status':'converted','path':str(dst),'identity':identity}

def seed_isf(root, source, pdb, database=None):
    """Preseed a single ISF, validating its PDB identity. No bulk pack required."""
    import lzma,gzip,bz2
    identity=inspect_pdb(pdb)
    source=Path(source)
    opener={'.xz':lzma.open,'.gz':gzip.open,'.bz2':bz2.open}.get(source.suffix,open)
    with opener(source,'rt') as f:data=json.load(f)
    meta=data['metadata']['windows']['pdb']
    if str(meta['GUID']).replace('-','').upper()!=identity['guid'] or int(meta['age'])!=identity['age']:raise FormatError('ISF/PDB identity mismatch')
    if not all(k in data for k in ('base_types','user_types','symbols')):raise FormatError('incomplete ISF')
    name=basename(database or meta.get('database') or Path(pdb).name);meta['database']=name
    dst=Path(root).resolve()/'volatility'/'windows'/name/(identity['guid']+'-'+str(identity['age'])+'.json')
    atomic_json(dst,data)
    atomic_json(dst.with_name(dst.name+'.manifest.json'),{'source_sha256':digest(source),'pdb_sha256':digest(pdb),'sha256':digest(dst),'identity':identity})
    return {'status':'seeded','path':str(dst),'identity':identity}
