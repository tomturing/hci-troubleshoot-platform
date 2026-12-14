#!/usr/bin/env python3
"""
共享 Markdown → HTML 报告转换器
所有 Skill 通用，将 Markdown 分析报告转换为独立、自包含、样式专业的 HTML 文件。

用法:
    python md_to_html.py <input.md> [output.html] [--title "报告标题"]

   若不指定输出路径，默认与输入文件同目录、同文件名、.html 扩展名。
   若不指定标题，默认从 Markdown 第一个 H1/H2 提取，或使用 "分析报告"。

特性:
   - 完全自包含，无外部 CSS/JS 依赖
   - 暗色专业主题（深色系，护眼且专业）
   - 固定顶栏 + 左侧导航目录（自动生成）
   - 表格深色样式 + 悬停高亮
   - 代码块等宽字体
   - 多色系标题层级（红/蓝/橙/绿/紫）
   - 特殊组件块：highlight / correction / evidence-chain / key-finding / deadlock-diagram 等
   - 支持 ::: 自定义容器块语法
   - 可折叠章节（details/summary），支持内嵌原始 HTML
   - 状态徽章 / 路径高亮等内联组件
"""

import re
import sys
import os
from pathlib import Path


CSS_STYLE = r"""
    :root {
        --bg-primary: #1a1d23;
        --bg-secondary: #21252b;
        --bg-tertiary: #2c313a;
        --text-primary: #e4e7eb;
        --text-secondary: #9ca5b3;
        --accent-red: #e74c3c;
        --accent-orange: #f39c12;
        --accent-green: #27ae60;
        --accent-blue: #3498db;
        --accent-purple: #9b59b6;
        --border-color: #3a3f4b;
        --code-bg: #15171c;
        --highlight-bg: rgba(231, 76, 60, 0.15);
        --highlight-border: #e74c3c;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
        font-family: 'Segoe UI', 'Microsoft YaHei', 'Noto Sans SC', sans-serif;
        background: var(--bg-primary); color: var(--text-primary);
        line-height: 1.6; font-size: 14px;
    }

    /* === 固定顶栏 === */
    header.top-bar {
        position: fixed; top: 0; left: 0; right: 0; height: 60px;
        background: var(--bg-secondary); border-bottom: 1px solid var(--border-color);
        padding: 0 24px; display: flex; align-items: center; z-index: 100;
    }
    header.top-bar .title { font-size: 16px; font-weight: 600; color: var(--text-primary); }
    header.top-bar .meta { margin-left: auto; color: var(--text-secondary); font-size: 12px; }

    /* === 左侧导航目录 === */
    nav.toc {
        position: fixed; top: 60px; left: 0; bottom: 0; width: 260px;
        background: var(--bg-secondary); border-right: 1px solid var(--border-color);
        padding: 24px 16px; overflow-y: auto;
    }
    nav.toc a {
        display: block; padding: 6px 12px; color: var(--text-secondary);
        text-decoration: none; border-radius: 4px; font-size: 13px;
    }
    nav.toc a:hover { background: var(--bg-tertiary); color: var(--text-primary); }
    nav.toc a.sub { padding-left: 28px; font-size: 12px; }
    nav.toc a.sub2 { padding-left: 44px; font-size: 11px; }

    /* === 主内容区 === */
    main { margin-left: 260px; margin-top: 60px; padding: 32px 48px; max-width: 1600px; }
    h1 { font-size: 28px; margin: 24px 0; color: var(--accent-red); border-bottom: 2px solid var(--accent-red); padding-bottom: 12px; }
    h2 { font-size: 22px; margin: 32px 0 16px; color: var(--accent-blue); border-left: 4px solid var(--accent-blue); padding-left: 12px; }
    h3 { font-size: 18px; margin: 24px 0 12px; color: var(--accent-orange); }
    h4 { font-size: 15px; margin: 16px 0 8px; color: var(--accent-green); }
    h5 { font-size: 14px; margin: 12px 0 6px; color: var(--text-primary); }
    h6 { font-size: 13px; margin: 10px 0 4px; color: var(--text-secondary); }
    p { margin: 8px 0; }
    a { color: var(--accent-blue); text-decoration: none; }
    a:hover { text-decoration: underline; }

    /* === 表格 === */
    table {
        width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 13px;
        background: var(--bg-secondary); border: 1px solid var(--border-color);
    }
    th { background: var(--bg-tertiary); padding: 10px 12px; text-align: left; font-weight: 600; color: var(--text-primary); border-bottom: 2px solid var(--accent-blue); }
    td { padding: 8px 12px; border-bottom: 1px solid var(--border-color); color: var(--text-primary); vertical-align: top; }
    tr:hover td { background: var(--bg-tertiary); }

    /* === 代码 === */
    pre {
        background: var(--code-bg); padding: 16px; border-radius: 6px;
        border: 1px solid var(--border-color); overflow-x: auto;
        font-family: 'Consolas', 'Courier New', 'Cascadia Code', 'JetBrains Mono', monospace; font-size: 12px;
        color: #d4d4d4; margin: 12px 0; line-height: 1.5;
    }
    code { font-family: 'Consolas', 'Courier New', 'Cascadia Code', 'JetBrains Mono', monospace; }
    p code, li code, td code, th code {
        background: var(--code-bg); padding: 2px 6px; border-radius: 3px; font-size: 0.9em;
    }
    pre code { background: transparent; padding: 0; font-size: inherit; color: inherit; }

    /* === 列表 === */
    ul, ol { margin: 8px 0; padding-left: 24px; }
    li { margin: 4px 0; }

    /* === 引用块 === */
    blockquote {
        border-left: 4px solid var(--accent-blue); padding: 8px 16px; margin: 12px 0;
        background: rgba(52, 152, 219, 0.08); border-radius: 0 4px 4px 0;
        color: var(--text-secondary);
    }

    /* === 水平线 === */
    hr { margin: 24px 0; border: 0; height: 1px; background: var(--border-color); }

    /* ================================================================
       特殊组件块
       ================================================================ */

    /* 高亮警告框 (红色) */
    .highlight {
        background: var(--highlight-bg); border-left: 4px solid var(--highlight-border);
        padding: 12px 16px; margin: 12px 0; border-radius: 4px;
    }
    .highlight strong { color: var(--accent-red); }

    /* 修正/注意框 (橙色) */
    .correction {
        background: rgba(243, 156, 18, 0.15); border-left: 4px solid var(--accent-orange);
        padding: 12px 16px; margin: 12px 0; border-radius: 4px;
    }
    .correction strong { color: var(--accent-orange); }

    /* 信息框 (蓝色) */
    .info-box {
        background: rgba(52, 152, 219, 0.1); border-left: 4px solid var(--accent-blue);
        padding: 12px 16px; margin: 12px 0; border-radius: 4px;
    }
    .info-box strong { color: var(--accent-blue); }

    /* 成功框 (绿色) */
    .success-box {
        background: rgba(39, 174, 96, 0.1); border-left: 4px solid var(--accent-green);
        padding: 12px 16px; margin: 12px 0; border-radius: 4px;
    }
    .success-box strong { color: var(--accent-green); }

    /* 状态徽章 */
    .status-badge {
        display: inline-block; padding: 2px 10px; border-radius: 12px;
        font-size: 12px; font-weight: 600;
    }
    .status-red { background: rgba(231, 76, 60, 0.2); color: var(--accent-red); border: 1px solid var(--accent-red); }
    .status-green { background: rgba(39, 174, 96, 0.2); color: var(--accent-green); border: 1px solid var(--accent-green); }
    .status-orange { background: rgba(243, 156, 18, 0.2); color: var(--accent-orange); border: 1px solid var(--accent-orange); }
    .status-blue { background: rgba(52, 152, 219, 0.2); color: var(--accent-blue); border: 1px solid var(--accent-blue); }
    .status-purple { background: rgba(155, 89, 182, 0.2); color: var(--accent-purple); border: 1px solid var(--accent-purple); }

    /* 路径高亮 (橙色内联) */
    .path-highlight {
        background: rgba(243, 156, 18, 0.15); color: var(--accent-orange);
        padding: 4px 8px; border-radius: 4px; font-family: monospace; font-weight: 600;
        border: 1px solid var(--accent-orange); display: inline-block; margin: 4px 0;
    }

    /* 优先级徽章 */
    .badge {
        display: inline-block; padding: 2px 10px; border-radius: 12px;
        font-size: 12px; font-weight: 600; margin-right: 4px;
    }
    .badge-p0 { background: rgba(231, 76, 60, 0.2); color: var(--accent-red); border: 1px solid var(--accent-red); }
    .badge-p1 { background: rgba(243, 156, 18, 0.2); color: var(--accent-orange); border: 1px solid var(--accent-orange); }
    .badge-p2 { background: rgba(52, 152, 219, 0.2); color: var(--accent-blue); border: 1px solid var(--accent-blue); }
    .badge-p3 { background: rgba(155, 89, 182, 0.2); color: var(--accent-purple); border: 1px solid var(--accent-purple); }
    .badge-done { background: rgba(39, 174, 96, 0.2); color: var(--accent-green); border: 1px solid var(--accent-green); }

    /* 小型标签 */
    .tag {
        display: inline-block; padding: 1px 8px; border-radius: 4px;
        font-size: 11px; font-weight: 600; margin: 0 2px; vertical-align: middle;
    }

    /* 折叠块 */
    details { margin: 8px 0; padding: 8px; background: var(--bg-secondary); border-radius: 4px; }
    details summary { cursor: pointer; color: var(--accent-blue); font-weight: 500; padding: 4px; }
    details[open] summary { border-bottom: 1px solid var(--border-color); margin-bottom: 8px; }
    details .details-content { padding: 8px 0; }

    /* 证据链 (蓝紫渐变) */
    .evidence-chain {
        background: linear-gradient(135deg, rgba(52, 152, 219, 0.1), rgba(155, 89, 182, 0.1));
        border: 1px solid var(--accent-blue); border-radius: 6px; padding: 16px; margin: 16px 0;
    }
    .evidence-chain .step { padding: 8px 0; border-bottom: 1px dashed var(--border-color); }
    .evidence-chain .step:last-child { border-bottom: none; }

    /* 死锁/图形框 (紫色) */
    .deadlock-diagram {
        background: var(--bg-secondary);
        border: 1px solid var(--accent-purple);
        border-radius: 6px; padding: 24px; margin: 16px 0; overflow-x: auto;
    }
    .deadlock-diagram pre { background: transparent; border: none; color: #abb2bf; line-height: 1.8; }

    /* 关键发现 (红色) */
    .key-finding {
        background: rgba(231, 76, 60, 0.08); border: 1px solid var(--accent-red); border-radius: 6px;
        padding: 16px; margin: 16px 0;
    }
    .key-finding h4, .key-finding strong { color: var(--accent-red); }

    /* 交叉技能提示框 */
    .cross-skill-box {
        background: rgba(243, 156, 18, 0.1); border-left: 4px solid var(--accent-orange);
        padding: 12px 16px; margin: 12px 0; border-radius: 4px; font-size: 0.9rem;
    }

    /* 内联状态颜色 */
    .status-success { color: var(--accent-green); font-weight: 600; }
    .status-failure { color: var(--accent-red); font-weight: 600; }
    .status-warning { color: var(--accent-orange); font-weight: 600; }
    .status-info    { color: var(--accent-blue); font-weight: 600; }

    /* 页脚 */
    footer {
        margin-top: 48px; padding: 24px 0; border-top: 1px solid var(--border-color);
        color: var(--text-secondary); font-size: 12px; text-align: center;
    }

    /* === 响应式 === */
    @media (max-width: 900px) {
        nav.toc { display: none; }
        main { margin-left: 0; padding: 16px; }
        header.top-bar .meta { display: none; }
        h1 { font-size: 22px; }
        h2 { font-size: 18px; }
        th, td { padding: 6px 8px; font-size: 12px; }
    }
    @media (max-width: 500px) {
        main { padding: 12px; }
        header.top-bar { padding: 0 12px; }
        header.top-bar .title { font-size: 14px; }
        h1 { font-size: 18px; }
        h2 { font-size: 16px; }
    }
"""


