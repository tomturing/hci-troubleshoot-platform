#!/usr/bin/env python3
# -*- coding: utf-8 -*-
# 作者: 邓方方52001
# 日期: 2026-05-20
"""
Windows 事件日志 (.evtx) 分析工具
功能：
1. 选择包含 .evtx 文件的目录
2. 按指定时间范围过滤事件
3. 生成 HTML 汇总报告（仅扫描，不生成裁剪后的 .evtx），增加裁剪后给AI看的
4、
"""

import os
import sys
import re
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
from datetime import datetime, timedelta, timezone
from pathlib import Path
import html as html_mod
import importlib.util

# ── 解决 Python 3.14 下 python-evtx 导入问题 ──────────────────────────────
def _find_evtx_dir():
    """查找 evtx 包目录（兼容标准安装和 PyInstaller 冻结环境）"""
    # 1. 先在 site-packages 中查找（标准 Python 环境）
    for p in sys.path:
        candidate = os.path.join(p, 'evtx')
        if os.path.isdir(candidate):
            return candidate

    # 2. PyInstaller 冻结环境：检查 sys._MEIPASS
    if getattr(sys, 'frozen', False):
        meipass = sys._MEIPASS
        # evtx 模块可能直接在 MEIPASS 根目录
        candidate = os.path.join(meipass, 'evtx')
        if os.path.isdir(candidate):
            return candidate
        # 也可能在其子目录中，递归搜索（处理 --onedir 模式）
        for root, dirs, _ in os.walk(meipass):
            if 'evtx' in dirs:
                return os.path.join(root, 'evtx')

    return None


def _load_evtx_module():
    """手动加载 evtx 模块（绕过 Python 3.14 的导入兼容问题）"""
    evtx_dir = _find_evtx_dir()
    if not evtx_dir:
        raise ImportError("未找到 python-evtx 安装目录，请先执行: pip install python-evtx")

    def _load(name, filename):
        spec = importlib.util.spec_from_file_location(name, filename)
        mod = importlib.util.module_from_spec(spec)
        sys.modules[name] = mod
        spec.loader.exec_module(mod)
        return mod

    # 以 Evtx (大写E) 名称加载，这样 Evtx.py 内部的 import Evtx.Views / from Evtx.Nodes 等语句
    # 能找到正确的模块并共享同一个类对象，避免 isinstance 检查失败
    _load('Evtx', os.path.join(evtx_dir, '__init__.py'))
    _load('Evtx.BinaryParser', os.path.join(evtx_dir, 'BinaryParser.py'))
    _load('Evtx.Nodes', os.path.join(evtx_dir, 'Nodes.py'))
    _load('Evtx.Views', os.path.join(evtx_dir, 'Views.py'))
    _load('Evtx.Evtx', os.path.join(evtx_dir, 'Evtx.py'))

    from Evtx.Evtx import Evtx, FileHeader, ChunkHeader, Record
    return Evtx, FileHeader, ChunkHeader, Record


Evtx, FileHeader, ChunkHeader, Record = _load_evtx_module()


# ╔══════════════════════════════════════════════════════════════════════╗
# ║                         EVTX 扫描                                   ║
# ╚══════════════════════════════════════════════════════════════════════╝

def scan_evtx_file(src_path, start_dt, end_dt, max_events=500, log_func=None):
    """
    扫描单个 .evtx 文件，统计匹配记录并收集事件详情。
    返回 (保留记录数, 总记录数, 事件列表, 调试信息dict)
    """
    total_records = 0
    kept_records = 0
    first_ts = None
    last_ts = None
    events = []

    # 确保输入时间为 UTC-aware（.evtx 内部使用 UTC 存储）
    if start_dt.tzinfo is None:
        start_dt = start_dt.replace(tzinfo=timezone.utc)
    if end_dt.tzinfo is None:
        end_dt = end_dt.replace(tzinfo=timezone.utc)

    def _log(msg):
        if log_func:
            log_func(msg)

    with Evtx(str(src_path)) as evtx:
        fh = evtx.get_file_header()
        chunk_count = fh.chunk_count()
        chunks = list(fh.chunks(include_inactive=True))
        _log(f"    文件声明 {chunk_count} 个 chunk, 实际扫描到 {len(chunks)} 个 chunk")

        for chunk in chunks:
            for record in chunk.records():
                total_records += 1
                ts = record.timestamp()
                if ts.tzinfo is None:
                    ts = ts.replace(tzinfo=timezone.utc)
                if first_ts is None or ts < first_ts:
                    first_ts = ts
                if last_ts is None or ts > last_ts:
                    last_ts = ts
                if start_dt <= ts <= end_dt:
                    kept_records += 1
                    if len(events) < max_events:
                        events.append(extract_event_info(record))

    debug_info = {
        'first_ts': first_ts,
        'last_ts': last_ts,
        'total_chunks': len(chunks),
    }

    return kept_records, total_records, events, debug_info


# ╔══════════════════════════════════════════════════════════════════════╗
# ║                         HTML 报告生成                               ║
# ╚══════════════════════════════════════════════════════════════════════╝

