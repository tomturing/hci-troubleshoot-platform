import json
import os
import re
import shutil
import subprocess
import tempfile
from pathlib import Path
from .formats import inspect_dump, FormatError
from .resources import Store, collect, convert, failures, record_failure, record_missing_symbols, resolve_failure

def route(d):
    if d['architecture'] not in ('x86','amd64'):return []
    if d.get('format') == 'elf-memory':
        return ['vol-elf']
    if d['format']=='minidump':
        if d.get('os',{}).get('platform') != 2:return []
        return ['minidump-stackwalk']
    if d.get('dump_type') == 2 and d.get('architecture') == 'amd64':
        # Exhaustive mode: keep the local summary result, and also run the
        # generic engines so their concrete incompatibility is persisted.
        return ['summary', 'ntoseye', 'vol']
    engines=[]
    if d['architecture']=='amd64': engines.append('ntoseye')
    if d['dump_type'] in (1,5): engines.append('vol')
    return engines

def run(cmd, timeout=180, env=None):
    try:
        p=subprocess.run(cmd,capture_output=True,text=True,timeout=timeout,env=env,errors='replace')
        # Raw engine output is retained; no success inference from text fragments.
        return {'command':cmd,'returncode':p.returncode,'status':'ok' if p.returncode==0 else 'engine_error',
                'stdout':p.stdout,'stderr':p.stderr}
    except subprocess.TimeoutExpired as e:
        def txt(s):return s.decode(errors='replace') if isinstance(s,bytes) else s or ''
        return {'command':cmd,'status':'timeout','stdout':txt(e.stdout),'stderr':txt(e.stderr)}
    except OSError as e:return {'command':cmd,'status':'unavailable','error':str(e)}

def _ensure_cache_dirs(root):
    cache_root = root / 'cache'
    for name in ('ntoseye', 'volatility', 'minidump'):
        (cache_root / name).mkdir(parents=True, exist_ok=True)
    return cache_root

def _prep_failure(root, name, key, exc):
    return record_failure(root, 'resource', 'convert', str(exc),
                          subject={'kind': 'pdb', 'name': name, 'key': key},
                          details={'error_type': type(exc).__name__})['id']

def _attach_download_attempts(root, items):
    """Copy recorded per-server download attempts onto this run's missing items."""
    lookup = {}
    try:
        entries = failures(root, 'all').get('entries') or []
    except (OSError, ValueError):
        return
    for entry in entries:
        item = (entry.get('details') or {}).get('item') or {}
        if item.get('attempts'):
            lookup[(item.get('kind'), item.get('name'), item.get('key'))] = item['attempts']
    for item in items:
        attempts = lookup.get((item.get('kind'), item.get('name'), item.get('key')))
        if attempts:
            item['attempts'] = attempts

def _prepare_cache_resources(root, path, d, timeout, servers=None):
    """cache mode: fetch exact identities and derive the formats our engines read."""
    report = collect(root, str(path), download=True, servers=servers)
    prep = {'verified': 0, 'missing': 0, 'breakpad': 0, 'isf': 0,
            'failures': list(report.get('failure_ids') or []),
            'symbol_servers': list(report.get('symbol_servers') or [])}
    prep['verified'] = sum(1 for item in report['items'] if item.get('status') == 'verified')
    prep['missing'] = sum(1 for item in report['items'] if item.get('status') == 'missing')
    store = Store(root)
    converted_errors = (OSError, ValueError, KeyError, TimeoutError, subprocess.TimeoutExpired)
    for m in d.get('modules', []):
        name, key = m.get('pdb_name'), m.get('pdb_id')
        if not name or not key:
            continue
        source = store.path(name, key)
        if not source.exists():
            continue
        sym = root / 'breakpad' / name / key / (Path(name).stem + '.sym')
        if not sym.exists():
            try:
                convert(root, source, isf=False, identity_key=key, timeout=timeout)
                prep['breakpad'] += 1
            except converted_errors as exc:
                prep['failures'].append(_prep_failure(root, name, key, exc))
        if name.casefold().startswith(('ntkrnl', 'ntoskrnl')):
            age = int(key[32:], 16)
            isf = root / 'volatility' / 'windows' / name / (key[:32] + '-' + str(age) + '.json')
            if not isf.exists():
                try:
                    convert(root, source, isf=True, identity_key=key, timeout=timeout)
                    prep['isf'] += 1
                except converted_errors as exc:
                    prep['failures'].append(_prep_failure(root, name, key, exc))
    prep['failure_ids'] = list(dict.fromkeys(prep.pop('failures')))
    return prep