# ================================================================
#  工具函数
# ================================================================

def escape_html(text: str) -> str:
    """转义 HTML 特殊字符"""
    return text.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def apply_inline_styles(text: str) -> str:
    """对行内文本应用状态样式标记（暗色主题适配）"""
    # emoji 着色
    text = re.sub(r'✅\s*', '<span class="status-success">✅ </span>', text)
    text = re.sub(r'❌\s*', '<span class="status-failure">❌ </span>', text)
    text = re.sub(r'⚠️\s*', '<span class="status-warning">⚠️ </span>', text)

    # 状态关键词
    text = re.sub(r'\b(正常|通过|成功|已确认)\b', r'<span class="status-success">\1</span>', text)
    text = re.sub(r'\b(失败|错误|异常|无法确认|不可用)\b', r'<span class="status-failure">\1</span>', text)

    # 优先级徽章
    text = re.sub(r'\b(P0)\b', r'<span class="badge badge-p0">\1</span>', text)
    text = re.sub(r'\b(P1)\b', r'<span class="badge badge-p1">\1</span>', text)
    text = re.sub(r'\b(P2)\b', r'<span class="badge badge-p2">\1</span>', text)
    text = re.sub(r'\b(P3)\b', r'<span class="badge badge-p3">\1</span>', text)

    return text


