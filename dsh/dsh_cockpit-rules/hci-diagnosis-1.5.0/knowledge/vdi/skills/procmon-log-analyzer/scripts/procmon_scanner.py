#!/usr/bin/env python3
"""
Process Monitor XML 日志流式扫描器
====================================
用于处理大型 ProcMon XML 日志文件，支持流式解析、进程过滤、事件统计。
设计原则：内存可控，支持 GB 级别 XML 文件。

用法：
  python procmon_scanner.py <xml文件路径> [选项]

模式：
  --mode summary     : 快速摘要模式（默认），提取进程树 + 事件统计
  --mode process     : 按进程名过滤事件，输出该进程的完整事件列表
  --mode errors      : 仅提取异常事件（失败、拒绝访问等）
  --mode timeline    : 按时间线输出所有进程的启停和关键事件
  --mode injection   : 检测 DLL 注入/劫持行为
  --mode stacks      : 提取指定事件的调用栈

选项：
  --process <名称>   : 目标进程名（如 notepad.exe）
  --pid <PID>        : 目标进程 ID
  --top-errors <N>   : 输出 Top N 错误类型（默认 20）
  --output <路径>    : 输出 JSON 文件路径
  --max-events <N>   : 最多处理的事件数（默认 500000，防止内存溢出）
  --time-start <TS>  : 时间过滤起始
  --time-end <TS>    : 时间过滤结束
"""

import sys
import os
import json
import time
import argparse
import gc
from collections import defaultdict, Counter
from datetime import datetime, timedelta

try:
    from lxml import etree
    HAS_LXML = True
except ImportError:
    import xml.etree.ElementTree as etree
    HAS_LXML = False


# ============================================================================
# 常量定义
# ============================================================================

# 文件操作类别
FILE_OPS = {
    'CreateFile', 'OpenFile', 'ReadFile', 'WriteFile', 'CloseFile',
    'QueryDirectory', 'QueryNameInformationFile', 'QueryBasicInformationFile',
    'QueryStandardInformationFile', 'QueryNetworkOpenInformationFile',
    'QueryAttributeInformationFile', 'QuerySecurityFile',
    'SetEndOfFileInformationFile', 'SetDispositionInformationFile',
    'SetRenameInformationFile', 'DeleteFile', 'FileSystemControl',
    'NotifyChangeDirectory', 'LockFile', 'UnlockFile',
    'QueryAttributeTagFile', 'QueryEAFile', 'SetEAFile',
    'FlushBuffersFile', 'CancelIo', 'DeviceIoControl',
    'FileStreamInformation', 'QueryFileInternalInformationFile',
    'QueryRemoteProtocolInformation', 'CreatePipe', 'CreateMailSlot',
}

# 注册表操作类别
REG_OPS = {
    'RegOpenKey', 'RegCreateKey', 'RegCloseKey', 'RegQueryValue',
    'RegSetValue', 'RegDeleteValue', 'RegDeleteKey', 'RegEnumKey',
    'RegEnumValue', 'RegQueryKeySecurity', 'RegSetKeySecurity',
    'RegQueryMultipleValueKey', 'RegFlushKey', 'RegLoadKey',
    'RegUnloadKey', 'RegNotifyChangeKeyValue', 'RegRenameKey',
}

# 进程/线程操作类别
PROC_OPS = {
    'Process Create', 'Process Start', 'Process Exit', 'Process Destroy',
    'Thread Create', 'Thread Exit', 'Thread Detach', 'Thread Resume',
    'Load Image', 'Unload Image', 'CreateFileMapping',
}

# 网络操作
NETWORK_OPS = {
    'TCP Connect', 'TCP Disconnect', 'TCP Accept', 'TCP Receive',
    'TCP Send', 'TCP Reconnect', 'TCP Retransmit',
    'UDP Connect', 'UDP Disconnect', 'UDP Receive', 'UDP Send',
}