def _dump_subject(path, dump=None):
    return {'dump': Path(path).name, 'size': dump.get('size') if dump else None}

def analyze(path, resources='resources', engine='auto', header_only=False, timeout=180, network_mode='offline', servers=None):
    if network_mode not in ('offline', 'cache'):
        raise FormatError('network_mode must be offline or cache')
    root=Path(resources).resolve()
    try:
        d=inspect_dump(path)
    except Exception as exc:
        record_failure(root, 'parse', 'analyze', str(exc), subject=_dump_subject(path),
                       details={'error_type': type(exc).__name__})
        raise
    candidates=route(d)
    result={'schema_version':1,'status':'metadata_only','dump':d,'route':candidates,'engines':[],
            'missing_resources':[],'analysis_limitations':list(d['limitations']),
            'suspected_driver':None, 'os':d.get('os',{}), 'architecture':d['architecture'],
            'dump_kind':d['dump_kind'], 'bugcheck':d.get('bugcheck'), 'exception':d.get('exception'),
            'modules':d['modules'], 'threads':[], 'stack_trace':[], 'registers':{}, 'processes':[],
            'failures_ledger': 'manifests/failures.json', 'failure_ids': [],
            'network_mode': network_mode}
    cache_root = root / 'cache'
    dump_context = {'dump_path': str(path), 'dump_size': d.get('size'),
                    'architecture': d.get('architecture'), 'dump_kind': d.get('dump_kind'),
                    'os': d.get('os', {})}
    failure_ids = []
    if network_mode == 'cache' and not header_only:
        try:
            _ensure_cache_dirs(root)
        except OSError as exc:
            failure_ids.append(record_failure(root, 'resource', 'engine-cache', str(exc),
                                              subject={'cache': str(cache_root)},
                                              details={'error_type': type(exc).__name__})['id'])
        preparation = _prepare_cache_resources(root, path, d, timeout, servers)
        result['resource_preparation'] = preparation
        result['symbol_servers'] = preparation['symbol_servers']
        failure_ids.extend(preparation['failure_ids'])
    store=Store(root)
    for m in d['modules']:
        if not m.get('pdb_id'):
            result['missing_resources'].append({'module':m['name'],'kind':'pdb','reason':m.get('symbol_gap')});continue
        for kind,name,key in [('pdb',m['pdb_name'],m['pdb_id']),('pe',m['name'],m['pe_id'])]:
            if not store.path(name,key).exists():result['missing_resources'].append({'kind':kind,'name':name,'key':key})
        sym=root/'breakpad'/m['pdb_name']/m.get('breakpad_id',m['pdb_id'])/(Path(m['pdb_name']).stem+'.sym')
        if not sym.exists():result['missing_resources'].append({'kind':'breakpad','name':m['pdb_name'],'key':m['pdb_id']})
    if d['format']=='kernel':
        if d.get('modules'):
            result['analysis_limitations'].append('已从转储中提取内核模块标识，但本地摘要路径不做栈回溯，也不做根因归因。')
        else:
            result['analysis_limitations'].append('在核对引擎诊断与匹配的 PE/PDB/ISF 之前，内核资源清单并不完整；不做自动根因归因。')
    if not candidates:
        result['analysis_limitations'].append('没有可用的引擎路径：x86 内核 small/kernel/active/live 格式及旧格式目前仍为已知缺口。')
    _attach_download_attempts(root, result['missing_resources'])
    ledger = record_missing_symbols(root, result['missing_resources'], dump_context)
    result['missing_symbols_ledger'] = 'manifests/missing-symbols.json'
    result['missing_symbol_ids'] = [e['id'] for e in ledger['entries'] if e.get('status') == 'missing']
    if not candidates:
        route_subject = _dump_subject(path, d)
        route_subject.update(format=d.get('format'), dump_type=d.get('dump_type'), architecture=d.get('architecture'))
        entry = record_failure(root, 'route', 'analyze', 'no supported engine route',
                              subject=route_subject,
                              context=dump_context)
        failure_ids.append(entry['id'])
    if header_only:return result
    if engine!='auto' and engine not in candidates:raise FormatError(f'{engine} is not compatible with this route: {candidates}')
    for selected in candidates if engine=='auto' else [engine]:
        with tempfile.TemporaryDirectory() as td:
            cache_root = root / 'cache'
            engine_home = cache_root / 'ntoseye' if network_mode == 'cache' else Path(td)
            env=dict(os.environ,HOME=str(engine_home),XDG_CACHE_HOME=str(cache_root if network_mode == 'cache' else td))
            if selected == 'summary':
                result['engines'].append({
                    'engine': 'summary', 'status': 'ok', 'returncode': 0,
                    'data': {'capabilities': ['header', 'physical-page-map', 'kernel-module-inventory', 'codeview-identities'],
                             'module_count': len(d.get('modules', [])),
                             'root_cause_analysis': False},
                })
                resolve_failure(root, 'engine', 'summary', dict(_dump_subject(path, d), engine='summary'))
                continue
            if selected == 'vol-elf':
                plugins = ['windows.info.Info', 'windows.psscan.PsScan', 'windows.modscan.ModScan',
                           'windows.pslist.PsList', 'windows.modules.Modules']
                plugin_results = []
                symbol_text = ''
                for plugin in plugins:
                    vol_cache = cache_root / 'volatility' if network_mode == 'cache' else Path(td)
                    plugin_cmd = ['vol']
                    if network_mode == 'offline':
                        plugin_cmd.append('--offline')
                    else:
                        plugin_cmd.extend(['-u', 'https://msdl.microsoft.com/download/symbols'])
                    plugin_cmd.extend(['--cache-path', str(vol_cache), '-s', str(root/'volatility'),
                                       '-r', 'json', '-f', str(Path(path).resolve()), plugin])
                    plugin_output = run(plugin_cmd, timeout, env)
                    symbol_text += '\n' + (plugin_output.get('stdout') or '') + '\n' + (plugin_output.get('stderr') or '')
                    if plugin_output.get('status') == 'ok':
                        try:
                            plugin_results.append({'plugin': plugin, 'status': 'ok',
                                                   'data': json.loads(plugin_output.get('stdout') or 'null')})
                        except ValueError:
                            plugin_results.append({'plugin': plugin, 'status': 'invalid_engine_json',
                                                   'stderr': (plugin_output.get('stderr') or '')[-4000:]})
                    else:
                        plugin_results.append({'plugin': plugin, 'status': plugin_output.get('status'),
                                               'returncode': plugin_output.get('returncode'),
                                               'stderr': (plugin_output.get('stderr') or '')[-4000:]})
                        failure = record_failure(root, 'engine', f'vol-elf:{plugin}',
                                                 plugin_output.get('stderr') or plugin_output.get('error') or plugin_output.get('status'),
                                                 subject=dict(_dump_subject(path, d), engine=f'vol-elf:{plugin}'),
                                                 details={'command': plugin_cmd, 'returncode': plugin_output.get('returncode')},
                                                 context=dump_context)
                        failure_ids.append(failure['id'])
                for plugin_result in plugin_results:
                    if plugin_result.get('status') != 'ok' or not isinstance(plugin_result.get('data'), list):
                        continue
                    if plugin_result['plugin'] == 'windows.psscan.PsScan':
                        result['processes'] = plugin_result['data']
                    elif plugin_result['plugin'] == 'windows.modscan.ModScan':
                        result['modules'] = plugin_result['data']
                for name, key in re.findall(r'/symbols/([^/]+)/([0-9A-Fa-f]+)/[^/]+(?:\.pdb|\.pd_)', symbol_text):
                    item = {'kind': 'pdb', 'name': name, 'key': key.upper(),
                            'reason': 'Volatility ELF 需要 Windows 符号'}
                    if item not in result['missing_resources']:
                        result['missing_resources'].append(item)
                        record_missing_symbols(root, [item], dump_context)
                if any(x['status'] == 'ok' for x in plugin_results):
                    resolve_failure(root, 'engine', 'vol-elf', dict(_dump_subject(path, d), engine='vol-elf'))
                result['engines'].append({'engine': 'vol-elf',
                                          'status': 'ok' if any(x['status'] == 'ok' for x in plugin_results) else 'engine_error',
                                          'returncode': 0 if any(x['status'] == 'ok' for x in plugin_results) else 1,
                                          'data': {'plugins': plugin_results}})
                continue
            if selected=='minidump-stackwalk':
                cmd=[selected]
                if network_mode == 'cache':
                    cmd.extend(['--symbols-url', 'https://msdl.microsoft.com/download/symbols/',
                                '--symbols-cache', str(root/'cache'/'minidump')])
                cmd.extend(['--json',str(Path(path).resolve()),str(root/'breakpad')])
            elif selected in ('vol', 'vol-elf'):
                cmd=['vol']
                if network_mode == 'offline':
                    cmd.append('--offline')
                else:
                    cmd.extend(['-u', 'https://msdl.microsoft.com/download/symbols'])
                cmd.extend(['--cache-path', str(cache_root/'volatility' if network_mode == 'cache' else Path(td)),
                            '-s',str(root/'volatility'),'-r','json','-f',str(Path(path).resolve()),'windows.info.Info'])
            elif selected=='ntoseye':
                # ntoseye always includes Microsoft's server. Network isolation is mandatory.
                if network_mode == 'offline' and os.environ.get('WINDUMP_NETWORK_ISOLATED')!='1':
                    result['engines'].append({'engine':selected,'status':'blocked','error':'Run via compose analyzer (network_mode: none) or isolated container with WINDUMP_NETWORK_ISOLATED=1.'});continue
                cmd=[selected,'--dump',str(Path(path).resolve()),'--sympath-append',str(root/'symstore'),
                     '--batch','-c','.bugcheck; !analyze -v; lm; k']
            output=run(cmd,timeout,env);output['engine']=selected
            subject = dict(_dump_subject(path, d), engine=selected)
            if output.get('status') == 'ok':
                resolve_failure(root, 'engine', selected, subject)
            else:
                entry = record_failure(root, 'engine', selected,
                                       output.get('stderr') or output.get('error') or output.get('status'),
                                       subject=subject,
                                       details={'returncode': output.get('returncode'),
                                                'command': output.get('command'),
                                                'stderr': (output.get('stderr') or '')[-4000:]},
                                       context=dump_context)
                failure_ids.append(entry['id'])
            if selected == 'vol-elf' and output.get('status') != 'ok':
                symbol_text = (output.get('stdout') or '') + '\n' + (output.get('stderr') or '')
                for name, key in re.findall(r'/symbols/([^/]+)/([0-9A-Fa-f]+)/[^/]+(?:\.pdb|\.pd_)', symbol_text):
                    item = {'kind': 'pdb', 'name': name, 'key': key.upper(),
                            'reason': 'Volatility ELF 需要 Windows 符号'}
                    if item not in result['missing_resources']:
                        result['missing_resources'].append(item)
                        record_missing_symbols(root, [item], dump_context)
            if output['status']=='ok' and selected in ('minidump-stackwalk','vol','vol-elf'):
                try:
                    output['data']=json.loads(output['stdout'])
                    del output['stdout']
                    if selected=='minidump-stackwalk':
                        data=output['data'];result['threads']=data.get('threads',[])
                        crashing=data.get('crashing_thread') or {}
                        if isinstance(crashing,dict):result['stack_trace']=crashing.get('frames',[])
                        result['exception']=data.get('crash_info',result['exception'])
                except ValueError:output['status']='invalid_engine_json'
            result['engines'].append(output)
    ledger = record_missing_symbols(root, result['missing_resources'], dump_context)
    result['missing_symbol_ids'] = [e['id'] for e in ledger['entries'] if e.get('status') == 'missing']
    result['status']='analyzed_partial' if any(e['status']=='ok' for e in result['engines']) else 'unsupported' if not candidates else 'engine_failed'
    result['analysis_limitations'].append('引擎成功并不代表调用栈、符号或根因完整。缺失内存页、FPO/展开数据与 WOW64 上下文都可能限制结果；请查看引擎原始数据。')
    result['failure_ids'] = list(dict.fromkeys(failure_ids))
    return result

def doctor():
    import sys
    results={name:run([name,'--version']) for name in ('ntoseye','minidump-stackwalk','dump_syms')}
    results['volatility3']=run([sys.executable,'-c',"from importlib.metadata import version;print(version('volatility3'))"])
    return results