# ================================================================
#  目录生成
# ================================================================

def extract_headings(md_content: str) -> list:
    """从 Markdown 中提取标题列表，用于生成目录。
    返回: [(level, text), ...]  level 为 1~6；仅收录 H1~H4。
    跳过代码块和 ::: 容器块内的标题。
    """
    headings = []
    in_code = False
    in_fenced = False
    for line in md_content.split('\n'):
        stripped = line.strip()
        if stripped.startswith('```'):
            in_code = not in_code
            continue
        if re.match(r'^:::\s*', stripped):
            in_fenced = not in_fenced
            continue
        if in_code or in_fenced:
            continue
        m = re.match(r'^(#{1,6})\s+(.+)$', stripped)
        if m:
            level = len(m.group(1))
            text = m.group(2).strip()
            if level <= 4:
                headings.append((level, text))
    return headings


def build_toc(headings: list) -> str:
    """根据标题列表生成左侧导航 HTML。
    H1 跳过（作为页面主标题），H2 作为顶层链接，H3/H4 缩进。
    """
    if not headings:
        return '<p style="color:var(--text-secondary);font-size:12px;padding:12px;">（无目录）</p>'

    lines = []
    section_counter = 0

    for level, text in headings:
        if level == 1:
            continue
        section_counter += 1
        section_id = f'section-{section_counter}'
        safe_text = escape_html(text)
        plain_text = re.sub(r'<[^>]+>', '', apply_inline_styles(safe_text))
        plain_text = re.sub(r'<[^>]+>', '', plain_text)

        if level == 2:
            lines.append(f'<a href="#{section_id}">{section_counter}. {plain_text}</a>')
        elif level == 3:
            lines.append(f'<a href="#{section_id}" class="sub">{plain_text}</a>')
        elif level == 4:
            lines.append(f'<a href="#{section_id}" class="sub2">{plain_text}</a>')

    return '\n'.join(lines)