# 失败结果码（需要关注的异常）
ERROR_RESULTS = {
    'NAME NOT FOUND', 'PATH NOT FOUND', 'ACCESS DENIED',
    'SHARING VIOLATION', 'FILE LOCKED', 'BUFFER OVERFLOW',
    'BUFFER TOO SMALL', 'INVALID PARAMETER', 'NO SUCH FILE',
    'END OF FILE', 'CANCELLED', 'INVALID HANDLE',
    'PRIVILEGE NOT HELD', 'NOT IMPLEMENTED', 'PIPE BROKEN',
    'NO MORE FILES', 'HANDLE EOF', 'UNSUCCESSFUL',
    'INSUFFICIENT RESOURCES', 'TOO MANY OPENED FILES',
    'NOT FOUND', 'UNKNOWN', 'BAD NETWORK PATH',
    'LOGON FAILURE', 'RPC SERVER UNAVAILABLE',
}

# 崩溃指示性结果
CRASH_INDICATORS = {
    'APP CRASH', 'UNHANDLED EXCEPTION', 'STACK OVERFLOW',
    'OUT OF MEMORY', 'DLL INIT FAILED', 'BREAKPOINT',
}

# 常见高危 DLL（可能被注入/劫持）
HIGH_RISK_DLLS = {
    'ntdll.dll', 'kernel32.dll', 'kernelbase.dll', 'user32.dll',
    'gdi32.dll', 'advapi32.dll', 'shell32.dll', 'ole32.dll',
    'comctl32.dll', 'msvcrt.dll', 'ws2_32.dll', 'wininet.dll',
    'crypt32.dll', 'secur32.dll', 'netapi32.dll', 'psapi.dll',
    'dbghelp.dll', 'version.dll', 'setupapi.dll', 'rpcrt4.dll',
}

# 常见注入/劫持 DLL 特征
INJECTION_DLL_PATTERNS = [
    'hook', 'inject', 'wndproc', 'detour', 'detour', 'proxy',
    'patch', 'spy', 'monitor', 'capture', 'sniff', 'filter',
]


# ============================================================================
# 工具函数
# ============================================================================

def parse_time(time_str):
    """解析 ProcMon XML 中的时间字符串"""
    if not time_str:
        return None
    try:
        # 格式: "上午 10:30:45.1234567" 或 "PM 02:15:30.7654321"
        # 也可能是 24h 格式
        return time_str.strip()
    except Exception:
        return time_str


def filetime_to_datetime(filetime_str):
    """将 Windows FILETIME 字符串转换为可读时间（100ns 间隔从 1601-01-01）"""
    if not filetime_str:
        return None
    try:
        ft = int(filetime_str)
        if ft == 0:
            return "仍在运行"
        # 1601-01-01 到 1970-01-01 的间隔
        epoch_offset = 116444736000000000
        timestamp = (ft - epoch_offset) / 10000000.0
        return datetime.fromtimestamp(timestamp).strftime('%Y-%m-%d %H:%M:%S')
    except (ValueError, OverflowError):
        return filetime_str


def is_failed_result(result):
    """判断操作结果是否为失败"""
    result_upper = result.upper().strip()
    for err in ERROR_RESULTS:
        if err in result_upper:
            return True
    return result_upper in ('FAILURE', 'ERROR', 'DENIED', 'CANCELLED')


def is_success_result(result):
    """判断操作结果是否为成功"""
    return result.upper().strip() in ('SUCCESS', 'OK', '0X0', 'NOERROR')


def categorize_operation(operation):
    """分类操作类型"""
    if operation in FILE_OPS:
        return '文件系统'
    elif operation in REG_OPS:
        return '注册表'
    elif operation in PROC_OPS:
        return '进程/线程'
    elif operation in NETWORK_OPS:
        return '网络'
    elif 'Reg' in operation:
        return '注册表'
    elif 'File' in operation or 'File' in operation:
        return '文件系统'
    elif 'Process' in operation or 'Thread' in operation:
        return '进程/线程'
    elif 'TCP' in operation or 'UDP' in operation:
        return '网络'
    else:
        return '其他'


# ============================================================================
# 核心扫描类
# ============================================================================

