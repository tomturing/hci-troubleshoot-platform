"""Durable JSON and human-readable reports for every analysis attempt."""
import json
import os
import re
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from .resources import atomic_json

MISSING_TABLE_NAME = 'missing-resources.md'

def _stamp():
    return datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')

def _stem(path):
    value = Path(path).name or 'dump'
    value = re.sub(r'[^A-Za-z0-9._-]+', '_', value)
    return value.rsplit('.', 1)[0] or 'dump'

def _atomic_text(path, text):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=path.parent)
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as handle:
            handle.write(text)
        os.replace(tmp, path)
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

def _cell(value):
    text = '' if value is None else str(value)
    return text.replace('|', '\\|').replace('\r', ' ').replace('\n', ' ')

def _split_row(line):
    line = line.strip()
    if not line.startswith('|'):
        return []
    return [cell.strip() for cell in re.split(r'(?<!\\)\|', line)[1:-1]]

def _is_separator(cells):
    return bool(cells) and all(re.fullmatch(r':?-{3,}:?', cell) for cell in cells)

def _attempt_text(item):
    attempts = item.get('attempts') or []
    if not attempts:
        return '-'
    parts = []
    for attempt in attempts:
        label = attempt.get('url') or attempt.get('server') or '未知'
        status = attempt.get('status') or '未知'
        reason = attempt.get('reason')
        parts.append(f'{label}: {status}' + (f'（{reason}）' if reason else ''))
    return '; '.join(parts)