# ================================================================
#  Markdown → HTML 核心解析器
# ================================================================

def md_to_html(md_content: str) -> str:
    """将 Markdown 内容转换为 HTML 片段（main 内容区）。
    自动为 H1~H4 标题添加 id 锚点，支持 ::: 自定义容器块，
    支持 <details> 原始 HTML 透传。
    """
    lines = md_content.split('\n')
    html_lines = []
    i = 0
    section_counter = 0

    # 解析状态机
    in_code_block = False
    code_block_lines = []
    in_table = False
    table_lines = []
    in_list = False
    list_tag = ''
    in_fenced_div = False
    fenced_div_class = ''
    fenced_div_lines = []
    in_raw_html = False     # <details> 等原始 HTML 块
    raw_html_tag = ''       # 对应的闭合标签

    # — 刷新函数 —

    def flush_table():
        nonlocal in_table
        if not in_table or not table_lines:
            return
        html = ['<table>']
        for row_idx, row in enumerate(table_lines):
            cells = [c.strip() for c in row.split('|')]
            cells = [c for c in cells if c]
            if all(re.match(r'^[-:]+$', c) for c in cells):
                continue
            tag = 'th' if row_idx == 0 else 'td'
            html.append('<tr>')
            for cell in cells:
                styled = apply_inline_styles(cell)
                html.append(f'<{tag}>{styled}</{tag}>')
            html.append('</tr>')
        html.append('</table>')
        html_lines.append('\n'.join(html))
        table_lines.clear()
        in_table = False

    def flush_list():
        nonlocal in_list
        if in_list and html_lines:
            html_lines.append(f'</{list_tag}>')
            in_list = False

    def flush_code_block():
        nonlocal in_code_block
        if in_code_block and code_block_lines:
            code_content = escape_html('\n'.join(code_block_lines))
            html_lines.append(f'<pre><code>{code_content}</code></pre>')
            code_block_lines.clear()
            in_code_block = False

    def flush_fenced_div():
        nonlocal in_fenced_div
        if in_fenced_div and fenced_div_lines:
            inner_md = '\n'.join(fenced_div_lines)
            inner_html = _parse_inline_md(inner_md)
            if fenced_div_class == 'evidence-chain':
                inner_html = _convert_evidence_steps(inner_html)
            html_lines.append(f'<div class="{fenced_div_class}">')
            html_lines.append(inner_html)
            html_lines.append('</div>')
            fenced_div_lines.clear()
            in_fenced_div = False

    # — 主解析循环 —

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        # ================================================================
        #  优先级 1: 正在收集 ::: 容器块内容 —— 收一切，直到闭合 :::
        # ================================================================
        if in_fenced_div:
            if stripped == ':::' or stripped == '::: ':
                flush_fenced_div()
                i += 1
                continue
            new_fenced = re.match(r'^:::\s*(\S+)\s*$', stripped)
            if new_fenced:
                flush_fenced_div()
                flush_table()
                flush_list()
                in_fenced_div = True
                fenced_div_class = new_fenced.group(1)
                fenced_div_lines = []
                i += 1
                continue
            fenced_div_lines.append(line)
            i += 1
            continue

        # ================================================================
        #  优先级 2: 正在收集原始 HTML 块 (<details>…</details> 等)
        # ================================================================
        if in_raw_html:
            html_lines.append(line)
            if stripped.startswith(raw_html_tag):
                in_raw_html = False
                raw_html_tag = ''
            i += 1
            continue

        # ================================================================
        #  优先级 3: 代码块
        # ================================================================
        if stripped.startswith('```'):
            if in_code_block:
                flush_code_block()
            else:
                flush_table()
                flush_list()
                in_code_block = True
                code_block_lines = []
            i += 1
            continue
        if in_code_block:
            code_block_lines.append(line)
            i += 1
            continue

        # ================================================================
        #  优先级 4: ::: 容器块（顶层）
        # ================================================================
        fenced_match = re.match(r'^:::\s*(\S+)\s*$', stripped)
        if fenced_match:
            flush_table()
            flush_list()
            in_fenced_div = True
            fenced_div_class = fenced_match.group(1)
            fenced_div_lines = []
            i += 1
            continue

        # ================================================================
        #  优先级 5: 原始 HTML 块 (<details>, <div> 等)
        # ================================================================
        raw_match = re.match(r'^<(details|div|span|table|figure)\b', stripped, re.IGNORECASE)
        if raw_match:
            flush_list()
            tag_name = raw_match.group(1).lower()
            html_lines.append(line)
            # 寻找对应的闭合标签
            close_tag = f'</{tag_name}>'
            if close_tag not in stripped:
                in_raw_html = True
                raw_html_tag = close_tag
            i += 1
            continue
        if stripped.startswith('</details>') or stripped.startswith('</div>'):
            html_lines.append(line)
            i += 1
            continue

        # ================================================================
        #  优先级 6: 表格
        # ================================================================
        if '|' in stripped and stripped.startswith('|') and stripped.endswith('|'):
            flush_list()
            if not in_table:
                in_table = True
                table_lines = []
            table_lines.append(stripped)
            i += 1
            continue
        elif in_table:
            flush_table()

        # ================================================================
        #  优先级 7: 空行 / 标题 / 水平线 / 引用 / 列表 / 段落
        # ================================================================

        # 空行
        if not stripped:
            flush_list()
            i += 1
            continue

        # 标题（添加 id 锚点）
        h_match = re.match(r'^(#{1,6})\s+(.+)$', stripped)
        if h_match:
            flush_list()
            level = len(h_match.group(1))
            h_text = h_match.group(2)
            if level <= 4:
                section_counter += 1
                section_id = f'section-{section_counter}'
                html_lines.append(f'<h{level} id="{section_id}">{apply_inline_styles(h_text)}</h{level}>')
            else:
                html_lines.append(f'<h{level}>{apply_inline_styles(h_text)}</h{level}>')
            i += 1
            continue

        # 水平线
        if re.match(r'^[-*_]{3,}$', stripped):
            flush_list()
            html_lines.append('<hr>')
            i += 1
            continue

        # 引用
        if stripped.startswith('>'):
            flush_list()
            quote_text = stripped.lstrip('> ').strip()
            html_lines.append(f'<blockquote>{apply_inline_styles(quote_text)}</blockquote>')
            i += 1
            continue

        # 无序列表
        ul_match = re.match(r'^(\s*)[-*+]\s+(.+)$', stripped)
        if ul_match:
            if not in_list or list_tag != 'ul':
                flush_list()
                in_list = True
                list_tag = 'ul'
                html_lines.append('<ul>')
            item = apply_inline_styles(ul_match.group(2))
            html_lines.append(f'<li>{item}</li>')
            i += 1
            continue

        # 有序列表
        ol_match = re.match(r'^(\s*)\d+[.)]\s+(.+)$', stripped)
        if ol_match:
            if not in_list or list_tag != 'ol':
                flush_list()
                in_list = True
                list_tag = 'ol'
                html_lines.append('<ol>')
            item = apply_inline_styles(ol_match.group(2))
            html_lines.append(f'<li>{item}</li>')
            i += 1
            continue

        # 普通段落
        flush_list()
        para = escape_html(stripped)
        para = re.sub(r'`([^`]+)`', r'<code>\1</code>', para)
        para = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', para)
        para = re.sub(r'\*([^*]+)\*', r'<em>\1</em>', para)
        para = apply_inline_styles(para)
        html_lines.append(f'<p>{para}</p>')
        i += 1

    # 清理未关闭的块
    flush_fenced_div()
    flush_code_block()
    flush_table()
    flush_list()

    return '\n'.join(html_lines)