class ProcMonScanner:
    """Process Monitor XML 流式扫描器"""

    def __init__(self, xml_path, max_events=500000):
        self.xml_path = xml_path
        self.max_events = max_events
        self.file_size = os.path.getsize(xml_path)
        self.processes = {}      # ProcessIndex -> process info
        self.events_by_process = defaultdict(int)
        self.events_by_operation = Counter()
        self.events_by_result = Counter()
        self.errors_by_process = defaultdict(list)
        self.errors_summary = defaultdict(Counter)
        self.process_tree = {}   # ParentProcessIndex -> [child ProcessIndex]
        self.module_loads = defaultdict(list)  # ProcessIndex -> [module paths]
        self.network_connections = []
        self.start_time = None
        self.end_time = None
        self.total_events = 0
        self.parsed_events = 0
        self.crash_events = []
        self.dll_load_events = defaultdict(list)  # ProcessIndex -> [DLL events]

    def _fast_iter(self, tag=None):
        """使用 iterparse 流式迭代 XML，支持标签过滤"""
        context = etree.iterparse(
            self.xml_path,
            events=('start', 'end'),
            tag=tag,
            huge_tree=True,
            recover=True,
        )
        return context

    def scan_process_list(self):
        """第一阶段：快速提取进程列表"""
        print(f"[扫描] 提取进程列表...", file=sys.stderr)
        context = etree.iterparse(
            self.xml_path,
            events=('end',),
            tag='process',
            huge_tree=True,
            recover=True,
        )

        for event, elem in context:
            try:
                proc = self._parse_process_element(elem)
                if proc:
                    idx = proc.get('ProcessIndex')
                    if idx is not None:
                        self.processes[idx] = proc

                        # 建立进程树
                        parent_idx = proc.get('ParentProcessIndex')
                        if parent_idx is not None and parent_idx != idx:
                            if parent_idx not in self.process_tree:
                                self.process_tree[parent_idx] = []
                            self.process_tree[parent_idx].append(idx)
            except Exception as e:
                print(f"  ⚠ 解析进程元素出错: {e}", file=sys.stderr)
            finally:
                # 清理元素以释放内存
                elem.clear()
                while elem.getprevious() is not None:
                    del elem.getparent()[0]

        del context
        gc.collect()
        print(f"  ✓ 发现 {len(self.processes)} 个进程", file=sys.stderr)
        return len(self.processes)

    def _parse_process_element(self, elem):
        """解析单个 <process> 元素"""
        proc = {}
        for child in elem:
            tag = child.tag
            text = (child.text or '').strip()
            if tag == 'modulelist':
                modules = []
                for mod in child:
                    m = {}
                    for mchild in mod:
                        m[mchild.tag] = (mchild.text or '').strip()
                    modules.append(m)
                proc['Modules'] = modules
            else:
                proc[tag] = text
        return proc

    def scan_events_summary(self):
        """第二阶段：流式扫描事件摘要统计"""
        print(f"[扫描] 分析事件统计...", file=sys.stderr)
        print(f"  (文件大小: {self.file_size / 1024 / 1024:.1f} MB)", file=sys.stderr)

        context = etree.iterparse(
            self.xml_path,
            events=('end',),
            tag='event',
            huge_tree=True,
            recover=True,
        )

        last_report = time.time()
        for event, elem in context:
            try:
                self.total_events += 1

                if self.total_events > self.max_events:
                    print(f"  ⚠ 已达到最大事件数限制 ({self.max_events})", file=sys.stderr)
                    break

                # 进度报告
                if time.time() - last_report > 3:
                    pct = min(100, self.total_events / self.max_events * 100) if self.max_events else 0
                    print(f"    进度: {self.total_events:,} 事件已处理 ({pct:.0f}%)", file=sys.stderr)
                    last_report = time.time()

                pi = elem.findtext('ProcessIndex', '')
                pid = elem.findtext('PID', '')
                proc_name = elem.findtext('Process_Name', '')
                operation = elem.findtext('Operation', '')
                op_result = elem.findtext('Result', '')
                detail = elem.findtext('Detail', '')
                category = elem.findtext('Category', '')
                time_of_day = elem.findtext('Time_of_Day', '')

                # 更新时间范围
                if time_of_day:
                    if not self.start_time or time_of_day < self.start_time:
                        self.start_time = time_of_day
                    if not self.end_time or time_of_day > self.end_time:
                        self.end_time = time_of_day

                # 统计
                self.events_by_process[proc_name] += 1
                self.events_by_operation[operation] += 1
                self.events_by_result[op_result] += 1

                # 错误事件收集
                if is_failed_result(op_result):
                    self.errors_summary[proc_name][op_result] += 1
                    if len(self.errors_by_process.get(proc_name, [])) < 50:
                        self.errors_by_process[proc_name].append({
                            'time': time_of_day,
                            'pid': pid,
                            'operation': operation,
                            'path': elem.findtext('Path', ''),
                            'result': op_result,
                            'detail': detail[:500] if detail else '',
                        })

                # 崩溃检测
                if op_result.upper() in CRASH_INDICATORS or 'CRASH' in op_result.upper():
                    self.crash_events.append({
                        'time': time_of_day,
                        'process': proc_name,
                        'pid': pid,
                        'operation': operation,
                        'result': op_result,
                        'detail': detail[:500] if detail else '',
                    })

                # 网络连接收集
                if operation in NETWORK_OPS:
                    self.network_connections.append({
                        'time': time_of_day,
                        'process': proc_name,
                        'pid': pid,
                        'operation': operation,
                        'path': elem.findtext('Path', ''),
                        'result': op_result,
                    })

                # DLL 加载记录
                if operation in ('Load Image', 'Unload Image'):
                    img_path = elem.findtext('Path', '')
                    if img_path.lower().endswith('.dll'):
                        self.dll_load_events[proc_name].append({
                            'time': time_of_day,
                            'pid': pid,
                            'operation': operation,
                            'path': img_path,
                            'result': op_result,
                            'detail': detail[:300] if detail else '',
                        })

                self.parsed_events += 1

            except Exception as e:
                print(f"  ⚠ 解析事件出错 (#{self.total_events}): {e}", file=sys.stderr)
            finally:
                elem.clear()
                while elem.getprevious() is not None:
                    del elem.getparent()[0]

        del context
        gc.collect()

        print(f"  ✓ 总计: {self.total_events:,} 个事件, 成功解析 {self.parsed_events:,}", file=sys.stderr)
        return self.parsed_events

    def get_process_events(self, process_name, max_events_per_process=10000):
        """第三阶段：提取指定进程的完整事件（含可用栈信息）"""
        print(f"[扫描] 提取进程 '{process_name}' 的事件...", file=sys.stderr)

        events = []
        stack_samples = []

        context = etree.iterparse(
            self.xml_path,
            events=('end',),
            tag='event',
            huge_tree=True,
            recover=True,
        )

        for event, elem in context:
            try:
                proc_name = elem.findtext('Process_Name', '')
                if proc_name != process_name:
                    elem.clear()
                    while elem.getprevious() is not None:
                        del elem.getparent()[0]
                    continue

                if len(events) >= max_events_per_process:
                    print(f"  ⚠ 达到进程事件上限 ({max_events_per_process})", file=sys.stderr)
                    break

                evt = {
                    'time': elem.findtext('Time_of_Day', ''),
                    'pid': elem.findtext('PID', ''),
                    'operation': elem.findtext('Operation', ''),
                    'path': elem.findtext('Path', ''),
                    'result': elem.findtext('Result', ''),
                    'detail': (elem.findtext('Detail', '') or '')[:800],
                    'category': elem.findtext('Category', ''),
                    'duration': elem.findtext('Duration', ''),
                }

                # 提取调用栈（如果有）
                stack_elem = elem.find('stack')
                if stack_elem is not None:
                    frames = []
                    for frame in stack_elem:
                        frames.append({
                            'depth': frame.findtext('depth', ''),
                            'address': frame.findtext('address', ''),
                            'path': frame.findtext('path', ''),
                            'location': frame.findtext('location', ''),
                        })
                    evt['stack'] = frames
                    if len(stack_samples) < 20:
                        stack_samples.append(evt.copy())

                events.append(evt)

            except Exception as e:
                pass
            finally:
                elem.clear()
                while elem.getprevious() is not None:
                    del elem.getparent()[0]

        del context
        gc.collect()

        print(f"  ✓ 提取 {len(events):,} 个事件, {len(stack_samples)} 个栈样本", file=sys.stderr)
        return events, stack_samples

    def detect_injection_patterns(self):
        """检测 DLL 注入/劫持迹象"""
        print(f"[扫描] 检测 DLL 注入/劫持模式...", file=sys.stderr)

        findings = []
        for proc_name, dll_events in self.dll_load_events.items():
            # 查找非系统目录的 DLL
            suspicious_dlls = []
            for evt in dll_events:
                if evt['operation'] == 'Load Image':
                    dll_path = evt['path'].lower()
                    # 非 Windows 和 Program Files 的 DLL
                    if dll_path.startswith('c:\\windows\\'):
                        continue
                    # 检查是否在临时目录
                    if '\\temp\\' in dll_path or '\\tmp\\' in dll_path:
                        suspicious_dlls.append({
                            'path': evt['path'],
                            'time': evt['time'],
                            'reason': '从临时目录加载',
                        })
                    # 检查是否有注入特征文件名
                    for pattern in INJECTION_DLL_PATTERNS:
                        if pattern in dll_path.split('\\')[-1]:
                            suspicious_dlls.append({
                                'path': evt['path'],
                                'time': evt['time'],
                                'reason': f'文件名含注入特征: {pattern}',
                            })

            if suspicious_dlls:
                findings.append({
                    'process': proc_name,
                    'type': '可疑DLL加载',
                    'details': suspicious_dlls,
                })

        # 检测远程线程创建
        # (需要深入分析 Process Create / Thread Create 事件)

        print(f"  ✓ 发现 {len(findings)} 个可疑模式", file=sys.stderr)
        return findings

    def get_process_timeline(self, target_process=None):
        """生成进程时间线"""
        processes_sorted = sorted(
            self.processes.values(),
            key=lambda p: p.get('CreateTime', '0'),
            reverse=True,
        )

        timeline = []
        for proc in processes_sorted:
            name = proc.get('ProcessName', '')
            if target_process and target_process.lower() not in name.lower():
                continue

            create_time = filetime_to_datetime(proc.get('CreateTime', ''))
            finish_time = filetime_to_datetime(proc.get('FinishTime', ''))
            parent_idx = proc.get('ParentProcessIndex', '')
            parent_proc = self.processes.get(int(parent_idx) if parent_idx else None, {})
            parent_name = parent_proc.get('ProcessName', '') if parent_proc else ''

            timeline.append({
                'pid': proc.get('ProcessId', ''),
                'name': name,
                'parent': parent_name,
                'command_line': proc.get('CommandLine', ''),
                'create_time': create_time,
                'finish_time': finish_time,
                'integrity': proc.get('Integrity', ''),
                'is_64bit': proc.get('Is64bit', '') == '1',
                'owner': proc.get('Owner', ''),
                'version': proc.get('Version', ''),
                'company': proc.get('CompanyName', ''),
                'event_count': self.events_by_process.get(name, 0),
                'error_count': sum(self.errors_summary.get(name, {}).values()),
            })

        return timeline

    def build_summary(self):
        """构建完整摘要"""
        # 计算失败率
        total_errors = sum(self.errors_summary[proc].get(err, 0)
                          for proc in self.errors_summary
                          for err in self.errors_summary[proc])

        # Top 错误类型
        global_error_types = Counter()
        for proc_errors in self.errors_summary.values():
            for err_type, count in proc_errors.items():
                global_error_types[err_type] += count

        # 构建进程名 → PE 元数据映射（用于厂商归因）
        name_to_meta = {}
        for idx, proc in self.processes.items():
            name = proc.get('ProcessName', '')
            if name:
                name_to_meta[name] = {
                    'company': proc.get('CompanyName', ''),
                    'version': proc.get('Version', ''),
                    'image_path': proc.get('ImagePath', ''),
                    'description': proc.get('Description', ''),
                    'pid': proc.get('ProcessId', ''),
                }

        # 最活跃的进程（含 PE 元数据，用于厂商归因）
        top_processes = []
        for name, count in sorted(self.events_by_process.items(), key=lambda x: x[1], reverse=True)[:20]:
            meta = name_to_meta.get(name, {})
            top_processes.append({
                'name': name,
                'events': count,
                'company': meta.get('company', ''),
                'version': meta.get('version', ''),
                'image_path': meta.get('image_path', ''),
                'description': meta.get('description', ''),
                'pid': meta.get('pid', ''),
            })

        # 聚合第三方进程厂商列表
        vendor_summary = {}
        for idx, proc in self.processes.items():
            company = proc.get('CompanyName', '')
            if company and company.lower() not in ('microsoft corporation', ''):
                if company not in vendor_summary:
                    vendor_summary[company] = []
                vendor_summary[company].append({
                    'name': proc.get('ProcessName', ''),
                    'pid': proc.get('ProcessId', ''),
                    'version': proc.get('Version', ''),
                    'image_path': proc.get('ImagePath', ''),
                    'description': proc.get('Description', ''),
                })

        return {
            'file_info': {
                'path': self.xml_path,
                'size_mb': round(self.file_size / 1024 / 1024, 2),
                'total_events': self.total_events,
                'parsed_events': self.parsed_events,
                'time_range': {
                    'start': self.start_time,
                    'end': self.end_time,
                },
            },
            'process_count': len(self.processes),
            'top_processes': top_processes,
            'vendor_summary': vendor_summary,
            'top_operations': [
                {'operation': op, 'count': count}
                for op, count in self.events_by_operation.most_common(30)
            ],
            'top_errors': [
                {'error': err, 'count': count}
                for err, count in global_error_types.most_common(30)
            ],
            'total_errors': total_errors,
            'error_rate': round(total_errors / max(1, self.parsed_events) * 100, 2),
            'crash_events': self.crash_events[:20],
            'network_connections': len(self.network_connections),
        }