def extract_event_info(record):
    """从 evtx Record 中提取关键字段用于 HTML 报告"""
    ts = record.timestamp()
    record_num = record.record_num()

    xml_str = ""
    event_id = "?"
    level = "?"
    provider = "?"
    channel = "?"
    computer = "?"
    task = "?"
    opcode = "?"
    keywords = ""
    evt_record_id = "?"
    process_id = ""
    thread_id = ""
    security_uid = ""
    event_data_items = []  # EventData 键值对
    message = ""  # 缓存的渲染消息 (RenderingInfo/Message)

    try:
        xml_str = record.xml()
        import xml.etree.ElementTree as ET
        root = ET.fromstring(xml_str)
        ns = {'ns': 'http://schemas.microsoft.com/win/2004/08/events/event'}

        system = root.find('ns:System', ns)
        if system is not None:
            eid = system.find('ns:EventID', ns)
            if eid is not None:
                event_id = eid.text or "?"
            lev = system.find('ns:Level', ns)
            if lev is not None:
                level = lev.text or "?"
            prov = system.find('ns:Provider', ns)
            if prov is not None:
                provider = prov.attrib.get('Name', '?')
            chan = system.find('ns:Channel', ns)
            if chan is not None:
                channel = chan.text or "?"
            comp = system.find('ns:Computer', ns)
            if comp is not None:
                computer = comp.text or "?"
            tsk = system.find('ns:Task', ns)
            if tsk is not None:
                task = tsk.text or "?"
            opc = system.find('ns:Opcode', ns)
            if opc is not None:
                opcode = opc.text or "?"
            kw = system.find('ns:Keywords', ns)
            if kw is not None:
                keywords = kw.text or ""
            rid = system.find('ns:EventRecordID', ns)
            if rid is not None:
                evt_record_id = rid.text or "?"
            exec_el = system.find('ns:Execution', ns)
            if exec_el is not None:
                process_id = exec_el.attrib.get('ProcessID', '')
                thread_id = exec_el.attrib.get('ThreadID', '')
            sec = system.find('ns:Security', ns)
            if sec is not None:
                security_uid = sec.attrib.get('UserID', '')

        # 尝试提取缓存的渲染消息 (RenderingInfo)
        ri = root.find('ns:RenderingInfo', ns)
        if ri is not None:
            msg = ri.find('ns:Message', ns)
            if msg is not None and msg.text:
                message = msg.text.strip()

        # 提取 EventData / UserData 中的数据
        event_data = root.find('ns:EventData', ns)
        if event_data is None:
            event_data = root.find('ns:UserData', ns)
        if event_data is not None:
            for data in event_data.findall('.//ns:Data', ns):
                name = data.attrib.get('Name', '')
                text = (data.text or '').strip()
                if not text:
                    continue
                # 解析 <string>value</string> 格式的参数值（EventData常见格式）
                string_vals = re.findall(r'<string>(.*?)</string>', text, re.DOTALL)
                if string_vals:
                    for sv in string_vals:
                        sv = sv.strip()
                        if sv:
                            event_data_items.append((name, sv))
                else:
                    event_data_items.append((name, text))

        # 如果没有提取到 EventData，尝试从 UserData 提取计数
        if not event_data_items:
            user_data = root.find('ns:UserData', ns)
            if user_data is not None:
                for child in user_data:
                    tag = child.tag.split('}')[-1] if '}' in child.tag else child.tag
                    for sub in child:
                        sub_tag = sub.tag.split('}')[-1] if '}' in sub.tag else sub.tag
                        sub_text = (sub.text or '').strip()
                        if sub_text:
                            event_data_items.append((f"{tag}/{sub_tag}", sub_text))

    except Exception:
        pass

    return {
        'timestamp': ts,
        'record_num': record_num,
        'event_id': str(event_id),
        'level': str(level),
        'provider': str(provider),
        'channel': str(channel),
        'computer': str(computer),
        'task': str(task),
        'opcode': str(opcode),
        'keywords': str(keywords),
        'evt_record_id': str(evt_record_id),
        'process_id': str(process_id),
        'thread_id': str(thread_id),
        'security_uid': str(security_uid),
        'event_data': event_data_items,
        'message': message,
        'xml': xml_str,
    }


def render_event_messages(evtx_path, record_ids, log_func=None):
    """
    使用 PowerShell Get-WinEvent 获取事件的渲染消息文本。
    返回 dict: {record_id: message_string}
    """
    if not record_ids:
        return {}

    def _log(msg):
        if log_func:
            log_func(msg)

    results = {}
    batch_size = 30  # XPath 表达式长度限制，每次最多30个ID

    for batch_start in range(0, len(record_ids), batch_size):
        batch_ids = record_ids[batch_start:batch_start + batch_size]
        # 构建 XPath: *[System[EventRecordID=id1 or EventRecordID=id2 ...]]
        xpath_parts = ' or '.join(f'EventRecordID={rid}' for rid in batch_ids)
        xpath = f'"*[System[{xpath_parts}]]"'

        # 设置控制台输出编码为 UTF-8，防止中文系统上 PowerShell 输出 GBK 导致乱码
        ps_cmd = (
            f'[Console]::OutputEncoding = [Text.Encoding]::UTF8; '
            f'Get-WinEvent -Path "{evtx_path}" -FilterXPath {xpath} -ErrorAction SilentlyContinue '
            f'| Select-Object @{{N="R";E={{$_.RecordId}}}}, @{{N="M";E={{$_.Message}}}} '
            f'| ForEach-Object {{ Write-Output "RECORD_ID:$($_.R)"; Write-Output $_.M; Write-Output "---END---" }}'
        )

        try:
            import subprocess
            proc = subprocess.run(
                ['powershell', '-NoProfile', '-Command', ps_cmd],
                capture_output=True, text=True, timeout=60,
                encoding='utf-8', errors='replace'
            )
            if proc.returncode == 0 and proc.stdout:
                current_rid = None
                current_msg_lines = []
                for line in proc.stdout.splitlines():
                    line = line.strip()
                    if line == '---END---':
                        if current_rid is not None:
                            results[current_rid] = '\n'.join(current_msg_lines).strip()
                        current_rid = None
                        current_msg_lines = []
                    elif line.startswith('RECORD_ID:'):
                        current_rid = line[len('RECORD_ID:'):].strip()
                        current_msg_lines = []
                    elif current_rid is not None:
                        current_msg_lines.append(line)
            elif proc.returncode != 0:
                _log(f"    [警告] PowerShell 调用失败: {proc.stderr.strip()[:200]}")
        except FileNotFoundError:
            _log("    [信息] PowerShell 不可用，跳过消息渲染")
            return {}
        except subprocess.TimeoutExpired:
            _log(f"    [警告] PowerShell 调用超时，已处理 {batch_start}/{len(record_ids)} 个记录")
            break
        except Exception as e:
            _log(f"    [警告] PowerShell 调用异常: {e}")
            break

    return results