def _parse_inline_md(text: str) -> str:
    """简易内联 Markdown 解析，用于 ::: 容器块内部。支持代码块、列表、段落。"""
    lines = text.split('\n')
    result = []
    i = 0
    in_ul = False
    in_ol = False
    in_code = False
    code_lines = []

    while i < len(lines):
        line = lines[i]
        stripped = line.strip()

        # 代码块
        if stripped.startswith('```'):
            if in_code:
                code_content = escape_html('\n'.join(code_lines))
                result.append(f'<pre><code>{code_content}</code></pre>')
                code_lines = []
                in_code = False
            else:
                # 关闭可能打开的列表
                if in_ul:
                    result.append('</ul>')
                    in_ul = False
                if in_ol:
                    result.append('</ol>')
                    in_ol = False
                in_code = True
                code_lines = []
            i += 1
            continue
        if in_code:
            code_lines.append(line)
            i += 1
            continue

        # 空行
        if not stripped:
            if in_ul:
                result.append('</ul>')
                in_ul = False
            if in_ol:
                result.append('</ol>')
                in_ol = False
            result.append('')
            i += 1
            continue

        # 行内格式
        para = escape_html(stripped)
        para = re.sub(r'`([^`]+)`', r'<code>\1</code>', para)
        para = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', para)
        para = re.sub(r'\*([^*]+)\*', r'<em>\1</em>', para)
        para = apply_inline_styles(para)

        # 列表
        if re.match(r'^[-*+]\s+', stripped):
            if not in_ul:
                if in_ol:
                    result.append('</ol>')
                    in_ol = False
                result.append('<ul>')
                in_ul = True
            item_text = re.sub(r'^[-*+]\s+', '', stripped)
            result.append(f'<li>{apply_inline_styles(escape_html(item_text))}</li>')
            i += 1
            continue
        if re.match(r'^\d+[.)]\s+', stripped):
            if not in_ol:
                if in_ul:
                    result.append('</ul>')
                    in_ul = False
                result.append('<ol>')
                in_ol = True
            item_text = re.sub(r'^\d+[.)]\s+', '', stripped)
            result.append(f'<li>{apply_inline_styles(escape_html(item_text))}</li>')
            i += 1
            continue

        # 普通段落
        if in_ul:
            result.append('</ul>')
            in_ul = False
        if in_ol:
            result.append('</ol>')
            in_ol = False
        result.append(f'<p>{para}</p>')
        i += 1

    # 清理
    if in_code and code_lines:
        code_content = escape_html('\n'.join(code_lines))
        result.append(f'<pre><code>{code_content}</code></pre>')
    if in_ul:
        result.append('</ul>')
    if in_ol:
        result.append('</ol>')

    return '\n'.join(result)