def main():
    parser = argparse.ArgumentParser(description='Process Monitor XML 流式扫描器')
    parser.add_argument('xml_file', help='ProcMon XML 文件路径')
    parser.add_argument('--mode', choices=['summary', 'process', 'errors', 'timeline', 'injection', 'stacks'],
                        default='summary', help='扫描模式')
    parser.add_argument('--process', help='目标进程名（用于 process/errors 模式）')
    parser.add_argument('--pid', type=int, help='目标进程 ID')
    parser.add_argument('--top-errors', type=int, default=20, help='Top N 错误')
    parser.add_argument('--output', help='输出 JSON 文件路径')
    parser.add_argument('--max-events', type=int, default=500000, help='最大处理事件数')
    parser.add_argument('--time-start', help='时间过滤起始')
    parser.add_argument('--time-end', help='时间过滤结束')

    args = parser.parse_args()

    if not os.path.exists(args.xml_file):
        print(json.dumps({'error': f'文件不存在: {args.xml_file}'}))
        sys.exit(1)

    scanner = ProcMonScanner(args.xml_file, max_events=args.max_events)

    result = {}

    # 始终先扫描进程列表
    scanner.scan_process_list()

    if args.mode == 'summary':
        scanner.scan_events_summary()
        timeline = scanner.get_process_timeline(args.process)
        summary = scanner.build_summary()
        result = {
            'mode': 'summary',
            'summary': summary,
            'process_timeline': timeline,
            'errors_by_process': {
                proc: dict(errors.most_common(args.top_errors))
                for proc, errors in scanner.errors_summary.items()
            },
        }

    elif args.mode == 'process':
        if not args.process:
            print(json.dumps({'error': '--process 参数必填'}))
            sys.exit(1)
        scanner.scan_events_summary()
        events, stacks = scanner.get_process_events(args.process)
        timeline = scanner.get_process_timeline(args.process)
        result = {
            'mode': 'process',
            'target': args.process,
            'timeline': timeline,
            'event_count': len(events),
            'events': events[:5000],  # 限制输出事件数
            'stack_samples': stacks,
        }

    elif args.mode == 'errors':
        scanner.scan_events_summary()
        result = {
            'mode': 'errors',
            'crash_events': scanner.crash_events,
            'errors_by_process': {
                proc: [
                    {'error': err, 'count': count}
                    for err, count in sorted(errors.items(), key=lambda x: x[1], reverse=True)[:args.top_errors]
                ]
                for proc, errors in scanner.errors_summary.items()
            },
        }

    elif args.mode == 'timeline':
        scanner.scan_events_summary()
        timeline = scanner.get_process_timeline(args.process)
        result = {
            'mode': 'timeline',
            'process_timeline': timeline,
        }

    elif args.mode == 'injection':
        scanner.scan_events_summary()
        findings = scanner.detect_injection_patterns()
        result = {
            'mode': 'injection',
            'findings': findings,
        }

    # 输出结果
    if args.output:
        with open(args.output, 'w', encoding='utf-8') as f:
            json.dump(result, f, ensure_ascii=False, indent=2)
        print(f"结果已保存到: {args.output}", file=sys.stderr)
    else:
        print(json.dumps(result, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
