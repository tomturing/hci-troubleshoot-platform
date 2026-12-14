import argparse
import json
import os
import sys
from pathlib import Path
from .analyzer import analyze, doctor
from .formats import FormatError, inspect_dump, inspect_pe, inspect_pdb
from .resources import collect, convert, Store, atomic_json, import_bundle, seed_isf, missing_symbols, failures, record_failure
from .reporting import write_report

def main(argv=None):
    p=argparse.ArgumentParser(description='Offline Windows dump triage MVP; see README support gaps')
    sub=p.add_subparsers(dest='command',required=True)
    a=sub.add_parser('analyze');a.add_argument('dump',nargs='?');a.add_argument('--bundle',help='collector bundle directory; imports resources and discovers dump');a.add_argument('--resources',default='/resources');a.add_argument('--engine',choices=['auto','summary','vol-elf','ntoseye','minidump-stackwalk','vol'],default='auto');a.add_argument('--network-mode',choices=['offline','cache'],default='offline');a.add_argument('--report-dir',default=os.environ.get('WINDUMP_REPORT_DIR','reports'));a.add_argument('--header-only',action='store_true');a.add_argument('--timeout',type=int,default=180);a.add_argument('-o','--output');a.add_argument('--server',action='append',help='symbol server base URL, repeatable; overrides WINDUMP_SYMBOL_SERVERS')
    a=sub.add_parser('inspect');a.add_argument('file');a.add_argument('--kind',choices=['dump','pe','pdb'],default='dump')
    a=sub.add_parser('collect');a.add_argument('--dump');a.add_argument('--pe',action='append',default=[]);a.add_argument('--pdb',action='append',default=[]);a.add_argument('--resources',default='/resources');a.add_argument('--download',action='store_true');a.add_argument('--server',action='append',help='symbol server base URL, repeatable; overrides WINDUMP_SYMBOL_SERVERS')
    a=sub.add_parser('convert');a.add_argument('pdb');a.add_argument('--pe');a.add_argument('--identity');a.add_argument('--isf',action='store_true');a.add_argument('--resources',default='/resources')
    a=sub.add_parser('seed-isf');a.add_argument('isf');a.add_argument('--pdb',required=True);a.add_argument('--database');a.add_argument('--resources',default='/resources')
    a=sub.add_parser('verify');a.add_argument('--resources',default='/resources')
    a=sub.add_parser('missing-symbols', help='show the persistent missing-symbol ledger')
    a.add_argument('--resources',default='/resources');a.add_argument('--status',choices=['all','missing','resolved'],default='all')
    a=sub.add_parser('failures', help='show the persistent failure ledger')
    a.add_argument('--resources',default='/resources');a.add_argument('--status',choices=['all','open','resolved'],default='all')
    sub.add_parser('doctor')
    args=p.parse_args(argv);exitcode=0
    dump_path = getattr(args,'dump',None)
    try:
        if args.command=='inspect':data={'dump':inspect_dump,'pe':inspect_pe,'pdb':inspect_pdb}[args.kind](args.file)
        elif args.command=='analyze':
            bundle_info = None
            if args.bundle:
                dumps, stats = import_bundle(args.bundle, args.resources)
                bundle_info = {'path': str(args.bundle), 'resources': stats,
                               'dumps': [str(p) for p in dumps]}
                if dump_path is None:
                    if not dumps:
                        raise FormatError('bundle has no dump in its dumps/ directory')
                    if len(dumps) > 1:
                        raise FormatError('bundle has multiple dumps; specify the dump path explicitly')
                    dump_path = str(dumps[0])
            if dump_path is None:
                raise FormatError('analyze needs a dump path or --bundle')
            data=analyze(dump_path,args.resources,args.engine,args.header_only,args.timeout,args.network_mode,servers=args.server)
            if bundle_info is not None:
                data['bundle'] = bundle_info
            data=write_report(data,dump_path,args.report_dir,args.output)
            if not args.header_only and data['status'] in ('unsupported','engine_failed'):exitcode=3
        elif args.command=='collect':
            if not (args.dump or args.pe):p.error('collect needs --dump or --pe')
            data=collect(args.resources,args.dump,args.pe,args.pdb,args.download,servers=args.server)
            if any(i['status'] in ('missing','error') for i in data['items']):exitcode=4
        elif args.command=='convert':data=convert(args.resources,args.pdb,args.pe,args.isf,args.identity)
        elif args.command=='seed-isf':data=seed_isf(args.resources,args.isf,args.pdb,args.database)
        elif args.command=='verify':
            data=Store(args.resources).verify()
            if any(i['status']=='error' for i in data):exitcode=4
        elif args.command=='missing-symbols':
            data=missing_symbols(args.resources, args.status)
        elif args.command=='failures':
            data=failures(args.resources, args.status)
        else:
            data=doctor()
            if any(i['status']!='ok' for i in data.values()):exitcode=3
        if getattr(args,'output',None):atomic_json(args.output,data)
    except (OSError,ValueError,KeyError,TimeoutError) as e:
        try:
            record_failure(getattr(args, 'resources', 'resources'), 'cli', getattr(args, 'command', 'unknown'),
                           str(e), subject={'argv': [str(x) for x in (argv or sys.argv[1:])]})
        except Exception:
            pass
        data={'schema_version':1,'status':'error','error':str(e)}
        if getattr(args, 'command', None) == 'analyze':
            try: data=write_report(data,dump_path or 'dump',args.report_dir,getattr(args,'output',None))
            except Exception: pass
        exitcode=2
    except __import__('subprocess').TimeoutExpired:
        data={'schema_version':1,'status':'error','error':'conversion timed out'}
        if getattr(args, 'command', None) == 'analyze':
            try: data=write_report(data,dump_path or 'dump',args.report_dir,getattr(args,'output',None))
            except Exception: pass
        exitcode=3
    print(json.dumps(data,ensure_ascii=False,indent=2))
    return exitcode
if __name__=='__main__':sys.exit(main())