def _convert_evidence_steps(html: str) -> str:
    """将 evidence-chain 内以 <strong>...:</strong> 开头的段落转为 .step div。"""
    lines = html.split('\n')
    result = []
    for line in lines:
        if line.startswith('<p><strong>') and ':</strong>' in line:
            inner = line[3:-4]
            result.append(f'<div class="step">{inner}</div>')
        else:
            result.append(line)
    return '\n'.join(result)


# ================================================================
#  完整 HTML 文档生成
# ================================================================

def generate_html(md_content: str, title: str = "分析报告", extra_head: str = "") -> str:
    """生成完整 HTML 文档（暗色专业主题布局：固定顶栏 + 左侧导航 + 主内容区）"""
    headings = extract_headings(md_content)
    toc_html = build_toc(headings)
    body_html = md_to_html(md_content)

    generation_time = __import__('datetime').datetime.now().strftime('%Y-%m-%d %H:%M:%S')

    return f"""<!DOCTYPE html>
<html lang="zh-CN">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover">
    <title>{escape_html(title)}</title>
    <style>
{CSS_STYLE}
    </style>
    {extra_head}
</head>
<body>
<header class="top-bar">
    <div class="title">📋 {escape_html(title)}</div>
    <div class="meta">生成时间: {generation_time}</div>
</header>
<nav class="toc">
{toc_html}
</nav>
<main>
{body_html}
<footer>
    <p>本报告由 AI 分析技能自动生成 | 生成时间: {generation_time}</p>
</footer>
</main>
</body>
</html>"""