def generate_html_report(report_dir, file_results, start_dt, end_dt):
    """生成 HTML 汇总报告"""
    total_files = len(file_results)
    files_with_matches = sum(1 for r in file_results if r['kept'] > 0)
    total_records = sum(r['kept'] for r in file_results)
    total_original = sum(r['total'] for r in file_results)

    # 颜色样式
    row_styles = """
    <style>
        body { font-family: 'Segoe UI', 'Microsoft YaHei', sans-serif; margin: 20px; background: #f5f5f5; color: #333; }
        .header { background: linear-gradient(135deg, #0078d4, #00b7c3); color: white; padding: 24px; border-radius: 8px; margin-bottom: 20px; }
        .header h1 { margin: 0 0 8px 0; font-size: 22px; }
        .header p { margin: 4px 0; opacity: 0.9; font-size: 14px; }
        .summary { display: flex; gap: 16px; margin-bottom: 20px; flex-wrap: wrap; }
        .card { background: white; border-radius: 8px; padding: 16px 20px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); flex: 1; min-width: 140px; }
        .card .num { font-size: 28px; font-weight: bold; color: #0078d4; }
        .card .label { font-size: 12px; color: #666; margin-top: 4px; }
        .file-section { background: white; border-radius: 8px; padding: 16px 20px; margin-bottom: 12px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
        .file-title { font-size: 15px; font-weight: bold; color: #0078d4; margin-bottom: 8px; border-bottom: 1px solid #eee; padding-bottom: 8px; }
        .file-title span { font-weight: normal; color: #888; font-size: 12px; }
        table { width: 100%; border-collapse: collapse; font-size: 12px; }
        th { background: #f0f0f0; text-align: left; padding: 6px 8px; border-bottom: 2px solid #ddd; white-space: nowrap; }
        td { padding: 5px 8px; border-bottom: 1px solid #eee; vertical-align: top; }
        tr:hover { background: #f8f8ff; }
        .time { white-space: nowrap; font-family: 'Consolas', monospace; font-size: 11px; }
        .eid { font-weight: bold; }
        .xml-toggle { color: #0078d4; cursor: pointer; font-size: 11px; text-decoration: underline; }
        .xml-content { display: none; background: #2d2d2d; color: #d4d4d4; padding: 8px; margin-top: 4px; border-radius: 4px; font-family: 'Consolas', monospace; font-size: 10px; max-height: 300px; overflow: auto; white-space: pre-wrap; word-break: break-all; }
        .info { color: #20a020; }
        .warn { color: #d08000; }
        .err { color: #d02020; }
        .crit { color: #d02020; font-weight: bold; }
        .rec-id { white-space: nowrap; font-family: 'Consolas', monospace; font-size: 11px; }
        .ed-name { color: #666; font-weight: bold; }
        .ed-val { color: #333; word-break: break-all; }
        .ed-unnamed { color: #555; word-break: break-all; }
        .rendered-msg { color: #333; line-height: 1.5; white-space: pre-wrap; word-break: break-all; }
        .event-data { max-width: 420px; overflow-wrap: break-word; }
        footer { text-align: center; color: #999; font-size: 11px; margin-top: 24px; }
    </style>
    """

    # 构建每个文件的事件表（只显示有匹配记录的文件）
    file_tables = ""
    for fr in file_results:
        fname = fr['filename']
        kept = fr['kept']
        total = fr['total']
        if kept == 0:
            continue
        events = fr.get('events', [])

        safe_name = fname.replace('%', '_').replace('.', '_').replace('-', '_')
        rows = ""
        for i, evt in enumerate(events):
            ts_str = evt['timestamp'].astimezone().strftime('%Y-%m-%d %H:%M:%S') if evt['timestamp'] else '?'
            level_str = str(evt.get('level', '?'))
            level_class = ''
            if level_str in ('1', '2', 'Critical', 'Error'):
                level_class = 'class="crit"'
            elif level_str in ('3', 'Warning'):
                level_class = 'class="warn"'
            elif level_str in ('4', '5', 'Information', 'Verbose'):
                level_class = 'class="info"'

            proc_info = ""
            pid = evt.get('process_id', '')
            tid = evt.get('thread_id', '')
            if pid or tid:
                proc_info = f'{html_mod.escape(pid)}:{html_mod.escape(tid)}'

            # 构建事件数据展示
            event_data_html = ""
            message = evt.get('message', '')
            if message:
                # 优先显示渲染的消息
                event_data_html = '<div class="rendered-msg">' + html_mod.escape(message).replace('\n', '<br>') + '</div>'
            else:
                event_data_items = evt.get('event_data', [])
                if event_data_items:
                    # 分组显示: 有名称的键值对 + 无名称的值
                    for name, text in event_data_items:
                        if name:
                            event_data_html += f'<span class="ed-name">{html_mod.escape(name)}</span>: <span class="ed-val">{html_mod.escape(text)}</span><br>'
                        else:
                            event_data_html += f'<span class="ed-unnamed">{html_mod.escape(text)}</span><br>'
                else:
                    event_data_html = '<span style="color:#999">—</span>'

            xml_esc = html_mod.escape(evt.get('xml', '')[:3000])
            rows += f"""
            <tr>
                <td class="time">{html_mod.escape(ts_str)}</td>
                <td class="rec-id">{html_mod.escape(evt.get('evt_record_id', '?'))}</td>
                <td class="eid">{html_mod.escape(evt.get('event_id', '?'))}</td>
                <td {level_class}>{html_mod.escape(level_str)}</td>
                <td>{html_mod.escape(evt.get('provider', '?'))}</td>
                <td>{html_mod.escape(evt.get('task', '?'))}</td>
                <td>{html_mod.escape(evt.get('opcode', '?'))}</td>
                <td>{html_mod.escape(evt.get('keywords', ''))}</td>
                <td>{html_mod.escape(evt.get('channel', '?'))}</td>
                <td>{html_mod.escape(evt.get('security_uid', ''))}</td>
                <td>{html_mod.escape(evt.get('computer', '?'))}</td>
                <td>{proc_info}</td>
                <td>
                    <div class="event-data">{event_data_html}</div>
                    <span class="xml-toggle" onclick="toggleXML('xml_{safe_name}_{i}')">查看XML</span>
                    <div class="xml-content" id="xml_{safe_name}_{i}">{xml_esc}</div>
                </td>
            </tr>"""

        file_tables += f"""
        <div class="file-section">
            <div class="file-title">{html_mod.escape(fname)} <span>(保留 {kept} / 共 {total} 条)</span></div>
            <table>
                <thead><tr>
                    <th>时间</th><th>记录ID</th><th>事件ID</th><th>级别</th><th>来源</th><th>任务</th><th>操作码</th><th>关键字</th><th>通道</th><th>用户</th><th>计算机</th><th>进程PID:TID</th><th>事件详情</th>
                </tr></thead>
                <tbody>{rows}</tbody>
            </table>
        </div>"""

    script = """
    <script>
    function toggleXML(id) {
        var el = document.getElementById(id);
        if (el.style.display === 'block') {
            el.style.display = 'none';
        } else {
            el.style.display = 'block';
        }
    }
    </script>
    """

    html = f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <title>EVTX 日志分析报告</title>
    {row_styles}