def update_missing_resources_table(report_dir, report, dump, json_file, analyzed_at=None):
    """Maintain one Markdown table of missing resources across all analyzed dumps."""
    report_dir = Path(report_dir)
    report_dir.mkdir(parents=True, exist_ok=True)
    path = report_dir / MISSING_TABLE_NAME
    dump_cell = _cell(dump)
    kept = []
    if path.exists():
        for line in path.read_text(encoding='utf-8').splitlines():
            cells = _split_row(line)
            if len(cells) >= 9 and not _is_separator(cells) and cells[0] not in (dump_cell, '转储', 'Dump'):
                kept.append(line.rstrip())
    analyzed = _cell(analyzed_at or _stamp())
    status = _cell(report.get('status', 'unknown'))
    report_cell = _cell(Path(json_file).name)
    missing = report.get('missing_resources') or []
    if missing:
        for item in missing:
            kept.append('| {} | {} | {} | {} | {} | {} | {} | {} | {} |'.format(
                dump_cell, analyzed, status, report_cell,
                _cell(item.get('kind', 'resource')),
                _cell(item.get('name', item.get('module', 'unknown'))),
                _cell(item.get('key', '')),
                _cell(item.get('reason') or '-'),
                _cell(_attempt_text(item))))
    else:
        kept.append('| {} | {} | {} | {} | - | 未记录 | - | - | - |'.format(
            dump_cell, analyzed, status, report_cell))
    lines = [
        '# 各转储缺失资源', '',
        '本表由 `windump.reporting.write_report()` 自动维护。'
        '对某个转储重新执行 `analyze` 只会替换该转储的行，其他转储的行保持不变。', '',
        '| 转储 | 分析时间（UTC） | 状态 | 报告 | 类型 | 名称 | 键 | 原因 | 尝试过的来源 |',
        '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ] + kept + ['']
    _atomic_text(path, '\n'.join(lines))
    return path

def _short(value, limit=180):
    text = '' if value is None else str(value)
    text = re.sub(r'\s+', ' ', text).strip()
    return text[:limit] + ('...' if len(text) > limit else '')

def _size_text(value):
    try:
        size = int(value)
    except (TypeError, ValueError):
        return '-'
    units = ('B', 'KiB', 'MiB', 'GiB', 'TiB')
    index = 0
    number = float(size)
    while number >= 1024 and index < len(units) - 1:
        number /= 1024
        index += 1
    return f'{number:.1f} {units[index]}' if index else f'{size} B'

def _os_text(info):
    info = info or {}
    platform = {1: 'Windows 3.1', 2: 'Windows NT'}.get(info.get('platform'), '未知')
    major, minor, build = info.get('major'), info.get('minor'), info.get('build')
    if major is None or minor is None:
        return '未知'
    return f'{platform} {major}.{minor}' + (f' build {build}' if build is not None else '')

def _engine_data(report, engine_name):
    for engine in report.get('engines') or []:
        if engine.get('engine') == engine_name and isinstance(engine.get('data'), dict):
            return engine['data']
    return {}

def _frame_text(frame):
    frame = frame or {}
    module = frame.get('module') or '-'
    function = frame.get('function') or '-'
    offset = frame.get('offset') or '-'
    trust = frame.get('trust') or '-'
    return f'{module}!{function} {offset} [{trust}]'

def _md_table(headers, rows):
    lines = ['| ' + ' | '.join(headers) + ' |',
             '| ' + ' | '.join(['---'] * len(headers)) + ' |']
    for row in rows:
        lines.append('| ' + ' | '.join(_cell(cell) for cell in row) + ' |')
    return lines

def _exception_text(report):
    exc = report.get('exception') or {}
    data = _engine_data(report, 'minidump-stackwalk')
    crash = data.get('crash_info') or {}
    values = [
        ('类型', exc.get('type') or crash.get('type')),
        ('代码', exc.get('code') or crash.get('code')),
        ('地址', exc.get('address') or crash.get('address')),
        ('崩溃线程', exc.get('crashing_thread')),
    ]
    present = [(key, value) for key, value in values if value not in (None, '', 0)]
    if not present:
        return '转储与引擎输出中均未记录可用的异常/崩溃点。'
    return '; '.join(f'{key}=`{_short(value, 80)}`' for key, value in present)

def _markdown(report, dump, json_path):
    dump_info = report.get('dump') or {}
    engines = report.get('engines') or []
    modules = report.get('modules') or []
    threads = report.get('threads') or []
    stack = report.get('stack_trace') or []
    processes = report.get('processes') or []
    missing = report.get('missing_resources') or []
    failures = report.get('failure_ids') or []
    prep = report.get('resource_preparation') or {}
    engine_data = _engine_data(report, 'minidump-stackwalk')
    status = report.get('status', 'unknown')
    route = ', '.join(report.get('route') or []) or '无'
    report_files = report.get('report_files') or {}

    lines = [
        '# Windows 转储分析报告', '',
        '## 摘要', '',
        f'- 转储：`{dump}`',
        f'- 状态：`{status}`（`analyzed_partial` 仅表示有引擎完成了分析，不能作为根因结论。）',
        f'- 分析路径：`{route}`',
        f'- 操作系统：`{_os_text(report.get("os") or dump_info.get("os"))}`',
        f'- 架构：`{report.get("architecture", dump_info.get("architecture", "unknown"))}`',
        f'- 异常/崩溃点：{_exception_text(report)}',
        f'- 模块：{len(modules)}；线程：{len(threads)}；栈帧：{len(stack)}；进程：{len(processes)}',
        f'- 疑似驱动：`{report.get("suspected_driver") or "未确定"}`',
        f'- JSON：`{json_path}`', '',
    ]
    if report_files.get('missing_resources_table'):
        lines.append(f'- 缺失资源表：`{report_files["missing_resources_table"]}`')
    lines.append('')

    lines += ['## 系统与转储范围', '',
              f'- 格式：`{dump_info.get("format", "unknown")}`',
              f'- 转储种类：`{report.get("dump_kind", dump_info.get("dump_kind", "unknown"))}`',
              f'- 转储类型：`{dump_info.get("dump_type", "unknown")}`',
              f'- 转储文件大小：{_size_text(dump_info.get("size"))}']
    flags = dump_info.get('flags')
    if flags is not None:
        lines.append(f'- Minidump 标志：`{flags}`' + ('（包含完整内存）' if flags & 2 else ''))
    summary = dump_info.get('summary') or {}
    if summary:
        pages = summary.get('present_pages')
        lines.append(f'- 摘要存在页数：`{pages}`（约 {_size_text(int(pages) * 4096) if pages else "-"}）')
        lines.append(f'- 摘要位图位数：`{summary.get("bitmap_bits")}`；头部大小：`{summary.get("header_size")}`')
        lines.append(f'- 目录表基址：`{summary.get("directory_table_base")}`')
    else:
        lines.append('- 未提取到页级内存摘要；请结合引擎诊断信息判断内存范围。')
    if engine_data.get('system_info'):
        lines.append(f"- 引擎系统信息：`{_short(engine_data['system_info'])}`")
    lines.append('')

    main_module = engine_data.get('main_module')
    pid = engine_data.get('pid')
    uptime = engine_data.get('process_uptime')
    lines += ['## 进程与异常状态', '',
              f'- 主模块：`{_short(main_module) if main_module else "未报告"}`',
              f'- 进程 ID：`{pid if pid is not None else "未报告"}`',
              f'- 进程运行时长：`{_short(uptime) if uptime is not None else "未报告"}`',
              f'- 异常/崩溃点：{_exception_text(report)}', '']

    lines += ['## 线程与调用栈', '', f'- 线程数：{len(threads)}']
    if threads:
        rows = []
        crashing = (report.get('exception') or {}).get('crashing_thread')
        for index, thread in enumerate(threads[:15]):
            frames = thread.get('frames') or []
            top = _frame_text(frames[0]) if frames else '-'
            marker = ' *' if crashing == index else ''
            rows.append([f'{index}{marker}', thread.get('frame_count', len(frames)), top])
        lines += ['', '主要线程（前 15 个）：', ''] + _md_table(['#', '帧数', '栈顶帧'], rows)
        if len(threads) > 15:
            lines.append(f'- ... 另有 {len(threads) - 15} 个线程；详见 JSON。')
    else:
        lines.append('- 未提取到线程记录。')
    lines.append('')
    if stack:
        rows = [[frame.get('frame'), _frame_text(frame)] for frame in stack[:20]]
        lines += ['崩溃线程调用栈（前 20 帧）：', ''] + _md_table(['#', '帧'], rows)
        if len(stack) > 20:
            lines.append(f'- ... 另有 {len(stack) - 20} 帧；详见 JSON。')
    else:
        lines.append('- 未提取到独立的崩溃线程调用栈；上方线程帧来自引擎数据。')
    lines.append('')

    lines += ['## 模块与进程', '', f'- 模块数：{len(modules)}']
    if modules:
        rows = [[m.get('name'), m.get('base'), m.get('size'), m.get('pdb_id') or '-'] for m in modules[:15]]
        lines += ['', '已加载模块（前 15 个）：', ''] + _md_table(['名称', '基址', '大小', 'PDB 标识'], rows)
        if len(modules) > 15:
            lines.append(f'- ... 另有 {len(modules) - 15} 个模块；详见 JSON。')
    if processes:
        rows = [[p.get('pid', p.get('process_id', '-')), p.get('name', p.get('image', '-'))] for p in processes[:15]]
        lines += ['', '进程列表（前 15 个）：', ''] + _md_table(['PID', '名称'], rows)
    else:
        lines.append('- 本次分析路径未生成进程列表。')
    lines.append('')

    lines += ['## 引擎结果', '']
    if engines:
        for engine in engines:
            lines.append(f'- `{engine.get("engine", "unknown")}`：`{engine.get("status", "unknown")}`'
                         + (f'，返回码 `{engine.get("returncode")}`' if engine.get('returncode') is not None else ''))
            stderr = _short(engine.get('stderr'), 600)
            if stderr and stderr != '-':
                lines.append(f'  - stderr：{stderr}')
    else:
        lines.append('- 未运行任何引擎。')
    lines.append('')

    lines += ['## 资源附录', '',
              f'- 缺失资源：{len(missing)}',
              f'- 失败记录：{len(failures)}']
    if prep:
        lines += [f"- 本地已验证资源：{prep.get('verified', 0)}",
                  f"- 符号服务器仍缺失：{prep.get('missing', 0)}",
                  f"- 已生成 Breakpad 符号：{prep.get('breakpad', 0)}",
                  f"- 已生成 ISF：{prep.get('isf', 0)}"]
    if missing:
        lines.append('')
        for item in missing[:50]:
            text = f'- `{item.get("kind", "resource")}` `{item.get("name", item.get("module", "unknown"))}`：{item.get("reason") or "缺失"}'
            if item.get('attempts'): text += f' 尝试：{_attempt_text(item)}'
            lines.append(text)
        if len(missing) > 50:
            lines.append(f'- ... 另有 {len(missing) - 50} 项；详见 JSON 与台账。')
    else:
        lines.append('- 本次运行未记录缺失资源。')
    lines += ['', '## 局限', '']
    for limitation in report.get('analysis_limitations') or ['未记录。']:
        lines.append(f'- {limitation}')
    return '\n'.join(lines) + '\n'

def write_report(report, dump, report_dir='reports', json_path=None):
    """Write JSON, Markdown, and the cross-dump missing-resource table."""
    report_dir = Path(report_dir)
    report_dir.mkdir(parents=True, exist_ok=True)
    stamp = _stamp()
    if json_path:
        json_file = Path(json_path)
        if json_file.suffix.lower() != '.json': json_file = json_file.with_suffix('.json')
    else:
        json_file = report_dir / f'{_stem(dump)}-{stamp}-{uuid.uuid4().hex[:8]}.json'
    markdown_file = json_file.with_suffix('.md')
    table_file = report_dir / MISSING_TABLE_NAME
    payload = dict(report)
    payload['report_files'] = {
        'json': str(json_file),
        'markdown': str(markdown_file),
        'missing_resources_table': str(table_file),
    }
    atomic_json(json_file, payload)
    markdown_file.write_text(_markdown(payload, dump, json_file), encoding='utf-8')
    update_missing_resources_table(report_dir, payload, dump, json_file, stamp)
    return payload