def _safe_print(msg: str) -> None:
    """安全打印，兼容 Windows GBK 控制台。"""
    try:
        print(msg)
    except UnicodeEncodeError:
        ascii_msg = msg.encode('ascii', errors='replace').decode('ascii')
        print(ascii_msg)


# ================================================================
#  命令行入口
# ================================================================

def main():
    if len(sys.argv) < 2:
        _safe_print("用法: python md_to_html.py <input.md> [output.html] [--title \"标题\"]")
        sys.exit(1)

    input_path = Path(sys.argv[1])
    if not input_path.exists():
        _safe_print(f"错误: 文件不存在: {input_path}")
        sys.exit(1)

    output_path = None
    title = None
    args = sys.argv[2:]
    i = 0
    while i < len(args):
        if args[i] == '--title' and i + 1 < len(args):
            title = args[i + 1]
            i += 2
        elif not args[i].startswith('--') and output_path is None:
            output_path = Path(args[i])
            i += 1
        else:
            i += 1

    if output_path is None:
        output_path = input_path.with_suffix('.html')

    md_content = input_path.read_text(encoding='utf-8-sig')

    if title is None:
        for line in md_content.split('\n'):
            h_match = re.match(r'^#{1,2}\s+(.+)$', line.strip())
            if h_match:
                title = h_match.group(1)
                break
        if title is None:
            title = input_path.stem

    html_content = generate_html(md_content, title)
    output_path.write_text(html_content, encoding='utf-8')
    _safe_print(f"[OK] HTML 报告已生成: {output_path}")


if __name__ == '__main__':
    main()