</head>
<body>
    <div class="header">
        <h1>Windows 事件日志分析报告</h1>
        <p>过滤时间范围(本地): {start_dt.astimezone().strftime('%Y-%m-%d %H:%M:%S')} ~ {end_dt.astimezone().strftime('%Y-%m-%d %H:%M:%S')}</p>
        <p>过滤时间范围(UTC): {start_dt.strftime('%Y-%m-%d %H:%M:%S')} ~ {end_dt.strftime('%Y-%m-%d %H:%M:%S')}</p>
        <p>生成时间: {datetime.now().astimezone().strftime('%Y-%m-%d %H:%M:%S')}</p>
    </div>

    <div class="summary">
        <div class="card"><div class="num">{total_files}</div><div class="label">处理的文件数</div></div>
        <div class="card"><div class="num">{files_with_matches}</div><div class="label">有匹配的文件</div></div>
        <div class="card"><div class="num">{total_original}</div><div class="label">原始事件总数</div></div>
        <div class="card"><div class="num">{total_records}</div><div class="label">保留事件数</div></div>
    </div>

    {file_tables}
    {script}
    <footer>由 EVTX 日志分析工具生成</footer>
</body>
</html>"""

    report_path = Path(report_dir) / "分析报告.html"
    with open(report_path, 'w', encoding='utf-8-sig') as f:
        f.write(html)
    return report_path


# ╔══════════════════════════════════════════════════════════════════════╗
# ║                    AI Markdown 报告生成                              ║
# ╚══════════════════════════════════════════════════════════════════════╝

LEVEL_MAP = {
    '1': '严重',
    '2': '错误',
    '3': '警告',
    '4': '信息',
    '5': '详细',
}


def generate_single_md_report(md_dir, file_result, start_dt, end_dt):
    """
    为单个 evtx 文件生成单独的 Markdown 报告
    返回生成的文件路径
    """
    fname = file_result['filename']
    kept = file_result['kept']
    total = file_result['total']
    events = file_result.get('events', [])

    if kept == 0:
        return None

    # 生成安全的文件名（去掉 .evtx 后缀）
    md_filename = fname.replace('.evtx', '').replace('.EVTX', '') + '.md'
    md_path = Path(md_dir) / md_filename

    lines = []
    lines.append(f'# {fname} 日志分析报告')
    lines.append('')
    lines.append(f'- **文件名:** {fname}')
    lines.append(f'- **过滤范围(本地):** {start_dt.astimezone().strftime("%Y-%m-%d %H:%M:%S")} ~ {end_dt.astimezone().strftime("%Y-%m-%d %H:%M:%S")}')
    lines.append(f'- **过滤范围(UTC):** {start_dt.strftime("%Y-%m-%d %H:%M:%S")} ~ {end_dt.strftime("%Y-%m-%d %H:%M:%S")}')
    lines.append(f'- **生成时间:** {datetime.now().astimezone().strftime("%Y-%m-%d %H:%M:%S")}')
    lines.append(f'- **统计:** 共保留 {kept}/{total} 条事件')
    lines.append('')
    lines.append('---')
    lines.append('')

    event_seq = 0
    for evt in events:
        event_seq += 1
        ts = evt['timestamp']
        ts_str = ts.astimezone().strftime('%Y-%m-%d %H:%M:%S') if ts else '?'
        eid = evt.get('event_id', '?')
        level_raw = str(evt.get('level', '?'))
        level_name = LEVEL_MAP.get(level_raw, level_raw)
        provider = evt.get('provider', '?')
        channel = evt.get('channel', '?')
        computer = evt.get('computer', '?')
        task = evt.get('task', '?')
        opcode = evt.get('opcode', '?')
        keywords = evt.get('keywords', '')
        rid = evt.get('evt_record_id', '?')
        pid = evt.get('process_id', '')
        tid = evt.get('thread_id', '')
        uid = evt.get('security_uid', '')

        # 标题行：关键信息一目了然
        lines.append(f'## [{event_seq}] {ts_str} | EventID={eid} | {level_name} | {provider}')
        lines.append('')

        # 元信息行
        meta_parts = [f'记录ID: {rid}']
        if task != '?':
            meta_parts.append(f'任务: {task}')
        if opcode != '?':
            meta_parts.append(f'操作码: {opcode}')
        if keywords:
            meta_parts.append(f'关键字: {keywords}')
        lines.append(f'**元信息:** {" | ".join(meta_parts)}')

        meta2_parts = [f'通道: {channel}', f'计算机: {computer}']
        if pid or tid:
            meta2_parts.append(f'进程: {pid}:{tid}')
        if uid:
            meta2_parts.append(f'用户: {uid}')
        lines.append(f'**来源信息:** {" | ".join(meta2_parts)}')
        lines.append('')

        # 事件详情
        message = evt.get('message', '')
        if message:
            lines.append('**事件详情:**')
            lines.append('')
            for msg_line in message.split('\n'):
                msg_line = msg_line.strip()
                if msg_line:
                    lines.append(f'> {msg_line}')
            lines.append('')
        else:
            event_data_items = evt.get('event_data', [])
            if event_data_items:
                lines.append('**事件数据:**')
                lines.append('')
                for name, text in event_data_items:
                    if name:
                        lines.append(f'- **{name}:** {text}')
                    else:
                        lines.append(f'- {text}')
                lines.append('')

        lines.append('')
        lines.append('---')
        lines.append('')

    lines.append(f'*本报告由 EVTX 日志分析工具生成，仅供 AI 分析使用*')

    md_content = '\n'.join(lines)
    with open(md_path, 'w', encoding='utf-8-sig') as f:
        f.write(md_content)

    return md_path


# ╔══════════════════════════════════════════════════════════════════════╗
# ║                         GUI 界面                                    ║
# ╚══════════════════════════════════════════════════════════════════════╝

class EvtxTrimmerApp:
    def __init__(self):
        self.root = tk.Tk()
        self.root.title("Windows 事件日志 (.evtx) 分析工具")
        self.root.geometry("580x420")
        self.root.resizable(False, False)

        # 设置样式
        style = ttk.Style()
        style.theme_use('clam')

        self.selected_dir = tk.StringVar()
        self.start_time = tk.StringVar(value="")
        self.end_time = tk.StringVar(value="")

        self._build_ui()

    def _build_ui(self):
        # ── 目录选择 ──
        frame_dir = ttk.LabelFrame(self.root, text="1. 选择包含 .evtx 文件的目录", padding=10)
        frame_dir.pack(fill=tk.X, padx=12, pady=(12, 6))

        dir_row = ttk.Frame(frame_dir)
        dir_row.pack(fill=tk.X)
        self.dir_entry = ttk.Entry(dir_row, textvariable=self.selected_dir, state='readonly')
        self.dir_entry.pack(side=tk.LEFT, fill=tk.X, expand=True, padx=(0, 8))
        ttk.Button(dir_row, text="浏览...", command=self._browse_dir, width=8).pack(side=tk.RIGHT)

        # ── 时间范围 ──
        frame_time = ttk.LabelFrame(self.root, text="2. 设置过滤时间范围", padding=10)
        frame_time.pack(fill=tk.X, padx=12, pady=6)

        # 开始时间
        row1 = ttk.Frame(frame_time)
        row1.pack(fill=tk.X, pady=2)
        ttk.Label(row1, text="开始时间:", width=10).pack(side=tk.LEFT)
        self.start_entry = ttk.Entry(row1, textvariable=self.start_time, width=28)
        self.start_entry.pack(side=tk.LEFT, padx=4)
        ttk.Label(row1, text="格式: YYYY-MM-DD HH:MM:SS (本地时间)", foreground='gray').pack(side=tk.LEFT)
        ttk.Button(row1, text="现在", command=lambda: self._set_now('start'), width=5).pack(side=tk.RIGHT, padx=4)

        # 结束时间
        row2 = ttk.Frame(frame_time)
        row2.pack(fill=tk.X, pady=2)
        ttk.Label(row2, text="结束时间:", width=10).pack(side=tk.LEFT)
        self.end_entry = ttk.Entry(row2, textvariable=self.end_time, width=28)
        self.end_entry.pack(side=tk.LEFT, padx=4)
        ttk.Label(row2, text="格式: YYYY-MM-DD HH:MM:SS (本地时间)", foreground='gray').pack(side=tk.LEFT)
        ttk.Button(row2, text="现在", command=lambda: self._set_now('end'), width=5).pack(side=tk.RIGHT, padx=4)

        # 快捷范围
        row3 = ttk.Frame(frame_time)
        row3.pack(fill=tk.X, pady=(6, 2))
        ttk.Label(row3, text="快捷设置:", width=10).pack(side=tk.LEFT)
        ttk.Button(row3, text="最近1小时", command=lambda: self._quick_range(hours=1), width=9).pack(side=tk.LEFT, padx=2)
        ttk.Button(row3, text="最近6小时", command=lambda: self._quick_range(hours=6), width=9).pack(side=tk.LEFT, padx=2)
        ttk.Button(row3, text="最近24小时", command=lambda: self._quick_range(hours=24), width=9).pack(side=tk.LEFT, padx=2)
        ttk.Button(row3, text="今天", command=self._quick_range_today, width=8).pack(side=tk.LEFT, padx=2)

        # ── 执行 ──
        frame_run = ttk.Frame(self.root, padding=10)
        frame_run.pack(fill=tk.X, padx=12, pady=6)

        self.run_btn = ttk.Button(frame_run, text="开始分析", command=self._run_trim, width=15)
        self.run_btn.pack(side=tk.LEFT, padx=(0, 10))

        # ── 日志输出 ──
        frame_log = ttk.LabelFrame(self.root, text="处理日志", padding=6)
        frame_log.pack(fill=tk.BOTH, expand=True, padx=12, pady=(2, 12))

        self.log_text = tk.Text(frame_log, height=10, wrap=tk.WORD, font=('Consolas', 9),
                                bg='#1e1e1e', fg='#d4d4d4', relief=tk.FLAT)
        self.log_text.pack(fill=tk.BOTH, expand=True)
        scrollbar = ttk.Scrollbar(self.log_text, command=self.log_text.yview)
        scrollbar.pack(side=tk.RIGHT, fill=tk.Y)
        self.log_text.config(yscrollcommand=scrollbar.set)

    def _log(self, msg):
        """输出日志到文本框"""
        ts = datetime.now().strftime('%H:%M:%S')
        self.log_text.insert(tk.END, f"[{ts}] {msg}\n")
        self.log_text.see(tk.END)
        self.root.update_idletasks()

    def _browse_dir(self):
        path = filedialog.askdirectory(title="选择包含 .evtx 文件的目录")
        if path:
            self.selected_dir.set(path)

    def _now_local(self):
        """返回当前本地时间 (aware datetime)"""
        return datetime.now().astimezone()

    def _fmt_local(self, dt):
        """格式化本地时间为字符串"""
        return dt.strftime('%Y-%m-%d %H:%M:%S')

    def _set_now(self, target):
        now_str = self._fmt_local(self._now_local())
        if target == 'start':
            self.start_time.set(now_str)
        else:
            self.end_time.set(now_str)

    def _quick_range(self, hours):
        now = self._now_local()
        self.end_time.set(self._fmt_local(now))
        start = now - timedelta(hours=hours)
        self.start_time.set(self._fmt_local(start))

    def _quick_range_today(self):
        now = self._now_local()
        self.end_time.set(self._fmt_local(now))
        start = now.replace(hour=0, minute=0, second=0, microsecond=0)
        self.start_time.set(self._fmt_local(start))

    def _parse_time(self, time_str, label):
        """解析用户输入的本地时间字符串，返回 UTC-aware datetime（.evtx 内部使用 UTC 存储）"""
        formats = [
            '%Y-%m-%d %H:%M:%S',
            '%Y/%m/%d %H:%M:%S',
            '%Y-%m-%dT%H:%M:%S',
            '%Y-%m-%d',
        ]
        for fmt in formats:
            try:
                dt = datetime.strptime(time_str.strip(), fmt)
                # 将用户输入的本地时间转为 UTC
                local_tz = self._now_local().tzinfo
                local_dt = dt.replace(tzinfo=local_tz)
                return local_dt.astimezone(timezone.utc)
            except ValueError:
                continue
        raise ValueError(f"{label} 时间格式无效: '{time_str}'\n支持的格式: YYYY-MM-DD HH:MM:SS（本地时间）")

    def _run_trim(self):
        """执行裁剪流程"""
        # 验证输入
        dir_path = self.selected_dir.get().strip()
        if not dir_path:
            messagebox.showwarning("提示", "请先选择包含 .evtx 文件的目录")
            return
        if not os.path.isdir(dir_path):
            messagebox.showerror("错误", f"目录不存在: {dir_path}")
            return

        try:
            start_dt = self._parse_time(self.start_time.get(), "开始")
            end_dt = self._parse_time(self.end_time.get(), "结束")
        except ValueError as e:
            messagebox.showerror("时间格式错误", str(e))
            return

        if start_dt >= end_dt:
            messagebox.showerror("时间范围错误", "开始时间必须早于结束时间")
            return

        # 扫描 .evtx 文件（去重：Windows 大小写不敏感）
        src_dir = Path(dir_path)
        evtx_paths = list(src_dir.glob("*.evtx")) + list(src_dir.glob("*.EVTX"))
        seen = set()
        evtx_files = []
        for p in evtx_paths:
            key = p.name.lower()
            if key not in seen:
                seen.add(key)
                evtx_files.append(p)
        if not evtx_files:
            messagebox.showinfo("提示", f"在 {dir_path} 下未找到 .evtx 文件")
            return

        # 文件排序: System > Application > Security > Setup 优先，其余按原名
        priority = {'System.evtx': 0, 'Application.evtx': 1, 'Security.evtx': 2, 'Setup.evtx': 3}
        evtx_files = sorted(evtx_files,
            key=lambda p: (priority.get(p.name, 99), p.name.lower()))

        # 创建输出目录
        report_dir = src_dir / "report"
        report_dir.mkdir(exist_ok=True)

        # 本次运行的日志行缓存（用于最终写入文件）
        log_lines = []

        def _log_disk(msg):
            """同时输出到 GUI 和内存缓存"""
            self._log(msg)
            log_lines.append(msg)

        # 禁用按钮防止重复点击
        self.run_btn.config(state='disabled')
        self.log_text.delete(1.0, tk.END)

        _log_disk(f"找到 {len(evtx_files)} 个 .evtx 文件")
        _log_disk(f"过滤范围(本地): {self._fmt_local(start_dt.astimezone())} ~ {self._fmt_local(end_dt.astimezone())}")
        _log_disk(f"过滤范围(UTC): {start_dt.strftime('%Y-%m-%d %H:%M:%S')} ~ {end_dt.strftime('%Y-%m-%d %H:%M:%S')}")
        _log_disk(f"报告目录: {report_dir}")
        _log_disk(f"日志目录: {report_dir}")
        _log_disk("=" * 50)

        file_results = []
        success_count = 0

        for i, evtx_path in enumerate(evtx_files, 1):
            fname = evtx_path.name
            file_size_mb = evtx_path.stat().st_size / (1024 * 1024)
            _log_disk(f"[{i}/{len(evtx_files)}] 处理: {fname} ({file_size_mb:.1f} MB) ...")

            try:
                kept, total, events, debug = scan_evtx_file(evtx_path, start_dt, end_dt,
                    max_events=500, log_func=lambda msg: _log_disk(f"  {msg}"))
                result = {'filename': fname, 'kept': kept, 'total': total, 'events': events, 'path': str(evtx_path)}

                # 输出调试时间信息
                if debug.get('first_ts') and debug.get('last_ts'):
                    first_local = debug['first_ts'].astimezone()
                    last_local = debug['last_ts'].astimezone()
                    _log_disk(f"  文件时间范围(本地): {first_local.strftime('%Y-%m-%d %H:%M:%S')} ~ {last_local.strftime('%Y-%m-%d %H:%M:%S')}")
                    _log_disk(f"  文件时间范围(UTC):  {debug['first_ts'].strftime('%Y-%m-%d %H:%M:%S')} ~ {debug['last_ts'].strftime('%Y-%m-%d %H:%M:%S')}")
                if total > 0:
                    _log_disk(f"  总记录: {total}, 匹配: {kept}, chunk: {debug.get('total_chunks', '?')}")

                if kept > 0:
                    _log_disk(f"  -> 匹配 {kept}/{total} 条记录")
                    success_count += 1
                else:
                    _log_disk(f"  -> 无匹配记录（共 {total} 条），已跳过")

                file_results.append(result)

            except Exception as e:
                _log_disk(f"  -> 错误: {e}")
                file_results.append({'filename': fname, 'kept': 0, 'total': 0, 'events': [], 'error': str(e), 'path': str(evtx_path)})

        _log_disk("=" * 50)
        _log_disk(f"处理完成: {success_count}/{len(evtx_files)} 个文件有匹配记录")

        # 用 PowerShell Get-WinEvent 渲染事件消息（常规选项卡内容）
        _log_disk("正在渲染事件消息（常规字段）...")
        total_rendered = 0
        for fr in file_results:
            events = fr.get('events', [])
            if not events:
                continue
            record_ids = [evt['evt_record_id'] for evt in events if evt.get('evt_record_id') and evt['evt_record_id'] != '?']
            if not record_ids:
                continue
            rendered = render_event_messages(fr['path'], record_ids, log_func=lambda msg: _log_disk(f"  {msg}"))
            for evt in events:
                rid = evt.get('evt_record_id', '')
                if rid in rendered:
                    evt['message'] = rendered[rid]
                    total_rendered += 1
        if total_rendered > 0:
            _log_disk(f"  -> 成功渲染 {total_rendered} 条事件消息")

        # 生成 HTML 报告
        _log_disk("正在生成 HTML 报告...")
        report_path = generate_html_report(report_dir, file_results, start_dt, end_dt)
        _log_disk(f"HTML 报告已生成: {report_path}")

        # 创建 md 文件夹并生成每个 evtx 文件单独的 Markdown 报告
        md_dir = report_dir / "md"
        md_dir.mkdir(exist_ok=True)
        _log_disk("正在生成每个文件的 Markdown 报告...")
        md_generated_count = 0
        md_files = []
        for fr in file_results:
            if fr['kept'] > 0:
                md_path = generate_single_md_report(md_dir, fr, start_dt, end_dt)
                if md_path:
                    md_generated_count += 1
                    md_files.append(md_path.name)
                    _log_disk(f"  -> {md_path.name}")
        _log_disk(f"已生成 {md_generated_count} 个 Markdown 文件到 {md_dir}")

        # 保存处理日志到 report 目录
        log_filename = datetime.now().strftime('trimmer_%Y%m%d_%H%M%S.log')
        log_filepath = report_dir / log_filename
        with open(log_filepath, 'w', encoding='utf-8') as lf:
            lf.write('\n'.join(log_lines))
        _log_disk(f"处理日志已保存: {log_filepath}")

        # 恢复按钮
        self.run_btn.config(state='normal')

        # 完成弹窗
        messagebox.showinfo("完成",
            f"分析完成!\n\n"
            f"处理文件: {len(evtx_files)} 个\n"
            f"有匹配记录: {success_count} 个\n"
            f"HTML 报告: {report_path.name}\n"
            f"MD 文件夹: md/ (共 {md_generated_count} 个文件)\n"
            f"处理日志: {log_filename}")

    def run(self):
        self.root.mainloop()


# ╔══════════════════════════════════════════════════════════════════════╗
# ║                         入口                                        ║
# ╚══════════════════════════════════════════════════════════════════════╝

# ╔══════════════════════════════════════════════════════════════════════╗
# ║                      CLI 命令行模式                                  ║
# ╚══════════════════════════════════════════════════════════════════════╝

def run_cli(dir_path, start_str, end_str, window_minutes=None, time_point=None):
    """
    CLI 模式：命令行直接调用，无需 GUI。
    参数:
        dir_path: evtx 文件所在目录
        start_str: 开始时间字符串 "YYYY-MM-DD HH:MM:SS"
        end_str: 结束时间字符串 "YYYY-MM-DD HH:MM:SS"
        window_minutes: 如果提供，以 time_point 为中心 ±window_minutes 计算时间范围
        time_point: 问题时间点 "YYYY-MM-DD HH:MM:SS"
    返回: report_dir 路径
    """
    # 解析时间（本地时间 → UTC）
    local_tz = datetime.now().astimezone().tzinfo

    def _parse_local(s):
        for fmt in ['%Y-%m-%d %H:%M:%S', '%Y/%m/%d %H:%M:%S', '%Y-%m-%dT%H:%M:%S', '%Y-%m-%d']:
            try:
                dt = datetime.strptime(s.strip(), fmt)
                return dt.replace(tzinfo=local_tz).astimezone(timezone.utc)
            except ValueError:
                continue
        raise ValueError(f"时间格式无效: '{s}'，支持: YYYY-MM-DD HH:MM:SS")

    # 支持 window_minutes + time_point 模式
    if window_minutes is not None and time_point is not None:
        center_dt = _parse_local(time_point)
        start_dt = center_dt - timedelta(minutes=window_minutes)
        end_dt = center_dt + timedelta(minutes=window_minutes)
    else:
        start_dt = _parse_local(start_str)
        end_dt = _parse_local(end_str)

    if start_dt >= end_dt:
        raise ValueError("开始时间必须早于结束时间")

    src_dir = Path(dir_path)
    if not src_dir.is_dir():
        raise FileNotFoundError(f"目录不存在: {dir_path}")

    # 扫描 .evtx 文件（去重）
    evtx_paths = list(src_dir.glob("*.evtx")) + list(src_dir.glob("*.EVTX"))
    seen = set()
    evtx_files = []
    for p in evtx_paths:
        key = p.name.lower()
        if key not in seen:
            seen.add(key)
            evtx_files.append(p)

    if not evtx_files:
        print(f"[CLI] 在 {dir_path} 下未找到 .evtx 文件")
        return None

    # 排序: System > Application > Security > Setup 优先
    priority = {'System.evtx': 0, 'Application.evtx': 1, 'Security.evtx': 2, 'Setup.evtx': 3}
    evtx_files = sorted(evtx_files, key=lambda p: (priority.get(p.name, 99), p.name.lower()))

    # 创建输出目录
    report_dir = src_dir / "report"
    report_dir.mkdir(exist_ok=True)

    print(f"[CLI] 找到 {len(evtx_files)} 个 .evtx 文件")
    print(f"[CLI] 过滤范围(本地): {start_dt.astimezone().strftime('%Y-%m-%d %H:%M:%S')} ~ {end_dt.astimezone().strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"[CLI] 过滤范围(UTC):  {start_dt.strftime('%Y-%m-%d %H:%M:%S')} ~ {end_dt.strftime('%Y-%m-%d %H:%M:%S')}")
    print(f"[CLI] 报告目录: {report_dir}")
    print(f"[CLI] " + "=" * 50)

    file_results = []
    success_count = 0

    for i, evtx_path in enumerate(evtx_files, 1):
        fname = evtx_path.name
        file_size_mb = evtx_path.stat().st_size / (1024 * 1024)
        print(f"[CLI] [{i}/{len(evtx_files)}] 处理: {fname} ({file_size_mb:.1f} MB) ...")

        try:
            kept, total, events, debug = scan_evtx_file(evtx_path, start_dt, end_dt, max_events=500)
            result = {'filename': fname, 'kept': kept, 'total': total, 'events': events, 'path': str(evtx_path)}

            if debug.get('first_ts') and debug.get('last_ts'):
                first_local = debug['first_ts'].astimezone()
                last_local = debug['last_ts'].astimezone()
                print(f"[CLI]   文件时间范围(本地): {first_local.strftime('%Y-%m-%d %H:%M:%S')} ~ {last_local.strftime('%Y-%m-%d %H:%M:%S')}")
            if total > 0:
                print(f"[CLI]   总记录: {total}, 匹配: {kept}")

            if kept > 0:
                print(f"[CLI]   -> 匹配 {kept}/{total} 条记录")
                success_count += 1
            else:
                print(f"[CLI]   -> 无匹配记录（共 {total} 条），已跳过")

            file_results.append(result)

        except Exception as e:
            print(f"[CLI]   -> 错误: {e}")
            file_results.append({'filename': fname, 'kept': 0, 'total': 0, 'events': [], 'error': str(e), 'path': str(evtx_path)})

    print(f"[CLI] " + "=" * 50)
    print(f"[CLI] 处理完成: {success_count}/{len(evtx_files)} 个文件有匹配记录")

    # PowerShell 渲染事件消息
    print(f"[CLI] 正在渲染事件消息...")
    total_rendered = 0
    for fr in file_results:
        events = fr.get('events', [])
        if not events:
            continue
        record_ids = [evt['evt_record_id'] for evt in events if evt.get('evt_record_id') and evt['evt_record_id'] != '?']
        if not record_ids:
            continue
        rendered = render_event_messages(fr['path'], record_ids)
        for evt in events:
            rid = evt.get('evt_record_id', '')
            if rid in rendered:
                evt['message'] = rendered[rid]
                total_rendered += 1
    if total_rendered > 0:
        print(f"[CLI]   -> 成功渲染 {total_rendered} 条事件消息")

    # 生成 HTML 报告
    print(f"[CLI] 正在生成 HTML 报告...")
    html_path = generate_html_report(report_dir, file_results, start_dt, end_dt)
    print(f"[CLI] HTML 报告: {html_path}")

    # 生成 MD 文件
    md_dir = report_dir / "md"
    md_dir.mkdir(exist_ok=True)
    print(f"[CLI] 正在生成 Markdown 文件...")
    md_count = 0
    md_file_list = []
    for fr in file_results:
        if fr['kept'] > 0:
            md_path = generate_single_md_report(md_dir, fr, start_dt, end_dt)
            if md_path:
                md_count += 1
                md_file_list.append(md_path.name)
                print(f"[CLI]   -> {md_path.name}")

    print(f"[CLI] 已生成 {md_count} 个 Markdown 文件到 {md_dir}")
    print(f"[CLI] ")
    print(f"[CLI] ============ 汇总 ============")
    print(f"[CLI] 处理文件数: {len(evtx_files)}")
    print(f"[CLI] 有匹配记录: {success_count}")
    print(f"[CLI] MD 文件列表:")
    for mf in md_file_list:
        print(f"[CLI]   - {mf}")
    print(f"[CLI] MD 目录: {md_dir}")
    print(f"[CLI] HTML 报告: {html_path}")

    return str(report_dir)


if __name__ == '__main__':
    import argparse

    parser = argparse.ArgumentParser(description='Windows EVTX 日志裁剪分析工具')
    parser.add_argument('--cli', action='store_true', help='CLI 命令行模式（无 GUI）')
    parser.add_argument('--dir', type=str, help='evtx 文件目录')
    parser.add_argument('--start', type=str, help='开始时间 (YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--end', type=str, help='结束时间 (YYYY-MM-DD HH:MM:SS)')
    parser.add_argument('--time', type=str, help='问题时间点 (YYYY-MM-DD HH:MM:SS)，配合 --window 使用')
    parser.add_argument('--window', type=int, default=30, help='时间窗口（分钟），默认 ±30')

    args = parser.parse_args()

    if args.cli:
        # CLI 模式
        if not args.dir:
            print("[错误] 请指定 --dir 参数")
            sys.exit(1)
        if args.time:
            # 使用时间点 + 窗口模式
            run_cli(args.dir, None, None, window_minutes=args.window, time_point=args.time)
        elif args.start and args.end:
            # 使用显式开始/结束模式
            run_cli(args.dir, args.start, args.end)
        else:
            print("[错误] 请指定 --time（配合 --window）或 --start --end")
            sys.exit(1)
    else:
        # GUI 模式
        app = EvtxTrimmerApp()
        app.run()
